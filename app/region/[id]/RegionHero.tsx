import Link from "@/app/components/IntentLink";
import { FooterNote } from "@/app/components/FooterNote";
import { Delta } from "@/app/components/num/Delta";
import { Explain } from "@/app/components/explain/Explain";
import { formatByKey } from "@/lib/format/by-key";
import { formatKrwShort } from "@/lib/market/format";
import { MarketFigures, marketFigureParts } from "@/app/components/home/MarketFigures";
import { ymLong, ymMonth, type RegionOverview } from "./region-overview";

/* [1009 · H] 지역 화면 머리 — 토스식 "한 화면 한 메시지": 결론 한 줄 → 큰 숫자 넷 → 출처 → 다음 행동.
 *
 * 왜(2026-09-22 운영 /region/gangnam): 검색 착지 화면의 첫 카드가 "평균 매매가 — · 중위 매매가 — · 전월 대비 — ·
 * 전세가율 —" 네 칸이었다(서울 구 스냅샷 행이 비어 있다 — region-overview.ts 헤더). 같은 화면 아래에는 부동산원
 * 지수 13개월이 막대로 있었는데도 "요즘 어때?"에 답하는 문장이 없었다. 여기서는
 *   ① 결론(지수의 실제 전월 변화) ② 둘째 줄(1년 전 대비) ③ 숫자 칸(지수·평균가·전세가율·거래량, 칸마다 비교 기준)
 *   ④ 출처·기준일 ⑤ 지도·월간 리포트·동네 홈 으로 잇는다.
 * 숫자가 없는 칸은 그리지 않는다(가짜 "—" 칸 없음). ⓘ 의 "이렇게 계산했어요"는 region-overview.ts 계산 그대로.
 * 서버 컴포넌트 — ⓘ 버튼(Explain)만 클라이언트 조각이다. */

function Tile({
  label,
  explain,
  value,
  delta,
  basis,
  foot,
  notesOnly = false,
}: {
  notesOnly?: boolean;
  label: string;
  explain: React.ReactNode;
  value: React.ReactNode;
  delta?: React.ReactNode;
  basis?: string;
  foot?: string | null;
}) {
  /* [1213 · 간결하게] 소유자 2026-11-29 "주석 · 참조는 푸터로 · 수치는 더 심플하게" — 칸에는 이름 · 숫자 · 등락만.
     칸마다 붙던 ⓘ(용어 설명) · 발 줄(기준 달 · 계약분 · 신고 중) · "전월 대비"는 푸터 "이 화면의 기준 · 출처"로(전월 대비는 카드 머리 한 번). */
  void basis;
  const note =
    foot || explain ? (
      <FooterNote label={label}>
        {foot ? <>{foot} </> : null}
        {explain}
      </FooterNote>
    ) : null;
  /* [1213 · 간결] 지역 머리는 공용 큰 숫자 카드(MarketFigures) — 칸 설명 · 발 줄만 푸터로(notesOnly) */
  if (notesOnly) return note;
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-bg px-3 py-2.5">
      <div className="min-h-[20px] t-caption font-bold text-text-3 break-words">{label}</div>
      <div className="t-title t-num text-ink">{value}</div>
      {delta ? <div className="flex flex-wrap items-baseline gap-x-1 t-sub">{delta}</div> : null}
      {note}
    </div>
  );
}

/** [1114] 숫자 칸(지수 · 평균가 · 전세가율 · 거래량) — 지역 화면 머리와 홈 "시장 한눈에"가 같은 칸을 쓴다(같은 계산 · 같은 모양) */
export function regionHeroTiles(overview: RegionOverview): React.ReactNode[] {
  return heroTiles(overview, false);
}

/** [1213] 칸마다의 설명(ⓘ) · 발 줄 — 푸터 "이 화면의 기준 · 출처"로만(숫자는 MarketFigures 가 그린다) */
export function regionHeroNotes(overview: RegionOverview): React.ReactNode[] {
  return heroTiles(overview, true);
}

function heroTiles(overview: RegionOverview, notesOnly: boolean): React.ReactNode[] {
  const { index, jeonse, volume, volumeOpen, avgPrice } = overview;
  const openNote =
    volumeOpen.length > 0
      ? volumeOpen.map((v) => `${ymMonth(v.ym)} ${v.count.toLocaleString("ko-KR")}건`).join(" · ") + " 신고 중"
      : null;
  const tiles: React.ReactNode[] = [];

  if (index) {
    tiles.push(
      <Tile
        notesOnly={notesOnly}
        key="index"
        label="매매 시세 지수"
        explain={
          <Explain
            term="maemae-gagyeok-jisu"
            how={[
              "한국부동산원이 매달 공표하는 이 지역 아파트 매매가격지수(월간)를 그대로 옮겨요.",
              "전월 대비 = (이번 달 지수 − 지난달 지수) ÷ 지난달 지수 × 100",
              "지역 전체의 흐름이라 개별 단지 가격과는 다를 수 있어요.",
            ]}
            source={`한국부동산원 R-ONE · ${ymLong(index.ym)} 기준`}
          />
        }
        value={formatByKey(index.value, "num1")}
        delta={index.momPct !== null ? <Delta pct={index.momPct} srContext="전월보다" /> : null}
        basis="전월 대비"
        /* [1101] 1년 전 대비(예전 제목 아래 굵은 줄 · overview.subline)를 이 칸 발에 — 제목 줄을 걷으며 사실은 남긴다 */
        /* [1210 · 정리정돈] 칸마다 되풀이되던 "2026년 10월 · 부동산원"을 걷었다 — 기준 달 · 원천은 카드 머리 한 줄이 말한다. 다른 달일 때만 칸에 적는다 */
        foot={overview.subline ?? null}
      />,
    );
  }
  if (avgPrice) {
    const reb = avgPrice.basis === "reb";
    tiles.push(
      <Tile
        notesOnly={notesOnly}
        key="avg"
        label="평균 매매가"
        explain={
          <Explain
            title="평균 매매가"
            body="이 지역 아파트 한 채 값의 평균이에요. 면적·연식을 가리지 않은 평균이라 단지·평형마다 실제 값은 크게 달라요."
            how={
              reb
                ? ["한국부동산원이 공표한 이 지역 아파트 평균 매매가격(월간)을 옮겨요."]
                : [
                    /* [1009 · H 리뷰] 월 집계는 **계약월** 기준(market_region_monthly.month = contract_ym) — "신고"가 아니라 "계약" */
                    `${avgPrice.ym ? ymLong(avgPrice.ym) : "그 달"}에 계약해 국토교통부에 신고된 이 지역 아파트 매매 ${
                      avgPrice.trades?.toLocaleString("ko-KR") ?? ""
                    }건의 가격을 단순 평균했어요(해제 신고 제외).`,
                    "어떤 평형이 많이 팔렸는지에 따라 달마다 크게 움직여요. 추세는 위 시세 지수로 봐요.",
                  ]
            }
            source={
              reb
                ? `한국부동산원 R-ONE${avgPrice.ym ? ` · ${ymLong(avgPrice.ym)} 기준` : ""}`
                : `국토교통부 실거래가 공개시스템${avgPrice.ym ? ` · ${ymLong(avgPrice.ym)} 계약분` : ""}`
            }
          />
        }
        value={formatKrwShort(avgPrice.krw)}
        foot={
          reb
            ? avgPrice.ym && avgPrice.ym !== index?.ym
              ? `${ymLong(avgPrice.ym)} 기준`
              : null
            : `${avgPrice.ym ? `${ymMonth(avgPrice.ym)} ` : ""}계약 ${avgPrice.trades?.toLocaleString("ko-KR") ?? ""}건 평균`
        }
      />,
    );
  }
  if (jeonse) {
    tiles.push(
      <Tile
        notesOnly={notesOnly}
        key="jeonse"
        label="전세가율"
        explain={
          <Explain
            term="jeonse-garyul"
            how={[
              "한국부동산원이 공표한 이 지역 아파트 전세가율(매매가 대비 전세가 비율)을 옮겨요.",
              "전월 대비는 지난달 전세가율과의 차이(%p).",
            ]}
            source={`한국부동산원 R-ONE${jeonse.ym ? ` · ${ymLong(jeonse.ym)} 기준` : ""}`}
          />
        }
        value={`${jeonse.value.toFixed(1)}%`}
        delta={jeonse.ppChange !== null ? <Delta pp={jeonse.ppChange} srContext="전월보다" /> : null}
        basis="전월 대비"
        foot={jeonse.ym && jeonse.ym !== index?.ym ? `${ymLong(jeonse.ym)} 기준` : null}
      />,
    );
  }
  if (volume) {
    tiles.push(
      <Tile
        notesOnly={notesOnly}
        key="volume"
        label="매매 거래량"
        explain={
          <Explain
            term="geoRae-ryang"
            how={[
              "국토교통부에 신고된 이 지역 아파트 매매 건수를 계약한 달 기준으로 셌어요.",
              "신고 기한(계약 후 30일)이 지나지 않은 달은 아직 신고가 들어오는 중이라 이 칸에서 빼고 따로 적어요.",
              "전월 대비는 신고가 끝난 두 달끼리 비교.",
            ]}
            source="국토교통부 실거래가 공개시스템"
          />
        }
        value={`${volume.count.toLocaleString("ko-KR")}건`}
        delta={volume.momPct !== null ? <Delta pct={volume.momPct} srContext="전월보다" /> : null}
        basis="전월 대비"
        foot={`${ymLong(volume.ym)} 계약분${openNote ? ` · ${openNote}` : ""}`}
      />,
    );
  }
  return tiles;
}

export function RegionHero({
  id: _id,
  name,
  mapRegion,
  overview,
  freshnessLine,
  links = [],
}: {
  id: string;
  name: string;
  /** 지도 딥링크 이름 — "서울 강남구"·"경기 수원시 영통구"(구 이름만이면 "중구"가 서울로 풀린다) */
  mapRegion: string;
  overview: RegionOverview;
  /** 실거래 신선도 한 줄 — 페이지가 단지 허브와 같은 조각(<MarketFreshnessLine>)을 넘긴다(tests/unit/product-1007 이 잠금) */
  freshnessLine?: React.ReactNode;
  /** [1213 · 더보기 → 칩] 탭 줄 밖 지역 화면(시장 온도 · 월간 리포트 · 임장 가이드) — 머리 카드 안 칩으로 한 번에 */
  links?: Array<{ key: string; label: string; href: string }>;
}) {
  const tiles = regionHeroTiles(overview);
  /* [1213 · 지도 링크 → 단추 하나] "지도에서 ○○ 단지 보기"는 아래 "단지 목록" 단추 · 끝자리 "지도에서 보기"와 겹쳐 걷었다 */
  void mapRegion;

  /* [1101 · 같은 사실 한 번] 칸이 있으면 큰 제목 줄("매매가격지수 · 전월 대비 ▼1.6%" + "1년 전 대비 ▲2.8%")을 그리지 않는다 —
     첫 칸이 같은 숫자를 바로 아래에서 다시 말했다(운영 강남구: 같은 수가 한 화면에 네 번 · 소유자 2026-11-02 검토).
     제목은 기준(지역 · 달) 한 줄로 내려 앉고, 1년 전 대비는 첫 칸 발(푸터)로 간다. 칸이 하나도 없으면 예전 제목(결론 한 줄)을 그대로. */
  const showHeadline = tiles.length === 0;
  const { big, cells, ymLabel } = marketFigureParts(overview);
  /* [1075 → 1213] 출처 줄은 푸터 "이 화면의 기준 · 출처"로 */
  const source = (
    <FooterNote label="출처">
      {" "}
      {[overview.hasReb ? "한국부동산원(R-ONE) 월간 통계" : "국토교통부 실거래 신고(한국부동산원 지역 통계 없음 · 공표되면 반영)", overview.hasReb ? "국토교통부 실거래 신고" : null]
        .filter(Boolean)
        .join(" · ")}{" "}
      · 매물 호가 아님
    </FooterNote>
  );
  const chips =
    links.length > 0 ? (
      <nav aria-label={`${name} 더보기`} className="flex flex-wrap gap-1.5">
        {links.map((l) => (
          <Link
            key={l.key}
            href={l.href}
            prefetch={false}
            className="press inline-flex min-h-9 items-center rounded-full border border-[rgba(246,241,231,0.28)] px-3 t-sub font-bold text-on-dark no-underline hover:bg-[rgba(246,241,231,0.08)]"
          >
            {l.label}
          </Link>
        ))}
      </nav>
    ) : null;

  if (!showHeadline && big) {
    /* [1213 · 시안 F] 소유자 2026-11-29 — 2×2 칸 → 홈 시세판과 같은 큰 숫자(지수) + 세 칸(평균가 · 전세가율 · 거래량).
       머리(지역 · 긴 날짜 · 원천 · 등락 기준 넷 — 폰에서 잘림) → "강남구 · 26.10" + "전월 대비" 꼬리표 */
    return (
      <>
        <MarketFigures
          labelledBy="region-hero-h"
          className="rise-in mb-4"
          big={big}
          cells={cells}
          bigLabel={big.key === "index" ? big.label : undefined}
          head={
            <>
              <h2 id="region-hero-h" className="m-0 truncate t-sub font-bold text-on-dark">
                {name}
                {ymLabel ? ` · ${ymLabel}` : ""}
                {big.key !== "index" ? ` · ${big.label}` : ""}
              </h2>
              <span className="shrink-0 rounded-full border border-[rgba(246,241,231,0.28)] px-2 t-caption font-bold text-on-dark-muted">전월 대비</span>
            </>
          }
        >
          {chips}
        </MarketFigures>
        {regionHeroNotes(overview)}
        {source}
        {freshnessLine}
      </>
    );
  }

  return (
    <section aria-labelledby="region-hero-h" className="rise-in card mb-4 p-[var(--pad-card)]">
      {overview.headlineCaption && <p className="m-0 t-caption text-text-3 break-words">{overview.headlineCaption}</p>}
      <h2 id="region-hero-h" className="mt-0.5 t-title text-ink break-words">
        {overview.headline ?? `${name} 실거래·가격지수 요약`}
      </h2>
      {overview.subline && <p className="m-0 mt-0.5 t-body font-bold text-text-2">{overview.subline}</p>}
      {source}
      {freshnessLine}
      {links.length > 0 && (
        <nav aria-label={`${name} 더보기`} className="mt-2.5 flex flex-wrap gap-1.5">
          {links.map((l) => (
            <Link key={l.key} href={l.href} prefetch={false} className="press inline-flex min-h-9 items-center rounded-full border border-border bg-surface px-3 t-sub font-bold text-text-2 no-underline">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </section>
  );
}

export default RegionHero;
