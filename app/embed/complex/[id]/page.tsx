/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { Won } from "@/app/components/num/Won";
import { Delta } from "@/app/components/num/Delta";
import { COMPLEX_DEALS_ROW_CAP, getComplexById, getComplexDeals, type ComplexRow } from "@/lib/complex/complex-store";
import { baseSince, hubHeadline, type HubDeal, type HubHeadline } from "@/lib/complex/hub-price";
import { dealDateLabel, floorLabel } from "@/lib/complex/deal-format";
import { pctChange } from "@/lib/format/delta";
import { EmbedFullLink } from "../../embed-link";

/* ============================================================
   항목 H39 — 임베드 위젯 (블로그·카페 배포)
   외부 사이트가 <iframe> 으로 삽입하는, 단일 단지용 콤팩트 카드.
   실데이터: market_transactions(국토부 실거래) → getComplexById·getComplexDeals([1009 · C]).
   서비스 롤 미설정/미조회/무데이터 시 → 가격 없이 "불러올 수 없음" 카드 (never crash).
   사이트 크롬 없음(app/embed/layout.tsx), noindex.
   ============================================================ */

/* 비용 실측(2026-08-10): force-dynamic 이라 익명·크롤러 요청마다 오리진 함수가
   돌았다(x-vercel-cache: MISS, cache-control: private,no-store 실측). 이 화면의
   서버 렌더에는 사용자별 상태가 없다(auth·cookies 0건 — check-cache-policy 가
   회귀를 막는다). ISR 로 전환: 외부 임베드 — 시세 위젯, complex/[id] 와 같은 주기. */
/* [1010] 1시간 → 7일. 이 카드에는 사람이 실시간으로 쓰는 것이 없다 — 단지 대표행(실거래
   파생)과 최근 실거래 몇 건, 준공·세대수가 전부다. 즉 내용이 바뀌는 지점은 국토부 실거래
   적재 하나뿐이고, 그 크론이 이번에 적재한 단지의 `/embed/complex/{id}` 를 직접 비운다
   (app/api/cron/molit-transactions-ingest → invalidateComplexIds). 1시간 TTL 은 원천이
   하루 1회 적재라는 사실과 어긋나 있었고, 크롤러 재방문(≈2.2일)마다 재렌더만 만들었다.
   ※ 여기 id 는 순수 base64url(또는 kapt.*) 이다 — EmbedSnippet 이 그 표기로 주소를 만든다.
     허브(/complex/{슬러그}.{id})와 표기가 다르므로 무효화는 두 표기를 모두 넘긴다. */
export const revalidate = 604_800;
/* [1253 · 4] 함수 상한 30초(루트 레이아웃 120초를 이 화면만 낮춘다) — DB 장애 때 렌더 하나가 120초씩 붙들던 것을
   30초에 끊는다. ISR 은 직전 판이 계속 나가고, 조회 예산(lib/supabase/read-budget · 장애 차단기)이 그 안에서 먼저 포기한다. */
export const maxDuration = 30;
// 동적 세그먼트는 이게 없으면 "요청마다 서버 렌더"로 분류된다(2026-08 complex/[id] 실측)
export function generateStaticParams() {
  return [];
}

export const metadata: Metadata = {
  /* [970 · C-25] 제목 접미 통일 `| 내집나우` */
  /* [1009 · C] 실거래만 있는 화면 — "시세" 대신 "실거래가"(표기 표준) */
  title: "단지 실거래가 | 내집나우",
  robots: { index: false, follow: false },
};

// ── 뷰 모델 ────────────────────────────────────────────────────────────
/* [1009 · C] 파일 안의 지역 포맷터(formatManwon·pctDelta·deltaLabel)를 걷고 단지 허브 첫 화면과 **같은 대표가**를 쓴다:
   가장 많이 거래된 평형의 최근 6건 평균(lib/complex/hub-price → AI 분석과 같은 규칙), 등락은 같은 평형의 기간 첫
   거래들 대비. 예전 카드는 "최근 실거래 시세 30.9억 ▲ 1.2% 전월비"(그 달 평형 혼합 평균 · 혼합 평균끼리의 전월비)라,
   남의 블로그에 박힌 숫자가 허브 첫 화면 숫자와 달랐다. 한 건이면 한 건이라고, 없으면 없다고 적는다.
   조회는 월별 이력(getTransactionHistory) 대신 한 건 단위(getComplexDeals) 한 번 — 질의 수는 같다. */

interface EmbedView {
  /** 자세히 보기 대상 단지 id */
  complexId: string;
  name: string;
  dong: string;
  headline: HubHeadline | null;
  txFailed: boolean;
  stats: { label: string; value: string }[];
}

/** 실데이터 → 뷰 */
function buildView(row: ComplexRow, deals: HubDeal[], txFailed = false): EmbedView {
  const stats: { label: string; value: string }[] = [];
  if (row.build_year) stats.push({ label: "준공", value: `${row.build_year}년` });
  if (row.households)
    stats.push({ label: "세대수", value: `${row.households.toLocaleString("ko-KR")}세대` });

  return {
    complexId: row.id,
    name: row.name,
    dong: row.district || row.city || "지역",
    /* [1009 · C 리뷰] 읽기 상한에 걸리면 허브와 같이 가장 이른 달을 비교 기준에서 뺀다 */
    headline: txFailed ? null : hubHeadline(deals, new Date(), { capped: deals.length >= COMPLEX_DEALS_ROW_CAP }),
    txFailed,
    stats,
  };
}

/* 사실 우선: 여기 있던 EXAMPLE_VIEW 를 삭제했다.
   "예시 단지 · 8.2억 · ▼1.8% 전월비 · 2003년 · 1,200세대" 를 폴백으로 그렸는데,
   이 위젯은 <iframe> 으로 외부 블로그·카페에 박히는 카드다. 남의 글 안에서
   내집나우 워드마크와 "국토교통부 실거래가 기준" 문구를 달고 지어낸 가격이 뜬다 —
   작은 "예시" 배지로 상쇄되지 않는다. 조회에 실패하면 가격을 아예 그리지 않는다. */

// ── 카드 ───────────────────────────────────────────────────────────────

/** 단지를 찾지 못했거나 조회에 실패했을 때 — 숫자를 그리지 않는 카드. */
function UnavailableCard({ reason, id }: { reason: "notfound" | "error"; id?: string }) {
  return (
    <div className="card card-pad-sm relative mx-auto w-full max-w-[360px]">
      <Wordmark />
      <div className="pr-16">
        <div className="t-section leading-tight text-ink">
          {reason === "notfound" ? "단지 정보 없음" : "실거래가 불러오기 실패"}
        </div>
        <div className="mt-1 text-xs leading-[1.6] text-text-2">
          {reason === "notfound"
            ? "주소가 바뀌었거나 아직 등록되지 않은 단지입니다."
            : "일시적인 오류입니다. 잠시 후 다시 시도해 주세요."}
        </div>
      </div>
      {/* [1222 · 10] 같은 부품(embed-link) — 조회 실패면 그 단지 화면 · 단지가 없으면 단지 찾기(맞는 화면이 없다) */}
      <EmbedFullLink
        path={reason === "error" && id ? `/complex/${id}` : "/complex/browse"}
        kind="complex"
        label={reason === "error" && id ? undefined : "내집나우에서 단지 찾기 ›"}
        className="mt-3 flex items-center justify-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
      />
    </div>
  );
}

/** 코너 워드마크(attribution) — 홈 링크 */
function Wordmark() {
  return (
    <Link
      href="/"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="내집나우 홈"
      className="absolute right-3 top-3 inline-flex items-center gap-1 t-caption font-bold text-text-3 transition-colors hover:text-primary"
    >
      <Icon name="house" size={11} />
      내집나우
    </Link>
  );
}

function EmbedPrice({ view }: { view: EmbedView }) {
  const h = view.headline;
  if (!h) {
    return (
      <div className="mt-3">
        <div className="t-caption font-semibold text-text-3">최근 실거래가</div>
        <div className="mt-0.5 t-body font-bold text-ink">
          {view.txFailed ? "실거래 불러오기 실패" : "신고된 매매 실거래 없음"}
        </div>
        <div className="t-caption text-text-3">
          {view.txFailed ? "잠시 후 다시 시도해 주세요" : "실거래 신고 없음"}
        </div>
      </div>
    );
  }
  const area =
    h.basis === "band" ? h.bandLabel : h.unitM2 != null ? `전용 ${h.unitM2}㎡` : null;
  const pct = h.base ? pctChange(h.priceManwon, h.base.avgManwon) : null;
  return (
    <div className="mt-3">
      <div className="t-caption font-semibold text-text-3">
        최근 실거래가{area ? ` · ${area}` : ""}
        {/* [1009 · C 리뷰] 층은 허브와 같은 표기(floorLabel — 지하층 "지하 1층", 예전엔 "-1층") */}
        {h.kind === "rep"
          ? ` ${h.sampleSize}건 평균`
          : h.deal?.floor != null && h.deal.floor !== 0
            ? ` · ${floorLabel(h.deal.floor)}`
            : ""}
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <Won manwon={h.priceManwon} className="t-title font-bold text-ink" />
        {pct !== null && h.base && <Delta pct={pct} className="t-sub" srContext={baseSince(h.base)} />}
      </div>
      <div className="mt-0.5 t-caption text-text-3">
        {h.kind === "single"
          ? `${h.deal ? dealDateLabel(h.deal.ym, h.deal.day) : ""} 계약 · 한 건 거래`
          : h.base
            ? `${baseSince(h.base).replace(/보다$/, "")} 대비`
            : "비교할 거래가 아직 적어요"}
      </div>
    </div>
  );
}

function EmbedCard({ view }: { view: EmbedView }) {
  const detailHref = `/complex/${view.complexId}`;

  return (
    <div className="card card-pad-sm relative mx-auto w-full max-w-[360px]">
      {/* [#107] 임베드 채택 비콘 — 부모 페이지(host)만 일집계, 개인 식별 없음 */}
      <script
        dangerouslySetInnerHTML={{
          __html:
            'try{var r=document.referrer;if(r&&navigator.sendBeacon){navigator.sendBeacon("/api/embed/beacon",new Blob([JSON.stringify({ref:r,kind:"complex"})],{type:"application/json"}))}}catch(e){}',
        }}
      />
      <Wordmark />

      {/* 헤더 — 단지명 · 지역 */}
      <div className="pr-16">
        <div className="t-section leading-tight text-ink">{view.name}</div>
        <div className="mt-0.5 flex items-center gap-1 text-xs text-text-2">
          <Icon name="pin" size={12} />
          {view.dong}
        </div>
      </div>

      {/* [1009 · C] 최근 실거래가 — 허브 첫 화면과 같은 대표가·같은 비교 기준 */}
      <EmbedPrice view={view} />

      {/* 미니 스탯 로우 — 준공 / 세대수 (있을 때만) */}
      {view.stats.length > 0 && (
        <div className="mt-3 flex gap-2">
          {view.stats.map((s) => (
            <div
              key={s.label}
              className="flex-1 rounded-lg border border-line px-2 py-1.5 text-center"
            >
              <div className="t-caption text-text-3">{s.label}</div>
              <div className="text-xs font-bold text-text-1 tabular-nums">{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* CTA — 내집나우에서 자세히 보기 (새 탭)
          [1222 · 10] "{단지} 실거래 전체 보기 →"(상대 주소 · utm 없음) → 지역 위젯과 같은 부품 "내집나우에서 전체 보기 ›"
          (naezipnow.com 절대 주소 · utm_source=embed). 단지 이름은 카드 머리에 이미 있다 */}
      <EmbedFullLink
        path={detailHref}
        kind="complex"
        className="mt-3 flex items-center justify-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
      />

      {/* [1012 · 규칙 6] "판단하세요" → 사실만 */}
      <div className="mt-1.5 text-center t-caption text-text-3">
        국토교통부 실거래가(해제 신고 제외) 기준 · 매물 호가 아님
      </div>
    </div>
  );
}

// ── 페이지 ─────────────────────────────────────────────────────────────

export default async function EmbedComplexPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // 절대 크래시하지 않되, 못 불러온 것을 시세인 척 그리지도 않는다.
  // "없음"(notfound)과 "실패"(error)는 다른 상태이므로 나눠서 알린다.
  if (!id) return <UnavailableCard reason="notfound" />;

  let row: ComplexRow | null;
  try {
    row = await getComplexById(id);
  } catch {
    return <UnavailableCard reason="error" id={id} />;
  }
  if (!row) return <UnavailableCard reason="notfound" />;

  // 단지는 찾았고 거래 이력만 실패한 경우 — 단지 카드는 그리되 가격 자리는
  // "없음"이 아니라 "조회 실패"로 적는다(없음과 실패는 다른 사실).
  // [1009 · C] 조회 키는 canonical_id(name-id) — kapt URL 로 열린 단지도 실거래를 찾는다(예전 getTransactionHistory(id) 는 kapt id 면 빈 배열이었다).
  let deals: HubDeal[] = [];
  let txFailed = false;
  try {
    deals = await getComplexDeals(row.canonical_id);
  } catch {
    deals = [];
    txFailed = true;
  }

  return <EmbedCard view={buildView(row, deals, txFailed)} />;
}
