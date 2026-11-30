/* [1218 · 문구 B] 소유자 2026-11-30 "중복 글자 · 2줄 이상 설명 · 참조글 · 주석 등은 최소화하거나 푸터로 이동시켜서 간결하게 보이도록".
 *  담당 절반(마이 · 구독 · 결제 · 매물 · 개발물건 · 가이드 · 안전 · Q&A · 크리에이터 · 프로 · 위젯 · 리포트 · 지원 등):
 *  화면 한국어 문장(JSX 글 · desc/sub/hint/note/footnote 류 prop) 40자 넘는 것 0 — 기준 · 면책 · 출처는 FooterNote(푸터 "이 화면의 기준 · 출처")로.
 *  매물 광고 매체 고지 · 결제 단추 곁 결제·해지 조건은 자리 그대로 · 줄이기만(눌러야 보이면 안 되는 고지). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "../../scripts/check-simple-ui.mjs";

const read = (p: string) => readFileSync(p, "utf8");

/** 이 묶음이 맡은 app/ 아래 — 다른 묶음(지도 · 단지 · 지역 · 분석 등)과 법률 · 관리자 · API 는 뺀다 */
const OTHER = [
  "app/analysis", "app/calculator", "app/complex", "app/map", "app/region", "app/dong", "app/town", "app/redevelopment",
  "app/notes", "app/page.tsx", "app/components", "app/tx", "app/apply", "app/auctions", "app/news", "app/supply",
  "app/imjang", "app/glossary", "app/search", "app/layout.tsx",
  "app/admin", "app/api", "app/ops", "app/legal", "app/terms", "app/privacy", "app/methodology", "app/data-sources", "app/developers",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith(".tsx")) out.push(p.split("\\").join("/"));
  }
  return out;
}

/** 제네릭 꺾쇠(useState<T>("…"))가 글 조각처럼 잡히는 코드 자리 — 화면 글이 아니다 */
const CODE_FRAGMENT = /useState$|^\("[^"]*"\);/;

test("화면 문장 40자 이하 — 담당 화면 전체(글 · 설명 prop)", () => {
  const long: string[] = [];
  for (const f of walk("app")) {
    if (OTHER.some((s) => f.startsWith(s))) continue;
    const s = stripComments(read(f));
    for (const m of s.matchAll(/>([^<>{}]+)</g)) {
      const t = m[1].replace(/\s+/g, " ").trim();
      if (!/[가-힣]/.test(t) || CODE_FRAGMENT.test(t)) continue;
      if ([...t].length > 40) long.push(`${f}: ${t}`);
    }
    for (const m of s.matchAll(/(?:desc|description|sub|hint|caption|note|helper|footnote)=\{?["`]([^"`]{10,})["`]/g)) {
      if (/[가-힣]/.test(m[1]) && [...m[1]].length > 40) long.push(`${f} [prop]: ${m[1]}`);
    }
  }
  assert.deepEqual(long, []);
});

test("기준 · 면책 · 출처 → 푸터 각주(글 유지 · 자리만)", () => {
  const moved: Array<[string, RegExp]> = [
    ["app/agent/page.tsx", /<FooterNote label="에이전트"[^>]*>\s*수도권 실거래 기준/],
    ["app/digest/archive/page.tsx", /<FooterNote label="아카이브"[^>]*>\s*주 = 한국시간 월~일 · 주소는 그 주 월요일 날짜/],
    ["app/digest/archive/page.tsx", /<FooterNote label="보관"[^>]*>\s*진행 중인 주 · \{MIN_ITEMS\}건 미만 주 제외 · 최근 \{ARCHIVE_WEEKS\}주 보관/],
    ["app/guides/[slug]/page.tsx", /<FooterNote label="가이드"[^>]*>\s*일반 안내 · 매물·투자 권유 아님/],
    ["app/guides/contract/page.tsx", /<FooterNote label="가이드"[^>]*>\s*일반 정보 · 법률·세무 자문 아님/],
    ["app/guides/regulations/page.tsx", /<FooterNote label="가이드"[^>]*>\s*일반 정보 · 법률·세무 자문 아님/],
    ["app/qna/[id]/page.tsx", /<FooterNote label="답변"[^>]*>\s*이용자 개인 의견 · 정확성 보장 없음/],
    ["app/my/creator/creator-client.tsx", /<FooterNote label="협찬 라벨">미표시 확인 시 노출 제한<\/FooterNote>/],
    ["app/my/expert-profile/ExpertPromoEditor.tsx", /<FooterNote label="홍보 노출">/],
    ["app/pro/page.tsx", /<FooterNote label="중개사 도구">국토교통부 실거래 기준<\/FooterNote>/],
    ["app/widget/page.tsx", /<FooterNote label="위젯">출처 · 국토교통부 실거래 신고 자료<\/FooterNote>/],
    ["app/reports/(index)/page.tsx", /신고 기한\(계약 후 30일\) 전인 달은 잠정치/],
  ];
  for (const [f, re] of moved) assert.match(read(f), re, f);
});

test("눌러야 보이면 안 되는 고지는 제자리 — 매물 광고 매체 · 결제 · 해지 조건", () => {
  const detail = stripComments(read("app/listings/[id]/page.tsx"));
  assert.match(detail, /<p className="m-0">내집나우는 광고 매체 · 중개는 등록한 개업공인중개사<\/p>/);
  assert.match(detail, /검수는 형식 확인\(진위 보증 아님\)/);
  for (const f of ["app/listings/page.tsx", "app/listings/new/page.tsx"]) {
    assert.match(stripComments(read(f)), /<p className="m-0">검수는 형식 확인\(진위·권리 보증 아님\) · 내집나우는 광고 매체<\/p>/, f);
  }
  assert.doesNotMatch(read("app/listings/[id]/page.tsx"), /FooterNote/, "매물 상세 고지는 푸터로 보내지 않는다");
  const sub = stripComments(read("app/my/subscription/page.tsx"));
  assert.match(sub, /<b className="text-ink">자동결제 해지<\/b>는 위에서 즉시 · 다음 결제일부터 미청구 · 만료일까지 이용/);
  const enroll = stripComments(read("app/subscription/billing/BillingEnrollClient.tsx"));
  assert.match(enroll, /같은 금액 자동결제 · 카드번호는 토스페이먼츠에만/);
  /* 심사 고정 — 결제 결과 오류 제목은 그대로 */
  assert.match(read("app/payment/error.tsx"), /title="결제 결과 화면에 문제가 생겼어요"/);
});

test("같은 말 한 번 — 머리와 고지가 같은 사실을 되풀이하지 않는다", () => {
  const cr = stripComments(read("app/creators/page.tsx"));
  assert.ok(cr.includes("<li>· 판매 수익 규모는 보장하지도, 전망으로 제시하지도 않습니다.</li>"));
  assert.doesNotMatch(cr, /수익을 약속하지 않습니다/, "고지사항 첫 줄이 말한다");
  const dev = stripComments(read("app/dev-deals/new/page.tsx"));
  assert.doesNotMatch(dev, /소개·매칭만 담당/, "아래 고지(계약·정산 미관여)가 말한다");
  const pm = stripComments(read("app/subscription/payment-methods/page.tsx"));
  assert.equal((pm.match(/서버에 저장 안 함|서버 저장 안 함/g) ?? []).length, 1);
  const missions = stripComments(read("app/my/points/MissionsSection.tsx"));
  assert.ok(missions.includes("3가지 완료 시 완주 보너스 200P · 1회"));
  assert.doesNotMatch(missions, /시작 체크리스트와 같은 항목/);
});
