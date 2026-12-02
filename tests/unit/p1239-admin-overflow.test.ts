/* [1239] 소유자 "화면 깨짐 현상 개선" — 관리자 화면(폰)이 옆으로 밀려 왼쪽이 잘리고 오른쪽에 흰 띠 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1239] 관리자 틀 — 가로 넘침 clip · 본문 긴 낱말 줄바꿈 · 사이드바 줄어듦", () => {
  const l = readFileSync("app/admin/layout.tsx", "utf8");
  assert.match(l, /className="flex min-h-screen flex-col overflow-x-clip bg-\[#12161f\] md:flex-row"/);
  assert.match(l, /<main className="flex min-w-0 max-w-full flex-1 flex-col gap-4 p-4 \[overflow-wrap:anywhere\] md:p-6">/);
  assert.match(l, /<aside className="flex min-w-0 flex-shrink-0 flex-col/);
  /* [1241] 상태바(안전 영역) 밑에서 시작 — 홈 화면 앱에서 로고 · 메뉴 칩이 상태바 유리에 깔리지 않게 */
  assert.match(l, /pb-5 pt-\[calc\(env\(safe-area-inset-top,0px\)\+20px\)\]/);
});
