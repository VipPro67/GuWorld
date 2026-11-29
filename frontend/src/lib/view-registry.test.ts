import test from "node:test";
import assert from "node:assert/strict";
import { getFeatureViewMeta } from "./view-registry.ts";

test("getFeatureViewMeta marks practice-room as fullBleed", () => {
  const meta = getFeatureViewMeta("practice-room");
  assert.equal(meta.title, "Phòng tập");
  assert.equal(meta.fullBleed, true);
  assert.equal(meta.wide, false);
});

test("getFeatureViewMeta marks wide gameplay views and provides fallback title", () => {
  const explore = getFeatureViewMeta("explore");
  assert.equal(explore.wide, true);
  assert.equal(explore.fullBleed, false);

  const unknown = getFeatureViewMeta("nonexistent-view");
  assert.equal(unknown.title, "Chức năng");
  assert.equal(unknown.wide, false);
});
