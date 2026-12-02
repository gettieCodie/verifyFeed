export class VerifyFeedError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'VerifyFeedError';
    this.status = status;
    this.code = code;
  }

  get isAuth(): boolean {
    return this.status === 401;
  }
}

export function toVerifyFeedError(status: number, body: unknown, fallback = 'Request failed'): VerifyFeedError {
  if (body && typeof body === 'object' && 'error' in body) {
    const err = (body as { error?: { code?: unknown; message?: unknown } }).error;
    if (err && typeof err.code === 'string' && typeof err.message === 'string') {
      return new VerifyFeedError(status, err.code, err.message);
    }
  }
  return new VerifyFeedError(status, status === 0 ? 'network_error' : 'http_error', fallback);
}

export function errorMessage(err: unknown): string {
  if (err instanceof VerifyFeedError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}
