/* [1232 · F] 노트 상세 — 단지 오연결 · 같은 사실 반복 · 머리 단추 · 출처 줄 · 누를 자리 40px / 속도 — LCP · 서버 대기 · 사진 · 홈 썸네일 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { districtTokenOf, pickComplexRow } from "../../lib/newui/complex-pick";
import type { ComplexRow } from "../../lib/complex/complex-store";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");
const PAGE = "app/notes/[id]/(index)/page.tsx";

const row = (name: string, city: string, district: string, address = ""): ComplexRow =>
  ({ id: `${city}-${name}`, name, city, district, address, road_address: null, kapt_code: null }) as unknown as ComplexRow;

test("[1232 · F1] 단지 링크 — 이름 일부만 겹친 다른 지역 유일 후보로 잇지 않는다(노원 건영(3차) → 안양 꿈마을건영3차 실측)", () => {
  const anyang = row("꿈마을건영3차", "경기도", "안양시 동안구", "경기도 안양시 동안구 평촌동");
  const miss = pickComplexRow([anyang], "건영(3차)", "서울 노원구");
  assert.equal(miss.row, null);
  assert.equal(miss.regionMiss, true, "시군구로 한 번 더 찾게 신호");
  /* 시군구로 다시 찾은 후보 — 지역이 맞으면 잡는다 */
  const nowon = row("건영3차", "서울특별시", "노원구", "서울특별시 노원구 중계동");
  assert.equal(pickComplexRow([anyang, nowon], "건영(3차)", "서울 노원구").row, nowon);
  assert.equal(districtTokenOf("서울 노원구 중계동"), "노원구");
  assert.equal(districtTokenOf("안양시 동안구"), "동안구");
  assert.equal(districtTokenOf("평촌"), null);
  /* 별칭 지역(행정 이름 없음) + 이름이 똑같은 유일 후보는 종전대로 받는다 */
  assert.equal(pickComplexRow([anyang], "꿈마을건영3차", "평촌").row, anyang);
  /* 행정 이름이 어긋나면 이름이 같아도 남의 단지 */
  assert.equal(pickComplexRow([anyang], "꿈마을건영3차", "서울 노원구").row, null);
  /* 지역이 없으면 첫 이름 일치 */
  assert.equal(pickComplexRow([anyang], "꿈마을건영3차", "").row, anyang);
  const src = read("lib/newui/complex-link.ts");
  assert.match(src, /\["complex-href-v3"\]/, "굳은 오연결 캐시를 비우는 키");
  assert.match(strip(src), /const narrowed = await searchComplexes\(query, district, 10\);/);
});

test("[1232 · F2] 판단 카드 — 단추 옆 사실 칩(좋았던 점 · 주의할 점 · 미확인) 없음 · 약한 축 캡션은 판단 줄에 없을 때만 · 레이더 그대로", () => {
  const card = strip(read("app/notes/[id]/NoteVerdictCard.tsx"));
  assert.doesNotMatch(card, /좋았던 점 \{p\.goodCount\}|주의할 점 \{p\.cautionCount\}|미확인 \{p\.checklistTotal - p\.checklistDone\}/);
  assert.doesNotMatch(card, /goodCount|cautionCount/);
  assert.match(card, /headline\.includes\(p\.weakestAxis\.label\)/);
  assert.match(card, /\{weakestCaption && <div className="t-caption text-text-3">\{weakestCaption\}<\/div>\}/);
  assert.match(card, /<ScoreRadar items=\{p\.radar\} \/>/, "레이더는 그대로");
  assert.doesNotMatch(strip(read(PAGE)), /goodCount=|cautionCount=/);
});

test("[1232 · F3] 항목 평가 — 레이더와 같은 사실(점수로만 정한 교통)뿐이면 상자 없음 · 빈 '미입력' 상자 없음", () => {
  const page = strip(read(PAGE));
  assert.match(page, /fromScore: !ratedLevel\("교통"\) && s\.transport > 0/);
  assert.match(page, /const showAxes = v\.axes\.some\(\(a\) => !a\.fromScore\) \|\| \(!radarShown && v\.axes\.length > 0\);/);
  assert.match(page, /\{showAxes && \(\s*<div className="flex flex-col gap-1\.5 rounded-lg border border-line bg-surface p-3\.5">\s*<div className="flex items-center gap-1 t-sub font-bold text-text-3">\s*항목 평가/);
  assert.doesNotMatch(page, /· 미입력<\/span>/);
  /* 공유 카드(OG) 배지는 축 그대로 */
  assert.match(page, /badges: ogNoteBadgesParam\(view\.axes\.map/);
});

test("[1232 · F4] 머리 단추 — 보는 사람은 제목 카드 첫 줄(지역 칩 오른쪽) · 작성자는 위 줄 그대로", () => {
  const page = strip(read(PAGE));
  assert.match(page, /\{isOwner && <div className="rise-in mb-4 flex flex-wrap items-center justify-end gap-2">\{headActions\}<\/div>\}/);
  assert.match(page, /\{!isOwner && <div className="flex flex-wrap items-center justify-end gap-2">\{headActions\}<\/div>\}/);
  const chipRow = page.indexOf('<div className="flex flex-wrap items-center justify-between gap-2">');
  assert.ok(chipRow > 0 && chipRow < page.indexOf("{v.oneLiner}"), "제목 위 칩 줄에 단추");
  assert.equal((page.match(/<NoteDetailActions/g) ?? []).length, 1);
});

test("[1232 · F5] 출처 줄 두 줄(출처 · 링크 줄) · 링크 40px · 사진 점 · 크게 보기 · AI 분석에서 보기 40px · 다음으로 줄 44px", () => {
  const page = strip(read(PAGE));
  assert.match(page, /className="inline-flex min-h-10 items-center font-bold text-primary no-underline"\s*>\s*\{v\.regionLabel\} 실거래가 ›/);
  assert.match(page, /<ReportButton postId=\{realNote\.id\} className="min-h-10" \/>/);
  assert.doesNotMatch(page, /<span>·<\/span>/, "줄 첫머리 구분점 없음");
  const car = strip(read("app/notes/[id]/NotePhotoCarousel.tsx"));
  assert.match(car, /className="inline-flex h-10 min-w-\[24px\] items-center justify-center"/); /* [1252 · 7] 폭 24px(폰 눈금 무관) */
  assert.match(car, /inline-flex min-h-10 items-center rounded-full px-3 t-sub font-bold backdrop-blur-sm/);
  assert.match(strip(read("app/notes/[id]/NoteVerdictCard.tsx")), /tap-line inline-flex min-h-10 items-center self-end/);
  const rel = strip(read("app/notes/[id]/RelatedNotes.tsx"));
  assert.equal((rel.match(/flex min-h-\[44px\] items-center gap-3/g) ?? []).length, 2);
  assert.doesNotMatch(rel, /min-h-12/);
});

test("[1232 · F6] LCP — 진입 연출 시작 불투명도 0.01(맨 끝 블록 · 같은 이름 키프레임을 덮는다)", () => {
  const css = read("app/globals.css");
  const at = css.lastIndexOf("@keyframes riseIn");
  assert.ok(at > css.indexOf("[1232 · F6]"), "파일 끝 [1232 · F6] 블록 안");
  assert.match(css.slice(at), /from \{\s*opacity: 0\.01;\s*transform: translateY\(18px\);/);
  assert.ok(at > css.lastIndexOf("[1230 · B]"), "마지막 블록");
});

test("[1232 · F7] 노트 상세 서버 대기 — 대표 실거래가 · 전문가 마크 · 이어받은 노트를 같은 파도에서", () => {
  const page = strip(read(PAGE));
  const wave = page.slice(page.indexOf("const complexHrefP ="), page.indexOf("if (!realNote.isPublic && !isOwner && !purchasedAccess) notFound();"));
  assert.match(wave, /const verdictPriceP = complexHrefP\.then/);
  assert.match(wave, /verdictPrice, authorExpertBadge, prevLoaded\] = await Promise\.all\(\[/);
  assert.match(wave, /verdictPriceP,\s*expertBadgeP,\s*prevLoadedP,\s*\]\);/);
  assert.doesNotMatch(page, /await resolveComplexPrice\(/);
  assert.doesNotMatch(page, /await loadExpertBadges\(/);
  assert.doesNotMatch(page, /await loadNote\(revisitOf\)/);
  assert.equal((page.match(/resolveComplexHref\(/g) ?? []).length, 1);
});

test("[1232 · F8] 노트 사진 — 이웃 장 미리 받기는 무대를 만진 뒤(또는 첫 장이 아닐 때) · 첫 장 우선순위는 그대로", () => {
  const car = strip(read("app/notes/[id]/NotePhotoCarousel.tsx"));
  assert.match(car, /loading=\{idx === 0 \? "eager" : "lazy"\}\s*\{\.\.\.\(idx === 0 \? \{ fetchPriority: "high" as const \} : \{\}\)\}/);
  assert.match(car, /if \(total < 2 \|\| \(!warm && idx === 0\)\) return;/);
  assert.match(car, /onTouchStart=\{onStageTouchStart\}\s*onPointerEnter=\{warmUp\}\s*onFocus=\{warmUp\}/);
  assert.match(car, /const onStageTouchStart = \(e: React\.TouchEvent\) => \{\s*warmUp\(\);/);
});

test("[1232 · F9] 홈 공개 임장노트 썸네일 — 여섯 장 lazy 해제 · 첫 장만 높은 우선순위", () => {
  const home = strip(read("app/page.tsx"));
  /* [1231] 자동 슬라이드로 10편 — 첫 화면에 보이는 여섯 장만 lazy 해제 */
  assert.match(home, /notes\.slice\(0, 10\)\.map\(\(n, i\) =>/);
  /* [1252 · 1] 그림 맞춤은 homeThumbFit(템플릿 커버는 담고 나머지는 채움) — lazy 해제 · 우선순위는 그대로 */
  assert.match(home, /imgClassName=\{homeThumbFit\(n\.cover\)\} priority=\{i === 0\} eager=\{i < 6\} \/>/);
  const cover = strip(read("app/components/CoverImage.tsx"));
  assert.match(cover, /loading=\{priority \|\| eager \? "eager" : "lazy"\}/);
  assert.match(cover, /\{\.\.\.\(priority \? \{ fetchPriority: "high" as const \} : \{\}\)\}/, "high 는 priority 만");
});

test("[1232 · F10] 노트 상세 — 작성자 · 저장 직후 전용 클라이언트 부품은 따로 받는 청크(라우트 번들에 정적 import 없음)", () => {
  const page = strip(read(PAGE));
  for (const m of ["@/app/components/AiFeedbackButtons", "../ai-retry-button", "../AiPendingCard", "@/app/components/CompareTrayButton"]) {
    assert.ok(!page.includes(`from "${m}"`), m);
  }
  assert.match(page, /AiFeedbackButtonsLazy as AiFeedbackButtons, AiPendingCardLazy as AiPendingCard, AiRetryButtonLazy as AiRetryButton, CompareTrayButtonLazy as CompareTrayButton \} from "\.\.\/NoteLazyParts";/);
  const lazy = read("app/notes/[id]/NoteLazyParts.tsx");
  for (const m of ['"@/app/components/AiFeedbackButtons"', '"./ai-retry-button"', '"./AiPendingCard"', '"@/app/components/CompareTrayButton"']) {
    assert.ok(lazy.includes(`import(${m})`), m);
  }
  assert.doesNotMatch(lazy, /ssr: false/);
});
