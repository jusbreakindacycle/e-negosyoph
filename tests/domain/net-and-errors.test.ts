import { describe, expect, it } from "vitest";

import { DomainError, toDomainError } from "@/lib/errors";
import { withRetry, withTimeout } from "@/lib/net";

/**
 * "Network fails during save" is not a single scenario — it is at least
 * three: the request never comes back, the request comes back as a clear
 * failure, and the request succeeds but the response never arrives. Each one
 * is tested here at the layer that actually decides what the owner sees and
 * whether a retry is safe to attempt.
 *
 * A real device on a real dropped connection exercises this exact code with
 * these exact inputs; only the transport underneath differs.
 */

describe("toDomainError — classifying what went wrong", () => {
  it("maps a React Native network failure to offline (retryable)", () => {
    const error = toDomainError(new TypeError("Network request failed"));
    expect(error.code).toBe("offline");
    expect(error.retryable).toBe(true);
  });

  it("maps an abort/timeout error to timeout (retryable)", () => {
    const error = toDomainError(new Error("The operation was aborted"));
    expect(error.code).toBe("timeout");
    expect(error.retryable).toBe(true);
  });

  it("maps the stale_state RPC token to a non-retryable error", () => {
    // Retrying a stale write would silently overwrite whatever the other
    // device just saved. This must never be marked retryable.
    const error = toDomainError({ message: "stale_state" });
    expect(error.code).toBe("stale_state");
    expect(error.retryable).toBe(false);
  });

  it("maps not_authorized to a non-retryable error", () => {
    const error = toDomainError({ message: "not_authorized" });
    expect(error.code).toBe("not_authorized");
    expect(error.retryable).toBe(false);
  });

  it("maps business_limit_reached to a non-retryable error with a plain message", () => {
    const error = toDomainError({ message: "business_limit_reached" });
    expect(error.code).toBe("business_limit_reached");
    expect(error.retryable).toBe(false);
    expect(error.message).not.toMatch(/business_limit_reached/); // no raw token shown to the owner
  });

  it("never surfaces a raw Postgres error to the message shown to the owner", () => {
    const error = toDomainError({
      message: 'duplicate key value violates unique constraint "businesses_pkey"',
    });
    expect(error.code).toBe("unknown");
    expect(error.message).not.toMatch(/constraint|duplicate key/i);
  });

  it("passes an existing DomainError through unchanged", () => {
    const original = new DomainError("stale_state", "custom", false);
    expect(toDomainError(original)).toBe(original);
  });
});

describe("withRetry — only idempotent operations are retried", () => {
  it("retries a retryable failure and succeeds once the operation recovers", async () => {
    let attempts = 0;
    const operation = async () => {
      attempts += 1;
      if (attempts < 3) throw new TypeError("Network request failed");
      return "ok";
    };

    const result = await withRetry(operation, { idempotent: true, baseDelayMs: 1 });
    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  it("gives up after the attempt budget and surfaces the mapped error", async () => {
    let attempts = 0;
    const operation = async () => {
      attempts += 1;
      throw new TypeError("Network request failed");
    };

    await expect(
      withRetry(operation, { idempotent: true, attempts: 2, baseDelayMs: 1 }),
    ).rejects.toMatchObject({ code: "offline" });
    expect(attempts).toBe(2);
  });

  it("never retries when the caller marks the operation non-idempotent", async () => {
    // This is the guarantee behind save_business_state: a lost response to a
    // non-idempotent write must surface as an error, not silently retry into
    // a second, possibly conflicting, write.
    let attempts = 0;
    const operation = async () => {
      attempts += 1;
      throw new TypeError("Network request failed");
    };

    await expect(withRetry(operation, { idempotent: false })).rejects.toMatchObject({
      code: "offline",
    });
    expect(attempts).toBe(1);
  });

  it("never retries a non-retryable error even when idempotent", async () => {
    let attempts = 0;
    const operation = async () => {
      attempts += 1;
      throw { message: "stale_state" };
    };

    await expect(withRetry(operation, { idempotent: true })).rejects.toMatchObject({
      code: "stale_state",
    });
    expect(attempts).toBe(1);
  });
});

describe("withTimeout — a hung request must not hang the app forever", () => {
  it("returns the operation's result when it settles before the deadline", async () => {
    const result = await withTimeout(async () => "ok", 200);
    expect(result).toBe("ok");
  });

  it("propagates the operation's own error when it rejects before the deadline", async () => {
    await expect(
      withTimeout(async () => {
        throw { message: "not_authorized" };
      }, 200),
    ).rejects.toMatchObject({ message: "not_authorized" });
  });

  it(
    "raises a timeout within the bound even when the operation ignores the AbortSignal",
    async () => {
      // This is the shape of every real call site in src/features/*/api.ts:
      // `withTimeout(async () => { await supabase... }, TIMEOUTS.read)` never
      // reads the `signal` parameter at all. A wrapper that only calls
      // `controller.abort()` and then waits on `operation()`'s own promise
      // would hang forever here, because nothing makes that promise settle.
      const neverSettles = () => new Promise<never>(() => {});

      const startedAt = Date.now();
      await expect(withTimeout(neverSettles, 50)).rejects.toMatchObject({ code: "timeout" });

      // The assertion above is the real test. This is a sanity bound so a
      // regression back to "wait on the ignored promise forever" fails fast
      // instead of hanging the whole test run.
      expect(Date.now() - startedAt).toBeLessThan(2000);
    },
    3000,
  );

  it("aborts the signal so a cooperating operation (e.g. fetch) is actually cancelled", async () => {
    let sawAbort = false;

    const operation = (signal: AbortSignal) =>
      new Promise<never>((_, reject) => {
        signal.addEventListener("abort", () => {
          sawAbort = true;
          reject(new Error("aborted"));
        });
      });

    // Two independent things are being asserted, and only one has a
    // deterministic winner. `controller.abort()` synchronously fires the
    // listener above, which can reject before our own timeout promise does
    // -- so the error that wins the race is legitimately either one. What
    // must ALWAYS be true is that the signal was actually aborted (proving a
    // real `fetch` call would have been cancelled) and that the call rejects
    // at all rather than hanging.
    await expect(withTimeout(operation, 50)).rejects.toBeTruthy();
    expect(sawAbort).toBe(true);
  });
});
