"""Administrative CLI.

python -m verifyfeed_api.cli create-user EMAIL --role reviewer --name "Ana"
python -m verifyfeed_api.cli seed-demo [--password ...]
python -m verifyfeed_api.cli purge-expired
python -m verifyfeed_api.cli export-openapi PATH
"""

from __future__ import annotations

import argparse
import getpass
import json
import secrets
import sys
from pathlib import Path

from sqlalchemy import select

from .db import session_factory
from .models import Role, User
from .security import hash_password

DEMO_USERS = [
    ("admin@verifyfeed.test", "Avery Admin", Role.ADMIN),
    ("reviewer@verifyfeed.test", "Riley Reviewer", Role.REVIEWER),
    ("submitter@verifyfeed.test", "Sam Submitter", Role.SUBMITTER),
]


def _upsert(email: str, name: str, role: Role, password: str) -> bool:
    with session_factory()() as db:
        user = db.scalar(select(User).where(User.email == email))
        created = user is None
        if user is None:
            user = User(email=email, display_name=name, role=role, password_hash=hash_password(password))
            db.add(user)
        else:
            user.role, user.display_name = role, name
            user.password_hash = hash_password(password)
        db.commit()
        return created


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="verifyfeed-api")
    sub = parser.add_subparsers(dest="cmd", required=True)
    cu = sub.add_parser("create-user")
    cu.add_argument("email")
    cu.add_argument("--name", required=True)
    cu.add_argument("--role", choices=[r.value for r in Role], default=Role.SUBMITTER.value)
    cu.add_argument("--password", help="Prompted if omitted")
    sd = sub.add_parser("seed-demo", help="Create demo accounts (development only)")
    sd.add_argument("--password", help="Shared password; generated and printed if omitted")
    sub.add_parser("purge-expired")
    ex = sub.add_parser("export-openapi")
    ex.add_argument("path", type=Path)
    args = parser.parse_args(argv)

    if args.cmd == "create-user":
        password = args.password or getpass.getpass("Password: ")
        if len(password) < 10:
            print("Password must be at least 10 characters.", file=sys.stderr)
            return 2
        created = _upsert(args.email.lower(), args.name, Role(args.role), password)
        print(("Created " if created else "Updated ") + args.email)
    elif args.cmd == "seed-demo":
        from .config import get_settings

        if get_settings().app_env == "production":
            print("Refusing to seed demo accounts in production.", file=sys.stderr)
            return 2
        password = args.password or secrets.token_urlsafe(12)
        for email, name, role in DEMO_USERS:
            _upsert(email, name, role, password)
        print("Demo accounts (development only):")
        for email, _, role in DEMO_USERS:
            print(f"  {role.value:<10} {email}")
        print(f"  password:  {password}")
    elif args.cmd == "purge-expired":
        from .retention import purge_expired_scans

        with session_factory()() as db:
            print(purge_expired_scans(db).model_dump_json())
    elif args.cmd == "export-openapi":
        from .main import app

        args.path.write_text(json.dumps(app.openapi(), indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {args.path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
