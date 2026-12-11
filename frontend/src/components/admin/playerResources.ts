/**
 * One description per per-player admin sub-resource.
 *
 * The player detail panel renders ten list tabs. Each tab used to repeat the
 * same endpoint, query, payload and refresh knowledge in AdminView. This module
 * owns that knowledge so a new tab is one entry here plus a render block, and
 * the URL/payload rules can be tested without mounting React.
 */

export type PlayerResourceKey =
  | "items"
  | "gus"
  | "pets"
  | "quests"
  | "instances"
  | "sect_missions"
  | "tracking_marks"
  | "achievements"
  | "gu_houses"
  | "killer_moves";

/** Where the row array sits in the response body. */
export type PlayerResourceItemsFrom = "data" | "houses" | "moves" | "body";

export interface PlayerResourceSpec {
  key: PlayerResourceKey;
  /** Path segment under `/api/admin/players/:id/`. */
  segment: string;
  /** Whether the endpoint accepts `page`/`limit`/`search` and reports `total`. */
  paginated: boolean;
  itemsFrom: PlayerResourceItemsFrom;
  /** Extra body field the tab also consumes (achievements grants). */
  companion?: "available";
}

export const PLAYER_RESOURCES: Record<PlayerResourceKey, PlayerResourceSpec> = {
  items: { key: "items", segment: "items", paginated: true, itemsFrom: "data" },
  gus: { key: "gus", segment: "gus", paginated: true, itemsFrom: "data" },
  pets: { key: "pets", segment: "pets", paginated: true, itemsFrom: "data" },
  quests: { key: "quests", segment: "quests", paginated: false, itemsFrom: "data" },
  instances: { key: "instances", segment: "instance-sessions", paginated: false, itemsFrom: "data" },
  sect_missions: { key: "sect_missions", segment: "sect-missions", paginated: false, itemsFrom: "data" },
  tracking_marks: { key: "tracking_marks", segment: "tracking-marks", paginated: false, itemsFrom: "data" },
  achievements: { key: "achievements", segment: "achievements", paginated: false, itemsFrom: "data", companion: "available" },
  gu_houses: { key: "gu_houses", segment: "gu-houses", paginated: false, itemsFrom: "houses" },
  killer_moves: { key: "killer_moves", segment: "killer-moves", paginated: false, itemsFrom: "moves" },
};

export interface PlayerResourceQuery {
  page?: number;
  limit?: number;
  search?: string;
}

/**
 * Builds the list URL. Pagination parameters are only sent for paginated
 * resources; an empty or whitespace-only search is omitted.
 */
export function buildPlayerResourceUrl(
  backendUrl: string,
  playerId: string,
  spec: PlayerResourceSpec,
  query: PlayerResourceQuery = {}
): string {
  const base = `${backendUrl.replace(/\/+$/, "")}/api/admin/players/${encodeURIComponent(playerId)}/${spec.segment}`;
  if (!spec.paginated) return base;

  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    limit: String(query.limit ?? 20),
  });
  const search = query.search?.trim();
  if (search) params.set("search", search);
  return `${base}?${params.toString()}`;
}

export interface PlayerResourcePayload<T = unknown> {
  items: T[];
  /** Present only for paginated resources. */
  total?: number;
  /** Present when the spec declares a companion field. */
  companion?: unknown;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Reads a response body into the shaped the tab renders. Accepts the raw
 * `JSON.parse` result: arrays, wrapped objects, or invalid bodies.
 */
export function readPlayerResourcePayload<T = unknown>(
  spec: PlayerResourceSpec,
  body: unknown
): PlayerResourcePayload<T> {
  const record = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;

  let items: T[];
  switch (spec.itemsFrom) {
    case "body":
      items = asArray<T>(body);
      break;
    case "houses":
    case "moves":
      items = Array.isArray(body)
        ? (body as T[])
        : asArray<T>(record?.[spec.itemsFrom]);
      break;
    case "data":
    default:
      items = asArray<T>(record?.data);
      break;
  }

  const payload: PlayerResourcePayload<T> = { items };
  if (spec.paginated) {
    const total = Number(record?.total ?? 0);
    payload.total = Number.isFinite(total) ? total : 0;
  }
  if (spec.companion) payload.companion = record?.[spec.companion];
  return payload;
}
