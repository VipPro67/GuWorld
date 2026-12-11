/**
 * Port and adapter for aperture slice actions.
 *
 * Every guarded aperture mutation repeated the same sequence in the slice:
 * check the session, take the action lock, clear the error, send the request,
 * surface `data.message`/`data.error`, optionally log and refresh, then release
 * the lock. This module owns that sequence once; the slice keeps only the
 * request shape and the effects that are specific to one action.
 *
 * The adapter is injected instead of importing `authFetch` and the store, so
 * the rules can be exercised in a plain node test and the slice stays the only
 * place that knows about Zustand.
 */

export type ApertureToastType = "success" | "error" | "info";

/**
 * How an action interacts with `state.error`:
 * - `managed`: clear it before the request and record failures (the default).
 * - `toast-only`: clear it before the request but only toast failures.
 * - `preserve`: leave it untouched; the action reports through toasts only.
 */
export type ApertureErrorPolicy = "managed" | "toast-only" | "preserve";

export interface ApertureSuccess<T> {
  /** Toast text, or a function deriving it from the response body. */
  toast?: string | ((data: T) => string);
  toastType?: ApertureToastType;
  /** Log text, or a function deriving it from the response body. */
  log?: string | ((data: T) => string);
  /** Apply the inventory patch carried by the response. */
  inventory?: boolean;
}

export interface ApertureMutation<T> {
  /** Path below the backend URL, e.g. `/api/immortal-aperture/points/x/collect`. */
  path: string;
  method?: "POST" | "DELETE";
  /** JSON body; omitted for bodyless POST/DELETE. */
  body?: unknown;
  /** Extra precondition (player loaded, selection not empty). */
  guard?: () => boolean;
  /** Server error text when the response body has no `error`. */
  fallbackError: string;
  /**
   * How the action reports failures through `state.error`. Guards that only
   * toast (tribulation and variant flows) use `preserve` or `toast-only`.
   */
  errorPolicy?: ApertureErrorPolicy;
  /** Keep an error response silent while still toasting transport failures. */
  silentResponseFailure?: boolean;
  /** Overrides the message for transport failures (no HTTP response). */
  networkError?: string;
  success?: ApertureSuccess<T>;
  /** Side effects that must run before the refresh, e.g. location sync. */
  onSuccess?: (data: T) => void | Promise<void>;
  /** Reloads invalidated state after a successful mutation. */
  refresh?: () => unknown | Promise<unknown>;
}

export interface AperturePortDeps {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  backendUrl: string;
  hasToken: () => boolean;
  beginAction: (key: string) => boolean;
  endAction: (key: string) => void;
  setError: (message: string | null) => void;
  toast: (message: string, type?: ApertureToastType) => void;
  log: (message: string) => void;
  applyInventory: (data: ApiResponseData) => void;
}

/** Marks failures produced by an error response, so they are not mistaken for transport errors. */
class ApertureResponseError extends Error {}

const resolveText = <T>(
  value: string | ((data: T) => string) | undefined,
  data: T,
): string | undefined => (typeof value === "function" ? value(data) : value);

const readBody = async (response: Response): Promise<ApiResponseData> => {
  return (await response.json().catch(() => ({}))) as ApiResponseData;
};

export function createAperturePort(deps: AperturePortDeps) {
  const run = async <T = ApiResponseData>(mutation: ApertureMutation<T>): Promise<boolean> => {
    if (!deps.hasToken()) return false;
    if (mutation.guard && !mutation.guard()) return false;
    if (!deps.beginAction("aperture")) return false;
    const errorPolicy = mutation.errorPolicy ?? "managed";
    if (errorPolicy !== "preserve") deps.setError(null);

    try {
      const init: RequestInit = { method: mutation.method ?? "POST" };
      if (mutation.body !== undefined) {
        init.headers = { "Content-Type": "application/json" };
        init.body = JSON.stringify(mutation.body);
      }

      const response = await deps.fetch(`${deps.backendUrl}${mutation.path}`, init);
      const data = await readBody(response);
      if (!response.ok) {
        const serverError = typeof data?.error === "string" ? data.error : "";
        throw new ApertureResponseError(serverError || mutation.fallbackError);
      }

      const success = mutation.success;
      const toastText = resolveText(success?.toast, data);
      if (toastText) deps.toast(toastText, success?.toastType ?? "success");
      const logText = resolveText(success?.log, data);
      if (logText) deps.log(logText);
      if (success?.inventory) deps.applyInventory(data);
      if (mutation.onSuccess) await mutation.onSuccess(data);
      if (mutation.refresh) await mutation.refresh();
      return true;
    } catch (caught: unknown) {
      const message =
        caught instanceof ApertureResponseError
          ? caught.message
          : mutation.networkError ?? (caught instanceof Error ? caught.message : mutation.fallbackError);
      if (errorPolicy === "managed") deps.setError(message);
      if (!(mutation.silentResponseFailure && caught instanceof ApertureResponseError)) {
        deps.toast(message, "error");
      }
      return false;
    } finally {
      deps.endAction("aperture");
    }
  };

  return { run };
}

export type AperturePort = ReturnType<typeof createAperturePort>;
