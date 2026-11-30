/* [1219 · 22] "도움됐어요" — 표(note_helpful) · 라우트(GET 수 · POST 켜기/끄기, 공개 · 남의 노트만) · 노트 상세 단추(따로 받는 청크) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("[1219 · 22] 마이그레이션 · 저장소 · 라우트", () => {
  const sql = read("supabase/migrations/20261130010000_note_helpful.sql");
  assert.match(sql, /constraint note_helpful_note_voter_key unique \(note_id, voter_email\)/);
  assert.match(sql, /enable row level security/);
  const lib = read("lib/inspection/note-helpful.ts");
  assert.match(lib, /from\("note_helpful"\)/);
  assert.doesNotMatch(lib, /select\("note_id,voter_email"\)/, "누가 눌렀는지는 밖으로 안 나간다");
  const route = read("app/api/inspection/notes/[id]/helpful/route.ts");
  assert.match(route, /if \(!note \|\| !note\.isPublic\) return NextResponse\.json\(\{ error: "없음" \}, \{ status: 404 \}\);/);
  assert.match(route, /code: "own_note"/);
  assert.match(route, /rateLimit\(`note-helpful:\$\{email\}`/);
});

test("[1219 · 22] 노트 상세 — 공개 노트에만 단추(청크 따로)", () => {
  assert.ok(existsSync(new URL("../../app/notes/[id]/NoteHelpfulButton.tsx", import.meta.url)));
  assert.match(read("app/notes/[id]/NoteLazyParts.tsx"), /const LazyHelpful = nextDynamic\(\(\) => import\("\.\/NoteHelpfulButton"\)/);
  assert.match(read("app/notes/[id]/(index)/page.tsx"), /\{realNote\.isPublic && \(\s*<NoteHelpfulLazy noteId=\{realNote\.id\}/);
});
