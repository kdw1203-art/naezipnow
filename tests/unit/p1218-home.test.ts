/* [1218 · 1–5] 소유자 승인 단순화 — 홈.
   1 노트 카드의 장식 "쓰는 순서" 걷음 · 2 검색 아래 링크 하나(처음 = 임장 가이드 · 다시 = 내 노트, 마운트 뒤 전환)
   3 공개 노트 썸네일 아래 = 단지 이름(지역은 aria-label) · 4 제안 0건이면 "이름으로 바로 쓰기" 한 줄
   5 내 최근 노트 = 정사각 썸네일 셋 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

test("[1218 · 1] 홈 노트 카드 — 쓰는 순서 목록 없음 · 검색 한 덩이", () => {
  const page = strip(read("app/page.tsx"));
  assert.doesNotMatch(page, /HOME_NOTE_STEPS/);
  assert.doesNotMatch(page, /쓰는 순서/);
  assert.doesNotMatch(page, /md:grid-cols-\[minmax\(0,1fr\)_240px\]/);
  assert.match(page, /<NoteStartSearch \/>/);
});

test("[1218 · 2] 검색 아래 링크 하나 — 처음 온 사람 임장 가이드 · 다시 온 사람 내 노트 · 첫 그림은 고정", () => {
  /* [1227] 소유자 "내 노트 위치가 이상해" — 링크는 노트 쓰기 카드 아래에서 "임장노트" 제목 줄 오른쪽(HomeNoteHeadLink)으로 옮겼다. 규칙은 그대로 */
  const src = strip(read("app/components/home/HomeNoteHeadLink.tsx"));
  assert.match(strip(read("app/page.tsx")), /<HomeNoteHeadLink \/>/);
  assert.doesNotMatch(strip(read("app/components/home/NoteStartSearch.tsx")), /href="\/imjang"|내 노트/);
  assert.match(src, /import \{ useRecentComplexes \} from "@\/app\/components\/RecentComplexes";/);
  assert.match(src, /import \{ getSessionLite \} from "@\/lib\/client\/session-lite";/);
  assert.match(src, /const \[authed, setAuthed\] = useState\(false\);/, "서버 · 첫 그림은 비로그인 기본값");
  assert.match(src, /const returning = authed \|\| recents\.length > 0;/);
  assert.match(src, /returning \? \(\s*<Link href="\/notes\?tab=mine"[\s\S]*?내 노트[\s\S]*?\) : \(\s*<Link href="\/imjang"[\s\S]*?임장 가이드/);
  assert.doesNotMatch(src, /href="\/notes\/templates"/);
  /* 링크 사이 점(·) 구분자가 없다 — 한 줄 하나 */
  assert.doesNotMatch(src, /<span aria-hidden="true"[^>]*>·<\/span>/);
});

test("[1218 · 3] 공개 노트 썸네일 아래 = 단지 이름 · 지역은 낭독 전용([1253 · 43] aria-label → sr-only)", () => {
  const page = strip(read("app/page.tsx"));
  /* [1235] 썸네일 아래 이름은 공용 규칙(HOME_THUMB_NAME) */
  assert.match(page, /<span className=\{HOME_THUMB_NAME\}>\{n\.aptName\}<\/span>/);
  assert.doesNotMatch(page, /<span className="truncate px-0\.5 t-caption text-text-3">\{n\.region\}<\/span>/);
  /* [1253 · 43] 의도한 변경 — aria-label 이 보이는 단지 이름을 덮어 낭독 이름과 달랐다(label-content-name-mismatch).
     이름 = 보이는 단지 이름 + sr-only(제목 · 지역 · 점수) · 카드가 sr-only 의 기준 상자(relative) */
  assert.doesNotMatch(page, /aria-label=\{`\$\{n\.title\}/);
  assert.match(page, /<span className="sr-only">\s*\{` · \$\{n\.title\} · \$\{n\.region\} · 기록 점수 \$\{n\.score\}`\}\s*<\/span>/);
  assert.match(page, /<Link href=\{`\/notes\/\$\{n\.id\}`\} className="press relative flex flex-col gap-1 no-underline">/);
  const data = read("lib/newui/home-data.ts");
  assert.match(data, /aptName: homeNoteAptName\(n\),/);
  /* home-data 는 next/cache 를 물어 시험에서 못 부른다 — 자르는 정규식을 원문에서 꺼내 실제 제목 꼴에 대 본다 */
  assert.match(data, /const apt = n\.aptName\?\.trim\(\);\s*if \(apt\) return apt;/, "apt_name 이 있으면 그것");
  assert.match(data, /return head \|\| n\.region;/, "못 얻으면 지역");
  const lit = data.match(/const head = n\.title\.split\((\/.+?\/)\)\[0\]/);
  assert.ok(lit, "제목 앞머리 정규식");
  const re = new RegExp(lit![1].slice(1, -1));
  const head = (t: string) => t.split(re)[0]?.trim();
  assert.equal(head("헬리오시티 [84㎡] 임장노트 · 2026년 11월"), "헬리오시티");
  assert.equal(head("e편한세상다산 실거래가·시세(Lab #120)"), "e편한세상다산");
  assert.equal(head("반포자이 임장노트 · 2026년 3월"), "반포자이");
});

test("[1218 · 4] 제안 0건(조회 끝) → '이름으로 바로 쓰기' 한 줄", () => {
  const src = strip(read("app/components/home/NoteStartSearch.tsx"));
  assert.match(src, /const \[doneQ, setDoneQ\] = useState\(""\);/);
  assert.match(src, /\{items\.length === 0 && doneQ\.length >= 2 && doneQ === q\.trim\(\) && \(/);
  assert.match(src, /href=\{noteNewHref\(\{ name: doneQ \}\)\}/);
  assert.match(src, /‘\{doneQ\}’ 이름으로 바로 쓰기 ›/);
  /* 끊긴 조회(다음 글자)는 끝남으로 치지 않는다 */
  assert.match(src, /name !== "AbortError"/);
});

test("[1218 · 5] 내 최근 노트 = 썸네일 셋(coverUrl · 없으면 무채 칸) · 전체 ›", () => {
  const src = strip(read("app/components/home/HomeMine.tsx"));
  /* [1226] 소유자 PC 캡처 "정리정돈" — PC 는 공개 임장노트와 같은 6칸(한 장이 300px 로 커지던 것) */
  assert.match(src, /<ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 md:grid-cols-6 md:gap-3">/);
  /* [1235] 모서리 rounded-2xl(홈 공용 규칙과 같은 꼴) */
  /* [1252 · 1] 공개 노트 줄과 같은 공용 틀(HOME_THUMB · 4:5) */
  assert.match(src, /<span className=\{HOME_THUMB\} aria-hidden="true">/);
  assert.match(src, /\{n\.coverUrl \? \(\s*<CoverImage src=\{n\.coverUrl\}/);
  assert.match(src, /href="\/notes\?tab=mine"[^>]*>\s*전체 ›/);
  assert.match(src, /const SHOW = 3;/);
  /* 응답 모양 — FeedNote.coverUrl */
  assert.match(read("lib/notes/feed-note.ts"), /coverUrl\?: string \| null;/);
});
