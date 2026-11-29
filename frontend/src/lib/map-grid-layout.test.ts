import test from "node:test";
import assert from "node:assert/strict";
import { computeMapGridLayout } from "./map-grid-layout.ts";

test("computeMapGridLayout caps radius on narrow mobile viewports to keep >=48px touch cells", () => {
  const layout = computeMapGridLayout({
    maxAllowedRadius: 5,
    preferredRadius: 5,
    containerWidth: 360,
  });
  assert.equal(layout.radius, 3);
  assert.equal(layout.diameter, 7);
  assert.equal(layout.compactBadges, true);
});

test("computeMapGridLayout preserves full radius on desktop widths", () => {
  const layout = computeMapGridLayout({
    maxAllowedRadius: 5,
    preferredRadius: 5,
    containerWidth: 1024,
  });
  assert.equal(layout.radius, 5);
  assert.equal(layout.diameter, 11);
  assert.equal(layout.compactBadges, false);
});

test("computeMapGridLayout never drops below radius 2 (5x5)", () => {
  const layout = computeMapGridLayout({
    maxAllowedRadius: 5,
    preferredRadius: 4,
    containerWidth: 240,
  });
  assert.equal(layout.radius, 2);
  assert.equal(layout.diameter, 5);
});
