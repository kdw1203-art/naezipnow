/* [1240] 노트 쓰기 깔때기 — 저장 없이 떠난 지점(note_form_leave) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1240] 손댄 뒤 저장 없이 떠나면 한 번 — 닿은 단계 · 채운 칸 · 머문 초", () => {
  const f = readFileSync("app/notes/new/NoteForm.tsx", "utf8");
  assert.match(f, /\| "note_form_leave", meta\?/);
  assert.match(f, /window\.addEventListener\("pagehide", leave\)/);
  assert.match(f, /fired\.has\("note_save_done"\) \|\| fired\.has\("note_save_device"\)\) return;/);
  assert.match(f, /noteFunnel\("note_form_leave", \{/);
  for (const k of ["reached,", "apt:", "photos:", "memo: memoBand", "checks:", "sec:"]) assert.ok(f.includes(k), k);
  const t = readFileSync("app/admin/traffic/page.tsx", "utf8");
  assert.match(t, /note_form_leave: "노트 쓰기 ✕ · 저장 없이 떠남"/);
});
