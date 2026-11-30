/* [1219 · AI 분석에도] 소유자 2026-11-30 캡처(노트 상세 판단 카드) "AI 분석에도 들어갈 수 있게" —
   임장노트 분석(/notes/analysis?noteId=) 맨 위에 같은 카드(출처 배지 · 기록 점수 · 축 레이더) + 노트 상세 카드에 "AI 분석에서 보기 ›" */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteScoreView } from "../../lib/notes/score-view";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("[1219] 점수 재료 — 노트 상세와 같은 규칙(입력 축만 평균 × 20 · 미입력 null)", () => {
  const v = noteScoreView({ location: 4, school: 4, transport: 3, facility: 4, future: 3 });
  assert.equal(v.total, 72);
  assert.equal(v.scoredAxes, 5);
  assert.deepEqual(v.radar.map((r) => r.score), [80, 80, 60, 80, 60]);
  assert.deepEqual(v.strongest, { label: "입지", score: 4 });
  const partial = noteScoreView({ location: 5, school: 0, transport: 0, facility: 0, future: 0 });
  assert.equal(partial.total, 100);
  assert.deepEqual(partial.radar.map((r) => r.score), [100, null, null, null, null]);
  assert.equal(noteScoreView({}).total, null);
  assert.equal(noteScoreView(null).total, null);
});

test("[1219] 임장노트 분석 맨 위 카드 · 노트 상세 링크", () => {
  const page = read("app/notes/analysis/page.tsx");
  assert.ok(page.indexOf("<NoteScoreCard />") > 0 && page.indexOf("<NoteScoreCard />") < page.indexOf("<HubNoteAnalysis />"));
  const card = read("app/notes/analysis/NoteScoreCard.tsx");
  assert.match(card, /fetch\(`\/api\/inspection\/notes\/\$\{encodeURIComponent\(id\)\}`/);
  assert.match(card, /<ScoreRadar items=\{view\.radar\} \/>/);
  assert.match(card, /\{data\.isLlm \? "AI" : "규칙"\}/);
  assert.match(card, /if \(view\.total == null\) return;/, "점수 없으면 카드 없음");
  const verdict = read("app/notes/[id]/NoteVerdictCard.tsx");
  assert.match(verdict, /AI 분석에서 보기 ›/);
  assert.match(read("app/notes/[id]/(index)/page.tsx"), /analysisHref=\{`\/notes\/analysis\?noteId=\$\{encodeURIComponent\(id\)\}`\}/);
});
