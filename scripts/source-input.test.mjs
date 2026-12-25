import { test } from "node:test";
import assert from "node:assert/strict";
import { basisForKind, endOfIstDay, isUuid, observedInstant } from "../server/source-input.ts";

test("source input accepts only registered first-party kinds and valid IDs", () => {
  assert.equal(basisForKind("agency_inbound"), "direct_request");
  assert.equal(basisForKind("agency_export"), "authorized_other");
  assert.equal(basisForKind("public_web"), null);
  assert.equal(basisForKind("__proto__"), null);
  assert.equal(isUuid("20000000-0000-4000-8000-000000000011"), true);
  assert.equal(isUuid("../another-workspace"), false);
});

test("permission expires at the end of its calendar day in India", () => {
  const now = new Date("2026-12-24T18:30:00.000Z");
  assert.equal(endOfIstDay("2026-12-25", now), "2026-12-25T18:29:59.999Z");
  assert.equal(endOfIstDay("2026-12-24", now), null);
  assert.equal(endOfIstDay("2026-02-30", now), null);
  assert.equal(endOfIstDay("2026-12-25T00:00:00Z", now), null);
});

test("signal observation preserves the recorded UTC minute and rejects future or invalid times", () => {
  const now = new Date("2026-12-25T02:00:30Z");
  assert.equal(observedInstant("2026-12-24T23:49", now), "2026-12-24T23:49:00.000Z");
  for (const invalid of ["", "2026-02-30T10:45", "2026-12-25T02:01", "2026-12-25T02:00Z", "2026-12-24T24:00"]) {
    assert.equal(observedInstant(invalid, now), null);
  }
});
