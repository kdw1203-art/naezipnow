/* [1218 · 6~14] 노트 쓰기(30초 노트) 간결화 — 소유자 승인 50항목 중 6~14.
   순수 함수(lib/notes/tap-summary · device-notes)는 값으로, NoteForm(use client)은 소스 단정으로. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MEMO_PLACEHOLDER_DEFAULT,
  QUICK_CHECK_FIRST,
  QUICK_CHECK_MORE,
  memoPlaceholderForStars,
  quickCheckKeys,
} from "../../lib/notes/tap-summary";
import { CHECK_ITEMS } from "../../lib/notes/note-scores";
import { lastNoteLine } from "../../lib/notes/device-notes";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");
const form = strip(read("app/notes/new/NoteForm.tsx"));
const qs = form.indexOf("{quickMode && !isEdit && !deviceSaved && (");
const quick = form.slice(qs, form.indexOf("{!quickMode && (", qs));
/* [1222 · 27] 패널 조건에서 quickMode 를 뺐다(3단계 화면도 비회원 저장 = 이 기기 먼저) */
const panel = form.slice(form.indexOf("{!isEdit && deviceSaved && ("), qs);
const DAY = 24 * 60 * 60 * 1000;
const dnSrc0 = read("lib/notes/device-notes.ts");

test("[1218 · 7] 항목 탭 — 앞 5개(채광 · 소음 · 주차 · 교통 · 학군) · 나머지 4개는 펼치거나 값이 있으면", () => {
  assert.deepEqual([...QUICK_CHECK_FIRST], ["채광", "소음", "주차", "교통", "학군"]);
  assert.deepEqual([...QUICK_CHECK_MORE], ["경사", "보안", "관리", "호재"]);
  assert.equal(QUICK_CHECK_FIRST.length + QUICK_CHECK_MORE.length, CHECK_ITEMS.length);
  assert.deepEqual(quickCheckKeys({}, false), ["채광", "소음", "주차", "교통", "학군"]);
  assert.equal(quickCheckKeys({}, true).length, 9);
  assert.equal(quickCheckKeys({ 채광: "좋음" }, false).length, 5, "보이는 항목의 값은 펼치지 않는다");
  assert.deepEqual(quickCheckKeys({ 호재: "보통" }, false), ["채광", "소음", "주차", "교통", "학군", "경사", "보안", "관리", "호재"]);
  assert.equal(quickCheckKeys({ 보안: "엉뚱" }, false).length, 5, "등급이 아닌 값은 없는 것");
  assert.match(quick, /quickCheckKeys\(checks, checksMore\)\.map\(\(item\)/);
  assert.match(quick, /onClick=\{\(\) => setChecksMore\(true\)\}/);
  assert.match(quick, /\+\{QUICK_CHECK_MORE\.length\} 더 보기/);
  /* 좋음 · 보통 · 아쉬움 칸은 3단계 현장 체크와 한 함수(renderLevels) — 같은 해제 규칙 */
  /* [1255] 3단계 현장 체크 카드는 NoteStepParts 로 옮겼다(renderLevels 는 NoteForm 이 넘긴다) — 두 파일을 합쳐 두 곳 */
  const stepParts = strip(read("app/notes/new/NoteStepParts.tsx"));
  assert.equal((form.match(/renderLevels\(item, "/g) ?? []).length + (stepParts.match(/renderLevels\(item, "/g) ?? []).length, 2);
  assert.match(form, /renderLevels=\{renderLevels\}/);
  assert.match(form, /if \(prev\[item\] === lv\) \{\s*const next = \{ \.\.\.prev \};\s*delete next\[item\];/);
});

test("[1218 · 8] 한 줄 예시 — 별 0 기본 · 1~2 아쉬운 점 · 3 무난 · 4~5 좋았던 점", () => {
  assert.equal(memoPlaceholderForStars(0), MEMO_PLACEHOLDER_DEFAULT);
  assert.equal(MEMO_PLACEHOLDER_DEFAULT, "예: 남향이라 오후 채광 좋음. 뒤 도로 소음 약간");
  assert.equal(memoPlaceholderForStars(1), "예: 아쉬운 점 한 줄 (소음 · 주차 등)");
  assert.equal(memoPlaceholderForStars(2), "예: 아쉬운 점 한 줄 (소음 · 주차 등)");
  assert.equal(memoPlaceholderForStars(3), "예: 무난한 점 · 걸리는 점 한 줄");
  assert.equal(memoPlaceholderForStars(4), "예: 좋았던 점 한 줄 (채광 · 동선 등)");
  assert.equal(memoPlaceholderForStars(5), "예: 좋았던 점 한 줄 (채광 · 동선 등)");
  assert.equal(memoPlaceholderForStars(Number.NaN), MEMO_PLACEHOLDER_DEFAULT);
  assert.match(quick, /placeholder=\{memoPlaceholderForStars\(starsFromSatisfaction\(satisfaction\)\)\}/);
});

test("[1218 · 14] 지난번 한 줄 — 같은 단지(complexId → 단지명) 가장 최근 · 비회원은 이 기기 목록 · 없으면 null", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const mine = [
    { aptName: "공작아파트", complexHref: "/complex/A1", score: 80, createdAt: new Date(now - 3 * DAY).toISOString() },
    { aptName: "공작 아파트", complexHref: "/complex/A1", score: 40, createdAt: new Date(now - 10 * DAY).toISOString() },
    { aptName: "다른단지", complexHref: "/complex/B2", score: 100, createdAt: new Date(now - 1000).toISOString() },
  ];
  assert.equal(lastNoteLine({ complexId: "A1", aptName: "" }, mine, [], now), "지난번 ★4 · 3일 전");
  assert.equal(lastNoteLine({ complexId: null, aptName: "공작 아파트" }, mine, [], now), "지난번 ★4 · 3일 전", "공백 무시");
  assert.equal(lastNoteLine({ complexId: "B2" }, mine, [], now), "지난번 ★5 · 오늘");
  assert.equal(lastNoteLine({ complexId: "Z9", aptName: "없는단지" }, mine, [], now), null);
  assert.equal(lastNoteLine({ complexId: null, aptName: "" }, mine, [], now), null);
  assert.equal(
    lastNoteLine({ complexId: "X", aptName: "공작아파트" }, [], [{ aptName: "공작아파트", stars: 0, savedAt: new Date(now - DAY).toISOString() }], now),
    "지난번 노트 · 어제",
    "별이 없으면 별 없이",
  );
  assert.equal(
    lastNoteLine({ complexId: "k%2F1" }, [{ complexHref: "/complex/k%2F1", score: 60, createdAt: new Date(now).toISOString() }], [], now),
    "지난번 ★3 · 오늘",
  );
  /* 화면 — 로그인 = /mine 한 번(약속 ref) · 비회원 = 이 기기 목록 · 위치 바로 아래 한 줄(지연 조각 QuickLastNote) */
  const dnSrc = read("lib/notes/device-notes.ts");
  assert.ok(dnSrc.includes('fetch("/api/inspection/notes/mine", { cache: "no-store" })'), "조회는 지연 모듈에서");
  const ln = strip(read("app/notes/new/QuickLastNote.tsx"));
  assert.match(ln, /const mine = guest \? Promise\.resolve\(\[\]\) : \(mineRef\.current \?\?= fetchMineNotes\(\)\);/, "한 번만(약속 ref)");
  assert.match(ln, /const device = guest \? listDeviceNotes\(\)\.filter\(\(n\) => n\.id !== excludeId\) : \[\];/);
  assert.match(form, /const QuickLastNote = nextDynamic\(/);
  assert.match(quick, /\{isGuest !== null && \(loc\.complexId \|\| loc\.aptName\.trim\(\)\) \? \(\s*<QuickLastNote/, "단지를 고른 뒤 · 로그인 판정 뒤");
  assert.match(quick, /mineRef=\{mineNotesRef\}/);
  const at = quick.indexOf("<QuickLastNote");
  assert.ok(at > quick.indexOf("<NoteLocationSearch") && at < quick.indexOf('aria-label="별점"'));
});

test("[1218 · 6] 퀵모드 사진 버튼 하나(일반 선택 창) · 3단계는 담기 + 촬영 그대로", () => {
  assert.match(form, /\{quickMode \? pickBtn : \[pickBtn, captureBtn\]\}/);
  assert.match(form, /\$\{quickMode \? "사진" : "사진 담기"\}/);
  assert.match(form, /onClick=\{\(\) => openPicker\(null\)\}/);
});

test("[1218 · 10 · 11] 공개 한 줄은 저장 버튼 바로 위 · 퀵모드 고지는 작은 링크 하나(3단계 전문 그대로)", () => {
  const sw = quick.indexOf('role="switch"');
  const save = quick.indexOf('busyLabel="저장 중"');
  assert.ok(sw > 0 && sw < save);
  assert.ok(!quick.slice(sw, save).includes("<div className=\"rounded-lg border"), "사이에 오류 띠가 끼지 않는다(오류는 위)");
  assert.match(quick, /\{isPublic \? "공개" : "비공개 · 나만 보기"\}/);
  assert.doesNotMatch(quick, /설정에서 정한 기본값/, "한 줄 — 설정 기본값 문구는 3단계(NoteFinishStep)에만");
  assert.doesNotMatch(quick, /<FieldCaptureConsentNotice \/>/);
  assert.match(quick, /<Link href="\/legal\/privacy"[^>]*>\s*개인정보 처리 ›\s*<\/Link>/);
  assert.match(form, /\{!showRail && <FieldCaptureConsentNotice \/>\}/, "3단계 전문 그대로");
});

test("[1218 · 12] 상단 바 한 줄 — 자동 저장됨 · 저장 중… · 실패 · 누르면 writeDraft", () => {
  assert.match(form, /const topSaveStatus = draftPending\s*\? "저장 중…"\s*: autosaveFailed\s*\? "임시저장 실패"\s*: lastAutosaveAt\s*\? "자동 저장됨"/);
  assert.match(form, /onClick=\{writeDraft\}[\s\S]{0,300}<span role="status">\{topSaveStatus\}<\/span>/);
  const end = form.indexOf("<span role=\"status\">{topSaveStatus}</span>");
  const bar = form.slice(end - 600, end + 200);
  assert.ok(bar.length > 0 && !bar.includes("{autosaveShort}") && !bar.includes("{draftButtonLabel}"), "두 번째 줄 없음");
});

test("[1218 · 13] 비회원 저장 = 이 기기 목록에 한 편 + 초안 키 비움 · ?device= 는 초안 읽기 전에 옮김 · 정식 저장 뒤 목록에서 뺌", () => {
  const i = form.indexOf("if (res.status === 401) {");
  const seg = form.slice(i, i + 900);
  assert.match(seg, /noteFunnel\("note_save_device"\);\s*saveToDevice\(aptName, region\);/);
  const fn = form.slice(form.indexOf("const saveToDevice = "), form.indexOf("const saveToDevice = ") + 900);
  assert.match(fn, /stars: starsFromSatisfaction\(satisfaction\),\s*summary: noteSummaryForSave\(memo, checks\) \?\? "",\s*draft: buildDraft\(\),/);
  assert.match(fn, /const dn = addDeviceNote\(input\);\s*if \(dn\) \{\s*deviceNoteIdRef\.current = dn\.id;\s*clearDraft\(\);/);
  assert.match(fn, /setDeviceCount\(listDeviceNotes\(\)\.length\);/);
  assert.match(panel, /<QuickDeviceSaved[\s\S]*count=\{deviceCount\}/);
  assert.match(form, /const QuickDeviceSaved = nextDynamic\(/);
  assert.match(strip(read("app/notes/new/QuickDeviceSaved.tsx")), /이 기기에 저장됨\{p\.count > 0 \? ` · \$\{p\.count\}편` : ""\}/);
  /* 지연 로드(첫 로드 예산) — 정적 import 없음 */
  assert.ok(form.includes('const loadDeviceNotes = () => import("@/lib/notes/device-notes");'));
  assert.doesNotMatch(form, /^import \{[^}]*\} from "@\/lib\/notes\/device-notes";/m, "값 import 는 지연만(type import 만 허용)");
  const mv = form.indexOf("m.takeDeviceNote(deviceId, draftKey)");
  assert.match(dnSrc0, /export function takeDeviceNote\(id: string, draftKey = "nz_note_draft"\): boolean \{\s*const moved = moveDeviceNoteToDraft\(id, draftKey\);[\s\S]*u\.searchParams\.delete\("device"\);/);
  const rd = form.indexOf("readDraft(moved);");
  assert.ok(mv > 0 && mv < rd, "옮긴 뒤 읽는다");
  assert.match(form, /else if \(fromDevice\) resumeSaveRef\.current = "note_continue";/);
  assert.match(form, /if \(doneDeviceId\) await loadDeviceNotes\(\)\.then\(\(m\) => m\.removeDeviceNote\(doneDeviceId\)\)/);
  assert.ok(form.indexOf("m.removeDeviceNote(doneDeviceId)") > form.indexOf("if (!res.ok || !noteId) {"), "정식 저장 뒤에만");
  assert.match(form, /callbackUrl: withResume\(\s*typeof window !== "undefined" \? hereWithDevice\(deviceNoteIdRef\.current\) : "\/notes\/new",\s*"note_save",/);
  assert.match(form, /if \(id\) u\.searchParams\.set\("device", id\);/);
});

test("[1218 · 9] 저장 완료 카드 — 같은 단지 다시 쓰기(작성 프리필 키 apt · region · complexId) · 다른 단지 쓰기", () => {
  const card = strip(read("app/notes/new/NoteSavedCard.tsx"));
  assert.match(card, /sp\.set\("apt", c\.name\);\s*if \(c\.region\) sp\.set\("region", c\.region\);\s*sp\.set\("complexId", c\.id\);/);
  assert.match(card, /return `\$\{NEW_NOTE_HREF\}\?\$\{sp\.toString\(\)\}`;/);
  assert.match(card, /<Link href=\{NEW_NOTE_HREF\} className=\{p\.complex \? link : filled\}>/, "단지를 모르면 다른 단지 쓰기가 채움");
});
