/* [1222] 임장노트 — 목록(작성자 칩 · Lab 지도 썸네일 · "기록 N점") · 상세(다음으로 · 빈 칸 숨김 · 본문 접기 · 공유 미리보기).
   순수 함수는 실제로 부르고, 화면은 소스 단언(주석을 걷고 본다). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { labMapCardPhoto, listPhotoOf, isLabListNote, resolveNoteCover } from "../../lib/notes/cover/resolve.ts";
import { FEED_KIND_CHIPS, feedKindHref, filterByKind, parseFeedKind, splitFeedRows, toggleFeedKind } from "../../lib/notes/feed-kind.ts";
import { splitBodyPreview } from "../../lib/notes/body-preview.ts";
import { pickNextNotes } from "../../lib/notes/related-order.ts";
import { noteShareTitle, ogNoteBadgesParam, ogNoteScoreParam } from "../../lib/notes/title-rule.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) =>
  s
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/[^\n]*$/gm, "");

const FEED = "app/notes/notes-feed-client.tsx";
const LIST_PAGE = "app/notes/(index)/page.tsx";
const PAGE = "app/notes/[id]/(index)/page.tsx";
const RELATED = "app/notes/[id]/RelatedNotes.tsx";

const BASE = "https://proj.supabase.co/storage/v1/object/public/lab-cards/lab-030";
const LAB_PHOTOS = Array.from({ length: 12 }, (_, i) => `${BASE}/card_${String(i + 1).padStart(2, "0")}.png`);

/* ── 12 · Lab 노트 목록 썸네일 = 지도 카드(card_07) ── */
test("12 · Lab 노트 — 목록 썸네일은 지도 카드(card_07) · 없으면 첫 장 · 사람 노트는 첫 사진 그대로", () => {
  const lab = { id: "lab-1", authorLabel: "내집나우 Lab · AI 임장노트", title: "상계주공9단지", photos: LAB_PHOTOS };
  assert.equal(labMapCardPhoto(lab), `${BASE}/card_07.png`);
  assert.equal(resolveNoteCover(lab).url, `${BASE}/card_07.png`);
  assert.equal(resolveNoteCover(lab).template, false);
  /* 파일 이름이 먼저 — 순서가 섞여도 card_07 을 고른다 */
  const shuffled = { ...lab, photos: [LAB_PHOTOS[6], ...LAB_PHOTOS.filter((_, i) => i !== 6)] };
  assert.equal(listPhotoOf(shuffled), `${BASE}/card_07.png`);
  /* 이름이 규격 밖이면 7번째 자리 */
  const unnamed = { ...lab, photos: Array.from({ length: 8 }, (_, i) => `${BASE}/p${i}.png`) };
  assert.equal(listPhotoOf(unnamed), `${BASE}/p6.png`);
  /* 지도 카드가 없는 Lab(1장) → 첫 장 */
  assert.equal(listPhotoOf({ ...lab, photos: [LAB_PHOTOS[0]] }), LAB_PHOTOS[0]);
  /* 사람 노트 — 12장이어도 첫 사진(규칙 안 바뀜) */
  const user = { id: "u-1", authorLabel: "민지", title: "헬리오시티", photos: LAB_PHOTOS.map((p) => p.replace("lab-cards/lab-030", "notes/u1")) };
  assert.equal(resolveNoteCover(user).url, user.photos[0]);
  assert.equal(listPhotoOf({ id: "x", photos: [] }), null);
  /* slug "lab-…" 도 Lab — 작성자 표기가 비어 있어도 */
  assert.equal(isLabListNote({ id: "s", authorLabel: null, metadata: { slug: "lab-031-sanggye" } }), true);
  assert.equal(isLabListNote({ id: "s", authorLabel: null, slug: "lab-031" }), true);
  assert.equal(isLabListNote({ id: "s", authorLabel: "민지", metadata: { slug: "heliocity" } }), false);
  /* 목록 피드 · 홈(store-db listPublicNoteCards)이 모두 resolveNoteCover 를 부른다 — 한 곳에서 바뀐다 */
  assert.match(strip(read("lib/notes/feed-note.ts")), /const cover = resolveNoteCover\(n\);/);
  assert.match(strip(read("lib/inspection/store-db.ts")), /const cover = resolveNoteCover\(\{/);
});

/* ── 13 · 작성자 칩 ── */
test("13 · 작성자 칩 — ?by=user|lab 판정 · 주소 · 토글 · 거르기", () => {
  assert.equal(parseFeedKind("?by=user"), "user");
  assert.equal(parseFeedKind("?tab=public&by=lab"), "lab");
  assert.equal(parseFeedKind("?by=all"), "all");
  assert.equal(parseFeedKind("?by=<x>"), "all");
  assert.equal(parseFeedKind(""), "all");
  assert.equal(parseFeedKind(null), "all");
  assert.equal(feedKindHref("all"), "/notes");
  assert.equal(feedKindHref("user"), "/notes?by=user");
  assert.equal(feedKindHref("lab"), "/notes?by=lab");
  assert.equal(toggleFeedKind("all", "user"), "user");
  assert.equal(toggleFeedKind("user", "user"), "all", "다시 누르면 전체");
  assert.equal(toggleFeedKind("user", "lab"), "lab");
  assert.deepEqual(FEED_KIND_CHIPS.map((c) => c.label), ["이웃 노트", "Lab"]);
  const cards = [{ id: "a", lab: true }, { id: "b", lab: false }, { id: "c" }, { id: "d", lab: true }];
  assert.deepEqual(filterByKind(cards, "lab").map((c) => c.id), ["a", "d"]);
  assert.deepEqual(filterByKind(cards, "user").map((c) => c.id), ["b", "c"], "표식 없음 = 사람 노트");
  assert.equal(filterByKind(cards, "all").length, 4);
});

test("13 · 서버 한 번 조회(50건) → 첫 페이지 30 + 묻힌 이웃 노트 · 이어 읽을 자리", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({
    id: `n${i}`,
    createdAt: `2026-11-${String(30 - Math.floor(i / 2)).padStart(2, "0")}T00:00:0${i % 2}Z`,
    lab: i !== 3 && i !== 41,
  }));
  const s = splitFeedRows(rows, { pageSize: 30, scanSize: 50, isLab: (r) => r.lab });
  assert.equal(s.first.length, 30);
  assert.deepEqual(s.user.map((r) => r.id), ["n3", "n41"], "첫 페이지 밖(41번째)의 사람 노트까지");
  assert.equal(s.hasMore, true);
  assert.equal(s.userHasMore, true);
  assert.equal(s.userCursor, rows[49].createdAt);
  const short = splitFeedRows(rows.slice(0, 12), { pageSize: 30, scanSize: 50, isLab: (r) => r.lab });
  assert.equal(short.hasMore, false);
  assert.equal(short.userHasMore, false);
  assert.equal(splitFeedRows([], { pageSize: 30, scanSize: 50, isLab: () => true }).userCursor, null);
});

test("13 · 목록 — 칩은 기존 정렬 줄 맨 앞 · 주소만 바꾼다(ISR 한 벌) · 서버가 이웃 노트를 넘긴다", () => {
  const f = strip(read(FEED));
  const row = f.slice(f.indexOf('<div role="group" aria-label="정렬"'), f.indexOf("{filters.map((f) => ("));
  assert.match(row, /<span role="group" aria-label="작성자"/);
  assert.match(row, /FEED_KIND_CHIPS\.map\(\(c\) =>/);
  assert.match(row, /aria-pressed=\{kind === c\.value\}/);
  assert.match(row, /onClick=\{\(\) => switchKind\(toggleFeedKind\(kind, c\.value\)\)\}/);
  assert.match(f, /window\.history\.replaceState\(window\.history\.state, "", feedKindHref\(next\)\)/);
  assert.match(f, /parseFeedKind\(window\.location\.search\)/, "마운트 뒤 주소로 고른다");
  assert.match(f, /const base = kind === "user" \? userNotes : publicNotes;/);
  assert.doesNotMatch(f, /useSearchParams/, "정적 셸에서 Suspense 없이 쓰지 않는다");
  assert.match(f, /title=\{kind === "user" \? "이웃 노트 없음" : "Lab 노트 없음"\}/);
  const page = strip(read(LIST_PAGE));
  assert.match(page, /export const revalidate = 86_400;/, "ISR 그대로");
  assert.doesNotMatch(page, /searchParams/, "서버는 쿼리를 읽지 않는다(정적 HTML 한 벌)");
  assert.match(page, /listPublicNotesWithFallback\(SCAN, \(n\) => listPublicNotesPage\(\{ limit: n \}\)\)/);
  assert.match(page, /const SCAN = PUBLIC_NOTES_PAGE_MAX;/);
  assert.match(page, /userNotes=\{userNotes\}/);
  assert.match(page, /userCursor=\{userCursor\}/);
});

/* ── 17 · "기록 72점" ── */
test("17 · 목록 점수 — 맨 '72점' 알약 앞에 '기록' · 한 줄", () => {
  const f = strip(read(FEED));
  const card = f.slice(f.indexOf("function PostCard("), f.indexOf("function RoundGroupCard("));
  assert.match(card, /whitespace-nowrap t-caption font-bold text-text-3">\s*기록 <ScoreBadge score=\{n\.score\} \/>/);
});

/* ── 16 · 본문 접기 ── */
test("16 · 본문 앞부분 — 첫 문단 + ■ 마디 둘 · 상한 900자 · 짧으면 접지 않음", () => {
  const lead = "상계주공9단지는 노원구 거래 1위다. ".repeat(4).trim();
  const sec = (t: string, n: number) => `■ ${t}\n${"근거 문장이 이어진다. ".repeat(n).trim()}`;
  const body = [lead, sec("거래", 6), sec("가격", 6), sec("사업성", 60), sec("학군", 60)].join("\n\n");
  const p = splitBodyPreview(body);
  assert.ok(p.head.startsWith(lead));
  assert.ok(p.head.includes("■ 거래") && p.head.includes("■ 가격"));
  assert.ok(!p.head.includes("■ 사업성"));
  assert.ok(p.rest.startsWith("■ 사업성"));
  assert.equal(`${p.head}\n\n${p.rest}`, body, "글은 잃지 않는다(앞 + 뒤 = 원문)");
  /* 마디가 길어 셋째 마디가 900자 밖 → 상한 안 마지막 마디에서 */
  const longBody = [lead, sec("거래", 40), sec("가격", 40), sec("사업성", 40)].join("\n\n");
  const q = splitBodyPreview(longBody);
  assert.ok(q.head.length <= 900);
  assert.ok(q.rest.length > 0);
  /* 짧은 글 — 그대로 */
  assert.deepEqual(splitBodyPreview("짧은 메모"), { head: "짧은 메모", rest: "" });
  /* 남는 쪽이 짧으면 접지 않는다 */
  const nearly = "가".repeat(1000);
  assert.equal(splitBodyPreview(nearly).rest, "");
  /* ■ 없는 긴 글 — 줄바꿈 · 문장 끝에서 */
  const plain = Array.from({ length: 90 }, (_, i) => `${i}번째 문장은 현장 기록이다.`).join(" ");
  const r = splitBodyPreview(plain);
  assert.ok(r.head.endsWith("."), "문장 끝에서 자른다");
  assert.ok(r.head.length <= 900 && r.rest.length >= 200);
});

test("16 · 상세 본문 — 라벨 그대로 · 나머지는 <details> '전체 읽기'(JS 0 · 글은 HTML 에)", () => {
  const page = strip(read(PAGE));
  assert.match(page, /\{v\.lab \? "본문 · 자료 조사" : "현장에서 적은 것"\}/);
  assert.match(page, /const bodyParts = splitBodyPreview\(v\.body\);/);
  assert.match(page, /<p className="whitespace-pre-wrap">\{bodyParts\.head\}<\/p>/);
  assert.match(page, /<details className="group mt-2">\s*<summary[^>]*>\s*<span className="group-open:hidden">전체 읽기 ›<\/span>/);
  assert.match(page, /<p className="mt-1 whitespace-pre-wrap">\{bodyParts\.rest\}<\/p>/);
});

/* ── 15 · 빈 칸 숨김 ── */
test("15 · 좋았던 점 · 주의할 점 — 비면 그 칸을 그리지 않는다('기록 없음' 상자 없음)", () => {
  const page = strip(read(PAGE));
  assert.doesNotMatch(page, /"기록 없음"/);
  assert.match(page, /\{v\.goodPoints\.length > 0 && \(/);
  assert.match(page, /\{v\.cautionPoints\.length > 0 && \(/);
  /* [1232] owner-approved: 판단 카드의 개수 칩은 걷었다(아래 목록과 같은 사실) — 개수를 넘기지 않는다 */
  assert.doesNotMatch(page, /goodCount=\{v\.goodPoints\.length\}/);
  assert.doesNotMatch(page, /cautionCount=\{v\.cautionPoints\.length\}/);
  /* 판단 카드 레이더는 그대로(소유자 "이건 그대로") */
  assert.match(strip(read("app/notes/[id]/NoteVerdictCard.tsx")), /<ScoreRadar items=\{p\.radar\} \/>/);
});

/* ── 7 · 다음으로 ── */
test("7 · 다음으로 — 같은 동네 · 시군구 먼저 · 광역 일치는 동네 아님 · 같은 단지 앞줄 · 최신으로 채움", () => {
  const pool = [
    { id: "self", region: "서울 송파구 가락동", aptName: "헬리오시티" },
    { id: "far", region: "서울 강남구 역삼동", aptName: "역삼래미안" },
    { id: "gu", region: "서울 송파구 잠실동", aptName: "엘스" },
    { id: "apt", region: "서울 송파구 가락동", aptName: "헬리오 시티" },
    { id: "busan", region: "부산 해운대구", aptName: "엘시티" },
  ];
  const r = pickNextNotes(pool, { id: "self", region: "서울 송파구 가락동", aptName: "헬리오시티" }, 3);
  assert.deepEqual(r.map((x) => x.note.id), ["apt", "gu", "far"]);
  assert.deepEqual(r.map((x) => x.tier), ["near", "near", "latest"], "서울 일치(강남구)는 동네가 아니라 채움");
  /* 시군구 단위 시(안양시) 일치는 가깝다 */
  const si = pickNextNotes(
    [{ id: "a", region: "경기 안양시 만안구" }, { id: "b", region: "경기 수원시" }],
    { id: "x", region: "경기 안양시 동안구 관양동" },
    3,
  );
  assert.deepEqual(si.map((x) => [x.note.id, x.tier]), [["a", "near"], ["b", "latest"]]);
  /* 지역 없음 → 최신 순 · 자기 자신 제외 · 상한 */
  assert.deepEqual(pickNextNotes(pool, { id: "self", region: "" }, 2).map((x) => x.note.id), ["far", "gu"]);
  assert.deepEqual(pickNextNotes([{ id: "self", region: "서울" }], { id: "self", region: "서울" }), []);
});

test("7 · 다음으로 — 서버 조각(JS 0) · 한 줄 행(이름 · 지역 … 기록 N점) · 단지 실거래 한 줄 · 캐시 풀 그대로", () => {
  const r = strip(read(RELATED));
  assert.doesNotMatch(read(RELATED), /^\s*["']use client["']/m);
  assert.match(r, /다음으로/);
  assert.match(r, /notes = await listRelatedNotePoolCached\(\);/, "새 조회 없음");
  assert.match(r, /<span className="font-bold text-ink">\{name\}<\/span>/);
  assert.match(r, /\{n\.region \? <span className="text-text-3"> · \{n\.region\}<\/span> : null\}/);
  assert.match(r, /기록 <ScoreBadge score=\{score\} \/>/);
  assert.match(r, /`\$\{complexHref\}\?tab=price`/, "단지 화면의 실거래 탭");
  assert.match(r, /\{txLabel\} 실거래/);
  assert.doesNotMatch(r, /CoverImage|snap-x/);
  const page = strip(read(PAGE));
  assert.match(page, /<RelatedNotes\s+currentId=\{realNote\.id\}\s+region=\{realNote\.region\}\s+aptName=\{realNote\.aptName\}\s+complexHref=\{complexHref\}\s+complexLabel=\{v\.complexLabel\}\s*\/>/);
});

/* ── 11 · 공유 미리보기 ── */
test("11 · 공유 미리보기 — og:title '<단지명> 임장노트' · 큰 글자 = 단지명 · 숫자 하나 · 지어낸 예시 값 없음", () => {
  assert.equal(noteShareTitle({ title: "헬리오시티 84㎡ 임장노트 · 2026년 11월", aptName: " 헬리오시티 " }), "헬리오시티 임장노트");
  assert.equal(noteShareTitle({ title: "래미안 임장노트 · 2026년 1월", aptName: null }), "래미안 임장노트 · 2026년 1월");
  assert.equal(noteShareTitle({ title: "역세권 구축 비교", aptName: "" }), "역세권 구축 비교 임장노트");
  assert.equal(noteShareTitle({ title: " ", aptName: null }), "임장노트");
  assert.equal(ogNoteScoreParam(72), "72");
  assert.equal(ogNoteScoreParam(71.6), "72");
  assert.equal(ogNoteScoreParam(null), "-", "라우트 기본값 81 을 그리지 않게");
  assert.equal(ogNoteBadgesParam(["채광 상", " 교통 하 "]), "채광 상,교통 하");
  assert.equal(ogNoteBadgesParam([]), ",", "라우트 예시 4축을 그리지 않게");
  /* 라우트가 실제로 그렇게 읽는다 — 빈 값만 예시로 채우고 "-" 는 숫자 아님 → "—" */
  const route = strip(read("app/api/og/note/route.tsx"));
  assert.match(route, /return \(v\.length > 0 \? v : fallback\)\.slice\(0, 60\);/);
  assert.match(route, /Number\.isFinite\(scoreNum\)/);
  const page = strip(read(PAGE));
  const meta = page.slice(page.indexOf("export async function generateMetadata"), page.indexOf("function articleJsonLd"));
  assert.match(meta, /const shareTitle = noteShareTitle\(note\);/);
  assert.match(meta, /openGraph: \{\s*title: shareTitle,/);
  assert.match(meta, /title: aptTrim \|\| seoTitle,/);
  assert.match(meta, /score: ogNoteScoreParam\(view\.totalScore\),/);
  assert.match(meta, /const title = noteMetaTitle\(seoTitle, note\.region\);/, "<title>(검색)은 그대로");
  assert.match(meta, /images: \[/);
});
