/**
 * [1224] 오늘의 실거래 카드 — 소유자 2026-11-30 참고 화면("탭 + 2열 카드": 배지 · 지역 · 단지 · 큰 가격 · 면적/층 · 비교 두 줄 · 날짜 N).
 *
 * 재료는 ops.home_deal_cards(6시간마다 pg_cron 'home-deal-cards-refresh' — supabase/migrations/20261130090000_home_deal_cards.sql).
 * 탭 셋(소유자 선택): 거래 많은(busy) · 최근 실거래(latest) · 신고가(new_high). 참고 화면의 "실시간 인기 · 최저 매물가"는
 * 조회수 · 호가 매물 자료가 없어 실거래로 바꿨다. 비교 값이 없으면 그 줄을 그리지 않는다(지어내지 않는다).
 *
 * 이 파일은 순수 함수(표기)만 — node:test 가 부른다. 불러오기(loadDealCards)는 lib/market/deal-cards(서버 전용).
 */
import { complexHrefFromNames } from "@/lib/seo/complex-slug";

export type DealCardKind = "busy" | "latest" | "new_high";

/** [1225] 지역 묶음 — 캐시 표가 묶음마다 20건씩 순위를 낸다(전국 순위만 두면 창원 · 김해로 채워졌다) */
export type DealCardArea = "seoul" | "metro" | "other";

export const DEAL_CARD_AREAS: readonly { area: DealCardArea; label: string }[] = [
  { area: "seoul", label: "서울" },
  { area: "metro", label: "경기·인천" },
  { area: "other", label: "지방" },
] as const;

/** [1229 · B5] 서울 구 묶음 — 캐시 표 gu_group(묶음마다 20건 · 서울 전체 칩은 서울 순위 20건) */
export type DealCardGu = "gn3" | "mys" | "ndg" | "etc";
export const DEAL_CARD_GUS: readonly { gu: DealCardGu; label: string }[] = [
  { gu: "gn3", label: "강남3구" },
  { gu: "mys", label: "마용성" },
  { gu: "ndg", label: "노도강" },
  { gu: "etc", label: "그 외" },
] as const;

export const DEAL_CARD_TABS: readonly { kind: DealCardKind; label: string }[] = [
  { kind: "busy", label: "거래 많은" },
  { kind: "latest", label: "최근 실거래" },
  { kind: "new_high", label: "신고가" },
] as const;

export type DealCardRow = {
  kind: DealCardKind;
  area: DealCardArea;
  rank: number;
  regionName: string;
  complexName: string;
  areaM2: number | null;
  floor: number | null;
  priceMan: number;
  contractYm: string;
  contractDay: number | null;
  prevPriceMan: number | null;
  prevMaxMan: number | null;
  monthMedianMan: number | null;
  trades30d: number | null;
  /** [1229 · B5] 서울만 — 구 묶음 */
  guGroup?: DealCardGu | null;
};

export type DealCardView = {
  key: string;
  area: DealCardArea;
  /** [1229 · B5] 서울 카드의 구 묶음 · top = 지역 순위 20 안(서울 전체 칩에 보임) */
  gu: DealCardGu | null;
  top: boolean;
  badge: string;
  district: string;
  name: string;
  href: string;
  price: string;
  spec: string;
  lines: { label: string; diff: string; tone: "up" | "down" | "flat" }[];
  date: string;
  isNew: boolean;
};

/** "13억 9,000" · "9,800만" — 참고 화면처럼 끝 "만"은 억이 있을 때 생략 */
export function cardPrice(man: number): string {
  if (!Number.isFinite(man) || man <= 0) return "—";
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (eok === 0) return `${rest.toLocaleString("ko-KR")}만`;
  return rest === 0 ? `${eok.toLocaleString("ko-KR")}억` : `${eok.toLocaleString("ko-KR")}억 ${rest.toLocaleString("ko-KR")}`;
}

/** 차이(만원) → "+9,000만" · "-1억 4,000" · "0" */
export function cardDiff(diffMan: number): string {
  if (!Number.isFinite(diffMan) || diffMan === 0) return "0";
  const sign = diffMan > 0 ? "+" : "-";
  return `${sign}${cardPrice(Math.abs(Math.round(diffMan)))}`;
}

const toneOf = (d: number): "up" | "down" | "flat" => (d > 0 ? "up" : d < 0 ? "down" : "flat");

/** 지역명 "서울 동작구" → "동작구" · "창원 성산구" → "성산구" · "김해시" → "김해시" */
export function cardDistrict(regionName: string): string {
  const parts = regionName.trim().split(/\s+/);
  return parts[parts.length - 1] || regionName;
}

/** "84㎡ · 12층" (있는 값만) */
export function cardSpec(areaM2: number | null, floor: number | null): string {
  return [
    areaM2 != null && areaM2 > 0 ? `${Math.round(areaM2)}㎡` : null,
    floor != null && floor !== 0 ? (floor < 0 ? `지하 ${Math.abs(floor)}층` : `${floor}층`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 계약일이 기준일로부터 3일 안이면 "새 거래"(N) */
export function isRecentDeal(ym: string, day: number | null, now: Date = new Date()): boolean {
  if (!/^\d{6}$/.test(ym) || day == null) return false;
  const t = Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(4, 6)) - 1, day);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = (today - t) / 86_400_000;
  return days >= 0 && days <= 3;
}

/** [1229 · B6] 단지 실거래 탭 주소 — 이름을 못 얻으면 단지 목록 그대로 */
export function dealCardHref(region: string, name: string): string {
  const base = complexHrefFromNames(region, name);
  return base === "/complex" ? base : `${base}?tab=price`;
}

/** 행 → 카드 한 장. 탭마다 배지 · 비교 줄이 다르다 */
export function toDealCardView(r: DealCardRow, now: Date = new Date()): DealCardView {
  const lines: DealCardView["lines"] = [];
  if (r.kind === "new_high" && r.prevMaxMan != null) {
    const d = r.priceMan - r.prevMaxMan;
    lines.push({ label: "이전 최고가 대비", diff: cardDiff(d), tone: toneOf(d) });
  }
  if (r.prevPriceMan != null && !(r.kind === "new_high" && r.prevPriceMan === r.prevMaxMan)) {
    const d = r.priceMan - r.prevPriceMan;
    lines.push({ label: "직전 거래 대비", diff: cardDiff(d), tone: toneOf(d) });
  }
  if (r.monthMedianMan != null && lines.length < 2) {
    const d = r.priceMan - r.monthMedianMan;
    lines.push({ label: "지난달 대비", diff: cardDiff(d), tone: toneOf(d) });
  }
  const badge =
    r.kind === "new_high"
      ? "역대 최고가"
      : r.kind === "busy"
        ? `30일 거래 ${r.trades30d ?? 0}건`
        : r.trades30d != null && r.trades30d > 1
          ? `30일 ${r.trades30d}건 중 최근`
          : "새로 신고된 거래";
  const dd = r.contractDay != null ? String(r.contractDay).padStart(2, "0") : null;
  return {
    key: `${r.kind}-${r.area}-${r.rank}`,
    area: r.area,
    gu: r.area === "seoul" ? (r.guGroup ?? null) : null,
    top: r.rank <= 20,
    badge,
    district: cardDistrict(r.regionName),
    name: r.complexName,
    /* [1229 · B6] 카드 = 거래 한 건 → 단지 화면 실거래 탭으로 바로(첫 화면 아님) */
    href: dealCardHref(r.regionName, r.complexName),
    price: `매매 ${cardPrice(r.priceMan)}`,
    spec: cardSpec(r.areaM2, r.floor),
    lines: lines.slice(0, 2),
    date: `${r.contractYm.slice(0, 4)}.${r.contractYm.slice(4, 6)}${dd ? `.${dd}` : ""}`,
    isNew: isRecentDeal(r.contractYm, r.contractDay, now),
  };
}


/** [1229 · A2] 단지 화면 머리 배지 — 이 단지가 오늘의 실거래 표(신고가 · 거래 많은)에 들면 한 줄 배지.
    같은 지역 · 같은 이름 행만(캐시 표가 주소까지 가려 같은 이름 다른 단지는 이미 나뉘어 있다). 없으면 빈 목록 */
export type ComplexDealSignal = { kind: "new_high" | "busy"; label: string; href: string };
export function complexDealSignals(rows: readonly DealCardRow[], region: string, name: string): ComplexDealSignal[] {
  const r0 = region.trim();
  const n0 = name.trim();
  if (!r0 || !n0) return [];
  const mine = rows.filter((r) => r.regionName === r0 && r.complexName === n0);
  const out: ComplexDealSignal[] = [];
  const high = mine.find((r) => r.kind === "new_high");
  if (high) {
    const dd = high.contractDay != null ? `.${String(high.contractDay).padStart(2, "0")}` : "";
    const spec = high.areaM2 != null ? ` · ${Math.round(high.areaM2)}㎡` : "";
    out.push({ kind: "new_high", label: `역대 최고가 ${cardPrice(high.priceMan)} · ${high.contractYm.slice(2, 4)}.${high.contractYm.slice(4, 6)}${dd}${spec}`, href: `/today?tab=new_high&area=${high.area}` });
  }
  const busy = mine.find((r) => r.kind === "busy");
  if (busy && busy.trades30d != null) {
    out.push({ kind: "busy", label: `30일 거래 ${busy.trades30d}건 · ${DEAL_CARD_AREAS.find((a) => a.area === busy.area)?.label ?? ""} ${busy.rank}위`.trim(), href: `/today?tab=busy&area=${busy.area}` });
  }
  return out;
}

/** [1229 · A3·A4] 지역 카드 고르기 — 신고가 먼저(최대 2) · 나머지는 최근 실거래로 채워 최대 n장 · 같은 단지는 한 장 · exclude(지금 보는 단지)는 뺀다 */
export function pickRegionCards(rows: readonly DealCardRow[], n = 4, exclude?: string): DealCardRow[] {
  const ex = exclude?.trim() ?? "";
  const seen = new Set<string>();
  const out: DealCardRow[] = [];
  const take = (r: DealCardRow) => {
    if (out.length >= n || seen.has(r.complexName) || (ex && r.complexName === ex)) return;
    seen.add(r.complexName);
    out.push(r);
  };
  rows.filter((r) => r.kind === "new_high").slice(0, 2).forEach(take);
  rows.filter((r) => r.kind === "latest").forEach(take);
  rows.filter((r) => r.kind === "new_high").forEach(take);
  return out;
}

/** 비교 줄 이름을 오른쪽 칸에 맞게 줄인다 — "직전 거래 대비" → "직전" · "지난달 대비" → "지난달" · "이전 최고가 대비" → "이전 최고" */
export function shortDiffLabel(label: string): string {
  return label.replace(/\s*대비$/, "").replace(/^직전 거래$/, "직전").replace(/^이전 최고가$/, "이전 최고");
}
