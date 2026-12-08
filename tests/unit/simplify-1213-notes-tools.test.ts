/* [1213 간결] 소유자 2026-11-29 — "1줄 이상은 1줄로, 중복은 하나로, 표현은 간결하게, 내용은 직관적으로" ·
 * "기능 레이어가 너무 깊게 들어가지 않도록"(모든 기능 2탭 안 · 접힘 안의 접힘 금지).
 * 범위: 임장노트(목록 · 상세 · 쓰기) · AI 결과(ResultView · VerdictCard · 공유 결과) · 계산기(대출 · 살까 빌릴까) · 마이.
 *  5  노트 분석 3탭 → 머리 탭 한 줄 [전체 · 내 노트 · 분석](분석 = /notes/analysis 링크 · 2탭)
 *  7  AI 결과 근거 접힘 + 자세히 접힘 → 자세히 하나(근거 목록은 그 안 맨 위) · VerdictCard 접힘 둘 → 하나
 *  8  살까 빌릴까 — 자세한 조건 접힘 → 조건 칸 · 결과 숫자 셋(월 부담 · 총비용 차이 · 손익분기) · 계산 가정 → 푸터 각주
 *     대출 계산기 — 결과 숫자 셋(월 상환 · 총이자 · 필요 현금) · 근거 문장 → 푸터 각주
 *  9  마이 첫 화면 — 알림 · 저장 조건 바로가기(개수 배지)
 *  44 노트 카드 — 사진 · 제목 · 점수(발췌 · 배지 줄 없음)
 *  45 노트 쓰기 단계 — 번호 + 이름("1/3 위치와 방문 정보")
 *  46 노트 상세 — 판단 한 줄 + 점수 막대(점수 세 번 · AI 요약 두 번 → 한 번)
 *  49 마이 메뉴 — 이름 + 배지(설명 줄 없음) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("5 · 노트 머리 탭 한 줄 — 전체 · 내 노트(로그인) · 분석 링크 · 옛 '분석·비교 ›' 링크 없음", () => {
  const feed = strip(read("app/notes/notes-feed-client.tsx"));
  assert.match(feed, /\{ value: "public", label: "전체" \}/);
  assert.match(feed, /\{ value: "mine", label: "내 노트" \}/);
  assert.match(feed, /<div className="seg" role="group" aria-label="노트 범위">/);
  assert.match(feed, /TAB_OPTIONS\.filter\(\(o\) => loggedIn \|\| o\.value === "public"\)/);
  const row = feed.slice(feed.indexOf('aria-label="노트 범위"'), feed.indexOf('aria-label="노트 범위"') + 900);
  assert.match(row, /href="\/notes\/analysis"[\s\S]*분석/, "분석 탭 = /notes/analysis 링크(고아 화면 아님)");
  assert.doesNotMatch(feed, /분석·비교 ›/);
  assert.doesNotMatch(feed, /<Segmented<NotesTab>/);
});

test("44 · 노트 카드 — 사진 · 제목 · 점수(발췌 · 배지 줄은 걷음, 링크 · 이름표는 그대로)", () => {
  const feed = strip(read("app/notes/notes-feed-client.tsx"));
  const card = feed.slice(feed.indexOf("function PostCard("), feed.indexOf("function RoundGroupCard("));
  assert.ok(card.length > 100);
  assert.doesNotMatch(card, /n\.excerpt/);
  assert.doesNotMatch(card, /<NoteBadges n=\{n\} \/>/);
  /* [1218 · 15] 카드 전체가 링크 하나 */
  assert.match(card, /<Link\s+href=\{detailHref\}/);
  /* [1219 · 2] 점수 배지는 구간 색 부품(ScoreBadge · "점" 접미는 부품이 붙인다) */
  assert.match(card, /<ScoreBadge score=\{n\.score\} \/>/);
  assert.match(card, /<PostMedia n=\{n\} priority=\{priority\} \/>/);
});

test("45 · 노트 쓰기 — 단계는 번호 + 이름만 · 체크 칸은 개수만", () => {
  const form = read("app/notes/new/NoteForm.tsx");
  assert.match(form, /`\$\{step\}\/\$\{NOTE_STEPS\.length\} \$\{STEP_TITLE\[step\]\}`/);
  assert.doesNotMatch(form, /`\$\{step\}단계 · \$\{STEP_TITLE\[step\]\} · /);
  assert.doesNotMatch(strip(form), /고른 항목만 점수 반영 ·/);
  assert.doesNotMatch(form, /저장은 한 번 더 누르면 돼요/);
});

test("46 · 노트 상세 — 판단 한 줄 + 점수 막대 · 링(ScoreRing) 없음 · 점수 기준은 푸터 · AI 요약은 한 번", () => {
  const card = read("app/notes/[id]/NoteVerdictCard.tsx");
  const c = strip(card);
  assert.doesNotMatch(c, /ScoreRing/);
  assert.match(c, /aria-label=\{scoreText\}/);
  assert.match(c, /style=\{\{ width: `\$\{Math\.max\(0, Math\.min\(100, p\.totalScore\)\)\}%` \}\}/);
  assert.match(c, /<FooterNote label="기록 점수">/);
  /* [1218 · 21 → 되돌림] 소유자 "이건 그대로" — 축 점수 레이더 유지 */
  assert.match(c, /<ScoreRadar items=\{p\.radar\} \/>/, "축 점수(레이더)는 그대로");
  /* 띠 칩(점수) · 캡션(점수 · 기준) · 링이 같은 점수를 세 번 말하던 자리 */
  assert.equal((c.match(/scoreText/g) ?? []).length, 2, "정의 + 막대 aria 한 곳");
  const page = read("app/notes/[id]/(index)/page.tsx");
  assert.match(page, /verdict=\{reportVerdict \?\? \(hasLlmAi \? v\.aiInline : v\.aiSummary\)\}/);
  assert.match(page, /\) : hasLlmAi && !reportVerdict \? null/);
});

test("7 · AI 결과 — 접힘은 자세히 보기 하나(근거 목록은 그 안) · VerdictCard 접힘 하나 · 공유 결과 고지는 푸터", () => {
  const rv = read("app/analysis/ai/[tool]/ResultView.tsx");
  const ev = rv.slice(rv.indexOf("function EvidenceCard("), rv.indexOf("export function ResultView("));
  assert.doesNotMatch(ev, /<details/);
  const body = rv.slice(rv.indexOf("export function ResultView("));
  assert.match(body, /<Details[\s\S]{0,400}hideEvidence\s*>\s*<EvidenceCard [^>]*\/>\s*<\/Details>/);
  /* 결과 본문의 <details> 는 FoldCard(실거래 흐름) · Details 둘뿐 — 근거 접힘이 따로 서지 않는다 */
  assert.equal((strip(rv).match(/<details\b/g) ?? []).length, 2);
  const vc = read("app/analysis/ai/[tool]/VerdictCard.tsx");
  assert.equal((strip(vc).match(/<details\b/g) ?? []).length, 1, "데이터 출처 · 달라지는 경우 → 접힘 하나");
  assert.match(vc, /근거 \{verdict\.evidence\.length\}곳/);
  const share = read("app/analysis/ai/r/[id]/page.tsx");
  assert.match(share, /<FooterNote label="공유 결과"/);
  assert.match(share, /투자 권유 아님/);
});

test("8 · 살까 빌릴까 — 조건 칸(접힘 없음) · 숫자 셋 · 계산 가정은 푸터 · 항목 표만 접힘", () => {
  const rb = read("app/calculator/rent-vs-buy/RentVsBuyClient.tsx");
  const c = strip(rb);
  assert.equal((c.match(/<details\b/g) ?? []).length, 1, "항목별 표 하나");
  assert.match(c, /<h3 id="rb-cond"[^>]*>조건<\/h3>/);
  for (const k of ['k: "월 부담"', 'k: "총비용 차이"', 'k: "손익분기"']) assert.ok(c.includes(k), k);
  assert.match(c, /\{keyNumbers\.map\(\(n\) =>/);
  assert.match(c, /<FooterNote label="계산 가정">/);
  assert.match(c, /\.\.\.result\.assumptions/, "가정 글은 지우지 않고 자리만");
  assert.doesNotMatch(c, /conclusionFacts/);
});

test("8 · 대출 계산기 — 결과 숫자 셋(월 상환 · 총이자 · 필요 현금) · 근거 문장은 푸터", () => {
  /* [1254 · 번들] 결과 카드는 따로 받는 청크(LoanResults)로 옮겼다 — 마크업 그대로 */
  const c = strip(read("app/calculator/LoanResults.tsx"));
  const grid = c.slice(c.indexOf('<dl className="m-0 grid grid-cols-3'), c.indexOf("{breakdown && ("));
  const at = ["월 상환", "총이자", "필요 현금"].map((k) => grid.indexOf(k));
  for (const i of at) assert.ok(i > 0);
  assert.ok(at[0] < at[1] && at[1] < at[2]);
  assert.doesNotMatch(c, /<dt>총 이자 \(/, "총이자는 숫자 칸 하나(세부 줄에서 뺐다)");
  assert.match(c, /<FooterNote label="대출 계산"/);
});

test("9 · 49 · 마이 첫 화면 — 알림 · 저장 조건 바로가기(배지) · 메뉴 설명 줄 없음", () => {
  const hub = read("app/my/MyHubView.tsx");
  const c = strip(hub);
  /* [1218] 첫 화면 두 칸(알림 · 저장 조건) → 「더 보기」 목록 맨 위 두 줄(배지 그대로) — 첫 화면은 숫자 칸 셋만(1218 · 40) */
  assert.doesNotMatch(c, /<nav aria-label="알림 · 저장 조건"/);
  assert.match(c, /href: "\/notifications"/);
  assert.match(c, /href: "\/my\/watchlist\?tab=searches"/);
  const more = c.slice(c.indexOf('<SectionHead title="더 보기" />'));
  assert.ok(more.indexOf('label: "알림"') > 0 && more.indexOf('label: "알림"') < more.indexOf('label: "설정"'), "더 보기 맨 위");
  assert.doesNotMatch(c, /desc: "/, "메뉴 = 이름 + 배지");
  assert.match(c, /badge: "200P"/);
  assert.match(c, /badge: "300P"/);
  const page = read("app/my/(index)/page.tsx");
  assert.match(page, /toLoaded\(listSavedSearches\(email\), warn\("저장 검색"\)\)/);
  assert.match(page, /savedSearchCount: savedSearchesLoaded\.ok \? loaded\(savedSearchesLoaded\.value\.length\) : \{ ok: false \}/);
});

test("49 · 마이 하위 화면 — 안내 문장(~해요 두세 줄) → 짧은 한 줄 · 법적 고지는 푸터", () => {
  const consult = read("app/my/consultations/page.tsx");
  assert.doesNotMatch(consult, /보통 1~2일 안에 답이 와요/);
  assert.match(consult, /<FooterNote label="상담"/);
  assert.match(consult, /최종\s+책임은 이용자 본인에게 있습니다/, "고지 글은 그대로");
  const settings = read("app/my/settings/SettingsClient.tsx");
  assert.doesNotMatch(settings, /JSON 파일\s+하나로 내려받아요/);
  assert.match(settings, /<FooterNote label="내보내기 항목">/);
  assert.doesNotMatch(read("app/my/settings/RecordPrefsTab.tsx"), /변경 즉시 저장돼요/);
  assert.doesNotMatch(read("app/my/points/ReferralSection.tsx"), /초대가 성사될 때마다 나와 친구 모두 300P가 적립돼요/);
});
