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
  assert.match(f, /\{n\.lab \? "자료" : `사진 \$\{n\.photoCount\}`\}/);
  assert.doesNotMatch(f, /"자료"\} \{n\.photoCount\}/);
});

test("17 · 목록 끝 — IntersectionObserver 센티널이 이어 보기 · 단추는 폴백으로 남는다", () => {
  const f = strip(read(FEED));
  assert.match(f, /typeof IntersectionObserver === "undefined"/, "IO 없으면 단추만");
  assert.match(f, /new IntersectionObserver\(/);
  assert.match(f, /<div ref=\{setSentinel\} aria-hidden="true"/);
  assert.match(f, /canFetchMore && !loadingMore && !moreError\) void loadMore\(\)/, "실패 뒤 자동 재시도 없음");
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

test("21 · 22 · 판단 카드 — 레이더 없음 · '규칙' 배지 없음(내 판단 · AI 생성만)", () => {
  const card = strip(read("app/notes/[id]/NoteVerdictCard.tsx"));
  assert.doesNotMatch(card, /<ScoreRadar/);
  assert.doesNotMatch(card, /"규칙"/);
  assert.match(card, /\(decision \|\| isLlm\) && \(/);
  assert.match(card, /decision \? "내 판단" : "AI 생성"/);
  const page = strip(read(PAGE));
  assert.doesNotMatch(page, /radar=\{|radar: scoreEntries/);
  /* 다른 화면의 레이더는 그대로 */
  assert.match(read("app/components/viz/ScoreRadar.tsx"), /export function ScoreRadar/);
});

test("23 · 24 · 본문 흰 카드(한지 줄 면 없음) · 배지 + 방문 메타 한 줄 · 같은 말 반복 없음", () => {
  const page = strip(read(PAGE));
  assert.doesNotMatch(page, /note-paper/);
  assert.match(page, /<div className="rounded-lg border border-line bg-surface p-3\.5 t-body text-text-1">\s*<div className="mb-1\.5 t-caption font-bold text-text-3">\s*\{v\.lab \? "본문 · 자료 조사" : "현장에서 적은 것"\}/);
  const head = page.slice(page.indexOf('<span className="inline-flex min-w-0 max-w-full items-center gap-2">'));
  assert.ok(head.indexOf("자료 조사") < head.indexOf("{v.visitMeta}"), "배지 다음 같은 덩어리에 메타");
  assert.match(head, /<span className="min-w-0 truncate text-text-3">\s*\{v\.visitMeta\}/);
  assert.match(page, /if \(n\.weather && \(directVisitBadge \|\| !\/자료\\s\*조사\|방문\\s\*아님\/\.test\(n\.weather\)\)\) meta\.push\(n\.weather\);/);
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
  assert.match(meta, /ogQuery\.set\("apt", note\.aptName\.trim\(\)\)/);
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
