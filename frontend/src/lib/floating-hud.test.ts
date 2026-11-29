import test from "node:test";
import assert from "node:assert/strict";
import { getFloatingChatWidthClass, getFloatingHudSlotClass } from "./floating-hud.ts";

test("getFloatingChatWidthClass clamps mobile width to viewport", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    const cls = getFloatingChatWidthClass(size);
    assert.ok(cls.includes("calc(100vw-1rem)"), `Expected viewport clamp for ${size}, got: ${cls}`);
  }
});

test("getFloatingHudSlotClass avoids overlapping refine sheet on mobile", () => {
  const withoutRefine = getFloatingHudSlotClass("chat-toggle", "default", { refinePanelVisible: false });
  const withRefine = getFloatingHudSlotClass("chat-toggle", "default", { refinePanelVisible: true });
  assert.notEqual(withoutRefine, withRefine);
  assert.ok(withRefine.includes("11rem"));
});

test("getFloatingHudSlotClass clamps radar drawer to viewport on mobile", () => {
  const radar = getFloatingHudSlotClass("radar");
  assert.ok(radar.includes("w-[min(24rem,calc(100vw-1rem))]"));
  assert.ok(radar.includes("z-[46]"));
});
