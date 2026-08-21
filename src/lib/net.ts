/**
 * Network-boundary discipline.
 *
 * Every call that leaves the device goes through here, because on the
 * product's target hardware — a cheap Android phone on intermittent mobile
 * data — the default behaviour of `await someRequest()` is to hang forever
 * with a spinner and no explanation.
 *
 * Two rules from the master specification are enforced here:
 *
 *   * section 64: every network boundary has a bounded timeout;
 *   * section 65: retry only what is safe to retry.
 *
 * The second is the subtle one. A read may always be retried. A write may
 * only be retried when the server can recognise the repeat — which is why
 * `create_business` takes an idempotency key and why the retry helper below
 * refuses to guess: the caller states whether the operation is idempotent.
 */

import { DomainError, toDomainError } from "./errors";

/** Reads are cheap and safe; writes get longer, since a slow write that is
 *  abandoned client-side may still have committed server-side. */
export const TIMEOUTS = {
  read: 10_000,
  write: 20_000,
  auth: 20_000,
} as const;

/**
 * Races the operation against a timer, rather than only signalling abort and
 * waiting on the operation's own promise.
 *
 * That second approach was tried first and was wrong: `controller.abort()`
 * does nothing by itself unless the wrapped operation reads `signal` and
 * reacts to it. Every real caller in src/features/*\/api.ts ignores the
 * parameter entirely — `withTimeout(async () => { await supabase... })`
 * never touches `signal` — so the abort had no observer, the wrapped
 * promise never settled, and a genuinely hung request would hang the
 * `await` here forever. That silently broke the exact guarantee this file's
 * own module comment promises (master specification section 64) and was
 * only caught by tests/domain/net-and-errors.test.ts, which drives an
 * operation shaped exactly like those real callers.
 *
 * Racing means the timeout fires on its own regardless of whether the
 * operation cooperates. `signal` is still passed through and still aborted,
 * so a future caller built on `fetch` (which does honour AbortSignal) gets
 * genuine cancellation; an uncooperative operation like the Supabase calls
 * above still gets abandoned from the caller's perspective at the deadline,
 * which is the part actually required: the UI must never wait forever, even
 * when the in-flight request cannot be forced to stop underneath it.
 */
export async function withTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  ms: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new DomainError("timeout", "The connection is taking too long.", true));
    }, ms);
  });

  try {
    return await Promise.race([operation(controller.signal), timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

export interface RetryOptions {
  /**
   * Required, and deliberately has no default. A caller must decide whether
   * repeating this operation is safe. Defaulting it either way would be a
   * decision made in the wrong place.
   */
  idempotent: boolean;
  attempts?: number;
  baseDelayMs?: number;
}

/**
 * Bounded retry with exponential backoff and jitter.
 *
 * Jitter matters more than it looks: without it, every device that lost
 * signal in the same tunnel retries at the same millisecond when service
 * returns, and the retry storm is worse than the outage (section 66).
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  const attempts = options.attempts ?? 3;
  const baseDelay = options.baseDelayMs ?? 400;

  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const domainError = toDomainError(error);

      if (!domainError.retryable || !options.idempotent) throw domainError;
      if (attempt === attempts - 1) break;

      const delay = baseDelay * 2 ** attempt + Math.random() * baseDelay;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw toDomainError(lastError);
}

/**
 * A v4 uuid for idempotency keys.
 *
 * `crypto.randomUUID` is present in Hermes on current React Native, but the
 * fallback keeps the app working on older runtimes rather than crashing at
 * the moment the owner taps "Create business". The fallback is only ever
 * used for idempotency keys, never for anything security-sensitive.
 */
export function newIdempotencyKey(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef?.randomUUID) return cryptoRef.randomUUID();

  const bytes = new Uint8Array(16);
  if (cryptoRef?.getRandomValues) {
    cryptoRef.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }

  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
