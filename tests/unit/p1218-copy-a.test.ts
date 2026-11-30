/* [1218 · 문구 A] 소유자 지시(11-30) "중복 글자 · 2줄 이상 설명 · 참조글 · 주석 등은 최소화하거나 푸터로 이동시켜서 간결하게".
   범위 A(분석 · 계산기 · 단지 · 지도 · 지역 · 동 · 동네 · 재개발 · 노트 · 홈 · 공용 컴포넌트 · 실거래 · 청약 · 공매 등)의
   보이는 한국어 글 조각(JSX 글 · desc/sub/hint/caption/note 문자열)이 40자를 넘지 않는다.
   기준 · 출처 · 면책 줄은 짧게 줄여 FooterNote(푸터 "이 화면의 기준 · 출처")로 보낸다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { stripComments } from "../../scripts/check-simple-ui.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const code = (p: string) => stripComments(read(p)) as string;

const SCOPE = [
  "app/analysis/", "app/calculator/", "app/complex/", "app/map/", "app/region/", "app/dong/", "app/town/",
  "app/redevelopment/", "app/notes/", "app/page.tsx", "app/components/", "components/", "app/tx/", "app/apply/",
  "app/auctions/", "app/news/", "app/supply/", "app/imjang/", "app/glossary/", "app/search/",
];
/* 글이 아니라 코드 조각이 걸리는 곳(제네릭 useState<…> · 템플릿 식) — 화면 글은 40자 안 */
const CODE_ARTIFACTS = [
  /useState$/,
  /const saveLabel = p\.isEdit/,
  /^\$\{ymRangeShort\(/,
  /^\$\{region\.district\} · ㎡당/,
  /^전세 중앙 \$\{eok\(/,
];

function walk(d: string, out: string[]) {
  for (const n of readdirSync(d)) {
    if (n === "node_modules" || n === ".next") continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith(".tsx")) out.push(p);
  }
}

test("범위 A — 보이는 한국어 글 조각 40자 이하", () => {
  const files: string[] = [];
  walk(join(ROOT, "app"), files);
  walk(join(ROOT, "components"), files);
  const long: string[] = [];
  for (const p of files) {
    const f = relative(ROOT, p);
    if (!SCOPE.some((s) => f === s || f.startsWith(s))) continue;
    const s = stripComments(readFileSync(p, "utf8")) as string;
    const found: string[] = [];
    for (const m of s.matchAll(/>([^<>{}]+)</g)) found.push(m[1].replace(/\s+/g, " ").trim());
    for (const m of s.matchAll(/(?:desc|description|sub|hint|caption|note|helper)=\{?["`]([^"`]{10,})["`]/g)) found.push(m[1].trim());
    for (const t of found) {
      if (!/[가-힣]/.test(t) || [...t].length <= 40) continue;
      if (CODE_ARTIFACTS.some((re) => re.test(t))) continue;
      long.push(`${f}: ${t.slice(0, 60)}`);
    }
  }
  assert.deepEqual(long, []);
});

test("AI 워크벤치 면책 — 보이는 줄은 한 줄 · 자문 아님 조항은 푸터 각주 · 마커 하나", () => {
  const page = code("app/analysis/ai/[tool]/page.tsx");
  assert.equal((page.match(/data-ai-compliance="notice"/g) ?? []).length, 1);
  assert.match(page, /\[AI 서술\] = AI 문장 · 투자 권유 아님 · 판단·책임은 본인/);
  assert.match(page, /<FooterNote label="AI 분석"[^>]*>\s*수익 보장·법률·세무 자문 아님 · 숫자 = 공공데이터 자동 계산\s*<\/FooterNote>/);
});

test("출처 · 면책 줄은 FooterNote 로 — 실거래 단지 · 월간 리포트 · 리포트 열람", () => {
  const tx = code("app/complex/tx/[slug]/page.tsx");
  assert.match(tx, /<FooterNote as="p" className="mt-2 t-sub text-text-3">\s*국토교통부 실거래 신고 기준 · 매물 호가 아님\s*<\/FooterNote>/);
  assert.match(tx, /<FooterNote as="p" className="mt-2 t-sub text-text-3">\s*출처 KB부동산 시세\(공개 자료\) · 참고용\s*<\/FooterNote>/);
  const rep = code("app/region/[id]/report/[ym]/page.tsx");
  assert.match(rep, /<FooterNote label="출처"[^>]*>\s*국토교통부 실거래\(취소 제외\) · 한국부동산원 지수 · 투자 권유 아님\s*<\/FooterNote>/);
  const lib = code("app/town/library/[id]/page.tsx");
  assert.match(lib, /import \{ FooterNote \} from "@\/app\/components\/FooterNote";/);
  assert.match(lib, /<FooterNote label="리포트"[^>]*>\s*작성자 개인 의견 · 판단 책임은 이용자 · 포인트 정산\s*<\/FooterNote>/);
});

test("동별 실거래 — 머리 줄은 숫자만 · 기준(단지 3곳·거래 50건)과 출처는 푸터 두 줄", () => {
  const d = code("app/dong/page.tsx");
  assert.match(d, /· 6개월 매매 <strong className="text-ink">\{n\(totalRecent\)\}건<\/strong>\s*<\/p>/);
  assert.match(d, /<FooterNote[^>]*>\s*단지 3곳·거래 50건 이상인 동 · 지역당 상위 20곳\s*<\/FooterNote>/);
  assert.match(d, /<FooterNote[^>]*>\s*국토교통부 실거래\(해제 제외\) · 매물 호가 아님\s*<\/FooterNote>/);
});

test("같은 화면 겹말 — 단지 호가 점검 각주에 출처 반복 없음 · 시세 그래프 각주는 출처 없이", () => {
  const ask = code("app/complex/[id]/AskingCheckPanel.tsx");
  assert.match(ask, /<FooterNote label="호가 점검">지난 거래 사이 위치 · 적정가 아님 · 층·향 미반영<\/FooterNote>/);
  const trend = code("app/complex/[id]/PriceTrendPanel.tsx");
  assert.doesNotMatch(trend, /국토교통부 실거래가\(해제 신고 제외\) · \$\{caption\}/);
  assert.match(trend, /truncated \? "첫 달 일부 제외" : null/);
});

test("번들 — 노트 쓰기 폼 · 단지 화면은 새 import 없이 글만 줄였다", () => {
  for (const f of ["app/notes/new/NoteFinishStep.tsx", "app/notes/new/VisitVerifyCard.tsx"]) {
    assert.doesNotMatch(read(f), /from "@\/app\/components\/FooterNote"/, f);
  }
  assert.match(code("app/notes/new/NoteFinishStep.tsx"), /지역·단지·요약·점수 공식 릴스·쇼츠 게시 동의 · 언제든 철회/);
});
