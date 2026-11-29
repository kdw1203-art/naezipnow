/* [1215] 날짜 표기 하나 — "26.11.29" · "26.11" */
import test from "node:test";
import assert from "node:assert/strict";
import { shortDate, shortYm } from "../../lib/format/short";

test("shortDate · shortYm — 한 꼴", () => {
  assert.equal(shortDate("2026-11-29T03:00:00Z"), "26.11.29");
  assert.equal(shortDate(null), "");
  assert.equal(shortYm("202611"), "26.11");
  assert.equal(shortYm("2026-11"), "26.11");
  assert.equal(shortYm("2026.03"), "26.03");
  assert.equal(shortYm("202613"), "");
  assert.equal(shortYm(""), "");
});
