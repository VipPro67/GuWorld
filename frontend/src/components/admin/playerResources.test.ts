import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAYER_RESOURCES,
  buildPlayerResourceUrl,
  readPlayerResourcePayload,
} from "./playerResources.ts";

test("paginated resources always carry page and limit", () => {
  const url = buildPlayerResourceUrl("http://api", "p1", PLAYER_RESOURCES.items, {
    page: 3,
    limit: 25,
  });
  assert.equal(url, "http://api/api/admin/players/p1/items?page=3&limit=25");
});

test("paginated resources append a trimmed search term", () => {
  const url = buildPlayerResourceUrl("http://api", "p1", PLAYER_RESOURCES.gus, {
    page: 1,
    limit: 20,
    search: "  hỏa ",
  });
  assert.equal(url, "http://api/api/admin/players/p1/gus?page=1&limit=20&search=h%E1%BB%8Fa");
});

test("blank search and default pagination are normalised", () => {
  const url = buildPlayerResourceUrl("http://api/", "p1", PLAYER_RESOURCES.pets, {
    search: "   ",
  });
  assert.equal(url, "http://api/api/admin/players/p1/pets?page=1&limit=20");
});

test("unpaginated resources ignore page and search", () => {
  const url = buildPlayerResourceUrl("http://api", "p1", PLAYER_RESOURCES.quests, {
    page: 9,
    limit: 5,
    search: "ignored",
  });
  assert.equal(url, "http://api/api/admin/players/p1/quests");
});

test("player ids and segments are encoded", () => {
  const url = buildPlayerResourceUrl("http://api", "a/b", PLAYER_RESOURCES.instances);
  assert.equal(url, "http://api/api/admin/players/a%2Fb/instance-sessions");
});

test("data payloads expose rows and total", () => {
  const payload = readPlayerResourcePayload(PLAYER_RESOURCES.items, {
    data: [{ id: 1 }],
    total: 41,
  });
  assert.deepEqual(payload.items, [{ id: 1 }]);
  assert.equal(payload.total, 41);
});

test("missing or invalid bodies fall back to an empty list", () => {
  assert.deepEqual(readPlayerResourcePayload(PLAYER_RESOURCES.gus, null).items, []);
  assert.deepEqual(readPlayerResourcePayload(PLAYER_RESOURCES.gus, "nope").items, []);
});

test("non numeric totals are clamped to zero", () => {
  const payload = readPlayerResourcePayload(PLAYER_RESOURCES.pets, {
    data: [],
    total: "many",
  });
  assert.equal(payload.total, 0);
});

test("wrapped list shapes read houses and moves", () => {
  assert.deepEqual(
    readPlayerResourcePayload(PLAYER_RESOURCES.gu_houses, { houses: [{ id: "h" }] }).items,
    [{ id: "h" }]
  );
  assert.deepEqual(
    readPlayerResourcePayload(PLAYER_RESOURCES.killer_moves, { moves: [{ id: "m" }] }).items,
    [{ id: "m" }]
  );
});

test("wrapped list shapes also accept a bare array", () => {
  assert.deepEqual(
    readPlayerResourcePayload(PLAYER_RESOURCES.gu_houses, [{ id: "h" }]).items,
    [{ id: "h" }]
  );
});

test("achievements expose the grantable companion list", () => {
  const payload = readPlayerResourcePayload(PLAYER_RESOURCES.achievements, {
    data: [],
    available: [{ id: "first" }],
  });
  assert.deepEqual(payload.items, []);
  assert.deepEqual(payload.companion, [{ id: "first" }]);
});

test("only specs that declare a companion expose one", () => {
  assert.equal(readPlayerResourcePayload(PLAYER_RESOURCES.quests, { data: [], available: [] }).companion, undefined);
});
