/* [1218 간결] 소유자 승인 50항 중 단지 상세(/complex/[id]) 몫 26~33.
 *  26 머리 단추 "관심 · 공유 · 더보기" → 아이콘 둘(관심 · 공유 · aria-label) · 더보기(카카오톡 · 거리뷰) 걷음 — 거리뷰는 위치 지도 카드
 *  27 하단 단추 줄 아이콘에 짧은 글(관심 · 호가 · AI) · 높이 48px 그대로
 *  28 머리 칩 줄 → 사실 문장 한 줄("1,615세대 · 2017년 · 매매 207건") + 끝에 비교 작은 글 링크
 *  29 타입 탭(84㎡ 거래151)은 그래프 카드 맨 위
 *  30 호가 점검 "열기" → 결과 한 줄을 머리에(서버) · 단추는 "호가 넣기" 한 번(접기 없음)
 *  31 탭 다섯 → 셋(요약 · 실거래 · 노트) · 예전 ?tab= 호환
 *  32 인근 단지 여덟 → 셋 + "+5곳" 한 단
 *  33 이 동네 대비 막대 둘 → 문장 한 줄(ⓘ 유지) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { headFactText } from "../../app/complex/[id]/complex-v2-model";
import { askingSummaryLine } from "../../lib/complex/asking-check";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const D = "app/complex/[id]";
const page = strip(read(`${D}/page.tsx`));
const head = page.slice(page.indexOf("<PageHead"), page.indexOf("{headNote &&"));

test("26 · 머리 단추 = 아이콘 둘(관심 · 공유) · 더보기 없음 · 거리뷰는 위치 지도 카드", () => {
  assert.match(head, /<WatchlistButton complexId=\{watchId\} complexName=\{v\.name\} variant="icon" \/>/);
  assert.match(head, /<ShareLinkButton[\s\S]*?variant="icon"[\s\S]*?size-11/);
  assert.doesNotMatch(head, /<details|더보기|<KakaoShareButton|<RoadviewButton/);
  assert.doesNotMatch(page, /from "@\/app\/components\/KakaoShareButton"|from "@\/components\/map\/RoadviewButtonLazy"/, "첫 로드 JS 에서 빠진다");
  const hub = strip(read(`${D}/hub-client.tsx`));
  assert.match(hub, /variant\?: "default" \| "bar" \| "icon";/);
  assert.match(hub, /size-11 rounded-full border border-line bg-surface/);
  const map = strip(read(`${D}/ComplexAreaMap.tsx`));
  assert.match(map, /from "@\/components\/map\/RoadviewButtonLazy"/);
  assert.match(map, /<RoadviewButton lat=\{lat\} lng=\{lng\} label=\{name\} \/>/);
});

test("27 · 하단 단추 줄 — 아이콘 아래 짧은 글 · 48px 높이 · 이름은 그대로", () => {
  const bar = strip(read(`${D}/MobileActionBar.tsx`));
  /* [1219 · 29] 48 → 52px(h-13) · 글은 한 줄(leading-none)
     [1222 · 24] 판 하나(52px = 44px 단추 + 4px 테) 안으로 — 단추는 44px(h-11 · 탭 영역 그대로) */
  assert.match(bar, /h-11 min-w-11 shrink-0 flex-col/);
  assert.match(bar, /<span className="t-caption font-bold leading-none">호가<\/span>/);
  assert.match(bar, /<span className="t-caption font-bold leading-none">AI<\/span>/);
  assert.match(bar, /aria-label="호가 점검"/);
  assert.match(bar, /aria-label="AI 분석"/);
  assert.equal((bar.match(/\bbtn-primary\b/g) ?? []).length, 1, "채움 하나(노트 쓰기)");
  const hub = strip(read(`${D}/hub-client.tsx`));
  assert.match(hub, /\{bar && <span className="t-caption font-bold leading-none">관심<\/span>\}/); // [1219 · 29]
});

test("28 · 머리 사실 = 문장 한 줄 + 비교 작은 글 링크", () => {
  assert.equal(headFactText({ key: "households", label: "세대", value: "1,615" }), "1,615세대");
  assert.equal(headFactText({ key: "buildYear", label: "준공", value: "2017", note: "10년차" }), "2017년");
  assert.match(page, /const headFactLine = \[\.\.\.\(overviewChips \?\? \[\]\)\.map\(headFactText\), headCount\]\.join\(" · "\);/);
  assert.match(head, /<p className="m-0 t-sub text-text-2 tabular-nums">\s*\{headFactLine\}/);
  assert.doesNotMatch(head, /\bchip\b/, "칩 꼴 없음");
  /* [1232] owner-approved: 비교 링크는 본문 속 파란 글자 링크(대비 미달 회색 → text-primary) */
  assert.match(head, /className="tap-line font-bold text-primary no-underline"[\s\S]*?\{topPair\.other\} 비교 ›/);
});

test("29 · 타입 탭은 그래프 카드 맨 위", () => {
  const sec = strip(read(`${D}/TxTrendSection.tsx`));
  const card = sec.indexOf('<section aria-label="실거래 추이"');
  const tabs = sec.indexOf('aria-label="타입"');
  const modes = sec.indexOf('aria-label="거래 종류"');
  assert.ok(card > 0 && tabs > card && tabs < modes, "카드 안 · 거래 종류 위");
  assert.match(sec, /sticky top-\[56px\] z-30 -mx-3\.5 -mt-3 [^"]*bg-surface/, "폰 sticky · 카드 면 바탕");
});

test("30 · 호가 점검 — 결과 한 줄은 머리(서버) · 단추는 '호가 넣기' 한 번(접기 없음)", () => {
  const d = (ym: string, man: number, area: number | null = 84.9) => ({ ym, man, area });
  assert.equal(
    askingSummaryLine([d("202610", 124000), d("202609", 98000), d("202605", 135000), d("202601", 120000, 59)], "202611"),
    "60~85㎡ · 최근 12개월 3건 · 중앙값 12.4억 · 9.8억~13.5억",
  );
  assert.equal(askingSummaryLine([d("202610", 124000)], "202611"), "60~85㎡ · 최근 24개월 1건 · 비교할 거래 부족");
  assert.equal(askingSummaryLine([d("202001", 124000), d("202610", 50000, null)], "202611"), null, "24개월 안 면적 있는 거래 없음");
  assert.match(page, /askingSummaryLine\(dealsForV2, nowYmV2\)/);
  assert.match(page, /\{askingSummary && <p className="m-0 mt-0\.5 t-sub text-text-2 tabular-nums">\{askingSummary\}<\/p>\}/);
  const t = strip(read(`${D}/AskingCheckToggle.tsx`));
  assert.match(t, /호가 넣기/);
  assert.doesNotMatch(t, /접기|열기/);
  assert.match(t, /\{!open && \(/);
});

test("31 · 탭 셋(요약 · 실거래 · 노트) · 예전 ?tab= 은 옮겨 간 탭으로", () => {
  const hub = strip(read(`${D}/hub-client.tsx`));
  assert.match(hub, /const TABS = \["요약", "실거래", "노트"\] as const;/);
  assert.match(hub, /const TAB_ALIASES: Record<string, Tab> = \{ listings: "요약", mine: "노트" \};/);
  assert.equal((hub.match(/id="hub-tabpanel" aria-labelledby=/g) ?? []).length, 3);
  const note = hub.slice(hub.indexOf('tab === "노트" && ('));
  assert.ok(note.indexOf("<MyRecordsTab") > 0 && note.indexOf("<MyRecordsTab") < note.indexOf("단지 이야기"), "내 기록 → 단지 이야기");
  assert.match(note, /이야기 쓰기/);
  const summary = hub.slice(hub.indexOf('tab === "요약" && ('), hub.indexOf('tab === "실거래" && ('));
  assert.match(summary, /\{listings\.length > 0 && \(/, "매물은 요약 아래(있을 때만)");
  assert.doesNotMatch(hub, /tab === "이야기"|tab === "매물"|tab === "내 기록"/);
});

test("32 · 인근 단지 — 세 줄 + '+N곳' 한 단(JS 없음 · 접기 안에 접기 없음)", () => {
  const near = strip(read(`${D}/ComplexNearby.tsx`));
  assert.doesNotMatch(near, /"use client"/);
  assert.match(near, /shown = 3,/);
  assert.match(near, /const head = rows\.slice\(0, shown\);/);
  assert.match(near, /<details className="group" data-nearby-more="">/);
  assert.match(near, /\+\{more\.length\}곳/);
  assert.equal((near.match(/<details/g) ?? []).length, 1);
  assert.match(near, /const shownNames = new Set\(rows\.map\(\(r\) => r\.name\)\);/, "펼침 안 줄도 비교 단추를 가진다(링크 손실 0)");
});

test("33 · 이 동네 대비 — 막대 없이 문장 한 줄 · ⓘ 유지", () => {
  const rr = strip(read(`${D}/RegionRelative.tsx`));
  assert.doesNotMatch(rr, /complexW|districtW|rounded-full bg-line/, "막대 없음");
  assert.match(rr, /\{r\.district\} 평균보다<\/span>/);
  assert.match(rr, /· ㎡당 \{r\.complexPerM2Manwon\.toLocaleString\("ko-KR"\)\}만/);
  assert.match(rr, /<Explain\s+term="pyeongdanga"/);
  assert.match(rr, /<Delta pct=\{r\.deltaPct\}/);
});
