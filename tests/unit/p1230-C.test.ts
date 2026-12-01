/* [1230 · C] 임장노트 · 마이 · 로그인/가입 — 단순화 · 쓰기 마찰 · 테마(파랑은 링크에만) · 손끝 40px */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

test("[1230 · C1] 피드 — 홍보 칸이 비면 격자 칸을 차지하지 않는다", () => {
  const s = strip(read("app/notes/notes-feed-client.tsx"));
  assert.match(s, /i === PROMO_AFTER_INDEX \? <div className="md:col-span-2 empty:hidden">\{promo\}<\/div>/);
});

test("[1230 · C2] 회차 비교 — 부제 쉬운 말 · 빈 상태 한 줄 · 단추 40px", () => {
  const s = strip(read("app/notes/compare/page.tsx"));
  assert.doesNotMatch(s, /점수 축/);
  assert.match(s, /sub="같은 단지 회차별 점수 비교"/);
  assert.match(s, /"내 임장노트만 비교 가능"/);
  assert.doesNotMatch(s, /회차 비교가 열린다/);
  assert.doesNotMatch(s, /className="btn-(primary|secondary) rounded-xl px-4 py-2\.5/);
});

test("[1230 · C3·C4·C5] 노트 상세 — 자료 조사 두 번 · 단지 홈 링크 중복 · 추천 기능 머리 걷음", () => {
  const s = strip(read("app/notes/[id]/(index)/page.tsx"));
  assert.match(s, /if \(n\.weather && !\(isLabAuthor\(n\.authorLabel\) && n\.weather\.includes\("자료 조사"\)\)\) meta\.push\(n\.weather\);/);
  assert.doesNotMatch(s, /\{v\.complexLabel\} 단지 홈/);
  assert.match(s, /label: "단지 보기", href: complexHref/, "단지로 가는 길은 글 끝 단추 하나");
  assert.doesNotMatch(strip(read("app/components/NextActions.tsx")), /추천 기능/);
});

test("[1230 · C6] 판정 카드 — 기록 점수 한 줄 · 미확인 칩 중립(레이더는 그대로)", () => {
  const s = read("app/notes/[id]/NoteVerdictCard.tsx");
  assert.match(s, /className="shrink-0 whitespace-nowrap t-caption font-bold text-text-3">기록 점수/);
  /* [1232] owner-approved: 미확인 칩 자체를 걷었다(같은 카드 "체크 0/6" 칸과 같은 사실) — 파랑 칩도 물론 없다 */
  assert.doesNotMatch(s, /">미확인/);
  assert.doesNotMatch(s, /bg-primary-soft px-2 py-1 t-caption font-bold text-primary">미확인/);
});

test("[1230 · C7·C8] 베스트 — 선정 기준 접힘 · 빈 상태 채움 단추 · 링크 40px", () => {
  const s = strip(read("app/notes/best/page.tsx"));
  assert.match(s, /<details className="rise-in-2 card group/);
  assert.match(s, /SCORE_AXES\.map\(\(a\) => `\$\{a\.label\} \$\{a\.max\}`\)\.join\(" · "\)/);
  assert.doesNotMatch(s, /<span className="text-primary">\{a\.max\}점<\/span>/);
  assert.match(s, /href="\/notes\/new" className="btn-primary btn-md mt-3 inline-flex min-h-10/);
  assert.match(s, /href="\/notes" className="inline-flex min-h-10 items-center font-bold text-primary no-underline"/);
});

test("[1230 · C9] 로그인 — 아래 혜택 줄(위 사실 칸과 중복) 걷음 · 체크 잉크 · 램프 글자", () => {
  const s = strip(read("app/login/LoginClient.tsx"));
  assert.doesNotMatch(s, /ACCOUNT_BENEFITS/);
  assert.doesNotMatch(s, /text-xs/);
  assert.match(s, /accent-ink/);
});

test("[1230 · C10] 가입 — 단계 막대 잉크 · 원시 색값 없음 · 걸음 표기 중복 없음 · 로그인 링크 40px", () => {
  const s = strip(read("app/signup/SignupClient.tsx"));
  assert.doesNotMatch(s, /#1b4b91/);
  assert.doesNotMatch(s, /text-xs/);
  assert.doesNotMatch(s, /1 \/ 2 · 계정/);
  assert.match(s, /tap-line inline-flex min-h-10 items-center font-bold text-primary">\s*로그인/);
  assert.match(strip(read("app/components/auth/SignupSteps.tsx")), /i <= current \? "bg-ink" : "bg-divider"/);
});

test("[1230 · C11] 노트 쓰기 — 자동 저장 · 지도 접기 단추는 회색(파랑은 링크)", () => {
  const f = strip(read("app/notes/new/NoteForm.tsx"));
  assert.match(f, /autosaveFailed \? "text-danger" : "text-text-2"/);
  assert.match(strip(read("app/notes/new/NoteMapPick.tsx")), /className="min-h-10 shrink-0 t-sub font-bold text-text-2"/);
});

test("[1230 · C12] 손끝 40px — 폰 간격 눈금(3px)에서 min-h-11 은 33px 라 고정 눈금 min-h-10 으로", () => {
  for (const p of [
    "app/login/LoginClient.tsx",
    "app/my/DeviceNotesCard.tsx",
    "app/notes/mine-visit-months.tsx",
    "app/notes/new/QuickLocHint.tsx",
  ]) {
    assert.doesNotMatch(strip(read(p)), /min-h-11/, p);
  }
  assert.doesNotMatch(read("app/notes/[id]/NotePhotoLightbox.tsx"), /flex h-11 w-11/);
  const f = strip(read("app/notes/new/NoteForm.tsx"));
  assert.match(f, /press flex min-h-10 min-w-10 items-center justify-center t-title/);
  assert.match(f, /\{isGuest \? "로그인 없이 저장 · " : ""\}나머지는 나중에/);
  assert.doesNotMatch(f, /className="self-start py-\[5px\]/);
});
