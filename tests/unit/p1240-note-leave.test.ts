/* [1240] 노트 쓰기 깔때기 — 저장 없이 떠난 지점(note_form_leave) · 첫 로드 예산 밖(따로 불러옴) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1240] 손댄 뒤 저장 없이 떠나면 한 번 — 닿은 단계 · 채운 칸 · 머문 초", () => {
  const b = readFileSync("app/notes/new/NoteLeaveBeacon.tsx", "utf8");
  assert.match(b, /window\.addEventListener\("pagehide", leave\)/);
  assert.match(b, /f\.has\("note_save_done"\) \|\| f\.has\("note_save_device"\)\) return;/);
  for (const k of ["reached,", "apt:", "photos:", "memo,", "checks:", "sec:"]) assert.ok(b.includes(k), k);
  const f = readFileSync("app/notes/new/NoteForm.tsx", "utf8");
  assert.match(f, /\| "note_form_leave", meta\?/);
  assert.match(f, /const NoteLeaveBeacon = nextDynamic\(\(\) => import\("\.\/NoteLeaveBeacon"\)/);
  assert.match(f, /\{interacted && !isEdit \? \(\s*<NoteLeaveBeacon fired=\{funnelFired\}/);
  assert.match(f, /track=\{noteFunnel\}/);
  assert.match(b, /track\("note_form_leave", \{/);
  const t = readFileSync("app/admin/traffic/page.tsx", "utf8");
  assert.match(t, /note_form_leave: "노트 쓰기 ✕ · 저장 없이 떠남"/);
});
