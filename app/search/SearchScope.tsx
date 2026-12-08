/* [1026d · 검색] 검색 범위 줄 · 연관 검색 칩 · 지역 줄 · 단지 음영 줄 — 헤더/홈 드롭다운(동적 청크) · /search · 지도 ·
   단지 선택기가 같이 그린다. 소유자(2026-09-30) "연관검색의 범위와 상세주소·위치가 음영으로 표시되게".
   - 범위 줄: 검색이 알아들은 것 — 지역(또는 전국) · 조건 칩(준공·세대·면적·가격·순서) · 반영 안 한 말 · 단지 수.
     칩은 회색 바탕(음영). onRemove 가 있으면 칩마다 ✕(검색어에서 그 낱말을 뺀다 — /search).
   - 연관 검색: "신축 23" · "대단지 19" … (조건 없이 지역만 쳤을 때, 0곳은 서버가 뺀다).
   - 단지 음영 줄: 도로명 (동 번지) · 준공 · 세대 · 6개월 거래(모르는 값은 뺀다).
   훅 없음 — 서버/클라이언트 어디서나 그려진다. */

import Link from "next/link";
import { Icon } from "@/app/components/Icon";
import { complexAddressLine, complexDetailFacts } from "@/lib/search/complex-address";
import type { ComplexPreview } from "@/lib/search/complex-preview";
import type { AreaJson, IntentJson, RelatedJson } from "./unified-suggest";

const chip = "inline-flex min-h-[24px] items-center gap-1 rounded-full bg-bg px-2 t-caption font-bold text-text-2";

export { nameHighlightQuery } from "@/lib/search/name-highlight";

/** 범위 줄을 그릴 게 있는가 */
export function hasScope(i: IntentJson | null | undefined): i is IntentJson {
  return !!i && (i.mode !== "name" || i.chips.length > 0 || i.unsupported.length > 0 || !!i.corrected);
}

export function ScopeBar({
  intent,
  onRemove,
  className = "",
}: {
  intent: IntentJson;
  /** 칩 ✕ — 검색어에서 token 을 뺀다(없으면 ✕ 를 그리지 않는다) */
  onRemove?: (token: string) => void;
  className?: string;
}) {
  const where = intent.scope?.label ?? (intent.mode === "filter" ? "전국" : null);
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`} role="group" aria-label="검색 범위">
      <span className="mr-0.5 t-caption font-bold text-text-3">검색 범위</span>
      {/* [1248] 지역 이름 오타·덜 친 말을 바로잡았으면 무엇을 무엇으로 읽었는지 먼저 말한다 — 몰래 바꾸지 않는다 */}
      {intent.corrected && (
        <span className="t-caption text-text-3">
          ‘{intent.corrected.from}’ → <b className="font-bold text-ink">{intent.corrected.to}</b>
          {roParticle(intent.corrected.to)} 찾았어요 ·
        </span>
      )}
      {where && (
        <span className={chip}>
          <Icon name="pin" size={12} />
          {where}
        </span>
      )}
      {/* [1094 · 기능] 동 범위면 법정동 실거래 화면(/dong · 1083)으로 — 범위 검색은 단지 목록, 이쪽은 그 동의 월별 · 면적대별 · 단지별 집계 */}
      {intent.scope?.href && (
        <Link
          href={intent.scope.href}
          prefetch={false}
          className="inline-flex min-h-[40px] items-center rounded-full border border-line px-2.5 t-caption font-bold text-ink no-underline hover:border-primary hover:text-primary md:min-h-[24px]"
        >
          {intent.scope.label.split(" ").at(-1)} 실거래 ›
        </Link>
      )}
      {intent.chips.map((c) => (
        <span key={`${c.key}-${c.token}`} className={chip}>
          {c.label}
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(c.token)}
              aria-label={`${c.label} 조건 빼기`}
              className="-my-2 -mr-1.5 inline-grid h-[40px] w-[32px] place-items-center text-text-3 md:my-0 md:-mr-1 md:h-[24px] md:w-[24px]"
            >
              ✕
            </button>
          )}
        </span>
      ))}
      {intent.unsupported.map((c) => (
        <span
          key={`u-${c.token}`}
          className="inline-flex min-h-[24px] items-center rounded-full border border-dashed border-line px-2 t-caption text-text-3"
        >
          {c.label}
        </span>
      ))}
      {intent.total != null && (
        <span className="ml-0.5 t-caption text-text-3">
          단지 {intent.total.toLocaleString("ko-KR")}곳 · {sortLabel(intent)}
        </span>
      )}
    </div>
  );
}

/** 받침 없음·ㄹ 받침이면 "로", 그 밖은 "으로"(부평구로 · 양평군으로) */
function roParticle(word: string): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  if (c < 0 || c > 11171) return "(으)로";
  const jong = c % 28;
  return jong === 0 || jong === 8 ? "로" : "으로";
}

function sortLabel(i: IntentJson): string {
  return i.chips.find((c) => c.key === "sort")?.label ?? "6개월 거래 많은 순";
}

/** 연관 검색 칩 — hrefFor 가 있으면 링크, 아니면 onPick */
export function RelatedChips({
  related,
  hrefFor,
  onPick,
  className = "",
}: {
  related: RelatedJson[];
  hrefFor?: (q: string) => string;
  onPick?: (q: string) => void;
  className?: string;
}) {
  if (related.length === 0) return null;
  /* 누르는 칸은 36px(투명) · 보이는 알약은 그 안 — 촘촘히 줄지어도 옆 칩 탭을 가져가지 않는다.
     [1053] 폰은 40px(손가락 기준) · 컴퓨터는 36px 그대로. ✕ 도 폰 40px 칸(바깥 여백을 음수로 — 칩 높이는 그대로) */
  /* [1253 후속 · 폰 가로 넘침] relative — 칩 안 sr-only(absolute)의 기준 상자를 칩으로 묶는다. 없으면 기준이 가로 스크롤 줄 바깥이라
     스크롤 줄이 자르지 못하고, 화면 밖 칩의 sr-only 가 문서 폭을 넓혀 /search 폰 화면이 651px 로 벌어졌다(아래 탭 막대가 화면 밖 · 축소 표시) */
  const hit = "group relative inline-flex h-[40px] shrink-0 items-center whitespace-nowrap no-underline md:h-[36px]";
  const pill =
    "inline-flex min-h-[26px] items-center gap-1 rounded-full border border-line bg-surface px-2.5 t-caption font-bold text-text-2 group-hover:border-primary group-hover:text-primary";
  /* [1253 · 43] aria-label("q 검색 (N곳)")을 뺐다 — 보이는 글("라벨 N")과 낭독 이름이 달랐다(label-content-name-mismatch 32곳).
     이름 = 보이는 글 + 화면에 없는 말(곳 · 검색어 · 검색)만 sr-only 로 뒤에 */
  const body = (r: RelatedJson) => (
    <span className={pill}>
      {r.label}
      <span className="font-medium text-text-3">
        {r.count.toLocaleString("ko-KR")}
        <span className="sr-only">곳 · {r.q} 검색</span>
      </span>
    </span>
  );
  return (
    <div className={`flex flex-wrap items-center gap-x-1 ${className}`}>
      <span className="mr-0.5 shrink-0 whitespace-nowrap t-caption font-bold text-text-3">연관 검색</span>
      {related.map((r) =>
        hrefFor ? (
          <Link key={r.q} href={hrefFor(r.q)} prefetch={false} className={hit}>
            {body(r)}
          </Link>
        ) : (
          <button key={r.q} type="button" onClick={() => onPick?.(r.q)} className={hit}>
            {body(r)}
          </button>
        ),
      )}
    </div>
  );
}

/** 지역 줄의 음영 사실("단지 334곳 · 6개월 거래 974건") */
export function areaDetail(a: Pick<AreaJson, "complexCount" | "recentTradeCount">): string {
  return [
    a.complexCount > 0 ? `단지 ${a.complexCount.toLocaleString("ko-KR")}곳` : "",
    a.recentTradeCount > 0 ? `6개월 거래 ${a.recentTradeCount.toLocaleString("ko-KR")}건` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 단지 줄의 음영 두 줄 — 주소(도로명 (동 번지)) · 준공·세대·거래 */
export function ComplexShade({ p, className = "" }: { p: ComplexPreview; className?: string }) {
  const addr = complexAddressLine(p) || p.region;
  const facts = complexDetailFacts(p).join(" · ");
  return (
    <>
      {addr && <span className={`block truncate t-caption text-text-3 ${className}`}>{addr}</span>}
      {facts && <span className={`block truncate t-caption text-text-3 ${className}`}>{facts}</span>}
    </>
  );
}
