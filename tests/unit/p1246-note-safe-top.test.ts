/* [1246] 소유자 "기록에서 윗부분이 가려져서 손으로 내려야지만 보여" — 노트 쓰기 상단 바가 상태바(안전 영역) 밑에서 시작 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1246] 노트 쓰기 상단 바 · 로딩 뼈대 — 붙는 자리 · 위 여백에 안전 영역", () => {
  for (const p of ["app/notes/new/NoteForm.tsx", "app/notes/new/loading.tsx"]) {
    const s = readFileSync(p, "utf8");
    assert.match(s, /glass sticky top-\[calc\(env\(safe-area-inset-top,0px\)\+0\.875rem\)\] z-40 mt-\[calc\(env\(safe-area-inset-top,0px\)\+0\.875rem\)\]/, p);
    assert.doesNotMatch(s, /glass sticky top-3\.5 z-40 mt-3\.5/, p);
  }
});
