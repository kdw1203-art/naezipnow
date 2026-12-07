/* [1218 · 15–25 · 50] 소유자 승인 단순화 — 노트 목록 · 노트 상세 · 노트 공유 미리보기.
   15 카드 = 링크 하나 · 16 Lab 썸네일 "자료" · 17 목록 끝 자동 이어 보기 · 18 내 노트 0건 "30초 노트 쓰기" ·
   19 검색 0건 → 그 이름으로 첫 노트 · 20 공유 단추 하나(시트 → 메뉴) · 21 레이더 없음 · 22 "규칙" 배지 없음 ·
   23 본문 흰 카드 · 24 배지 + 방문 메타 한 줄 · 25 다음 행동 2칸 · 50 og:image = 썸네일 + 점수 + 단지명 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

const FEED = "app/notes/notes-feed-client.tsx";
const PAGE = "app/notes/[id]/(index)/page.tsx";

test("15 · 노트 카드 — 카드 전체가 링크 하나 · 단지 보기 링크 없음 · 겹친 <a> 없음", () => {
  const f = strip(read(FEED));
  const card = f.slice(f.indexOf("function PostCard("), f.indexOf("function RoundGroupCard("));
  const media = f.slice(f.indexOf("function PostMedia("), f.indexOf("function PostCard("));
  assert.doesNotMatch(card, /단지 보기/);
  assert.doesNotMatch(card, /n\.complexHref/);
  assert.equal((card.match(/<Link\b/g) ?? []).length, 1, "링크는 카드 하나");
  assert.doesNotMatch(media, /<Link\b|href=/, "썸네일은 링크 안의 그림");
  assert.match(card, /<ExpertBadge badge=\{n\.authorBadge\} link=\{false\} \/>/, "마크도 링크 없는 꼴");
});

test("16 · Lab 썸네일 배지 — '자료'(장수 없음) · 실사진은 '사진 N'", () => {
  const f = strip(read(FEED));
  /* [1249] owner-approved — 디자인 7: Lab "자료" 배지 걷음 · 실사진만 "사진 N" */
  assert.match(f, /\{`사진 \$\{n\.photoCount\}`\}/);
  assert.doesNotMatch(f, /n\.lab \? "자료"/);
  assert.doesNotMatch(f, /"자료"\} \{n\.photoCount\}/);
});

test("17 · 목록 끝 — [1253 · 33] 자동 이어 보기를 걷고 '더 보기' 단추로만(의도한 변경) · 누른 뒤 새 첫 카드로 포커스", () => {
  const f = strip(read(FEED));
  /* [1253 · 33] 센티널 자동 이어 보기는 폰 CLS 0.553 · 푸터에 못 닿음의 원인이라 걷었다 */
  assert.doesNotMatch(f, /new IntersectionObserver\(/);
  assert.doesNotMatch(f, /setSentinel|autoMoreRef/);
  assert.match(f, /setFeedCap\(\(c\) => Math\.max\(c, shown \+ FEED_STEP\)\);\s*setFocusFrom\(\{ i: shown \}\);/, "받은 카드는 바로 편다");
  assert.match(f, /feedGridRef\.current\?\.querySelectorAll<HTMLElement>\(":scope > article > a"\)\[focusFrom\.i\]/);
  assert.match(f, /onClick=\{growCap\}/);
  assert.match(f, /더 보기 · \{\(visible\.length - feedCap\)/, "손에 든 카드 더 보기 단추");
  assert.match(f, /loadingMore \? "불러오는 중…" : moreError \? "다시 시도" : "더 보기"/, "다음 페이지 단추");
});

test("18 · 내 노트 0건 — 채움 단추 '30초 노트 쓰기' 하나(→ /notes/new) · 다른 쓰기 채움은 감춘다", () => {
  const f = strip(read(FEED));
  assert.match(f, /const mineEmpty = mine && mineState\.status === "ok" && allNotes\.length === 0;/);
  assert.match(f, /title="작성한 임장노트 없음"/);
  /* 쓰기 줄(채움 하나)이 0건이면 모든 폭에서 "30초 노트 쓰기" 하나 — 퀵 기록 · 레일 쓰기 단추는 감춘다 */
  assert.match(f, /rise-in-2 mx-auto flex w-full max-w-\[468px\] gap-2 \$\{mineEmpty \? "" : "md:hidden"\}/);
  assert.match(f, /href="\/notes\/new"\s+className="btn-primary[^"]*"\s*>\s*\{mineEmpty \? "30초 노트 쓰기" : "노트 쓰기"\}/);
  assert.match(f, /\{!mineEmpty && \(\s*<Link\s+href="\/notes\/new\?quick=1"/, "퀵 기록 감춤");
  assert.match(f, /hideWrite=\{mineEmpty\}/, "레일 쓰기 단추 감춤");
  assert.equal((f.match(/\bbtn-primary\b/g) ?? []).length, 2, "채움 파랑 리터럴 둘(레일 · 쓰기 줄) — 늘리지 않았다");
});

test("19 · 검색 0건 — '‘{q}’ 노트 첫 번째로 쓰기 ›' → /notes/new?apt=", () => {
  const f = strip(read(FEED));
  const at = f.indexOf('title="검색어에 맞는 노트 없음"');
  assert.ok(at > 0);
  const block = f.slice(at, at + 1200);
  assert.match(block, /href=\{`\/notes\/new\?\$\{new URLSearchParams\(\{ apt: query\.trim\(\) \}\)\.toString\(\)\}`\}/);
  assert.match(block, /‘\{query\.trim\(\)\}’ 노트 첫 번째로 쓰기 ›/);
});

test("20 · 상세 공유 — '공유' 단추 하나(시스템 시트 먼저 → 링크 복사 · 카카오톡 메뉴) · 카카오 단추는 따로 서지 않는다", () => {
  const page = strip(read(PAGE));
  assert.doesNotMatch(page, /<NoteKakaoShare\b/);
  assert.match(page, /shareTitle=\{noteMetaTitle\(/);
  const actions = strip(read("app/notes/[id]/note-actions.tsx"));
  assert.doesNotMatch(actions, /ShareLinkButton|공유 링크/);
  assert.match(actions, /<NoteShareMenu/);
  assert.match(actions, /\{!isOwner && isPublic && <NoteSaveButton/, "보는 사람 = 저장 + 공유");
  const menu = strip(read("app/notes/[id]/NoteShareMenu.tsx"));
  assert.ok(menu.indexOf("navigator.share") < menu.indexOf("setOpen(true)"), "시트가 첫 선택");
  assert.match(menu, /role="menu"/);
  assert.match(menu, />\s*링크 복사\s*</);
  assert.match(menu, /<NoteKakaoShareLazy/);
  assert.match(menu, /if \(!KAKAO_JS_KEY\) \{\s*await copyLink\(\);/, "카카오 키가 없으면 메뉴 없이 복사");
  assert.match(menu, /e\.name === "AbortError"\) return;/, "시트 닫기 = 취소");
});

test("21 · 22 · 24 → 되돌림 — 소유자 2026-11-30 캡처 '이건 그대로': 레이더 · '규칙' 배지 · 배지와 방문 메타 두 줄 그대로", () => {
  const card = strip(read("app/notes/[id]/NoteVerdictCard.tsx"));
  assert.match(card, /<ScoreRadar items=\{p\.radar\} \/>/);
  assert.match(card, /decision \? "내 판단" : isLlm \? "AI" : "규칙"/);
  const page = strip(read(PAGE));
  assert.match(page, /radar=\{v\.radar\}/);
  assert.match(page, /radar: scoreEntries\.map/);
  assert.doesNotMatch(page, /directVisitBadge/);
});

test("23 · 본문 흰 카드(한지 줄 면 없음)", () => {
  const page = strip(read(PAGE));
  assert.doesNotMatch(page, /note-paper/);
  assert.match(page, /<div className="rounded-lg border border-line bg-surface p-3\.5 t-body text-text-1">\s*<div className="mb-1\.5 t-caption font-bold text-text-3">\s*\{v\.lab \? "본문 · 자료 조사" : "현장에서 적은 것"\}/);
});

test("25 · 다음 행동 2칸 — 보는 사람: 이 단지 노트 쓰기 · 단지 보기 / 작성자: AI 분석 · 단지 보기", () => {
  const page = strip(read(PAGE));
  const at = page.indexOf("const bottomActions = [");
  assert.ok(at > 0);
  const block = page.slice(at, page.indexOf("<NextActions actions={bottomActions} />"));
  assert.doesNotMatch(block, /지도에서 비교/);
  assert.match(block, /label: hasLlmAi \? "심화 AI 분석" : "AI 분석 실행"/);
  assert.match(block, /label: "이 단지 노트 쓰기"/);
  assert.match(block, /label: "단지 보기", href: complexHref/);
  assert.match(block, /\.\.\.\(isOwner\s*\?/);
});

test("50 · 공유 미리보기 — 첫 og:image = 노트 카드(썸네일 사진 · 점수 · 단지명) · 사진은 우리 스토리지만", () => {
  const page = strip(read(PAGE));
  const meta = page.slice(page.indexOf("export async function generateMetadata"), page.indexOf("function articleJsonLd"));
  assert.match(meta, /ogQuery\.set\("photo", ogPhoto\)/);
  /* [1222 · 11] 단지명은 큰 글자 칸(title)으로 — 작은 apt 줄은 보내지 않는다(같은 이름 두 번). 라우트의 apt 줄은 그대로 남아 있다 */
  assert.match(meta, /title: aptTrim \|\| seoTitle,/);
  assert.doesNotMatch(meta, /ogQuery\.set\("apt"/);
  assert.match(meta, /isAllowedCoverPhoto\(p\)/);
  const imgs = meta.slice(meta.indexOf("images: ["));
  assert.ok(imgs.indexOf("/api/og/note?") < imgs.indexOf("cover.template && cover.url"), "노트 카드가 첫 장(카카오 · 메신저가 집는 그림)");
  const route = strip(read("app/api/og/note/route.tsx"));
  assert.match(route, /loadCoverPhotoDataUri\(photoParam\)/, "허용 호스트 · 리다이렉트 거부 로더");
  assert.match(route, /\{photoSrc && \(/, "사진 없으면 지금 카드 그대로");
  assert.match(route, /\{apt && \(/);
  assert.match(route, /\{lab \? "자료 조사" : "✓ 직접 방문"\}/);
  assert.match(route, /export const runtime = "nodejs";/);
});

test("[1218 · 재검수] 노트 상세 사실 칸 — 방문일 짧게(26.11.29) · 대표 실거래가 캡션 한 줄 · 규칙은 푸터", () => {
  const v = readFileSync(new URL("../../app/notes/[id]/NoteVerdictCard.tsx", import.meta.url), "utf8");
  assert.match(v, /\{shortDate\(p\.visitDate\) \|\| p\.visitDate\}/);
  assert.doesNotMatch(v, /최근 최대 6건 평균 · 기준/);
  assert.match(v, /<FooterNote label="대표 실거래가">면적대 최근 최대 6건 평균 · 국토부 실거래<\/FooterNote>/);
});
