/* [1253 · 21] 입주 물량 화면 — 클라이언트로 넘기는 행을 화면이 그리는 값만으로 줄인다(순수 함수 · node:test 가 부른다).
   SupplyClient 는 전량(1,300여 행)을 받아 지역 필터 · 월별 합계 · 지역 요약을 센다 — 거기엔 입주월 · 지역 · 세대수만 쓴다.
   단지명 · 주소 · 사업유형을 그리는 곳은 "이번(다음) 분기 입주" 표 6줄뿐인데, 그 세 값이 행마다 실려 RSC 138KB 의 대부분이었다
   (주소가 "○○도 ○○군 ○○면 ○○리 산21번지 외 44필지" 꼴로 길다).
   그 표에 오를 수 있는 행만 세 값을 남긴다 — 지역마다(전국 포함) 지금 분기 이후 처음 두 분기의 앞 6행.
   SupplyClient 의 고르는 규칙 그대로다: 목록(입주월 오름차순)을 분기로 묶어 "지금 분기, 없으면 그 뒤 첫 분기"의 앞 6행.
   두 분기를 남기는 까닭 — 화면은 ISR(하루)이라 그린 뒤 분기가 바뀌어도(마운트 뒤 실제 시각으로 다시 고른다) 다음 분기 표가 온전하다. */
import type { SupplyItemLike } from "@/lib/market/supply-wire";
import { validYm } from "@/lib/supply/window";

/** "이번 분기 입주" 표 줄 수(SupplyClient featured) */
export const SUPPLY_FEATURED_ROWS = 6;
/** 세 값을 남기는 분기 수 — 지금 분기 이후 처음 둘 */
export const SUPPLY_FEATURED_QUARTERS = 2;

/** 한국 날짜 기준 분기 키 "2026-4" — SupplyClient quarterKey 와 같은 식 */
export function kstQuarterKey(ms: number): string {
  const k = new Date(ms + 9 * 60 * 60 * 1000);
  return `${k.getUTCFullYear()}-${Math.ceil((k.getUTCMonth() + 1) / 3)}`;
}

/** 입주월의 분기 키 — 달이 잘못 적힌 행(202700 등)은 null(SupplyClient 의 "입주 시기 미정" 묶음 · 표에 오르지 않는다) */
export function supplyQuarterOf(ym: string): string | null {
  if (!validYm(ym)) return null;
  return `${ym.slice(0, 4)}-${Math.ceil(Number(ym.slice(4, 6)) / 3)}`;
}

/** 표에 오를 수 있는 행의 번호 */
export function supplyFeaturedCandidates(items: readonly SupplyItemLike[], nowMs: number): Set<number> {
  const nowKey = kstQuarterKey(nowMs);
  const keep = new Set<number>();
  const scopes: (string | null)[] = [null, ...new Set(items.map((s) => s.region || "기타"))];
  for (const scope of scopes) {
    const taken = new Map<string, number>();
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (scope !== null && (s.region || "기타") !== scope) continue;
      const q = supplyQuarterOf(s.moveInYm);
      if (!q || q < nowKey) continue;
      const n = taken.get(q);
      if (n === undefined && taken.size >= SUPPLY_FEATURED_QUARTERS) continue;
      if ((n ?? 0) >= SUPPLY_FEATURED_ROWS) continue;
      taken.set(q, (n ?? 0) + 1);
      keep.add(i);
    }
  }
  return keep;
}

/** 표에 오를 수 없는 행은 단지명 · 주소 · 사업유형을 비운다(집계에 쓰는 입주월 · 지역 · 세대수는 그대로 · 행 수 · 순서도 그대로) */
export function slimSupplyForClient<T extends SupplyItemLike>(items: readonly T[], nowMs: number): SupplyItemLike[] {
  const keep = supplyFeaturedCandidates(items, nowMs);
  return items.map((s, i) =>
    keep.has(i)
      ? { moveInYm: s.moveInYm, region: s.region, bizType: s.bizType, address: s.address, aptName: s.aptName, households: s.households }
      : { moveInYm: s.moveInYm, region: s.region, bizType: null, address: null, aptName: null, households: s.households },
  );
}
