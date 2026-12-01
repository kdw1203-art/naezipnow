/* [1217 · 30초 노트 + 탭 노트] 소유자 2026-11-29 "응 해줘"(A 먼저, 그다음 B).
   깔때기 7일: 열림 102 → 첫 입력 98 → 저장 누름 2. 퀵 화면 = 단지 → 별점 · 한 줄 → 사진(선택) → 항목 탭(선택) → 저장.
   비회원 저장은 이 기기에 보관(초안) → "가입하고 내 노트로 올리기". 한 줄이 비면 탭이 요약이 된다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteSummaryForSave, satisfactionFromStars, starsFromSatisfaction, tapSummary } from "../../lib/notes/tap-summary";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

test("[1217] 별점 ↔ 만족도 — 별 n = n×2 · 같은 별 다시 누르면 지움 · 미입력 0", () => {
  assert.equal(starsFromSatisfaction(null), 0);
  assert.equal(starsFromSatisfaction(0), 0);
  assert.equal(starsFromSatisfaction(7.5), 4);
  assert.equal(starsFromSatisfaction(10), 5);
  assert.equal(starsFromSatisfaction(0.4), 1);
  assert.equal(satisfactionFromStars(4, null), 8);
  assert.equal(satisfactionFromStars(4, 8), null);
  assert.equal(satisfactionFromStars(2, 8), 4);
});

test("[1217] 탭 요약 — 고른 것만 · 화면 순서 · 등급마다 한 번 · 한 줄이 먼저", () => {
  assert.equal(tapSummary({}), "");
  assert.equal(tapSummary({ 주차: "아쉬움", 교통: "좋음", 채광: "좋음" }), "채광 · 교통 좋음 / 주차 아쉬움");
  assert.equal(tapSummary({ 소음: "보통", 이상: "좋음" }), "소음 보통");
  assert.equal(noteSummaryForSave("  남향 좋음 ", { 채광: "좋음" }), "남향 좋음");
  assert.equal(noteSummaryForSave("", { 채광: "좋음" }), "채광 좋음");
  assert.equal(noteSummaryForSave(" ", {}), null);
});

test("[1217] 노트 쓰기 — 저장 요약 · 퀵 화면 별점 · 항목 탭 · 비회원 기기 저장 패널", () => {
  const f = strip(read("app/notes/new/NoteForm.tsx"));
  assert.match(f, /summary: noteSummaryForSave\(memo, checks\),/);
  const s = f.indexOf("{quickMode && !isEdit && !deviceSaved && (");
  const quick = f.slice(s, f.indexOf("{!quickMode && (", s));
  assert.match(quick, /onClick=\{\(\) => setSatisfaction\(satisfactionFromStars\(n, satisfaction\)\)\}/);
  /* [1218 · 7] 앞 5개 + "+4 더 보기" — 같은 9개(CHECK_KEYS)를 quickCheckKeys 가 고른다 */
  assert.match(quick, /quickCheckKeys\(checks, checksMore\)\.map\(\(item\)/);
  /* [1230] owner-approved: "로그인 없이 저장"은 비회원에게만 — 로그인한 사람에게는 "나머지는 나중에"만 */
  assert.match(quick, /\{isGuest \? "로그인 없이 저장 · " : ""\}나머지는 나중에/);
  assert.doesNotMatch(quick, /renderUnitPick\(\)/, "타입 카드는 자세히 적기로");
  /* [1218 · 13] 패널은 지연 조각(QuickDeviceSaved) — 같은 문구 · 같은 손잡이를 props 로 */
  /* [1222 · 27] 패널 조건 quickMode && !isEdit && deviceSaved → !isEdit && deviceSaved — 3단계 화면도 비회원 저장 = 이 기기 먼저(로그인 벽 걷음) */
  const p = f.slice(f.indexOf("{!isEdit && deviceSaved && ("), s);
  const panel = strip(read("app/notes/new/QuickDeviceSaved.tsx"));
  assert.match(panel, /이 기기에 저장됨/);
  /* [1222 · 27] 단추가 제 문구(SIGNUP_COPY · "올리기")를 넘긴다 — 같은 손잡이 */
  assert.match(panel, /<ActionButton state="idle" onClick=\{\(\) => p\.onSignup\(SIGNUP_COPY\)\}/, "채움 있는 단추");
  assert.match(p, /onSignup=\{openSaveSignup\}/);
  assert.match(f, /\{needLogin && !deviceSaved && \(/, "로그인 안내 띠는 패널과 겹치지 않게");
  assert.match(p, /onContinue=\{\(\) => setDeviceSaved\(false\)\}/);
  const i = f.indexOf("if (res.status === 401) {");
  const seg = f.slice(i, i + 700);
  /* [1222 · 27] quickMode 한정 → 새 노트 전부(!isEdit). 가입 창(openSaveSignup)은 수정 화면의 401(세션 만료)에만 바로 선다 */
  assert.match(seg, /if \(!isEdit\) \{\s*setDeviceSaved\(true\);\s*noteFunnel\("note_save_device"\);/);
  assert.match(seg, /\} else openSaveSignup\(\);/);
  assert.match(read("app/admin/traffic/page.tsx"), /note_save_device: "/);
});

test("[1217 · C] AI 초안 — 30초 노트 화면에서 단지를 고르면 바로(도우미 탭 겹 없이) · 가입 안내 하나", () => {
  const f = strip(read("app/notes/new/NoteForm.tsx"));
  const s = f.indexOf("{quickMode && !isEdit && !deviceSaved && (");
  const quick = f.slice(s, f.indexOf("{!quickMode && (", s));
  assert.match(quick, /\{loc\.region\.trim\(\) \? \(\s*<AiDraftPanel[\s\S]*?onLoginNeeded=\{openAiSignup\}[\s\S]*?onApply=\{applyAiDraft\}/);
  /* [1218 · 7] 항목 탭 = quickCheckKeys(…).map */
  assert.ok(quick.indexOf("renderPhotoStrip()") < quick.indexOf("<AiDraftPanel") && quick.indexOf("<AiDraftPanel") < quick.indexOf("quickCheckKeys(checks, checksMore).map"));
  assert.equal((f.match(/action: "note_ai_draft"/g) ?? []).length, 1, "가입 안내 인자는 한 곳(openAiSignup)");
});

test("[1217] 원룸 · 오피스텔 전월세(/rent) — 자료 0행이라 관련 링크에서 뺀다(주소는 유지)", () => {
  for (const p of ["lib/calculator/explainers.ts", "lib/seo/glossary-related.ts", "lib/guides/related-links.ts", "lib/guides/catalog.ts"])
    assert.doesNotMatch(read(p), /href: "\/rent"/, p);
});

test("[1217] 노트 목록 썸네일 행 · 노트 상세 머리 단추 줄이기 · 이 단지 노트 쓰기", () => {
  const feed = strip(read("app/notes/notes-feed-client.tsx"));
  const card = feed.slice(feed.indexOf("function PostCard("), feed.indexOf("function RoundGroupCard("));
  /* [1218 · 15] 썸네일은 카드 링크 안의 그림(href 없음) */
  assert.match(card, /<PostMedia n=\{n\} priority=\{priority\} \/>/);
  assert.match(feed, /aspect-square w-24 shrink-0/);
  const page = strip(read("app/notes/[id]/(index)/page.tsx"));
  const top = page.slice(page.indexOf("<NoteDetailActions"), page.indexOf("lg:grid-cols-[minmax(0,1fr)_340px]"));
  assert.doesNotMatch(top, /label: "지도에서 비교"/, "위 단추 줄에서 뺐다([1218 · 25] 아래 다음 행동에서도 뺐다)");
  assert.match(page, /label: "이 단지 노트 쓰기", href: `\/notes\/new\?\$\{new URLSearchParams\(/);
  /* [1218 · 25] 다음 행동 2칸 — 보는 사람은 이 단지 노트 쓰기(apt 있을 때) */
  assert.match(page, /: aptForTools\s*\?/);
  const actions = strip(read("app/notes/[id]/note-actions.tsx"));
  assert.doesNotMatch(actions, /카드 보기/);
});

test("[1217] 노트 목록에도 '작성 중인 노트 이어서 쓰기' 카드(홈과 같은 지연 조각) — 이 기기에 저장한 노트로 돌아가는 길", () => {
  const p = strip(read("app/notes/(index)/page.tsx"));
  assert.match(p, /import \{ ResumeDraftPopupLazy as ResumeDraftPopup \} from "@\/app\/components\/home\/ResumeDraftPopupLazy";/);
  assert.equal((p.match(/<ResumeDraftPopup \/>/g) ?? []).length, 1);
});
