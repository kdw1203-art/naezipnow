/* [1256 · B] 늦게 끼어들거나 바꿔 끼우며 아래 칸을 미는 자리(CLS) — 운영 측정으로 찾은 두 갈래.
   1) 같은 동네 최근 실거래(/api/region-deals) 칸: 받는 동안 같은 높이의 빈 줄로 자리를 잡는다(단지 · 지역 실거래 · 동네).
   2) next/dynamic(ssr) 빈 판 바꿔 끼우기: 서버는 같은 부품을 바로(serverSyncLazy), 브라우저는 따로 받는 청크. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serverFallback, serverSyncLazy } from "../../lib/client/server-sync-lazy.ts";

const read = (p: string) => readFileSync(p, "utf8");

test("빈 줄(DealRowListSkeleton)은 DealRow 와 같은 틀 — 줄 높이를 만드는 클래스가 둘 다에 있다", () => {
  const row = read("app/components/deals/DealRows.tsx");
  const sk = read("app/components/deals/RegionDealCardsShell.tsx");
  for (const cls of [
    "m-0 grid list-none grid-cols-1 gap-x-8 p-0 md:grid-cols-2",
    "flex min-h-14 items-center gap-3 border-b border-line py-2.5",
    "flex min-w-0 flex-1 flex-col gap-0.5",
    "flex min-w-0 items-baseline gap-1.5",
    "flex min-w-0 items-center gap-1.5 t-caption",
    "flex shrink-0 flex-col items-end gap-0.5",
  ]) {
    assert.ok(row.includes(cls), `DealRow: ${cls}`);
    assert.ok(sk.includes(cls), `빈 줄: ${cls}`);
  }
  // 막대는 떠 있어(absolute) 줄 높이를 바꾸지 않는다 — 높이는 같은 글자 크기의 빈 글자(&nbsp;)가 만든다
  assert.match(sk, /const NBSP = "\\u00a0"/);
  assert.equal((sk.match(/skeleton absolute inset-y-\[22%\]/g) ?? []).length, 3);
  assert.match(sk, /aria-hidden="true"/);
  // 단지 화면 첫 번들에 실리므로 링크 말고는 들이지 않는다
  assert.deepEqual(
    [...sk.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]),
    ["react", "@/app/components/IntentLink"],
  );
});

test("RegionDealCards — 받는 동안 자리 잡기 · 없거나 실패면 접기 · 떠나며 끊은 요청은 접지 않음", () => {
  const src = read("app/components/deals/RegionDealCards.tsx");
  assert.match(src, /useState<DealCardView\[\] \| null>\(null\)/);
  assert.match(src, /if \(!ac\.signal\.aborted\) setCards\(\[\]\)/);
  assert.match(src, /Array\.isArray\(j\?\.rows\) \? pickRegionCards\(j\.rows, 4, exclude\)/);
  assert.match(src, /if \(!region \|\| \(cards && cards\.length === 0\)\) return null;/);
  assert.match(src, /busy=\{cards == null\}/);
  assert.match(src, /\{cards \? <DealRowList cards=\{cards\} \/> : <DealRowListSkeleton \/>\}/);
});

test("단지 화면 RegionDealCardsLazy — 청크를 받는 동안에도 서버 HTML 부터 같은 틀(제목 · 빈 줄 4) · 틀은 서버가 그려 넘긴다", () => {
  const src = read("app/complex/[id]/RegionDealCardsLazy.tsx");
  assert.match(src, /ssr: false,\s*loading: LoadingShell,/);
  assert.match(src, /<Fallback\.Provider value=\{fallback\}>/);
  // 틀 코드는 단지 화면 첫 번들(예산 435KB) 밖 — 클라이언트 래퍼는 틀을 import 하지 않는다
  assert.doesNotMatch(src, /RegionDealCardsShell"|from "@\/app\/components\/deals\/RegionDealCardsShell"/);
  const page = read("app/complex/[id]/page.tsx");
  assert.match(page, /import \{ DealRowListSkeleton, RegionDealCardsShell \} from "@\/app\/components\/deals\/RegionDealCardsShell";/);
  assert.match(page, /title="같은 동네 최근 실거래"\s*className="mt-3"[\s\S]{0,160}fallback=\{\s*<RegionDealCardsShell title="같은 동네 최근 실거래" className="mt-3" busy>\s*<DealRowListSkeleton \/>/);
  // 틀 파일은 서버 컴포넌트로도 쓰인다 — "use client" 가 없어야 page 가 서버에서 그린다
  assert.doesNotMatch(read("app/components/deals/RegionDealCardsShell.tsx"), /^"use client"/m);
});

const SYNC_LAZY: Array<[file: string, mod: string, skeleton: string]> = [
  ["app/complex/[id]/TxTrendLazy.tsx", "./TxTrendSection", "h-[420px]"],
  ["app/complex/[id]/PriceTrendLazy.tsx", "./PriceTrendPanel", "h-[372px]"],
  ["app/complex/[id]/DealListLazy.tsx", "./DealList", "h-[290px]"],
  ["app/components/viz/ScrubLineLazy.tsx", "./ScrubLine", "h-[256px]"],
  ["app/components/home/HomeRegionTable.tsx", "./HomeRegionTableBody", "h-[220px]"],
  ["app/notes/[id]/NoteRatingLazy.tsx", "./NoteRating", "h-[68px]"],
  ["app/notes/[id]/NoteLazyParts.tsx", "./NoteComments", "h-[120px]"],
];

test("빈 판이 있던 ssr lazy 일곱 곳 — 서버는 require(바로), 브라우저는 import() 청크, 같은 높이의 Suspense 빈 판", () => {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  for (const [file, mod, sk] of SYNC_LAZY) {
    const src = read(file);
    assert.match(src, /import \{ (serverFallback, )?serverSyncLazy \} from "@\/lib\/client\/server-sync-lazy";/, file);
    // require 는 typeof window === "undefined" 가지 안에만 — 브라우저 번들에서 빠지는 조건
    assert.match(src, new RegExp(`typeof window === "undefined"\\s*\\?\\s*// eslint-disable-next-line @typescript-eslint/no-require-imports\\s*\\(require\\("${esc(mod)}"\\)`), file);
    assert.equal((src.match(/require\(/g) ?? []).length, 1, `${file}: require 는 한 번`);
    assert.match(src, new RegExp(`\\(\\) => import\\("${esc(mod)}"\\)`), file);
    // 빈 판은 그대로 둔다 — 바로 fallback 이거나, [1256 · E] serverFallback(서버는 본문 사본 · 브라우저는 빈 판)의 세 번째 값
    assert.match(
      src,
      new RegExp(`<Suspense fallback=\\{<div className="skeleton ${esc(sk)} w-full|fallback=\\{serverFallback\\([\\s\\S]*?<div className="skeleton ${esc(sk)} w-full`),
      file,
    );
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(codeOnly, /ssr:\s*false/, `${file}: 서버 HTML 에 본문이 있어야 한다`);
  }
});

test("serverSyncLazy — 서버 부품이 있으면 그대로, 없으면(브라우저) React.lazy", () => {
  const Server = () => null;
  assert.equal(serverSyncLazy(Server, async () => Server), Server);
  const lazyC = serverSyncLazy<object>(null, async () => Server) as unknown as { $$typeof: symbol };
  assert.equal(lazyC.$$typeof, Symbol.for("react.lazy"));
});

/* [1256 · E] React 19.2 서버 렌더는 큰 화면(앞서 보낸 HTML 12.8KB 초과)의 500바이트 넘는 경계를 따로 빼서 제자리에 fallback 을 쓰고
   본문은 문서 끝에서 바꿔 끼운다 — 이미 다 그린 경계도. 운영 단지 화면: 추이 그래프 빈 판 420px → 본문 345~448px(폰 CLS 0.026). */
test("serverFallback — 서버(부품 있음)는 본문 사본, 브라우저(null)는 빈 판", () => {
  const Server = (p: { a: number }) => null && p;
  const el = serverFallback(Server, { a: 1 }, "skeleton") as unknown as { type: unknown; props: { a: number } };
  assert.equal(el.type, Server);
  assert.equal(el.props.a, 1);
  assert.equal(serverFallback<{ a: number }>(null, { a: 1 }, "skeleton"), "skeleton");
});

test("추이 그래프 — 서버 fallback 은 같은 그래프 사본(fallbackCopy) · 사본은 tx-trend id 를 뺀다(ComplexMiniBar 가 찾는 id)", () => {
  const lazySrc = read("app/complex/[id]/TxTrendLazy.tsx");
  const code = lazySrc.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(code, /const ServerSection =\s*typeof window === "undefined"/);
  assert.match(code, /serverSyncLazy<Props>\(ServerSection,/);
  assert.match(code, /fallback=\{serverFallback\(\s*ServerSection,\s*\{ \.\.\.props, fallbackCopy: true \},/);
  const section = read("app/complex/[id]/TxTrendSection.tsx");
  assert.match(section, /fallbackCopy = false \}: \{ data: TxTrendData; complexName: string; fallbackCopy\?: boolean \}/);
  assert.match(section, /<div id=\{fallbackCopy \? undefined : "tx-trend"\}/);
  assert.equal((section.match(/"tx-trend"/g) ?? []).length, 1, "고정 id 는 한 곳");
  assert.match(read("app/complex/[id]/page.tsx"), /hideWhileId: "tx-trend"/);
});

test("노트 PC 레일 — 기록 완성도 → 다요인 분석 → 광고(더 늦게 붙는 광고 상자가 맨 끝)", () => {
  const page = read("app/notes/[id]/(index)/page.tsx");
  const aside = page.slice(page.indexOf("===== 우측: AI 분석 ====="), page.indexOf("</aside>", page.indexOf("===== 우측: AI 분석 =====")));
  const sig = aside.indexOf("<NoteSignals");
  const ad = aside.indexOf('<AdZone placement="sidebar"');
  assert.ok(sig > 0 && ad > 0);
  assert.ok(aside.indexOf("기록 완성도</h2>") < sig, "기록 완성도 → 다요인 분석");
  /* #506 운영: 광고 상자(336×280)가 하이드레이션 + 로그인 확인 뒤(PC 3.5초) 붙으며 아래 다요인 분석을 286px 밀었다(CLS 0.030) */
  assert.ok(sig < ad, "다요인 분석 → 광고 칸");
  assert.doesNotMatch(aside.slice(ad + 1), /<div className=|<AdZone|<Suspense|<section/, "광고 칸 아래에 다른 칸이 없다");
});
