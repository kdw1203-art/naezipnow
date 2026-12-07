/* [1024 · 단지 상세] 데스크톱 오른쪽 레일(lg) — 요약 4칸 · 행동 3개(노트 쓰기·관심 + 가격 알림[1253 · E44 — 예전 비교]·호가 점검) · 인근 단지(+비교 · [1108]) · AI 브리핑 · 광고.
   시안 mock1024/complex-d 의 aside. 값은 전부 page.tsx 가 이미 가진 숫자(추가 조회 0). 채움 파랑은 이 파일에 하나
   (노트 쓰기) — 폰 하단 CTA 블록(page.tsx, lg:hidden)과는 다른 브레이크포인트라 한 화면엔 하나다. 서버 조각. */
import Link from "@/app/components/IntentLink";
import { CompareTrayButton } from "@/app/components/CompareTrayButton";
import { WatchAlertCta } from "@/app/components/WatchAlertCta";
import { AdZone } from "@/app/components/ads/AdZone";
import { AiBriefingLazy } from "./AiBriefingLazy";
import { ComplexAreaMapLazy } from "./ComplexAreaMapLazy";
import { ComplexNearby, type NearbyRow } from "./ComplexNearby";
import type { ComplexPairLink } from "@/lib/dong/landing";
import { AreaTextLazy as AreaText } from "./AreaTextLazy";

export interface RailStat {
  key: string;
  label: string;
  value: string;
  sub: string;
}

export function ComplexRail({
  stats,
  complexId,
  name,
  region,
  noteHref,
  latest = null,
  askingHref,
  nearby,
  pairs = [],
  nearbyLabel,
  briefingRegion,
  location,
  watchId = null,
}: {
  stats: readonly RailStat[];
  complexId: string;
  /** [1253 · E44] "관심 + 가격 알림"이 담을 단지 id — 이름 id(canonical_id). kapt id(`kapt.…`)는 두 알림 크론이 읽지 못해 건너뛴다
      (decodeComplexId → null). 없으면 예전 자리(비교 담기 · 지금은 숨김 — lib/nav/hidden-entries) 그대로 */
  watchId?: string | null;
  name: string;
  region: string;
  noteHref: string;
  /** [1219 · 30] 최근 실거래 한 건(전 타입 · 머리 사실 줄과 같은 거래) — 없으면 null(요약 카드는 행동만) */
  latest?: { price: string; typeM2: number | null; sub: string } | null;
  /** 실거래가 없는 단지는 없음(칸을 만들지 않는다) */
  askingHref: string | null;
  nearby: readonly NearbyRow[];
  /** [1095 → 1108] 이 단지가 낀 비교 조합 — 인근 단지 줄의 "비교" 단추로 합쳤다(ComplexNearby · 목록에 없는 상대는 칩) */
  pairs?: readonly ComplexPairLink[];
  nearbyLabel: string;
  briefingRegion: string;
  /** [1047] 단지 좌표 — 있으면 레일 맨 위에 위치·주변 지도(소유자 지시: 오른쪽 레일 노란 자리) */
  location?: { lat: number; lng: number; buildYear: number | null } | null;
}) {
  return (
    <aside className="hidden flex-col gap-3 lg:flex" aria-label="단지 요약·행동">
      {/* [1219 · 30] 요약 카드를 레일 맨 위로 올려 붙인다(lg:sticky — 사이트 머리 아래) — 최근 실거래가 한 줄 + 노트 쓰기(채움 하나).
          긴 본문을 내려도 "얼마 · 다음 행동"이 오른쪽에 남는다. 위치 지도([1047] 맨 위)는 그 아래로 한 칸 내렸다.
          [1101] 은 레일 "최근 실거래 칸"을 그래프 머리와 겹친다고 뺐다 — 이 줄은 그래프가 화면 밖으로 지나간 뒤에도 남는 고정 요약이라
          다시 둔다(값은 머리 사실 줄의 최근 계약과 같은 한 건 · page.tsx latestDeal). 폰·태블릿은 위 한 줄(ComplexMiniBar)이 같은 일을 한다. */}
      <section className="card rise-in-2 z-10 flex flex-col gap-3 rounded-2xl px-4 py-3.5 lg:sticky lg:top-24" aria-label="요약">
        {latest && (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate t-caption text-text-3">
              최근 실거래
              {latest.typeM2 != null && (
                <>
                  {" · "}
                  <AreaText unitM2={latest.typeM2} />
                </>
              )}
            </span>
            <span className="truncate t-title t-num text-ink">{latest.price}</span>
            <span className="truncate t-caption tabular-nums text-text-3">{latest.sub}</span>
          </div>
        )}
        {stats.length > 0 && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            {stats.map((s) => (
              <div key={s.key} className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate t-caption text-text-3">{s.label}</span>
                <span className="truncate t-section t-num text-ink">{s.value}</span>
                <span className="truncate t-caption text-text-3 tabular-nums">{s.sub}</span>
              </div>
            ))}
          </div>
        )}
        {/* [1230 · B4] "이 단지 노트 쓰기" — 폰 하단 행동과 같은 이름 · 같은 줄 나눔(호가 점검이 있으면 채움은 한 줄 전체) */}
        <div className="grid grid-cols-2 gap-2">
          <Link
            href={noteHref}
            className={`btn-primary inline-flex min-h-10 items-center justify-center rounded-lg px-2 text-center t-body ${askingHref ? "col-span-2" : ""}`}
          >
            이 단지 노트 쓰기
          </Link>
          {/* [1253 · E44] 둘째 단추 = 관심 + 가격 알림(비교 담기 자리 — 30일 비교 0) · 폰 하단 행동(page.tsx cta)과 같은 셋 */}
          {watchId ? (
            <WatchAlertCta complexId={watchId} complexName={name} source="complex" />
          ) : (
            <CompareTrayButton complexId={complexId} name={name} region={region} />
          )}
          {askingHref && (
            <a href={askingHref} className="btn-secondary inline-flex min-h-10 items-center justify-center rounded-lg px-2 text-center t-body">
              호가 점검
            </a>
          )}
        </div>
      </section>
      {location && (
        <ComplexAreaMapLazy lat={location.lat} lng={location.lng} name={name} buildYear={location.buildYear} media="desktop" />
      )}

      {/* [1108] 인근 단지 + 단지 비교 = 한 카드(ComplexNearby). 1095 의 "인근 단지가 비어도 선다"는 그대로 — 조합만 있으면 칩으로 선다 */}
      {(nearby.length > 0 || pairs.length > 0) && (
        <section className="card rise-in-2 rounded-2xl px-4 py-3.5" aria-labelledby="rail-nearby-title">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 id="rail-nearby-title" className="t-section text-ink">
              인근 단지
            </h2>
            {nearby.length > 0 && (
              <span className="t-sub text-text-3">
                {nearbyLabel} · {nearby.length}곳
              </span>
            )}
          </div>
          <ComplexNearby nearby={nearby} pairs={pairs} label={nearbyLabel} max={5} dense />
        </section>
      )}

      <div className="rise-in-3">
        <AiBriefingLazy complexId={complexId} region={briefingRegion} aptName={name} noteHref={noteHref} />
      </div>
      <AdZone placement="sidebar" seed={0} plan={null} />
    </aside>
  );
}

export default ComplexRail;
