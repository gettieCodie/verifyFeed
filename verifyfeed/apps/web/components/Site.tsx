'use client';

import { Button, cn, Logo } from '@verifyfeed/ui';
import { ChevronDownIcon, MenuIcon, XIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DASHBOARD_URL } from '../lib/fixtures';

/** Nav link: royal-blue text and a small underline that grows on hover. */
const navLink =
  "relative py-1 transition-colors duration-200 hover:text-royal after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:rounded-full after:bg-royal after:transition-transform after:duration-200 hover:after:scale-x-100 focus-visible:after:scale-x-100";

const RESOURCES = [
  { href: '/install/', label: 'Install guide', hint: 'Load the extension in Chrome' },
  { href: `${DASHBOARD_URL}/demo-feed`, label: 'Demo feed', hint: 'Fictional posts to practise on' },
  { href: '/#faq', label: 'FAQ', hint: 'How results work and their limits' },
];

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={cn('sticky top-0 z-40 border-b transition-[background-color,border-color] duration-200', scrolled ? 'border-border bg-white/75 backdrop-blur-sm dark:bg-background/75' : 'border-transparent bg-transparent')}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-6">
        <Link href="/" aria-label="VerifyFeed home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-7 text-sm font-medium text-foreground/80 md:flex" aria-label="Main">
          <Link href="/#product" className={navLink}>
            Product
          </Link>
          <Link href="/#how" className={navLink}>
            How It Works
          </Link>
          <Link href="/pricing/" className={navLink}>
            Pricing
          </Link>
          <div className="group relative">
            <button type="button" className={cn(navLink, 'inline-flex items-center gap-1')} aria-haspopup="true">
              Resources <ChevronDownIcon className="size-3.5 transition-transform group-focus-within:rotate-180 group-hover:rotate-180" />
            </button>
            <div className="invisible absolute top-full left-1/2 w-64 -translate-x-1/2 pt-3 opacity-0 transition-all group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              <div className="rounded-2xl border bg-popover p-2 shadow-elevated">
                {RESOURCES.map((r) => (
                  <a key={r.label} href={r.href} className="group/item block rounded-xl px-3 py-2 transition-colors duration-200 hover:bg-accent/70">
                    <span className="block text-sm font-medium transition-colors group-hover/item:text-royal">{r.label}</span>
                    <span className="block text-xs text-muted-foreground">{r.hint}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          <Button variant="outline" size="sm" asChild>
            <a href={`${DASHBOARD_URL}/`}>Sign In</a>
          </Button>
          <Button size="sm" asChild>
            <Link href="/install/">Get the Extension</Link>
          </Button>
        </div>
        <Button variant="ghost" size="icon-sm" className="ml-auto md:hidden" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
          {open ? <XIcon /> : <MenuIcon />}
        </Button>
      </div>
      {open ? (
        <nav className="space-y-1 border-t bg-background px-6 py-4 md:hidden" aria-label="Mobile">
          {[
            ['/#product', 'Product'],
            ['/#how', 'How It Works'],
            ['/pricing/', 'Pricing'],
            ['/install/', 'Get the Extension'],
            [`${DASHBOARD_URL}/`, 'Sign In'],
          ].map(([href, label]) => (
            <a key={label} href={href} className="block rounded-lg px-2 py-2 text-sm font-medium hover:bg-secondary" onClick={() => setOpen(false)}>
              {label}
            </a>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm text-muted-foreground">AI content analysis, multimedia verification and human fact-checking, right in your browser.</p>
        </div>
        {[
          { title: 'Product', links: [['/#product', 'Features'], ['/#how', 'How it works'], ['/pricing/', 'Pricing'], ['/install/', 'Get the extension']] },
          { title: 'Resources', links: [['/#faq', 'FAQ'], [`${DASHBOARD_URL}/demo-feed`, 'Demo feed'], [`${DASHBOARD_URL}/`, 'Dashboard']] },
          { title: 'Trust', links: [['/#faq', 'How results work'], ['/#faq', 'Data retention'], ['/#faq', 'Limitations']] },
        ].map((col) => (
          <div key={col.title} className="space-y-3">
            <p className="text-sm font-semibold">{col.title}</p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {col.links.map(([href, label]) => (
                <li key={label}>
                  <a href={href} className="transition-colors duration-200 hover:text-royal">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-6xl px-6 py-5 text-xs text-muted-foreground">
          © {new Date().getFullYear()} VerifyFeed · Thesis prototype. Results are evidence to weigh, not verdicts. Prices shown are illustrative.
        </p>
      </div>
    </footer>
  );
}
