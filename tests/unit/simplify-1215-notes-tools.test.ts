/* [1215 간결] 소유자 2026-11-29 — "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결 · 내용은 직관" · "기능은 2번 안에 · 접기 안에 접기 없음".
 * 범위: 임장노트(목록 · 상세 · 쓰기 · 공유 카드 · 회차 비교) · 계산기(묶음 칩 · 살까 빌릴까) · 비교 입구(/analysis/compare · /decide).
 *  15 노트 머리 탭 [전체 · (내 노트) · 분석] — 분석 링크도 단추와 같은 꼴(세로 가운데 · tap-line 음수 여백 없음)
 *  16 "임장 가이드 ›" — 머리에서 빈 상태 · 목록 끝(폰 · 태블릿) · 왼쪽 레일(lg+)로
 *  17 정렬(최신 · 점수순) 한 줄 — 보기 전환(피드 · 목록 · 격자)과 기억 열쇠를 걷고 피드 하나
 *  18 노트 카드 사진 — 두 장 나란히 + 좌우 단추 + "1–2 / 8" → 대표 한 장 + 장수 배지
 *  19 계산기 칩 줄 — "이어서 결정 카드 › 여정 › 실거래가 게임 ›" 둘째 줄 → 같은 칩 줄 끝
 *  20 살까 빌릴까 — 절차 줄(StepLine) 없음 · 한 화면 입력
 *  21 단지 검색 기본 · "직접 입력"은 작은 글자 단추 하나
 *  36 노트 쓰기(한 화면) — 사진 먼저, 위치 · 글은 나중
 *  38 공유 카드 — 완성본 3벌 · 색상 테마 고르기 없음(양식 하나)
 *  39 노트 상세 — 같은 단지 회차 2건 이상이면 머리에 "회차 비교 N회 ›" · 1건이면 비교 링크 없음
 *  40 노트 찾기 — 단지 · 지역(검색) · 점수(정렬)만. 내 노트 필터의 판단 · 기간 줄 없음
 *   2 비교 입구 하나 — /analysis/compare · /notes/compare · /decide 가 같은 "비교" 탭 줄(COMPARE_TABS) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const FEED = "app/notes/notes-feed-client.tsx";

test("15 · 노트 머리 탭 한 줄 — 분석 링크는 단추와 같은 꼴(세로 가운데 · 터치 40px) · tap-line 없음", () => {
  const f = strip(read(FEED));
  const at = f.indexOf('aria-label="노트 범위"');
  assert.ok(at > 0);
  const row = f.slice(at, f.indexOf("</div>", at));
  assert.match(row, /href="\/notes\/analysis"\s+className="inline-flex items-center justify-center rounded-full px-3 t-sub font-bold text-text-3 no-underline hover:text-primary pointer-coarse:min-h-10 pointer-coarse:min-w-10"/);
  assert.doesNotMatch(row, /tap-line/, "음수 여백(tap-line)이 터치 기기에서 링크를 한 줄 위로 띄웠다");
});

test("16 · 임장 가이드 — 머리에 없음 · 빈 상태 · 목록 끝(lg 아래) · 왼쪽 레일에 있음(고아 화면 아님)", () => {
  const f = strip(read(FEED));
  const head = f.slice(f.indexOf("<PageHead"), f.indexOf("activeLoadError && ("));
  assert.ok(head.length > 100);
  assert.doesNotMatch(head, /\/imjang/, "머리에서 내렸다");
  assert.ok((f.match(/href="\/imjang"/g) ?? []).length >= 3, "레일 · 빈 상태 · 목록 끝");
  /* [1218 · 18] 내 노트 0건은 "30초 노트 쓰기" 하나 — 임장 가이드는 공개 빈 상태 바로 아래 */
  assert.match(f, /title="공개된 임장노트 없음"[\s\S]{0,600}<Link href="\/imjang"/, "빈 상태 바로 아래");
  assert.match(f, /<p className="m-0 text-center t-caption lg:hidden">\s*<Link href="\/imjang"/);
});

test("17 · 정렬 한 줄 — 보기 전환 · 표 · 격자 · 기억 열쇠 없음 · 피드 하나(10장씩)", () => {
  const f = strip(read(FEED));
  for (const re of [/aria-label="(피드|목록) 보기"/, /ViewMode|DeskView/, /nz_notes_(desk|phone)_view/, /function (NotesTable|GridTile|GridGlyph|FeedGlyph|ListGlyph|firstTapExpands)/, /localStorage/]) {
    assert.doesNotMatch(f, re, String(re));
  }
  assert.match(f, /<div role="group" aria-label="정렬"/);
  assert.match(f, /const FILTERS = \["최신", "점수순", "내 관심 지역"\] as const;/);
  assert.match(f, /visible\.slice\(0, feedCap\)\.map\(\(n, i\) =>/);
  assert.match(f, /<PostCard n=\{n\} priority=\{i === 0\} \/>/);
});

test("18 · 노트 카드 사진 — 대표 한 장 · 좌우 단추 · 쪽수 없음 · 장수 배지(자료/사진)", () => {
  const f = strip(read(FEED));
  const media = f.slice(f.indexOf("function PostMedia("), f.indexOf("function PostCard("));
  assert.ok(media.length > 100);
  assert.match(media, /const src = n\.coverUrl \?\? \(n\.photos \?\? \[\]\)\.find\(Boolean\) \?\? null;/);
  assert.equal((media.match(/<CoverImage\b/g) ?? []).length, 1);
  assert.doesNotMatch(media, /이전 쪽|다음 쪽|grid-cols-2|useState/);
  /* [1217 · 썸네일 목록] 4:3 큰 사진 → 왼쪽 정사각 썸네일(홈과 같은 object-cover) · 장수 배지는 썸네일 위 작게 */
  assert.match(media, /aspect-square w-24/);
  assert.match(media, /object-cover/);
  /* [1249] owner-approved — 디자인 7: Lab 의 "자료" 배지는 걷고 실사진만 "사진 N" */
  assert.match(media, /!n\.lab && \(n\.photoCount \?\? 0\) >= 2/);
  assert.doesNotMatch(media, /"자료"/);
  const card = f.slice(f.indexOf("function PostCard("), f.indexOf("function RoundGroupCard("));
  assert.ok(card.indexOf("<PostMedia") < card.indexOf("line-clamp-2"), "썸네일 왼쪽 · 제목 오른쪽");
  assert.doesNotMatch(card, /shadow-\[/, "테두리 하나");
});

test("40 · 노트 찾기 — 검색은 단지 · 지역 · 내 노트 필터는 정렬(최신 · 점수순) · 지역만", () => {
  const f = strip(read(FEED));
  assert.match(f, /placeholder="단지 · 지역"/);
  const bar = strip(read("app/notes/mine-filter-bar.tsx"));
  assert.match(bar, /<Row label="정렬">/);
  assert.match(bar, /<Row label="지역">/);
  assert.doesNotMatch(bar, /<Row label="판단">|<Row label="기간">|DECISION_FILTER_LABEL|MINE_PERIOD_OPTIONS/);
  assert.match(bar, /const SORT_OPTIONS = MINE_SORT_OPTIONS\.filter\(\(o\) => o\.value !== "visit"\);/);
});

test("19 · 계산기 — 칩 줄 하나(결정 카드 · 여정 · 실거래가 게임도 같은 줄) · 둘째 줄 없음", () => {
  const nav = strip(read("app/calculator/CalculatorNav.tsx"));
  assert.match(nav, /const ALL = \[\.\.\.CALCULATORS, \.\.\.EXTRAS\];/);
  assert.match(nav, /\{ALL\.map\(\(c\) =>/);
  for (const h of ['"/decide"', '"/journey"', '"/quiz"']) assert.ok(nav.includes(h), h);
  assert.doesNotMatch(nav, /이어서|<p className/);
  assert.equal((nav.match(/<nav\b/g) ?? []).length, 1);
});

test("20 · 21 · 살까 빌릴까 — 절차 줄 없음 · 단지 검색 기본 · '직접 입력'은 작은 글자 단추", () => {
  const rb = strip(read("app/calculator/rent-vs-buy/RentVsBuyClient.tsx"));
  assert.doesNotMatch(rb, /StepLine|매매가·전세 입력"/);
  assert.doesNotMatch(rb, /aria-label="입력 방식"|const MODES/);
  assert.match(rb, /useState<Mode>\("search"\)/);
  assert.match(rb, /className="tap-line t-sub font-bold text-primary"\s*>\s*\{mode === "search" \? "직접 입력" : "단지 검색"\}/);
});

test("36 → [1217] 30초 노트 한 화면 — 단지 → 별점 · 한 줄 → 사진 → 항목 탭 → 저장(DOM 순서)", () => {
  const form = strip(read("app/notes/new/NoteForm.tsx"));
  const s = form.indexOf("{quickMode && !isEdit && !deviceSaved && (");
  const quick = form.slice(s, form.indexOf("일반 3단계 — 퀵모드가 아닐 때만", s));
  assert.ok(s > 0 && quick.length > 100);
  const at = ["<NoteLocationSearch", 'aria-label="별점"', 'htmlFor="note-quick-memo"', "renderPhotoPickers()", "renderPhotoStrip()", /* [1218 · 7] */ "quickCheckKeys(checks, checksMore).map", 'busyLabel="저장 중"'].map((k) => quick.indexOf(k));
  for (const i of at) assert.ok(i > 0);
  for (let k = 1; k < at.length; k++) assert.ok(at[k - 1] < at[k], `순서 ${k}`);
  /* 저장 조건은 그대로(위치 하나) */
  assert.match(form, /if \(!aptName \|\| !region\) \{\s*setSaveError\("단지·주소를 먼저 검색해 위치를 선택해 주세요\."\);/);
});

test("38 · 공유 카드 — 양식 하나(완성본 3벌 · 색상 테마 고르기 없음) · 장 구성 · 저장은 그대로", () => {
  const studio = strip(read("app/notes/[id]/card/NoteCardStudio.tsx"));
  assert.doesNotMatch(studio, /CARD_PRESETS|CARD_THEMES|완성된 카드 고르기|카드 색상 테마/);
  assert.match(studio, /const theme = getCardTheme\(themeId\);/);
  assert.match(studio, /카드에 담을 장 \(최소 \{MIN_FRAMES\}장\)/);
  assert.match(studio, /body: JSON\.stringify\(\{ themeId, frameIds: selected \}\)/);
});

test("39 · 노트 상세 — 회차 2건 이상이면 머리에 회차 비교 링크 · 1건이면 비교 링크 없음", () => {
  const page = strip(read("app/notes/[id]/(index)/page.tsx"));
  assert.match(page, /\{!v\.lab && v\.visits\.length >= 2 && \(\s*<Link\s+href=\{`\/notes\/compare\?noteId=\$\{encodeURIComponent\(id\)\}`\}/);
  assert.match(page, /회차 비교 \{v\.visits\.length\}회 ›/);
  assert.match(page, /\{v\.visits\.length >= 2 && \(\s*<Link[\s\S]{0,320}회차 전체 비교 ›/);
  /* 머리 링크가 h1 아래 메타 줄 안(판단 카드보다 앞) */
  assert.ok(page.indexOf("회차 비교 {v.visits.length}회") < page.indexOf("<NoteVerdictCard"));
});

test("2 · 비교 입구 하나 — 단지 · 노트 비교와 결정 카드가 같은 COMPARE_TABS 탭 줄 · 노트 비교 머리의 '후보 단지 비교' 칩 없음", () => {
  const uses: Array<[string, string]> = [
    ["app/analysis/compare/page.tsx", '<SectionTabs tabs={COMPARE_TABS} current="/analysis/compare" label="비교"'],
    ["app/decide/DecideClient.tsx", '<SectionTabs tabs={COMPARE_TABS} current="/analysis/compare" label="비교"'],
    ["app/notes/compare/page.tsx", '<SectionTabs tabs={COMPARE_TABS} current="/notes/compare" label="비교"'],
  ];
  for (const [p, needle] of uses) assert.ok(read(p).includes(needle), p);
  /* 노트 비교는 빈 상태 · 결과 화면 둘 다 탭 줄 */
  assert.equal((read("app/notes/compare/page.tsx").match(/tabs=\{COMPARE_TABS\}/g) ?? []).length, 2);
  assert.doesNotMatch(strip(read("app/notes/compare/page.tsx")), />\s*후보 단지 비교\s*</);
  /* 후보 단지 비교 → 결정 카드(다음 걸음)는 그대로 */
  assert.match(read("app/analysis/compare/page.tsx"), /<Link href=\{COMPARE_DECIDE_HREF\}/);
});
