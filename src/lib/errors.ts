/**
 * The error contract between the database and the user interface.
 *
 * Two rules:
 *
 *   1. A raw PostgreSQL message never reaches a screen. It leaks schema
 *      details, it is in English regardless of the owner's language, and it
 *      is meaningless to the person reading it.
 *
 *   2. Every failure the product can anticipate has a stable token, raised by
 *      the RPC and translated here. An unanticipated failure gets a generic
 *      message AND is preserved for logging, rather than being flattened.
 */

export type DomainErrorCode =
  | "auth_required"
  | "not_authorized"
  | "business_limit_reached"
  | "invalid_business_name"
  | "invalid_description"
  | "invalid_language"
  | "invalid_category"
  | "invalid_psic_code"
  | "invalid_location"
  | "invalid_version"
  | "invalid_idempotency_key"
  | "reference_unavailable"
  | "stale_state"
  | "offline"
  | "timeout"
  | "unknown";

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  /** True when retrying the identical request could plausibly succeed. */
  readonly retryable: boolean;
  readonly cause?: unknown;

  constructor(code: DomainErrorCode, message: string, retryable: boolean, cause?: unknown) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.retryable = retryable;
    this.cause = cause;
  }
}

const MESSAGES: Record<DomainErrorCode, string> = {
  auth_required: "Please sign in again to continue.",
  not_authorized: "You do not have access to this business.",
  business_limit_reached:
    "Your current plan allows one active business. Close or archive the existing one to add another.",
  invalid_business_name: "Please enter a business name between 2 and 160 characters.",
  invalid_description: "Please describe your business in at least a few words.",
  invalid_language: "That language setting is not supported.",
  invalid_category: "That business category is not available. Please choose another.",
  invalid_psic_code: "That PSIC code is not in the loaded reference data.",
  invalid_location: "That location could not be verified. Please choose from the list.",
  invalid_version: "Something went wrong saving your answers. Please try again.",
  invalid_idempotency_key: "Something went wrong sending your request. Please try again.",
  reference_unavailable:
    "The official reference data needed for this step is not loaded yet. Your other answers are safe.",
  stale_state:
    "Your answers were changed on another device. Please refresh to see the latest and try again.",
  offline: "You appear to be offline. Your answer has not been saved yet.",
  timeout: "The connection is taking too long. Please check your signal and try again.",
  unknown: "Something went wrong. Please try again.",
};

const RETRYABLE: ReadonlySet<DomainErrorCode> = new Set<DomainErrorCode>([
  "offline",
  "timeout",
  "unknown",
]);

const KNOWN_CODES = Object.keys(MESSAGES) as DomainErrorCode[];

/**
 * Maps whatever the Supabase client threw into the domain contract.
 *
 * PostgREST surfaces a PL/pgSQL `raise exception 'token'` as the `message`
 * field, so the token is matched there. Anything unrecognised becomes
 * `unknown` with the original preserved as `cause` for the logger — it is
 * never shown to the owner.
 */
export function toDomainError(error: unknown): DomainError {
  if (error instanceof DomainError) return error;

  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : String(error);

  const matched = KNOWN_CODES.find(
    (code) => raw === code || raw.includes(code),
  );

  if (matched) {
    return new DomainError(matched, MESSAGES[matched], RETRYABLE.has(matched), error);
  }

  // Network-layer failures arrive as TypeError("Network request failed") in
  // React Native, with no status code to inspect.
  if (/network request failed|fetch failed|networkerror/i.test(raw)) {
    return new DomainError("offline", MESSAGES.offline, true, error);
  }
  if (/abort|timeout|timed out/i.test(raw)) {
    return new DomainError("timeout", MESSAGES.timeout, true, error);
  }

  return new DomainError("unknown", MESSAGES.unknown, true, error);
}

export function messageFor(code: DomainErrorCode): string {
  return MESSAGES[code];
}
