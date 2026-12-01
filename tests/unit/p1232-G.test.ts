/* [1232 · G] 사이트 품질 점검(운영 크롤 · 접근성 · SEO) 10건 — 순수 함수는 실제 코드를 부르고, 화면은 소스 문자열로 잠근다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newsSeoTitle } from "../../lib/news-seo";
import { marketRegionNameCandidates } from "../../lib/market/region-name-candidates";
import { expertTypesShortLabel } from "../../lib/experts/taxonomy";
import { complexHrefFromId, pureIdFromParam } from "../../lib/seo/complex-slug";

const ROOT = new URL("../../", import.meta.url);
const raw = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
const code = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("[1232 · G1] 리포트 아카이브 · 앞뒤 달 · 사이트맵이 데이터 없는 달로 링크하지 않는다", () => {
  const lib = code("lib/region/monthly-report.ts");
  assert.match(lib, /export async function listRegionReportSlugsWithData\(/);
  assert.match(lib, /\.gt\("transaction_count", 0\)/);
  const index = code("app/region/[id]/report/page.tsx");
  assert.match(index, /listRegionReportSlugsWithData\(id, region\.name, calendar\)/);
  assert.match(index, /withData \? calendar\.filter\(\(s\) => withData\.has\(s\)\) : calendar/);
  const month = code("app/region/[id]/report/[ym]/page.tsx");
  assert.match(month, /nearWithData \? calendarNear\.filter\(\(s\) => s === slug \|\| nearWithData\.has\(s\)\) : calendarNear/);
  const sitemap = code("lib/seo/build-sitemap.ts");
  assert.match(sitemap, /const noTxMatch = txRegions\.length > 0 && !txRegion;/);
});

test("[1232 · G2] 기사 검색 제목 — 낱말 가운데서 잘린 seo_title 은 경계까지 물려 말줄임", () => {
  const full = "동탄 트램 17년 만에 착공, 31.5㎞·정거장 33곳 2031년 12월 개통 목표…역세권 84㎡ 22억 vs 외곽 9억";
  assert.equal(
    newsSeoTitle("동탄 트램 17년 만에 착공, 31.5㎞·정거장 33곳 2031년 12월 개통 목표…역세권 84㎡ 22억 v", full),
    "동탄 트램 17년 만에 착공, 31.5㎞·정거장 33곳 2031년 12월 개통 목표…역세권 84㎡ 22억…",
  );
  const full2 = "서울 아파트 경매 낙찰률 15.6%, 한 주 새 19.2%p 급락…물건 46→96건, 인천 46.6%·경기 40.1%";
  assert.equal(newsSeoTitle("서울 아파트 경매 낙찰률 15.6%, 한 주 새 19.2%p 급락…물건 46→96건, 인천 46.6%·경기 ", full2), "서울 아파트 경매 낙찰률 15.6%, 한 주 새 19.2%p 급락…물건 46→96건, 인천 46.6%·경기…");
  /* 온전한 제목 · 편집한 제목 · 빈 값 */
  assert.equal(newsSeoTitle(full, full), full);
  assert.equal(newsSeoTitle("편집한 다른 제목", full), "편집한 다른 제목");
  assert.equal(newsSeoTitle(undefined, full), full);
  assert.match(code("app/town/news/[id]/page.tsx"), /const seoTitle = newsSeoTitle\(seo\.seo_title, post\.title\);/);
  assert.doesNotMatch(code("app/town/news/[id]/page.tsx"), /seo\.seo_title \?\? post\.title/);
});

test("[1232 · G3] 크리에이터 화면이 홈 제목을 빌려 쓰지 않는다", () => {
  assert.match(code("app/my/creator/page.tsx"), /title: "크리에이터 \| 내집나우"/);
});

test("[1232 · G4·G5] 노트 JSON-LD 는 글 노드 하나(이미지 포함) · 가이드 · 리포트 · 다이제스트 · 이달의 노트에 image", () => {
  const note = code("app/notes/[id]/(index)/page.tsx");
  assert.match(note, /image: coverPhoto \?\? `\$\{BASE_URL\}\/og-image`/);
  assert.match(note, /\{noteReviewLd && <JsonLd data=\{noteReviewLd\} \/>\}/);
  assert.doesNotMatch(note, /<JsonLd data=\{noteJsonLd\(/);
  /* noteJsonLd 안에 두 번째 Article 이 없다 */
  const fn = note.slice(note.indexOf("function noteJsonLd("), note.indexOf("function noteJsonLd(") + 1500);
  assert.doesNotMatch(fn, /"@type": "Article"/);
  assert.match(code("app/guides/[slug]/page.tsx"), /image: "https:\/\/naezipnow\.com\/og-image"/);
  assert.match(code("app/reports/[ym]/page.tsx"), /image: `https:\/\/naezipnow\.com\/api\/og\?/);
  assert.match(code("app/digest/[week]/page.tsx"), /image: "https:\/\/naezipnow\.com\/og-image"/);
  assert.match(code("app/notes/best/[ym]/page.tsx"), /image: "https:\/\/naezipnow\.com\/og-image"/);
});

test("[1232 · G6] 단지 링크 해석은 정규 슬러그 주소 — 순수 id 는 되짚기로", () => {
  const lib = code("lib/newui/complex-link.ts");
  assert.match(lib, /return canonicalComplexHref\(await resolveComplexHrefCached\(/);
  assert.match(code("app/notes/[id]/(index)/page.tsx"), /const complexIdFromHref = complexIdFromHrefOf\(complexHref\);/);
  /* 되짚기 규칙: 정규 href → 순수 id 가 원래 id 로 돌아온다 */
  const id = "7ISc7Jq4IOuniO2PrOq1rAHshLHsgrDsi5zsmIEo64yA7JqwKQ";
  const href = complexHrefFromId(id);
  const rest = decodeURIComponent(href.slice("/complex/".length));
  assert.equal(pureIdFromParam(rest), id);
});

test("[1232 · G7] 전문가 화면 제목은 짧게(직업군 앞 셋 + 등)", () => {
  const short = expertTypesShortLabel();
  assert.match(short, /^[^·]+·[^·]+·[^·]+ 등$/);
  for (const p of ["app/town/experts/page.tsx", "app/town/experts/join/page.tsx", "app/town/experts/apply/page.tsx"]) {
    assert.match(code(p), /expertTypesShortLabel\(\)/, p);
  }
  assert.ok(`전문가로 참여하기 — ${short} 모집 | 내집나우`.length <= 45);
});

test("[1232 · G8·G9] 대비 미달 글자 — 신고 중 값 · 단지 머리 비교 링크", () => {
  const leg = code("app/region/[id]/PendingLegend.tsx");
  assert.doesNotMatch(leg, /t-num opacity-60/);
  const head = code("app/complex/[id]/page.tsx");
  assert.match(head, /className="tap-line font-bold text-primary no-underline"/);
});

test("[1232 · G10] 광역시 군 지역의 실거래 표기 후보에 시/도 접두", () => {
  assert.ok(marketRegionNameCandidates("daegu-dalseong", "달성군").includes("대구 달성군"));
  assert.ok(marketRegionNameCandidates("busan-gijang", "기장군").includes("부산 기장군"));
  assert.ok(marketRegionNameCandidates("ulsan-ulju", "울주군").includes("울산 울주군"));
  /* 도의 군은 그대로(서울 접두 같은 오연결 없음) */
  assert.deepEqual(marketRegionNameCandidates("yangpyeong", "양평군"), ["양평군"]);
  /* 기존 구 규칙 불변 */
  assert.deepEqual(marketRegionNameCandidates("seoul-gangnam", "강남구"), ["강남구", "서울 강남구"]);
});
