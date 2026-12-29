/**
 * [1025] getComplexDeals 에 includeCancelled 옵션(기본 false) — 단지 상세 최근 실거래 표만 해제 신고 행을 취소선으로 보인다.
 *        매매 조회 4곳(대표 행·목록·공용 행·해제 행)에 property_type='apartment' — 동명 오피스텔이 섞이지 않게.
 * 단지(complex) 데이터 — 실거래(market_transactions) 기반.
 *
 * 배경(사실 우선): 과거엔 `complexes`/`complex_transactions` 테이블을 가정했으나
 * 운영 DB엔 존재하지 않아 단지 허브가 항상 목업이었다. 실데이터는 국토교통부 실거래
 * `market_transactions`(complex_name·region_name·contract_ym·deal_amount_krw)에 있으므로
 * 단지 식별자를 base64url(region_name + SEP + complex_name)로 인코딩해 이 테이블을 단지처럼 조회한다.
 * 좌표(lat/lng)는 실거래에 없어 기본 null → 거리뷰·지도 마커는 자동 숨김.
 * 단, apt-detail-enrich 크론이 대장 마스터 metadata 에 좌표를 백필하므로,
 * D7 매칭이 성공한 단지는 아래 enrich 에서 좌표·건설사가 채워진다.
 */
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { getServiceSupabase } from "@/lib/supabase/service";
import { getReadOnlySupabase } from "@/lib/newui/supabase-read";
import { AREA_BANDS } from "@/lib/market/bands";
import { APT_MASTER_SOURCE_KEY } from "@/lib/complex/apartment-master";
import {
  kaptRegionLabel,
  normalizeComplexName,
  parseMtAddress,
  pickBestMaster,
  pickMarketNameForMaster,
} from "@/lib/complex/master-match";
import { logger } from "@/lib/log";
/* [1008 · S] 단지 이름 검색 규칙(순수 함수) — searchComplexes·suggestComplexes 가 쓴다 */
import {
  matchComplex,
  normalizeComplexQueryText,
  parseComplexQuery,
  rankComplexes,
  tokenizeComplexQuery,
} from "@/lib/search/complex-match";
import { expandComplexAlias } from "@/lib/search/normalize-query";
/* [1254] 자판 낱자 오타(이마크빙 → 리마크빌) — 0건 제안의 조각 · 순위 */
import { rankTokenSuggestions, typoNeedles } from "@/lib/search/fuzzy-suggest";
import { decoratedParam } from "@/lib/seo/complex-slug";
/* [967 · 16] 월별 접기(면적대 분할 포함) — getTransactionHistoryWithBands 가 쓴다 */
import { foldTradesByMonth, type TxMonthBandSlice } from "@/lib/complex/tx-month-fold";
import { latestTradeRow, type HubDeal } from "@/lib/complex/hub-price";
import { dealMarkKey, type DealMarks } from "@/lib/complex/deal-marks";
import { findCatalogRegionStrict } from "@/lib/region/catalog";
import { complexBucketTag, complexRegionTag } from "@/lib/complex/region-tag";
export { applyDealMarks, dealMarkKey, type DealMarks } from "@/lib/complex/deal-marks";

/**
 * 조회 실패는 던진다 — "없음"으로 답하지 않는다.
 *
 * 이 파일의 함수들은 예전에 `const { data } = await …` 로 error 를 버렸다.
 * 그러면 조회가 실패했을 때 data 가 null 이라 빈 배열·null 이 나가고, 화면은
 * 그것을 "실거래가 없는 단지", "면적대별 시세 없음", "검색 결과 없음"으로
 * 그린다. 특히 getComplexById 는 null 이 곧 notFound() 인데
 * app/complex/[id]/page.tsx 는 `export const revalidate = 120` 인 ISR 이라,
 * 한 번의 조회 실패가 "그런 단지는 없습니다" 404 를 2분간 캐시에 얼려 넣는다.
 * 5xx 는 캐시되지 않으므로, 못 읽었으면 던지는 편이 사실에 가깝고 안전하다.
 *
 * 부르는 쪽 규칙:
 *   - 페이지(app/complex/[id], app/embed/complex/[id]) — 핵심은 그대로 던져
 *     5xx, 곁가지 섹션은 settle()/try 로 받아 "못 불러왔어요"를 따로 그린다.
 *   - API 라우트 — dbUnavailable() 로 503 + Retry-After. 404·빈 배열 금지.
 * `!sb`(env 미설정) 는 여기 해당하지 않는다 — 그건 실패가 아니라 미설정이다.
 */
function dbError(where: string, err: { message?: string } | null): Error {
  return new Error(`${where} 조회 실패: ${err?.message ?? "알 수 없는 오류"}`);
}

export interface ComplexRow {
  id: string;
  /**
   * SEO 표준(canonical) URL 에 쓸 id — **항상 name-id**(base64url(region+SEP+name)).
   *
   * `id` 와 왜 나누는가:
   *   kapt 코드가 매칭되면 `id` 는 `kapt.A10027336` 으로 바뀐다(동명 충돌 회피).
   *   그런데 사이트맵은 (region_name, complex_name) 만 가진 집계 MV
   *   (market_agg.complex_sitemap_mv) 에서 만들어지므로 kapt 코드를 알 수 없고,
   *   `encodeComplexId(region, name)` 형태만 낼 수 있다.
   *   그래서 canonical 이 `id` 를 따라가면 사이트맵이 제출한 URL 과 페이지가
   *   선언하는 표준 URL 이 갈라진다 → 구글은 제출 URL 을 "대체 페이지"로 처리하고
   *   색인하지 않는다.
   *
   *   2026-08-05 실측(scripts/audit-sitemap-canonical.mjs, 표본 120):
   *   36건(30%) 불일치 = 약 7,700개 URL 이 색인 경쟁에서 자동 탈락.
   *
   * 그래서 canonical 은 **사이트맵이 만들 수 있는 형태**로 고정한다.
   * kapt 진입(`/complex/kapt.X`)도 이 값을 canonical 로 선언하므로 신호가 합쳐진다.
   * `id` 는 내부 조회·링크용으로 그대로 두어 기존 동작을 바꾸지 않는다.
   */
  canonical_id: string;
  kapt_code: string | null;
  name: string;
  city: string;
  district: string;
  address: string | null;
  road_address: string | null;
  lat: number | null;
  lng: number | null;
  building_type: string;
  build_year: number | null;
  total_floors: number | null;
  households: number | null;
  /** 동 수 — V4 상세(detailFetchedAt) 있을 때만 */
  building_count: number | null;
  /** 총 주차 대수 — V4 상세 있을 때만 */
  parking_count: number | null;
  parking_per_hh: number | null;
  builder_name: string | null;
  heating: string | null;
  /** [1024] 승강기 대수 — K-apt 상세(elevatorCount). 대장 매칭이 없으면 없다(선택 필드 — 다른 생성자를 깨지 않게) */
  elevator_count?: number | null;
  /** [1024] 관리방식("위탁관리"·"자치관리") — K-apt metadata.manageType */
  manage_type?: string | null;
  /** [1024] 분양형태("분양"·"임대") — K-apt metadata.saleType */
  sale_type?: string | null;
  /** [1108] 최근 6개월 매매 신고 건수(해제 제외) — 단지 통계 매트뷰(complex_tx_stats_base.recent_trade_count)로 만든 행에만.
   *  단지 상세 "인근 단지" 줄의 사실 하나. 다른 생성자(대장 · 지오코드)에는 없다(선택 필드). */
  recent_trade_count?: number | null;
}

export interface ComplexTransactionRow {
  complex_id: string;
  yyyymm: string;
  area_m2: number | null;
  avg_manwon: number;
  min_manwon: number | null;
  max_manwon: number | null;
  deal_count: number;
  source: string;
}

// ── 단지 식별자 인코딩/디코딩 ─────────────────────────────────────────
/** region_name / complex_name 구분자 — 이름·지역에 나타나지 않는 제어문자(U+0001) */
const SEP = String.fromCharCode(1);
/* [#51] SEP 는 lib/seo/complex-slug.ts 의 COMPLEX_ID_SEP 와 같은 값이어야 한다
   (미들웨어가 같은 규칙으로 id 를 해석한다 — 갈라지면 리다이렉트가 어긋난다). */

/**
 * K-apt 코드 기반 id — 동명 단지 병합 리스크를 줄이기 위한 v2.
 * 기존 name id(`/complex/{base64}`)는 그대로 유효하고, kapt 가 있으면 이 형태를 우선한다.
 */
export const KAPT_COMPLEX_ID_PREFIX = "kapt.";

/** region_name + complex_name → URL-safe id */
export function encodeComplexId(region: string, name: string): string {
  return Buffer.from(`${region}${SEP}${name}`, "utf8").toString("base64url");
}

/** K-apt 코드 → 안정적 URL id (동명 충돌 회피) */
export function encodeKaptComplexId(kaptCode: string): string {
  const code = kaptCode.trim().toUpperCase();
  return `${KAPT_COMPLEX_ID_PREFIX}${code}`;
}

/**
 * 단지 허브의 표준(canonical) 경로.
 *
 * ★ 사이트맵(lib/seo/build-sitemap.ts)과 canonical(generateMetadata)이 **반드시**
 *   같은 문자열을 내야 한다. 그래서 양쪽 다 이 함수만 부른다.
 *   여기서 갈라지면 색인이 통째로 막힌다(canonical_id 주석의 실측 참고).
 *
 * 사이트맵은 (region_name, complex_name) 만 아는 상태에서 URL 을 만들어야 하므로
 * `complexCanonicalPathFromNames` 쪽을 쓴다. 두 함수의 출력은 정의상 동일하다.
 */
export function complexCanonicalPath(row: Pick<ComplexRow, "canonical_id">): string {
  /* [#51] canonical_id 는 항상 name-id — 이름을 복원해 슬러그 장식을 붙인다.
     복원 실패(이론상 불가)면 기존 base64 경로로 안전 후퇴. */
  const dec = decodeComplexId(row.canonical_id);
  if (!dec) return `/complex/${encodeURIComponent(row.canonical_id)}`;
  return complexCanonicalPathFromNames(dec.region, dec.name);
}

/** 사이트맵용 — 행(region_name, complex_name)만으로 같은 경로를 만든다.
 *  [#51] 한글 슬러그 전환: /complex/{슬러그}.{base64id}. 해석은 항상 꼬리 id 로만
 *  하므로(미들웨어·페이지 공통) 슬러그 표기가 바뀌어도 링크는 죽지 않는다.
 *  NEXT_PUBLIC_COMPLEX_URL_STYLE=code 면 기존 base64 경로로 롤백된다. */
export function complexCanonicalPathFromNames(region: string, name: string): string {
  const pureId = encodeComplexId(region, name);
  return `/complex/${encodeURIComponent(decoratedParam(region, name, pureId))}`;
}

export type ParsedComplexId =
  | { kind: "kapt"; kaptCode: string }
  | { kind: "name"; region: string; name: string };

/** id → kapt 또는 name 해석 (실패 시 null) */
export function parseComplexId(id: string): ParsedComplexId | null {
  const raw = id.trim();
  if (!raw) return null;
  if (raw.startsWith(KAPT_COMPLEX_ID_PREFIX)) {
    const kaptCode = raw.slice(KAPT_COMPLEX_ID_PREFIX.length).trim().toUpperCase();
    return kaptCode ? { kind: "kapt", kaptCode } : null;
  }
  const dec = decodeComplexId(raw);
  return dec ? { kind: "name", region: dec.region, name: dec.name } : null;
}

/**
 * 조회 함수용 decode — kapt id 를 받으면 **로그를 남기고** null 을 준다.
 *
 * 왜 필요한가 (2026-08-05 실제 버그):
 *   getComplexById 는 kapt 매칭이 되면 row.id 를 `kapt.A10027336` 으로 바꾼다.
 *   그런데 getTransactionHistory·getAreaBands·getRegionRelative 는 전부
 *   `decodeComplexId(id)` 로 시작하고, 그 함수는 kapt id 에 null 을 준다.
 *   호출부는 그 null 을 "없음"으로 해석해 **빈 배열**을 돌려줬다.
 *   결과: 실거래가 160~212건 있는 단지가 "실거래 없음 · 시세 준비 중"으로 렌더됐다
 *   (표본 12개 중 6개). 아무 데도 오류가 남지 않아 반년 가까이 안 보였다.
 *
 *   "없다"와 "못 읽었다"를 구분하는 이 저장소의 원칙이 여기서만 새고 있었다.
 *   호출자는 canonical_id(항상 name-id)를 넘겨야 한다.
 */
function decodeComplexIdForQuery(
  id: string,
  where: string,
): { region: string; name: string } | null {
  if (id.startsWith(KAPT_COMPLEX_ID_PREFIX)) {
    /* [1007] kapt 형태 URL 로 열린 단지마다 렌더당 2~3줄(면적대·지역 대비·이력) — where 별 1분 1건 */
    logger.warnSampled(
      `complex-kapt-id:${where}`,
      `[complex] ${where}: kapt id(${id})로는 조회할 수 없습니다 — 빈 결과는 "거래 없음"이 아니라 "잘못된 키"입니다. ComplexRow.canonical_id 를 넘기세요.`,
    );
    return null;
  }
  return decodeComplexId(id);
}

/** id → { region, name } (실패 시 null). kapt id 는 null — getComplexById 가 분기한다. */
export function decodeComplexId(id: string): { region: string; name: string } | null {
  if (id.startsWith(KAPT_COMPLEX_ID_PREFIX)) return null;
  try {
    const raw = Buffer.from(id, "base64url").toString("utf8");
    const idx = raw.indexOf(SEP);
    if (idx < 0) return null;
    const region = raw.slice(0, idx);
    const name = raw.slice(idx + 1);
    if (!region || !name) return null;
    return { region, name };
  } catch {
    return null;
  }
}

/** region_name("서울 송파구"·"광명시")을 city/district로 분해 */
function splitRegion(region: string): { city: string; district: string } {
  const parts = region.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { city: region, district: region };
  if (parts.length === 1) return { city: parts[0], district: parts[0] };
  return { city: parts[0], district: parts.slice(1).join(" ") };
}

function toComplexRow(
  region: string,
  name: string,
  sample: { address?: string | null; build_year?: number | null; recent_trade_count?: number | null } = {},
): ComplexRow {
  const { city, district } = splitRegion(region);
  return {
    /* [1108] 매트뷰 행이 준 최근 6개월 건수만 싣는다 — 없으면 키 자체를 두지 않는다(옛 호출자의 deepEqual 을 깨지 않게) */
    ...(typeof sample.recent_trade_count === "number" ? { recent_trade_count: sample.recent_trade_count } : {}),
    id: encodeComplexId(region, name),
    /* canonical 은 여기서 한 번만 정해지고 이후 누구도 덮어쓰지 않는다.
       (id 는 kapt 매칭 시 바뀐다 — 위 canonical_id 주석 참고) */
    canonical_id: encodeComplexId(region, name),
    kapt_code: null,
    name,
    city,
    district,
    address: sample.address?.trim() || null,
    road_address: null,
    lat: null,
    lng: null,
    building_type: "아파트",
    build_year: sample.build_year ?? null,
    total_floors: null,
    households: null,
    building_count: null,
    parking_count: null,
    parking_per_hh: null,
    builder_name: null,
    heating: null,
  };
}

/**
 * [1248 · A2] 조회가 끝내 실패했을 때(시간 초과 · 오류) — 이름 주소(region·name 이 URL 에 든 id)라면
 * 그 두 값만으로 최소 대표행을 세운다. 운영(12-05): 같은 단지 몇 곳이 크롤러 재방문마다 두 번 다 2.5초를 넘겨
 * 오류 화면(5xx)을 받았다 — 이름 · 지역은 이미 URL 에 있으니 머리와 곁다리 칸은 그릴 수 있다.
 * kapt id 는 이름을 모르므로 null(호출부가 예전처럼 던진다). "없는 단지"(조회 성공 · 0행)에는 쓰지 않는다.
 */
export function skeletonComplexRowFromId(id: string): ComplexRow | null {
  const dec = decodeComplexId(id);
  if (!dec || !dec.region.trim() || !dec.name.trim()) return null;
  return toComplexRow(dec.region, dec.name);
}

// ── 단지 조회 ────────────────────────────────────────────────────────

/** 단지명 정규화 — 공백 제거 + 후행 "아파트" 제거 (모델 간 name-매칭 기준). */
/* normalizeComplexName 은 master-match.ts 로 옮겼다 — 매칭 판정과 정규화가
   다른 규칙을 쓰기 시작하면 둘이 서로 다른 말을 하게 된다. */

/* ──────────────────────────────────────────────────────────────────────────
   [1253 · 2·3·26] 배포가 바뀌어도 남는 교차 요청 캐시(Vercel Data Cache).

   단지 화면 렌더 1번에 DB 조회가 15~20개 나간다(운영 pg_stat_statements: 최근 5.4시간 단지 렌더 ~5,500번 ×
   poi · 매물 · 글 · 재개발 · 노트 · 실거래 여러 개). ISR 은 배포마다 비워져서(3일 15번 배포) 배포 직후 DB 호출이
   5분당 3~4천 → 7~12천으로 뛰었다. 단지 · 동네 단위로 하루 한 번 바뀌는 재료는 여기 담는다 — 다음 배포 · 다음 ISR
   갱신 · 같은 동의 다른 단지가 DB 대신 이 캐시를 읽는다.
     · 수명은 단지 화면과 같은 7일(COMPLEX_DATA_CACHE_S). 더 짧으면 렌더가 읽는 순간 화면 수명이 그 값으로 끌려 내려간다
       (Next 는 렌더 중 읽은 캐시 revalidate 의 최솟값을 화면 수명으로 쓴다 — scripts/check-isr-ttl 이 빌드에서 막는다).
     · 단지별 재료(대표행 · 매매 행 · 해제 행)는 그 단지의 실거래 지역 · 묶음 태그(cx-r:… · lib/complex/region-tag)를 단다 —
       실거래 적재가 새 행이 생긴 단지의 묶음(많은 날은 지역)만 비우므로 화면과 재료가 함께 새로 그려진다.
       전역 태그("market")는 달지 않는다 — 하루 세 번 비워져 단지 2.4만 쪽이 통째로 다시 만들어진다(1089 · check-isr-ttl NO_GLOBAL_TAGS).
     · 동네 단위 재료(인근 단지 · 지역명)와 대장 마스터 보강("complex-master" 태그 · 수동 비움용)은 7일.
   취소 신호는 캐시 키가 될 수 없어 **캐시 안에서는 쓰지 않는다**. 호출부의 상한은 기다림만 끊고(raceAbort), 안의
   조회는 읽기 클라이언트의 시도별 상한 · 총 예산 · 장애 차단기(lib/supabase/resilient-fetch.ts) 안에서 스스로 끝난다.
   실패(throw)는 캐시에 남지 않는다 — 다음 요청이 다시 묻는다.
   ────────────────────────────────────────────────────────────────────────── */
/** 단지 화면 revalidate(604_800)와 같다 — 이보다 짧으면 화면 수명을 끌어내린다 */
const COMPLEX_DATA_CACHE_S = 2_592_000;
const COMPLEX_MASTER_CACHE_TAG = "complex-master";

/** 단지의 실거래 지역 · 묶음 태그 — 단지 화면이 tagComplexPageRegion 으로 붙이는 것과 같은 두 개 */
function complexDataTags(region: string, name: string): string[] {
  const tags: string[] = [];
  const r = complexRegionTag(region);
  if (r) tags.push(r);
  const b = complexBucketTag(region, name);
  if (b) tags.push(b);
  return tags;
}

/** 단지별 재료를 그 단지의 태그와 함께 캐시한다 — 태그가 인자마다 달라 호출마다 감싼다(키 = 접두 + 지역 + 이름) */
function perComplexCached<T>(
  keyPrefix: string,
  region: string,
  name: string,
  query: (region: string, name: string) => Promise<T>,
): Promise<T> {
  return unstable_cache(() => query(region, name), [keyPrefix, region, name], {
    revalidate: COMPLEX_DATA_CACHE_S,
    tags: complexDataTags(region, name),
  })();
}

/** 신호가 끝나면 기다림만 끊는다(안의 약속은 그대로 끝까지 간다 — 캐시를 채운다) */
function raceAbort<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  const reason = () => signal.reason ?? new DOMException("Aborted", "AbortError");
  if (signal.aborted) {
    p.catch(() => undefined);
    return Promise.reject(reason());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(reason());
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

type AptEnrich = {
  kaptCode: string | null;
  buildYear: number | null;
  heating: string | null;
  roadAddress: string | null;
  builder: string | null;
  /** 좌표 — apt-detail-enrich 크론이 백필한 metadata.lat/lng. 둘 다 있을 때만 채운다. */
  lat: number | null;
  lng: number | null;
  /** 세대수 — 국토부 상세(V4)에서 온 값일 때만. 아래 households 주석 참조. */
  households: number | null;
  /** 동 수 — 세대수와 같은 출처 조건 */
  buildingCount: number | null;
  /** 총 주차대수 — 같은 출처 조건 */
  parkingCount: number | null;
  /** [1024] 승강기·관리방식·분양형태 — K-apt 값 그대로(없으면 null). 개요 스트립이 쓴다 */
  elevatorCount: number | null;
  manageType: string | null;
  saleType: string | null;
};

/**
 * D7 — market_transactions(complex_name) ↔ apartment_complexes(name) 정합.
 * 실거래 단지명은 브랜드 기본형("리센츠")인데 대장 마스터는 접두/접미가 붙는다("잠실리센츠",
 * "헬리오시티아파트"). 시군구로 스코프하고 name ILIKE %기본형% (정방향 포함)으로 매칭한 뒤
 * 정규화 완전일치·최단 이름을 최적 매칭으로 골라 metadata(세대·준공·난방 등)를 뽑는다.
 * 조회 실패/무매칭 시 null(허브는 실거래만으로 graceful).
 *
 * source_key 스코프를 명시한 이유 — apartment_complexes 의 45%(17,704행)는 단지가 아니라
 * REB 이름 별칭·ID 레코드이고, 여기서 뽑으려는 네 필드(kaptCode·approvalDate·heating·
 * roadAddress)를 하나도 갖고 있지 않다. 지금까지는 아래 address 필터가 우연히 이들을
 * 걸러줬다 — 별칭 행은 address 가 빈 문자열이라 `%시군구%` 에 걸릴 수 없기 때문이다.
 * 하지만 그건 의도가 아니라 부수효과라, region 이 빈 문자열이면(district 가 falsy)
 * address 필터 자체가 사라지면서 별칭 행이 그대로 후보에 들어온다. 그때 아래 점수식은
 * 정규화 이름이 완전일치하면 0점을 주므로, 아무 정보도 없는 별칭 행이 진짜 마스터
 * ("잠실리센츠": 1000점대)를 이기고 뽑혀 enrich 가 조용히 전부 null 을 돌려준다.
 * .limit(25) 가 관련도 정렬보다 먼저 걸리는 것도 같은 이유로 위험하다.
 * 의도를 코드로 적는 편이 낫다.
 */
async function enrichFromApartmentComplex(
  region: string,
  name: string,
  /** 대표 실거래 주소("{시군구} {법정동} {지번}") — 동명·유사명 후보를 지번으로 가른다 */
  mtAddress?: string | null,
  /** [973] 호출부 상한과 같은 시계. 상한이 끝나면 질의도 끊는다. */
  signal?: AbortSignal,
): Promise<AptEnrich | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  const { district } = splitRegion(region); // 시군구 (예: 송파구)
  const core = normalizeComplexName(name).replace(/[%_]/g, "");
  if (core.length < 2) return null;

  let q = sb
    .from("apartment_complexes")
    .select("name, metadata")
    .eq("source_key", APT_MASTER_SOURCE_KEY)
    .ilike("name", `%${core}%`)
    .limit(25);
  if (district) q = q.ilike("address", `%${district}%`);
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  /* 대장 마스터는 부가정보(좌표·난방·도로명)라 없어도 허브는 실거래만으로 그린다.
     그래도 "못 읽음"과 "매칭 없음"은 다른 사실이라 실패는 던진다 — 조용히 null 이
     되면 지도 마커가 사라진 이유가 무매칭인지 장애인지 구분할 방법이 없다.
     부르는 쪽(getComplexById)이 받아서 로그로 남기고 실거래만으로 계속한다. */
  if (error) throw dbError("apartment_complexes", error);
  const rows =
    (data as { name: string; metadata: Record<string, unknown> | null }[] | null) ?? [];
  if (rows.length === 0) return null;

  /* 최적 매칭 — 판정은 lib/complex/master-match.ts (순수 함수, 실측 픽스처로
     단위검증). 예전 "완전일치 없으면 최단 이름" 규칙은 후보가 여럿일 때 옆
     단지를 임의로 골랐다 — 실사용자 신고(2026-08-10): "공작아파트"(관양동
     1588 = 공작부영2차 1,710세대)에 공작럭키(1587, 766세대)의 스펙 전부가
     붙어 있었다. 이제 지번 대조가 최우선이고, 판별 근거가 없으면 null 이다 —
     스펙 없는 패널이 옆 단지 스펙이 붙은 패널보다 낫다. */
  const picked = pickBestMaster(rows, name, parseMtAddress(mtAddress));
  if (!picked.best) {
    if (picked.reason === "ambiguous") {
      /* [1007] 같은 단지가 크롤될 때마다(하루 8,907 렌더) 반복되는 안내 — 1분 1건 + 생략 건수.
         어떤 단지가 보류됐는지는 첫 줄과 다음 창의 첫 줄에 남는다(전수 목록은 어드민 SEO 화면이 따로 센다). */
      logger.warnSampled(
        "complex-master-ambiguous",
        `[complex] 대장 매칭 보류(${picked.reason}) — 후보 ${rows.length}개를 지번·이름으로 못 갈랐다: ${region} ${name}`,
      );
    }
    return null;
  }
  return aptEnrichFromMetadata(picked.best.metadata ?? {});
}

/**
 * [1254 · 1] 대장 metadata 한 벌 → 보강값. enrichFromApartmentComplex(이름으로 고른 마스터)와 kapt 화면(코드로 집은 마스터)이
 * 같은 규칙을 쓴다 — 예전 kapt 경로는 좌표 · 관리방식 · 분양형태만 따로 옮겨 적었다. 순수 함수.
 */
export function aptEnrichFromMetadata(m: Record<string, unknown>): AptEnrich {
  const approval = typeof m.approvalDate === "string" ? m.approvalDate : "";
  const buildYear = /^\d{8}$/.test(approval) ? Number(approval.slice(0, 4)) : null;
  const lat = typeof m.lat === "number" && Number.isFinite(m.lat) ? m.lat : null;
  const lng = typeof m.lng === "number" && Number.isFinite(m.lng) ? m.lng : null;
  const hasCoord = lat != null && lng != null;
  /* 세대수 — **출처를 가려서** 쓴다.
   *
   * 예전 주석은 "householdCount 는 상당수 과대(중앙값 4천대)라 사용하지 않는다"
   * 였고, 그래서 지도 상세의 세대수가 늘 "—" 였다. 2026-07-27 실제로 재보니
   * 그 진단은 **출처 하나에만** 맞았다:
   *   · 대장 마스터 ETL 이 채운 값 (18,270행): 중앙값 4,640 · 최대 147,000 → 세대수가 아니다
   *   · 상세 API V4 가 채운 값 (3,401행):     중앙값   225 · 최대  12,330 → 맞는 값
   * V4 표본 검증: 올림픽파크포레온 12,032세대·85동, 디에이치퍼스티어아이파크
   * 6,702세대, 평촌어바인퍼스트 3,850세대 — 모두 실제와 일치한다.
   *
   * 즉 값이 나쁜 게 아니라 **두 출처가 같은 키에 섞여 있었다**. 그래서 전부
   * 버리는 대신 detailFetchedAt(=V4 상세를 실제로 받아온 표식)이 있을 때만 쓴다.
   * 표식이 없으면 null 을 돌려주고 화면은 "—" 로 남는다 — 틀린 숫자를 보여 주는
   * 것보다 모른다고 두는 편이 낫다.
   */
  const fromV4Detail = typeof m.detailFetchedAt === "string" && m.detailFetchedAt.length > 0;
  const posInt = (v: unknown): number | null => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };

  return {
    kaptCode: typeof m.kaptCode === "string" ? m.kaptCode : null,
    buildYear,
    heating: typeof m.heating === "string" ? m.heating : null,
    roadAddress: typeof m.roadAddress === "string" ? m.roadAddress : null,
    builder: typeof m.builder === "string" ? m.builder : null,
    lat: hasCoord ? lat : null,
    lng: hasCoord ? lng : null,
    households: fromV4Detail ? posInt(m.householdCount) : null,
    buildingCount: fromV4Detail ? posInt(m.buildingCount) : null,
    parkingCount: fromV4Detail ? posInt(m.parkingCount) : null,
    /* [1024] 승강기는 V4 상세 키(elevatorCount) — 세대수와 같은 출처 조건. 관리방식·분양형태는 마스터 ETL 이
       21,658행에 채운 키라 표식 없이 쓴다(문자열 그대로, 빈 문자열은 null). */
    elevatorCount: fromV4Detail ? posInt(m.elevatorCount) : null,
    manageType: typeof m.manageType === "string" && m.manageType.trim() ? m.manageType.trim() : null,
    saleType: typeof m.saleType === "string" && m.saleType.trim() ? m.saleType.trim() : null,
  };
}

/**
 * [949] 단지 대표행 조회를 두 단계로 갈랐다 — (1) 실거래 대표행(base) (2) 대장 마스터
 * enrich. getComplexById 는 예전과 똑같이 둘을 이어서 돌려주고, 허브 페이지는
 * base 만 먼저 받아 곁다리 조회(실거래 이력·인근 단지·좌표·매물)를 enrich 와
 * **동시에** 시작한다 — enrich 는 apartment_complexes ILIKE 라 계획 포함 30ms 안팎이고
 * 그동안 나머지 조회가 놀고 있었다(직렬 3단 → 2단).
 *
 * base 의 필드 중 enrich 가 바꾸는 것: id(kapt 형태), kapt_code, build_year(없을 때만),
 * heating, road_address, builder_name, lat/lng, households, building_count,
 * parking_count, parking_per_hh. 바뀌지 않는 것: name, city, district, canonical_id,
 * address. 곁다리 조회는 바뀌지 않는 필드만 써야 한다 — 단지 이야기(getComplexPosts)는
 * row.id 를 쓰므로 enrich 뒤에 부른다.
 */
export async function getComplexBaseById(
  id: string,
  /** [973] 호출부 상한과 **같은 시계**를 쓰는 취소 신호. 아래 클라이언트 주석 참고. */
  signal?: AbortSignal,
): Promise<ComplexRow | null> {
  const parsed = parseComplexId(id);
  if (!parsed) return null;
  if (parsed.kind === "kapt") {
    /* kapt 경로는 마스터에서 시작해 실거래로 보강하므로 두 단계로 갈리지 않는다 —
       여기서는 완성본을 돌려주고, enrichComplexRow 는 이를 그대로 통과시킨다.
       [1254 · 1] 호출부 상한과 같은 시계를 받는다(예전엔 신호를 버려 2.5초 상한이 기다림도 못 끊었다). */
    return getComplexByKaptCode(parsed.kaptCode, signal);
  }
  const dec = parsed;
  /* [973] 쓰기용 클라이언트(getServiceSupabase)에서 **읽기 전용**으로 바꾼다.
     그쪽은 상한이 없다(쓰기에 상한을 걸면 안 되니 당연하다). 그래서 DB 가
     포화되면 이 조회가 함수 상한까지 늘어졌고, PostgREST 가 503 을 돌려줘도
     한 번에 실패했다. 읽기 클라이언트는 시도별 상한·총 예산·502/503/504
     백오프 재시도를 이미 갖고 있다(lib/supabase/resilient-fetch.ts).
     anon 폴백도 안전하다 — market_transactions 는 anon SELECT 가 열려 있다(실측). */
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  // 이 단지의 매매 실거래가 1건이라도 있으면 실재하는 단지로 간주 (대표 정보 도출)
  /* [1222 · 1] 정렬을 build_year → contract_ym(인덱스 키 순서)로, 1행 → 최근 BASE_SAMPLE_ROWS 행으로.
     운영: "단지 정보 조회 시간 초과 (4000ms)" 719건/7일(사용자 128명). 예전 꼴(ORDER BY build_year … LIMIT 1)은
     인덱스(mt_trade_complex_cov2_idx — 키 region_name, complex_name, contract_ym DESC)의 순서와 달라 **그 단지의 매매
     전부**를 읽고 정렬한 뒤 1행을 남겼다 — 대단지(헬리오시티 1,000행+)일수록, 콜드 페이지일수록 길다. 이제 키 순서
     그대로 앞의 몇 줄만 읽고 멈춘다(Top-N 정렬 없음 · 단지 크기와 무관). 고르는 값: 준공년 = 그 몇 줄의 최댓값
     (재건축 뒤 같은 이름이면 최근 거래가 새 건물이라 오히려 맞다), 주소 = 가장 최근 거래의 주소(지번 · 읍면동 파싱용). */
  /* [1253 · 3] 대표행 표본은 배포가 바뀌어도 남는 캐시에서 먼저 읽는다(queryBaseSample · 아래) — 운영 7일 "단지 정보 2.5초 초과"
     22,809번 · 사용자 3,716명이 주소 · 연식 빠진 화면을 봤다. 몰릴 때 줄 서는 조회 하나를 통째로 뺀다.
     [973] 의 "상한이 끝나면 질의도 끊는다"는 이제 **기다림만** 끊는다(raceAbort) — 안의 조회는 인덱스 앞 8줄이라
     읽기 예산 안에서 곧 끝나고, 끝나면 캐시를 채워 다음 렌더가 덕을 본다. 오류는 캐시에 남지 않는다(던진다). */
  const rows = await raceAbort(baseSampleCached(dec.region, dec.name), signal);
  if (rows.length === 0) return null;
  return toComplexRow(dec.region, dec.name, pickBaseSample(rows));
}

/** [1222 · 1] 대표행 표본 줄 수 — 인덱스 키 순서로 앞에서 이만큼만 읽는다(한 잎 페이지 안) */
const BASE_SAMPLE_ROWS = 8;

/**
 * [1222 · 1] 대표행 표본 — 정렬을 build_year → contract_ym(인덱스 키 순서)로, 1행 → 최근 BASE_SAMPLE_ROWS 행으로.
 * 예전 꼴(ORDER BY build_year … LIMIT 1)은 인덱스(mt_trade_complex_cov2_idx — 키 region_name, complex_name, contract_ym DESC)의
 * 순서와 달라 그 단지의 매매 전부를 읽고 정렬했다. 이제 키 순서 그대로 앞의 몇 줄만 읽고 멈춘다.
 * [1253 · 3] getComplexBaseById 에서 떼어 교차 요청 캐시(baseSampleCached)로 감쌌다. 읽기 전용 클라이언트(상한 · 503 재시도 ·
 * 차단기). anon 폴백도 안전하다 — market_transactions 는 anon SELECT 가 열려 있다(실측).
 */
async function queryBaseSample(
  region: string,
  name: string,
): Promise<{ address: string | null; build_year: number | null }[]> {
  const sb = getReadOnlySupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("market_transactions")
    .select("address, build_year")
    .eq("complex_name", name)
    .eq("region_name", region)
    .eq("transaction_type", "trade")
    .eq("property_type", "apartment")
    .eq("is_cancelled", false)
    .order("contract_ym", { ascending: false })
    .limit(BASE_SAMPLE_ROWS);
  /* 여기서 빈 배열을 돌려주면 허브 페이지가 notFound() 를 부른다 — 못 읽은 것을 "없다"로 말하면 안 되므로 던진다. */
  if (error) throw dbError(`market_transactions (단지 ${name})`, error);
  return (data as { address: string | null; build_year: number | null }[] | null) ?? [];
}

/** [1253 · 3] 그 단지에 새 실거래가 들어오면 적재가 단지 태그로 비운다 — 그 밖엔 7일 */
const baseSampleCached = (region: string, name: string) =>
  perComplexCached("complex-base-sample-v2", region, name, queryBaseSample);

/** [1222 · 1] 최근 몇 줄 → 대표 정보 한 벌(준공년 = 최댓값 · 주소 = 앞에서 처음 나온 값). 순수 함수 */
export function pickBaseSample(
  rows: readonly { address: string | null; build_year: number | null }[],
): { address: string | null; build_year: number | null } {
  let address: string | null = null;
  let buildYear: number | null = null;
  for (const r of rows) {
    if (address == null && r.address?.trim()) address = r.address;
    if (typeof r.build_year === "number" && Number.isFinite(r.build_year) && (buildYear == null || r.build_year > buildYear)) {
      buildYear = r.build_year;
    }
  }
  return { address, build_year: buildYear };
}

/**
 * [1222 · 1] 대표행 조회(getComplexBaseById)가 시간 초과·오류로 끝났을 때의 **폴백** — 렌더가 이미 띄운 공용 매매 행
 * (loadTradeRowsShared · React cache · 단지 화면은 어차피 이 행을 읽는다 → 추가 질의 0)으로 단지가 있다는 사실만 세운다.
 * 주소·준공년은 없다(null — 지어내지 않는다: 읍면동 대신 시군구 · "준공 미확인"). 대장 보강(enrich)은 이 행에도 그대로 돈다.
 * 돌려주는 값:
 *   · ComplexRow — 매매 행이 1건 이상(이 단지는 있다)
 *   · null      — 판단 불가(kapt id · 행 0건). **부르는 쪽은 null 을 "없는 단지"로 읽으면 안 된다** — 원래 오류를 다시 던진다
 *                 (0건은 금액>0 조건이 대표행 질의와 달라 "없음"의 증거로 약하다 · 404 를 7일 캐시에 얼리지 않는다).
 */
export async function getComplexBaseFromSharedTrades(id: string): Promise<ComplexRow | null> {
  const parsed = parseComplexId(id);
  if (!parsed) return null;
  if (parsed.kind === "kapt") return kaptBaseFallback(parsed.kaptCode);
  const rows = await loadTradeRowsShared(parsed.region, parsed.name);
  if (rows.length === 0) return null;
  return toComplexRow(parsed.region, parsed.name);
}

/**
 * 이름 매칭이 못 가른 단지를 **필지(동+번지)** 연결로 보강한다.
 *
 * [971] 위 enrichFromApartmentComplex 는 `name ILIKE %기본형%` 로 후보를 좁힌다.
 * 그래서 이름이 서로 품지 않는 짝("공작" ↔ "공작부영2차" 는 되지만, 국토부
 * "성호" ↔ K-apt "호원성호" 처럼 접두가 붙으면 ILIKE 는 되는데 반대로 접두가
 * 다르면 안 된다)이나 후보가 갈려 보류된 단지는 스펙이 통째로 빈다.
 *
 * complex_master_link 는 같은 문제를 이름이 아니라 주소로 푼다 — 같은 필지에
 * 선 아파트는 같은 아파트다. 그 결과가 complex_tx_stats 의 뒷 컬럼으로 나와
 * 있으므로, 여기서는 (지역, 단지명) 한 줄만 읽으면 된다.
 *
 * 안전 규칙은 저쪽(매트뷰)에 이미 들어 있다: 세대수는 후보들의 값이 하나로
 * 모일 때만, 나머지 스펙은 후보가 정확히 하나일 때만 채워진다. 그래서 여기서
 * 따로 갈라 볼 것이 없다 — 비어 있으면 비어 있는 게 맞는 것이다.
 * (2026-08-10 "공작아파트" 사고의 원칙: 스펙 없는 패널이 옆 단지 스펙이 붙은
 *  패널보다 낫다.)
 *
 * 좌표는 여기서 오지 않는다 — 이 표에 좌표 컬럼이 없다. 지도 좌표는 계속
 * complex_geocode(네이버 지오코딩 캐시)가 담당한다.
 */
async function enrichFromMasterLink(
  region: string,
  name: string,
  signal?: AbortSignal,
): Promise<AptEnrich | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  let q = sb
    .from("complex_tx_stats")
    .select(
      "households, parking_count, building_count, heating, builder, approval_date, road_address",
    )
    .eq("region_name", region)
    .eq("complex_name", name);
  /* .abortSignal 은 필터 빌더에만 있다 — .maybeSingle() 뒤에는 못 붙인다. */
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q.maybeSingle();
  if (error) throw dbError("complex_tx_stats (단지 스펙)", error);
  if (!data) return null;
  const m = data as {
    households: number | null;
    parking_count: number | null;
    building_count: number | null;
    heating: string | null;
    builder: string | null;
    approval_date: string | null;
    road_address: string | null;
  };
  const approval = m.approval_date ?? "";
  const buildYear = /^\d{8}$/.test(approval) ? Number(approval.slice(0, 4)) : null;
  /* 한 칸도 못 채울 거면 null 이 낫다 — 호출부가 "매칭 없음"으로 계속하게 한다. */
  const anything =
    m.households != null ||
    m.parking_count != null ||
    m.building_count != null ||
    m.heating != null ||
    m.builder != null ||
    m.road_address != null ||
    buildYear != null;
  if (!anything) return null;
  return {
    kaptCode: null,
    buildYear,
    heating: m.heating,
    roadAddress: m.road_address,
    builder: m.builder,
    lat: null,
    lng: null,
    households: m.households,
    buildingCount: m.building_count,
    parkingCount: m.parking_count,
    /* [1024] 필지 연결 매트뷰에는 이 세 열이 없다 — 모른다(null) */
    elevatorCount: null,
    manageType: null,
    saleType: null,
  };
}

/** getComplexBaseById 결과에 대장 마스터 정보를 입힌다 (kapt 경로 결과는 그대로 통과). */
/* [1253 · 26] 대장 마스터 보강 캐시 — 마스터는 거의 안 바뀐다(7일). 신호 없이 돌리고 기다림은 호출부가 끊는다. */
const aptEnrichCached = unstable_cache(
  (region: string, name: string, mtAddress: string | null) => enrichFromApartmentComplex(region, name, mtAddress),
  ["complex-apt-enrich-v1"],
  { revalidate: COMPLEX_DATA_CACHE_S, tags: [COMPLEX_MASTER_CACHE_TAG] },
);
const masterLinkCached = unstable_cache(
  (region: string, name: string) => enrichFromMasterLink(region, name),
  ["complex-master-link-v1"],
  { revalidate: COMPLEX_DATA_CACHE_S, tags: [COMPLEX_MASTER_CACHE_TAG] },
);

export async function enrichComplexRow(
  base: ComplexRow,
  /** [973] 상한이 끝나면 이 보강 질의들도 같이 끊는다(선택 정보라 끊어도 화면은 선다). */
  signal?: AbortSignal,
): Promise<ComplexRow> {
  if (parseComplexId(base.id)?.kind === "kapt") return base;
  const dec = decodeComplexId(base.canonical_id);
  if (!dec) return base;
  // D7 — 대장 마스터(apartment_complexes) 매칭 enrich (세대수·준공·난방·도로명·kapt).
  // 실패해도 허브는 실거래만으로 그린다. 다만 조용히 넘기지 않고 로그는 남긴다.
  /* [1253 · 26] 대장 마스터 보강은 7일 캐시에서(aptEnrichCached) — 단지 이름 ILIKE 가 렌더마다 돌았다(5.4시간 6,228번) */
  const apt = await raceAbort(aptEnrichCached(dec.region, dec.name, base.address ?? null), signal).catch((e) => {
    /* [1007] DB 포화 순간엔 렌더마다 나온다 — 1분 1건(첫 건은 그대로) */
    logger.warnSampled("complex-enrich-master", "[complex] 대장 마스터 enrich 실패 — 실거래만으로 계속", e);
    return null;
  });
  if (apt) return applyMasterEnrich(base, apt);
  /* [971] 이름으로 못 가른 단지는 필지 연결로 한 번 더 본다. 여기까지 비면
     실거래만으로 그린다 — 그건 "모른다"이지 장애가 아니다. */
  const linked = await raceAbort(masterLinkCached(dec.region, dec.name), signal).catch((e) => {
    logger.warnSampled("complex-enrich-link", "[complex] 필지 연결 enrich 실패 — 실거래만으로 계속", e);
    return null;
  });
  if (!linked) return base;
  return applyMasterEnrich(base, linked);
}

export async function getComplexById(id: string): Promise<ComplexRow | null> {
  const base = await getComplexBaseById(id);
  if (!base) return null;
  return enrichComplexRow(base);
}

function applyMasterEnrich(base: ComplexRow, apt: AptEnrich): ComplexRow {
  {
    // (블록은 이전 getComplexById 본문을 그대로 옮긴 것 — 들여쓰기 diff 를 줄이려고 남겼다)
    base.kapt_code = apt.kaptCode ?? base.kapt_code;
    /* kapt 가 있으면 URL id 도 kapt 형태로 노출 — 동명 충돌 시 링크가 갈라진다.
       기존 name-id 북마크는 위 decode 경로로 계속 동작한다. */
    if (apt.kaptCode) base.id = encodeKaptComplexId(apt.kaptCode);
    base.build_year = base.build_year ?? apt.buildYear; // 실거래 build_year 우선
    base.heating = apt.heating ?? base.heating;
    base.road_address = apt.roadAddress ?? base.road_address;
    base.builder_name = apt.builder ?? base.builder_name;
    if (apt.lat != null && apt.lng != null) {
      base.lat = apt.lat;
      base.lng = apt.lng;
    }
    // 세대수 — V4 상세에서 온 값만 온다(enrichFromApartmentComplex 주석 참조).
    base.households = apt.households ?? base.households;
    base.building_count = apt.buildingCount ?? base.building_count;
    base.parking_count = apt.parkingCount ?? base.parking_count;
    /* 세대당 주차대수는 여기서 계산한다. 두 값 다 같은 상세 응답에서 왔고,
       세대수가 0이면 나눗셈이 무한대가 되므로 households > 0 일 때만. */
    if (apt.parkingCount != null && apt.households != null && apt.households > 0) {
      base.parking_per_hh = Math.round((apt.parkingCount / apt.households) * 100) / 100;
    }
    /* [1024] 개요 스트립 세 칸 — 값이 있을 때만 덮는다 */
    base.elevator_count = apt.elevatorCount ?? base.elevator_count ?? null;
    base.manage_type = apt.manageType ?? base.manage_type ?? null;
    base.sale_type = apt.saleType ?? base.sale_type ?? null;
  }
  return base;
}

/* ──────────────────────────────────────────────────────────────────────────
   [1254 · 1] kapt id 화면(/complex/kapt.A…) — 운영 "단지 정보 조회 시간 초과 (2500ms)"가 kapt id 에서만 오류 화면이 됐다.
   질의 하나하나는 빠르다(대장 kapt 색인 0.1ms · 대표행 2ms · 지역 단지 목록 최대 786행 4ms — EXPLAIN ANALYZE 12-08).
   느린 건 사슬이었다 — 배포 직후 몰릴 때(12-07 02:24 · 02:32 · 07:52Z) 단지 화면 전부가 2.5초를 넘겼고, 이름 id 는 폴백
   (공용 매매 행 · 뼈대 행)으로 섰지만 kapt id 는 폴백이 없어 오류 화면이었다. 예전 사슬:
     · 대장을 **쓰기** 클라이언트로 읽었다 — 시도별 상한 · 503 재시도 · 장애 차단기가 없어 몰릴 때 줄 맨 뒤에 섰다.
     · 캐시가 없어 배포마다(ISR 이 비워진다) 대장부터 다시 물었고, 호출부의 취소 신호도 받지 않았다.
     · 대장 주소 앞 두 토막("인천광역시 남동구")을 실거래 지역("인천 남동구")으로 썼다 — 22,410곳 중 0곳이 맞아 두 번째
       왕복(실거래 대표행)은 늘 0행이었고 kapt 화면은 대장만으로 그려졌다.
   이제: 대장 1행 → lawd_cd 로 실거래 지역 → 그 지역 단지 목록에서 정규화 이름이 하나로 맞는 실거래 이름(master-match
   pickMarketNameForMaster)을 한 번에 풀어 **배포가 바뀌어도 남는 캐시**에 7일(대장 마스터 태그) 담는다. 읽기 전용 클라이언트 ·
   기다림은 호출부 시계로 끊는다(raceAbort — 안의 조회는 끝까지 가서 캐시를 채운다). 대표행은 이름 화면과 같은 캐시
   (baseSampleCached)라 따뜻하면 DB 왕복 0. 대장 보강은 이름 ILIKE 로 다시 고르지 않고 코드로 집은 그 대장 행을 그대로 쓴다.
   ────────────────────────────────────────────────────────────────────────── */
type KaptMaster = {
  code: string;
  /** 대장 이름(공백 정리) — 실거래 이름을 못 찾으면 화면 이름 */
  name: string;
  address: string | null;
  /** 실거래 region_name 표기(lawd_cd → master-match kaptRegionLabel). 코드를 모르면 예전 규칙(주소 앞 두 토막) */
  region: string;
  /** 그 지역 실거래 단지명(정규화 완전일치 · 하나로 갈릴 때만) — null 이면 대장만으로 그린다 */
  marketName: string | null;
  enrich: AptEnrich;
};

/** 캐시 안에서 도는 본체 — 신호 없음(캐시 키가 될 수 없다). 실패는 던진다(캐시에 남지 않는다). */
async function queryKaptMaster(code: string): Promise<KaptMaster | null> {
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from("apartment_complexes")
    .select("name, address, lawd_cd, metadata")
    .eq("source_key", APT_MASTER_SOURCE_KEY)
    .filter("metadata->>kaptCode", "eq", code)
    .limit(5);
  if (error) throw dbError(`apartment_complexes (kapt ${code})`, error);
  const rows =
    (data as
      | { name: string | null; address: string | null; lawd_cd: string | null; metadata: Record<string, unknown> | null }[]
      | null) ?? [];
  if (rows.length === 0) return null;

  const row = rows[0];
  const m = row.metadata ?? {};
  const name = row.name?.trim() || code;
  const label = kaptRegionLabel(row.lawd_cd);
  let marketName: string | null = null;
  if (label) {
    /* 그 지역 단지 목록(PK 앞 키 = region_name · 가장 큰 서울 서초구 786행 4ms) — 이름 비교는 정규화가 필요해 JS 에서 한다 */
    const { data: list, error: listError } = await sb
      .from("complex_tx_stats_base")
      .select("complex_name, address")
      .eq("region_name", label)
      .order("tx_count", { ascending: false })
      .limit(1000);
    if (listError) throw dbError(`complex_tx_stats_base (kapt ${code} · ${label} 단지 목록)`, listError);
    marketName = pickMarketNameForMaster(
      name,
      typeof m.emd === "string" ? m.emd : null,
      (list as { complex_name: string | null; address: string | null }[] | null) ?? [],
    );
  }
  const region =
    label ??
    (typeof m.regionName === "string" && m.regionName.trim()
      ? m.regionName.trim()
      : (row.address ?? "").split(/\s+/).slice(0, 2).join(" ") || "전국");
  return {
    code,
    name,
    address: row.address?.trim() || null,
    region,
    marketName,
    enrich: { ...aptEnrichFromMetadata(m), kaptCode: code },
  };
}

/** 대장은 거의 안 바뀐다 — 7일 · 대장 마스터 태그(수동 비움용). 0행(null)도 담긴다 — 화면이 어차피 7일 404 로 얼린다. */
const kaptMasterCached = unstable_cache((code: string) => queryKaptMaster(code), ["complex-kapt-master-v1"], {
  revalidate: COMPLEX_DATA_CACHE_S,
  tags: [COMPLEX_MASTER_CACHE_TAG],
});
/** 한 렌더 안에서는 한 약속 — 1차 상한에 끊긴 조회를 2차 · 폴백이 이어서 기다린다(같은 조회를 또 얹지 않는다) */
const kaptMasterShared = cache((code: string) => kaptMasterCached(code));

/** 대장 1행 + (있으면) 실거래 대표행 → 화면 행. id 는 kapt 형태, canonical_id 는 이름 id(사이트맵과 같은 규칙) */
function kaptComplexRow(
  k: KaptMaster,
  market: { name: string; sample: { address: string | null; build_year: number | null } } | null,
): ComplexRow {
  const base = market
    ? toComplexRow(k.region, market.name, market.sample)
    : toComplexRow(k.region, k.name, { address: k.address });
  const row = applyMasterEnrich(base, k.enrich);
  row.id = encodeKaptComplexId(k.code);
  row.kapt_code = k.code;
  return row;
}

/**
 * K-apt 코드로 단지 허브 로드.
 * apartment_complexes.metadata.kaptCode 로 찾고, 같은 지역 실거래 이름이 하나로 맞으면 그 실거래 대표행으로 보강.
 */
export async function getComplexByKaptCode(kaptCode: string, signal?: AbortSignal): Promise<ComplexRow | null> {
  const code = kaptCode.trim().toUpperCase();
  if (!code) return null;
  const k = await raceAbort(kaptMasterShared(code), signal);
  if (!k) return null;
  if (k.marketName) {
    /* 이름 화면과 같은 캐시 키(지역 · 실거래 이름) — 그 화면이 한 번 그려졌으면 DB 왕복 0. 오류는 던진다(호출부가 재시도 · 폴백). */
    const rows = await raceAbort(baseSampleCached(k.region, k.marketName), signal);
    if (rows.length > 0) return kaptComplexRow(k, { name: k.marketName, sample: pickBaseSample(rows) });
  }
  return kaptComplexRow(k, null);
}

/**
 * [1254 · 1] kapt id 의 대표행 폴백(getComplexBaseFromSharedTrades) — 이름 id 의 뼈대 행에 해당한다.
 * 대장 해석(kaptMasterShared — 1차가 띄운 같은 약속)을 기다려, 실거래 이름이 있으면 공용 매매 행(단지 화면이 어차피 읽는다)으로,
 * 없으면 대장만으로 세운다. 못 읽었으면 null(판단 불가 — 부르는 쪽이 원래 오류를 다시 던진다).
 */
async function kaptBaseFallback(kaptCode: string): Promise<ComplexRow | null> {
  try {
    const k = await kaptMasterShared(kaptCode.trim().toUpperCase());
    if (!k) return null;
    if (k.marketName) {
      const rows = await loadTradeRowsShared(k.region, k.marketName);
      if (rows.length > 0) return kaptComplexRow(k, { name: k.marketName, sample: { address: null, build_year: null } });
    }
    return kaptComplexRow(k, null);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------
   region_name 해석표 — 앞% ILIKE 를 등치(.in)로 바꾸기 위한 것.

   측정(2026-07-27, 654,815행):
     region_name ILIKE '%노원구%'  →  2,958 ms (부분 인덱스 스캔 + 필터)
     region_name ILIKE '%울릉군%'  → 18,047 ms (전체 병렬 seq scan)
     region_name IN ('경북 울릉군') →     8.3 ms (mt_trade_complex_geo_idx)

   service_role 의 statement timeout 은 8초라, 거래가 적은 지역일수록 확실히
   잘린다 — /complex/[id] "인근 단지" 가 계속 실패로 접히던 원인이다.
   실제 존재하는 region_name 은 218개뿐이므로 한 번 받아 두고 JS 에서 고른다.
   판정은 `.includes()` — ILIKE '%x%' 와 의미가 같아 결과가 달라지지 않는다.
   ------------------------------------------------------------------ */
const REGION_NAMES_TTL_MS = 6 * 60 * 60_000;
let regionNamesCache: { at: number; names: string[] } | null = null;

/**
 * market_region_names() RPC 결과. 실패하면 **null** 을 돌려준다 —
 * 빈 배열로 답하면 "그런 지역은 없다"가 되어 부르는 쪽이 조용히 0건을 그린다.
 */
async function loadRegionNames(
  _sb: NonNullable<ReturnType<typeof getServiceSupabase>>,
): Promise<string[] | null> {
  const now = Date.now();
  if (regionNamesCache && now - regionNamesCache.at < REGION_NAMES_TTL_MS) {
    return regionNamesCache.names;
  }
  /* [1253 · 26] 인스턴스 메모리 위에 배포가 바뀌어도 남는 캐시를 한 겹 더 — 몰릴 때 새로 뜬 인스턴스마다
     market_region_names(평균 113ms)를 부르던 것을 7일 한 번으로(지역 218곳 — 새 지역은 드물다). 실패 · 0개는 캐시에 남기지 않는다(던진다). */
  let names: string[];
  try {
    names = await regionNamesCached();
  } catch (error) {
    logger.warn("[complex] market_region_names 조회 실패 — ILIKE 로 물러섭니다.", error);
    return null;
  }
  regionNamesCache = { at: now, names };
  return names;
}

const regionNamesCached = unstable_cache(
  async (): Promise<string[]> => {
    const sb = getServiceSupabase();
    if (!sb) throw new Error("supabase 미설정");
    const { data, error } = await sb.rpc("market_region_names");
    if (error) throw dbError("market_region_names", error);
    const names = ((data as { region_name: string }[] | null) ?? [])
      .map((r) => String(r.region_name ?? ""))
      .filter(Boolean);
    if (names.length === 0) throw new Error("market_region_names 0개"); // 218개가 정상 — 0개면 못 받은 것으로 본다
    return names;
  },
  ["market-region-names-v2"],
  { revalidate: COMPLEX_DATA_CACHE_S },
);

/** `.in()` 이 URL 길이를 위협하지 않는 상한. 실제 구 이름은 1~3개만 맞는다. */
const REGION_IN_MAX = 60;

/* ------------------------------------------------------------------
   [1008 · S] 단지 이름 검색 — searchComplexes · suggestComplexes

   실측(2026-09-21): /search 검색 11건 중 9건(82%)이 "결과 없음". 이 함수가 통합 검색의 단지 그룹이었고
   market_transactions 에 complex_name ILIKE '%원문%' 한 줄이라 "E편한세상 사천"(DB: e편한세상사천스카이마리나)·
   "한가람삼성"(한가람(삼성))·"힐스테이트 광교"(힐스테이트광교) 가 전부 0건이었다. 노트 근거·링크 해석·
   에이전트 도구도 같은 함수를 쓴다.

   이제:
     1) search_complexes_preview(v2 순위 — 정규화·토큰·동네+단지명·오타)를 먼저 부른다. 서비스 롤.
        · 오타 추정(비슷한 이름) 행은 버린다 — 노트 근거(pickComplex)는 "질의가 이름을 품으면" 고르는
          느슨한 규칙이라, "사천 스카이" 에 스카이@인천 같은 오타 후보가 섞이면 엉뚱한 단지의 실거래가
          노트 근거로 붙는다. 사람에게 보이는 자동완성은 따로 "비슷한 이름" 으로 보여 준다(lib/search/complex-search).
        · district 가 오면 RPC 결과를 그 구로 거른다. 비면(이름이 흔해 전국 20위 밖) 2) 로.
     2) 물러서는 길: 단지 단위 집계표(complex_tx_stats_base, 36,724행)에서 좁은 조건(공백→% · 글자 사이 % ·
        지역+이름 토큰 짝, 100행)과 넓은 조건(토큰 하나씩, 300행)을 나란히 물어 후보를 모으고 같은 규칙
        (lib/search/complex-match)으로 줄 세운다. RPC 가 실패했거나, 자동완성·통합 검색에서 RPC 가
        '비슷한 이름' 만 줬을 때(아직 v1 이거나 오타)도 이 길을 탄다.
        예전의 market_transactions(75만 행) 최근 800행 대신 단지 한 줄씩이라 "800행 안 출현 수" 가 아니라
        최근 6개월 거래로 정렬된다.
   ------------------------------------------------------------------ */

/** RPC 가 돌려주는 행 중 이 함수가 쓰는 열 */
type SearchPreviewRow = {
  region_name: string;
  complex_name: string;
  address: string | null;
  build_year: number | null;
  households: number | null;
  recent_trade_count: number | null;
  trade_count: number | null;
  lat: number | null;
  lng: number | null;
};

type StatsBaseRow = {
  region_name: string;
  complex_name: string;
  address: string | null;
  build_year: number | null;
  trade_count: number | null;
  recent_trade_count: number | null;
};

/** PostgREST or() 안에 넣을 값 — 한글·영숫자·공백만 남긴다(쉼표·괄호·와일드카드는 구문이다) */
function orSafe(s: string): string {
  return s.replace(/[^0-9A-Za-z가-힣 ]/g, " ").replace(/\s+/g, " ").trim();
}

/** 한글만이면 LIKE(순차 스캔 ≈8배 빠름 — 2026-09-21 실측), 로마자가 섞이면 ILIKE */
function likeOp(pattern: string): "like" | "ilike" {
  return /[A-Za-z]/.test(pattern) ? "ilike" : "like";
}

/** 2) 물러서는 길의 후보 조건 — 둘로 나눠 따로 묻는다.
 *  specific: 공백→% · 글자 사이 %(괄호·띄어쓰기 차이, 3~12자) · "지역 토큰 + 이름 토큰" 짝
 *            ("동탄 롯데캐슬" → 지역에 동탄 · 이름에 롯데캐슬). 목표를 곧바로 집는 좁은 조건.
 *  broad:    토큰 하나씩(순서가 뒤바뀐 입력 · 주소의 동 이름 + 단지명).
 *  왜 나눴나(2026-09-21 운영 읽기 실측): 한 번에 물으면 브랜드 토큰이 합집합을 키워 최근 거래순 300행
 *  컷에 거래 적은 목표가 밀릴 수 있다 — "힐스테이트 광교" 403행(목표 58위) · "동탄 롯데캐슬" 358행(74위) ·
 *  "사천 스카이" 323행(47위) · "E편한세상 사천" 275행(164위). 좁은 조건을 따로 물으면 인기와 무관하게 잡힌다. */
function statsBaseOrFilters(term: string): { specific: string | null; broad: string | null } {
  const safe = orSafe(term);
  if (!safe) return { specific: null, broad: null };
  const specific = new Set<string>();
  const spaced = `%${safe.replace(/ /g, "%")}%`;
  specific.add(`complex_name.${likeOp(spaced)}.${spaced}`);
  const key = safe.replace(/ /g, "");
  if (key.length >= 3 && key.length <= 12) {
    const interleaved = `%${[...key].join("%")}%`;
    specific.add(`complex_name.${likeOp(interleaved)}.${interleaved}`);
  }
  const toks = tokenizeComplexQuery(safe)
    .filter((t) => t.length >= 2 && !/^[0-9]+$/.test(t))
    .slice(0, 3);
  for (const r of toks) {
    for (const n of toks) {
      if (r !== n) specific.add(`and(region_name.${likeOp(r)}.%${r}%,complex_name.${likeOp(n)}.%${n}%)`);
    }
  }
  const broad = toks.map((t) => `complex_name.${likeOp(t)}.%${t}%`).filter((p) => !specific.has(p));
  return {
    specific: [...specific].slice(0, 8).join(","),
    broad: broad.length > 0 ? broad.join(",") : null,
  };
}

export async function searchComplexes(
  query: string,
  district?: string,
  limit = 20,
  /** 곁다리 예산 신호 (항목 25) — 예산이 접히면 PostgREST 요청도 끊는다. */
  signal?: AbortSignal,
  /** [1008 · S] 부르는 쪽(자동완성·통합 검색)이 이미 RPC 를 불렀을 때 — 실패했거나 '비슷한 이름' 만 받았다.
   *  같은 질의를 한 번 더 기다리지 않고 집계표 경로만 본다. */
  opts?: { skipRpc?: boolean },
): Promise<ComplexRow[]> {
  const sb = getServiceSupabase();
  if (!sb) return [];
  const term = expandComplexAlias(query ?? "");
  const dist = (district ?? "").trim();
  if (!term) return searchComplexesByDistrictOnly(sb, dist, limit, signal);

  /* district → region_name 해석표(앞% ILIKE 대신 .in — loadRegionNames 주석의 실측) */
  let regionHits: string[] | null = null;
  if (dist) {
    const names = await loadRegionNames(sb);
    if (names !== null) {
      const needle = dist.toLowerCase();
      regionHits = names.filter((n) => n.toLowerCase().includes(needle));
      /* 해석표에 없는 지역명은 사실 0건이다(예전과 같은 판단). */
      if (regionHits.length === 0) return [];
    }
  }
  const inDistrict = (region: string) =>
    !dist || (regionHits ? regionHits.includes(region) : region.toLowerCase().includes(dist.toLowerCase()));

  if (!opts?.skipRpc) {
    let rpc = sb.rpc("search_complexes_preview", { p_q: term, p_limit: 20 });
    if (signal) rpc = rpc.abortSignal(signal);
    const { data, error } = await rpc;
    if (!error) {
      const pq = parseComplexQuery(term);
      const rows = ((data as SearchPreviewRow[] | null) ?? []).filter((r) => {
        if (!r.complex_name || !r.region_name || !inDistrict(r.region_name)) return false;
        const m = matchComplex(pq, { name: r.complex_name, region: r.region_name, address: r.address });
        return !!m && m.tier < 7;
      });
      if (rows.length > 0) {
        return rows.slice(0, limit).map((r) => {
          const row = toComplexRow(r.region_name, r.complex_name, r);
          if (r.households != null) row.households = Number(r.households);
          if (r.lat != null && r.lng != null) {
            row.lat = Number(r.lat);
            row.lng = Number(r.lng);
          }
          return row;
        });
      }
      /* 0건이어도 아래로 간다 — 구로 거른 뒤 비었거나(전국 20위 밖), RPC 가 v1(직전 정의)이라
         괄호·띄어쓰기 차이를 못 잡은 경우를 물러서는 길이 한 번 더 본다. */
    } else if (signal?.aborted) {
      throw dbError("search_complexes_preview (단지 검색)", error);
    } else {
      logger.warn("[complex] search_complexes_preview 실패 — 집계표 경로로 물러섭니다", {
        message: error.message,
      });
    }
  }

  /* 후보 조건은 시·도 낱말을 정리한 글자로("경남 사천 e편한세상" → "사천 e편한세상") — 순위(rankComplexes)는
     원문을 받아 같은 정리를 하고, 도를 버렸으면 광역·특별시 구를 뺀다(lib/search/complex-match). */
  const { specific, broad } = statsBaseOrFilters(normalizeComplexQueryText(term).text);
  if (!specific) return [];
  const fetchRows = (or: string, lim: number) => {
    let q = sb
      .from("complex_tx_stats_base")
      .select("region_name, complex_name, address, build_year, trade_count, recent_trade_count")
      .or(or);
    if (dist) {
      q = regionHits
        ? q.in("region_name", regionHits.slice(0, REGION_IN_MAX))
        : q.ilike("region_name", `%${dist}%`);
    }
    if (signal) q = q.abortSignal(signal);
    return q.order("recent_trade_count", { ascending: false }).limit(lim);
  };
  const [narrow, wide] = await Promise.all([fetchRows(specific, 100), broad ? fetchRows(broad, 300) : null]);
  /* 빈 배열은 "그런 단지는 없다"는 뜻이다. 못 읽었을 때 그렇게 답하면 사용자는
     검색어를 의심하며 같은 검색을 반복하고, 링크 해석(complex-link)은 실재하는
     단지의 허브 링크를 숨긴다. 부르는 쪽이 "지금 검색이 안 된다"를 말하게 한다. */
  const error = narrow.error ?? wide?.error ?? null;
  if (error) throw dbError("complex_tx_stats_base (단지 검색)", error);
  const seen = new Set<string>();
  const rows = [
    ...((narrow.data as StatsBaseRow[] | null) ?? []),
    ...((wide?.data as StatsBaseRow[] | null | undefined) ?? []),
  ].filter((r) => {
    if (!r.complex_name || !r.region_name) return false;
    const k = `${r.region_name}\u0001${r.complex_name}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return rankComplexes(
    term,
    rows.map((r) => ({
      ...r,
      name: r.complex_name,
      region: r.region_name,
      recentTradeCount: r.recent_trade_count,
      tradeCount: r.trade_count,
    })),
  )
    .filter((r) => r.match.tier < 7)
    .slice(0, limit)
    .map((r) => toComplexRow(r.region_name, r.complex_name, r));
}

/** 검색어 없이 구만 준 호출 — 예전 동작 그대로(market_transactions 최근 거래 순). 지금 부르는 곳은 없다. */
async function searchComplexesByDistrictOnly(
  sb: NonNullable<ReturnType<typeof getServiceSupabase>>,
  dist: string,
  limit: number,
  signal?: AbortSignal,
): Promise<ComplexRow[]> {
  let q = sb
    .from("market_transactions")
    .select("complex_name, region_name, address, build_year")
    .eq("transaction_type", "trade")
    .eq("property_type", "apartment")
    .eq("is_cancelled", false)
    .not("complex_name", "is", null);
  if (dist) {
    const names = await loadRegionNames(sb);
    if (names === null) {
      q = q.ilike("region_name", `%${dist}%`);
    } else {
      const needle = dist.toLowerCase();
      const hit = names.filter((n) => n.toLowerCase().includes(needle));
      if (hit.length === 0) return [];
      if (hit.length > REGION_IN_MAX) q = q.ilike("region_name", `%${dist}%`);
      else q = q.in("region_name", hit);
    }
  }
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q.order("contract_ym", { ascending: false }).limit(800);
  if (error) throw dbError("market_transactions (단지 검색)", error);
  const rows =
    (data as
      | { complex_name: string; region_name: string; address: string | null; build_year: number | null }[]
      | null) ?? [];
  const seen = new Map<string, { row: ComplexRow; txCount: number }>();
  for (const r of rows) {
    if (!r.complex_name || !r.region_name) continue;
    const key = `${r.region_name}${SEP}${r.complex_name}`;
    const cur = seen.get(key);
    if (cur) cur.txCount += 1;
    else seen.set(key, { row: toComplexRow(r.region_name, r.complex_name, r), txCount: 1 });
  }
  return [...seen.values()]
    .sort((a, b) => b.txCount - a.txCount)
    .slice(0, limit)
    .map((e) => e.row);
}

/**
 * 같은 구의 다른 단지 — 단지 단위 집계표에서 바로 읽는다.
 *
 * 왜 따로 뒀나(2026-08-26 실측): 이 용도로 `searchComplexes("", district, 9)` 를
 * 부르고 있었는데, 그 함수는 **market_transactions 에서 800건을 긁어다** JS 로
 * 접어 9개 단지를 만든다. 758,872행 · 1.17GB 짜리 표를 단지 목록 뽑자고 훑는 셈이다.
 *
 *   pg_stat_statements: 이 형태의 조회가 158,936회 · 평균 43.2ms · 누적 6,862초
 *   = 전체 DB 실행시간의 **14%**. 최다 소비 3위이자, 사람 트래픽으로는 설명되지
 *   않는 횟수다(하루 7,200회). /complex/[id] 를 열 때마다 한 번씩 돈다.
 *
 * complex_tx_stats_base 는 이미 매일 갱신되는 **단지 단위** 매트뷰다(32,853행).
 * 같은 결과를 3.8ms 에 낸다 — 8.8배. 게다가 정렬 기준이 "최근 거래일" 이 아니라
 * "거래량" 이라, 옆 단지 추천으로는 이쪽이 더 맞다.
 *
 * 실거래가 한 건도 없는 단지는 이 표에 없다. 그건 손실이 아니다 —
 * 옆 단지 추천에 거래 이력이 없는 단지를 올릴 이유가 없다.
 */
export async function listComplexesInDistrict(
  district: string,
  limit = 9,
  signal?: AbortSignal,
): Promise<ComplexRow[]> {
  return nearbyCachedOrEmpty(district, null, limit, signal);
}

/**
 * [995] 같은 **읍면동**의 다른 단지 — listComplexesInDistrict 와 같은 표·정렬에
 * `address ILIKE '%{읍면동}%'` 한 줄만 더 건다(같은 구 행만 훑으므로 필터 비용은 무시할 만하다).
 *
 * 왜: 단지 페이지의 "다른 단지" 블록은 시군구 단위(구 전체 거래량 상위)였는데
 * 라벨은 "{동} 다른 단지"처럼 읽혔다. 검색 의도("잠실동 아파트")에는 같은 동이
 * 먼저다. 동 안에 거래 이력 단지가 적으면(3곳 미만) 호출부가 구 단위로 물러선다.
 * 읍면동은 대표행 address 에서 잘라 낸 값(lib/complex/dong.ts parseDong)이라
 * 한글·숫자만 들어온다 — 그래도 ILIKE 와일드카드는 여기서 한 번 더 걷어 낸다.
 */
export async function listComplexesInDong(
  district: string,
  dong: string,
  limit = 9,
  signal?: AbortSignal,
): Promise<ComplexRow[]> {
  const emd = (dong ?? "").replace(/[%_,()]/g, "").trim();
  if (!emd) return [];
  return nearbyCachedOrEmpty(district, emd, limit, signal);
}

/** [1253 · 26] 지역명 해석표를 못 받은 경우 — 캐시에 빈 목록을 남기지 않으려고 던지고, 바깥에서 예전처럼 [] 로 바꾼다 */
class RegionNamesUnavailable extends Error {
  constructor() {
    super("market_region_names 미확보");
    this.name = "RegionNamesUnavailable";
  }
}

/* [1253 · 26] "다른 단지" 후보(complex_tx_stats_base)는 동 · 구 단위라 같은 동의 단지들이 한 항목을 나눠 쓴다 —
   크롤러가 한 동의 단지를 연달아 열 때 두 번째부터는 DB 에 가지 않는다. 곁다리 목록이라 화면과 같은 7일(태그 없음). */
const statsBaseCached = unstable_cache(
  (district: string, dong: string | null, limit: number) => listComplexesInStatsBase(district, dong, limit),
  ["complex-nearby-v2"],
  { revalidate: COMPLEX_DATA_CACHE_S },
);

async function nearbyCachedOrEmpty(
  district: string,
  dong: string | null,
  limit: number,
  signal?: AbortSignal,
): Promise<ComplexRow[]> {
  if (!(district ?? "").trim()) return [];
  try {
    return await raceAbort(statsBaseCached(district, dong, limit), signal);
  } catch (e) {
    if ((e as Error | null)?.name === "RegionNamesUnavailable") return [];
    throw e;
  }
}

/** 위 두 함수의 본체 — dong 이 있으면 address 포함 필터를 얹는다. 행 모양·정렬은 같다. */
async function listComplexesInStatsBase(
  district: string,
  dong: string | null,
  limit: number,
  signal?: AbortSignal,
): Promise<ComplexRow[]> {
  const sb = getServiceSupabase();
  if (!sb) return [];
  const dist = (district ?? "").trim();
  if (!dist) return [];

  const names = await loadRegionNames(sb);
  if (names === null) throw new RegionNamesUnavailable();
  const needle = dist.toLowerCase();
  const hit = names.filter((n) => n.toLowerCase().includes(needle));
  /* 해석표에 없는 지역명은 사실 0건이다 — ILIKE 로 훑어도 결과는 같고 느리기만 하다. */
  if (hit.length === 0) return [];

  let q = sb
    .from("complex_tx_stats_base")
    /* [1108] recent_trade_count — 같은 행의 열 하나(인근 단지 줄 "6개월 N건"). 비용 0 */
    .select("complex_name, region_name, address, build_year, recent_trade_count")
    .in("region_name", hit.slice(0, REGION_IN_MAX));
  /* [995] 읍면동 필터 — 부분 일치라 "잠실동" 이 "신잠실동" 에도 걸릴 수 있지만
     region_name 으로 이미 같은 구 안이라 옆 단지 추천으로 틀리진 않는다. */
  if (dong) q = q.ilike("address", `%${dong}%`);
  q = q.order("tx_count", { ascending: false }).limit(limit);
  if (signal) q = q.abortSignal(signal);

  const { data, error } = await q;
  /* 빈 배열은 "그 구(동)에 거래 이력 있는 단지가 없다" 는 뜻이다. 못 읽은 것을
     그렇게 말하면 안 되므로 던진다 — 호출부가 접는다. */
  if (error)
    throw dbError(dong ? "complex_tx_stats_base (같은 동 단지)" : "complex_tx_stats_base (같은 구 단지)", error);

  const rows =
    (data as
      | {
          complex_name: string;
          region_name: string;
          address: string | null;
          build_year: number | null;
          recent_trade_count?: number | string | null;
        }[]
      | null) ?? [];
  const out: ComplexRow[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.complex_name || !r.region_name) continue;
    const key = `${r.region_name}${SEP}${r.complex_name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    /* bigint 열은 문자열로 올 수 있다 — 숫자로 */
    const recent = r.recent_trade_count == null ? null : Number(r.recent_trade_count);
    out.push(
      toComplexRow(r.region_name, r.complex_name, {
        address: r.address,
        build_year: r.build_year,
        ...(recent != null && Number.isFinite(recent) ? { recent_trade_count: recent } : {}),
      }),
    );
  }
  return out;
}

/**
 * A8 — 검색 무결과 대안 제안("비슷한 이름"). 정확한 결과가 하나도 없을 때만 부른다.
 *
 * [1008 · S] 토큰 기준으로 다시 짰다. 예전엔 market_transactions 에서 토큰 OR 로 최근 400행을 받아
 * "최근 거래 순서" 그대로 6개를 냈다 — 질의와 얼마나 닮았는지는 보지 않았다. 이제 단지 단위 집계표에서
 *   · 토큰(띄어쓰기·숫자 앞에서 끊고 '아파트'·'N단지' 꼬리를 뗀 것)이 이름에 들어간 단지,
 *   · 한 덩어리 4자 이상이면 앞 2자("중리현대" → "중리")가 이름에 들어간 단지
 * 를 모아 "토큰이 몇 개 맞았나 → 트라이그램 유사도 → 최근 6개월 거래" 로 줄 세운다.
 * 실측(2026-09-21): "중리현대" 는 실거래 신고가 없는 단지(K-apt 대장에만 창원 마산회원구)다 —
 * 예전 제안은 0건이었고, 이제 같은 내서읍의 "중리백로"·"중리근로복지"·"중리2차서광" 이 먼저 뜬다.
 * 이건 "혹시 이 단지?" 라는 제안이지 검색 결과가 아니다 — 화면도 그렇게 적는다.
 *
 * [1254 · 검색 0건] 자판 오타("이마크빙" → 리마크빌 · "시그닟니" → 시그니처)는 토큰도 앞 두 글자도 안 겹친다. 3음절 이상 낱말의
 * 나머지 두 글자 조각(lib/search/fuzzy-suggest typoNeedles — "마크" · "크빙")을 **따로** 한 번 더 묻고(같은 표 · 같은 꼴 · 나란히),
 * 자판 낱자로 몇 타 차이인지(jamoTypoScore)를 순위 맨 앞에 둔다 — 허용 타수 밖이면 0 이라 예전 순서 그대로다.
 * 조각 질의를 따로 두는 까닭: 흔한 조각("시티")이 합집합을 키워 최근 거래순 300행 컷에 예전 후보가 밀리지 않게.
 * 매매가 없는 단지(trade_count 0 · 전월세만)는 단지 화면이 없다(404 — lib/search/complex-search 와 같은 규칙) — 두 질의 다 뺀다.
 */
export async function suggestComplexes(query: string, limit = 6): Promise<ComplexRow[]> {
  const sb = getServiceSupabase();
  const raw = orSafe(normalizeComplexQueryText(expandComplexAlias(query ?? "")).text);
  if (!sb || !raw) return [];
  const tokens = tokenizeComplexQuery(raw).filter((t) => t.length >= 2 && !/^[0-9]+$/.test(t));
  const needles = new Set<string>(tokens.slice(0, 3));
  for (const t of tokens.slice(0, 3)) if (t.length >= 4) needles.add(t.slice(0, 2));
  if (needles.size === 0) return [];
  const pieces = typoNeedles(raw).filter((p) => !needles.has(p));

  const ask = (ns: readonly string[], lim: number) =>
    sb
      .from("complex_tx_stats_base")
      .select("region_name, complex_name, address, build_year, trade_count, recent_trade_count")
      .or(ns.map((t) => `complex_name.${likeOp(t)}.%${t}%`).join(","))
      .gt("trade_count", 0)
      .order("recent_trade_count", { ascending: false })
      .limit(lim);
  const [main, typo] = await Promise.all([ask([...needles], 300), pieces.length > 0 ? ask(pieces, 200) : null]);
  /* 이 함수는 "결과가 하나도 없을 때" 부르는 대안 제안이다. 여기서 또 빈 배열을
     돌려주면 화면은 "제안할 만한 단지도 없다"까지 단정하게 된다. */
  if (main.error) throw dbError("complex_tx_stats_base (대안 제안)", main.error);
  /* 조각 질의는 덤이다 — 실패하면 예전 후보만으로 */
  if (typo?.error) logger.warn("[complex] 대안 제안 오타 조각 조회 실패 — 토큰 후보만 씁니다", { message: typo.error.message });

  const seen = new Set<string>();
  const rows = [
    ...((main.data as StatsBaseRow[] | null) ?? []),
    ...(typo && !typo.error ? ((typo.data as StatsBaseRow[] | null) ?? []) : []),
  ].filter((r) => {
    if (!r.complex_name || !r.region_name) return false;
    const k = `${r.region_name}${SEP}${r.complex_name}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return rankTokenSuggestions(raw, needles, rows, limit).map((r) => toComplexRow(r.region_name, r.complex_name, r));
}

// ── 지역 대비 상대 위치 (D6) ──────────────────────────────────────────

export interface RegionRelative {
  district: string;
  complexPerM2Manwon: number;
  districtPerM2Manwon: number;
  deltaPct: number;
  saleChangePct: number | null;
  jeonseRatio: number | null;
  period: string | null;
}

/**
 * 단지 ㎡당 시세를 소재 구 평균(market_region_price, REB 실집계)과 비교(D6).
 * 면적 정규화(㎡당)로 프리미엄/디스카운트를 공정 비교. 데이터 없으면 null.
 */
export async function getRegionRelative(complexId: string): Promise<RegionRelative | null> {
  const dec = decodeComplexIdForQuery(complexId, "getRegionRelative");
  if (!dec) return null;
  const sb = getServiceSupabase();
  if (!sb) return null;
  /* [1054] 부동산원 표(market_region_price)의 region_name 은 카탈로그 이름이다 — 서울은 "송파구", 다른 시·도는
     "부산 중구"처럼 시·도를 붙인다(lib/map/seoul-districts). 예전엔 실거래 지역("부산 중구")의 뒷낱말 "중구"만으로
     찾아 부산·대구·대전·인천 중구 단지가 **서울 중구** 평균과 비교됐다(운영 실측 2026-10-11 · 서구·동구·남구·북구도 같다).
     전체 이름을 먼저 정확히 찾고, 서울일 때만 구 이름으로 다시 찾는다 — 못 찾으면 비교하지 않는다(틀린 비교보다 없음이 낫다). */
  const { city, district } = splitRegion(dec.region);
  if (!district) return null;
  const catalogRegion =
    findCatalogRegionStrict(dec.region) ?? (city === "서울" ? findCatalogRegionStrict(district) : undefined);
  if (!catalogRegion) return null;

  const { data: reg, error: regError } = await sb
    .from("market_region_price")
    .select("per_m2_sale, sale_change, jeonse_ratio, period")
    .eq("region_name", catalogRegion.name)
    .order("period", { ascending: false })
    .limit(1)
    .maybeSingle();
  /* maybeSingle 은 0행이면 {data:null, error:null} 이다 — 그래서 error 만 실패다.
     실패를 null 로 삼키면 "이 동네 대비" 섹션이 통째로 사라지고, 사용자는 이 구에
     기준 시세가 없다고 이해한다. 없는 것과 못 읽은 것은 다른 사실이다. */
  if (regError) throw dbError("market_region_price", regError);
  const districtPerM2 = reg?.per_m2_sale != null ? Number(reg.per_m2_sale) : 0;
  if (!Number.isFinite(districtPerM2) || districtPerM2 <= 0) return null;

  /* [1007] 예전엔 여기서 같은 단지의 실거래를 **세 번째로** 읽었다(deal_amount_krw, area_m2
     최신 60건). 렌더당 한 번 읽은 공용 행(loadTradeRowsShared)에서 같은 조건(금액>0 ·
     면적 있음 · 최신순 60건)으로 자른다 — 결과는 같은 집합이고 왕복만 준다. */
  const rows = (await loadTradeRowsShared(dec.region, dec.name))
    .filter((r) => r.area_m2 != null && Number(r.deal_amount_krw) > 0)
    .slice(0, 60) as { deal_amount_krw: number; area_m2: number }[];
  const perM2s = rows
    .map((r) => Number(r.deal_amount_krw) / Number(r.area_m2))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (perM2s.length === 0) return null;
  const complexPerM2 = perM2s.reduce((s, v) => s + v, 0) / perM2s.length;
  const deltaPct = Math.round(((complexPerM2 - districtPerM2) / districtPerM2) * 1000) / 10;

  return {
    /* 화면 표기도 비교한 표의 지역 이름으로("부산 중구" — "중구"만 적으면 어느 중구인지 모른다) */
    district: catalogRegion.name,
    complexPerM2Manwon: Math.round(complexPerM2 / 10000),
    districtPerM2Manwon: Math.round(districtPerM2 / 10000),
    deltaPct,
    saleChangePct: reg?.sale_change != null ? Number(reg.sale_change) : null,
    jeonseRatio: reg?.jeonse_ratio != null ? Math.round(Number(reg.jeonse_ratio) * 10) / 10 : null,
    period: reg?.period ? String(reg.period) : null,
  };
}

// ── 면적대별 시세 (D5) ────────────────────────────────────────────────

export interface AreaBandRow {
  label: string;
  count: number;
  latestManwon: number;
  latestYm: string;
  avgManwon: number;
  /** 표본 내 최저가(만원) — 항목 17: 평균만 보이면 구간 안 분포를 숨긴다 */
  minManwon: number;
  /** 표본 내 최고가(만원) */
  maxManwon: number;
  /** 표본에서 가장 이른 계약월(YYYYMM) — 평균의 기준 기간을 명기하기 위함 */
  firstYm: string;
}

/* 구간표는 lib/market/bands.ts 한 곳에만 둔다 (A5) — 여기 있던 사본은 제거했다. */

/**
 * 단지 면적대별 시세 요약 — 허브 승격용(D5). 최근 거래 기준 면적 구간별 최근가·평균가.
 * market_transactions(디코드 name+region) 최근 400건에서 집계. 실거래 없으면 빈 배열.
 */
export async function getAreaBands(complexId: string): Promise<AreaBandRow[]> {
  const dec = decodeComplexIdForQuery(complexId, "getAreaBands");
  if (!dec) return [];
  /* [1007] 렌더당 한 번 읽은 공용 행에서 같은 조건(금액>0 · 면적 있음 · 최신순 400건)으로
     자른다 — 예전엔 이 함수가 단지 실거래를 따로(두 번째로) 읽었다. 조회 실패는 공용
     로더가 그대로 던진다(빈 배열 = "실거래 없음"이라는 강한 주장이므로 위장하지 않는다). */
  const rows = (await loadTradeRowsShared(dec.region, dec.name))
    .filter((r) => r.area_m2 != null && Number(r.deal_amount_krw) > 0)
    .slice(0, 400);
  if (rows.length === 0) return [];

  const out: AreaBandRow[] = [];
  for (const band of AREA_BANDS) {
    const inBand = rows.filter(
      (r) => r.area_m2 != null && r.area_m2 >= band.min && r.area_m2 < band.max,
    );
    if (inBand.length === 0) continue;
    /* [1009 · C 리뷰] 공용 행은 계약월로만 정렬돼 같은 달 안 순서가 DB 반환 순서였다 — inBand[0] 이 그 달 아무 한 건이었다
       (리뷰 실측: 헬리오시티 60~85㎡ 칩 "28억 9,000만 · 26.8월"은 8/1 계약, 실제 최신은 8/15 29억 — 목록 첫 줄).
       계약월 → 계약일 → 금액 → 면적 순(hub-price compareLatest, 한 건 목록과 같은 순서)으로 가장 최근 한 건을 고른다. */
    const latest = latestTradeRow(inBand) ?? inBand[0];
    let sumKrw = 0;
    let minKrw = Number.POSITIVE_INFINITY;
    let maxKrw = 0;
    for (const r of inBand) {
      const krw = Number(r.deal_amount_krw);
      sumKrw += krw;
      if (krw < minKrw) minKrw = krw;
      if (krw > maxKrw) maxKrw = krw;
    }
    out.push({
      label: band.label,
      count: inBand.length,
      latestManwon: Math.round(Number(latest.deal_amount_krw) / 10000),
      latestYm: String(latest.contract_ym),
      avgManwon: Math.round(sumKrw / inBand.length / 10000),
      minManwon: Math.round(minKrw / 10000),
      maxManwon: Math.round(maxKrw / 10000),
      // 최신순 정렬이므로 마지막 원소가 표본에서 가장 이른 계약월이다
      firstYm: String(inBand[inBand.length - 1].contract_ym),
    });
  }
  return out;
}

// ── [1007] 단지 매매 실거래 공용 행 — 렌더당 1회 ─────────────────────────
/**
 * 왜: 단지 허브 한 번을 그리는 동안 같은 단지의 매매 실거래를 **세 번** 읽고 있었다 —
 * 월별 이력(getTransactionHistoryWithBands, 전 행) · 면적대(getAreaBands, 최신 400) ·
 * 지역 대비(getRegionRelative, 최신 60). 세 질의는 같은 표·같은 필터(매매·해제 제외·
 * 금액>0)·같은 정렬(계약월 내림차순)이고 뒤의 둘은 앞의 부분집합이다. 실측: 단지별
 * market_transactions 조회가 pg_stat_statements 상위(mean 122ms × 152k) 이고 허브는
 * 하루 8,907회 콜드 렌더된다(ISR 미스) → 렌더당 2회 × 8,907 ≈ 17,800 질의/일이 통째로
 * 중복이었다.
 *
 * React cache() 라 **요청 안에서만** 나눈다(TTL 캐시 아님 — 신선도를 내주지 않는다).
 * 키는 (region, name) — page.tsx 가 이력엔 canonical_id 를, 면적대·지역 대비엔 URL id 를
 * 넘겨도 둘 다 같은 (region, name) 으로 풀리므로 합쳐진다. 라우트 핸들러(/api/complex/
 * [id]/detail)에서는 cache() 가 메모하지 않을 수 있는데 그때는 예전과 같은 횟수다.
 *
 * 조회 실패는 던진다(dbError) — 부르는 세 함수의 계약(빈 배열은 "거래 없음"이라는 강한
 * 주장이므로 실패를 그렇게 위장하지 않는다)을 그대로 지킨다. PostgREST 기본 상한(1,000행)
 * 은 [1002] 와 같이 최신 계약월부터 받아 "최근 N개월"이 온전하게 남게 한다.
 */
type TradeRowLite = {
  contract_ym: string;
  deal_amount_krw: number;
  area_m2: number | null;
  /* [1009 · C] 한 건 단위 목록(계약일·층) — 아래 getComplexDeals 만 읽는다. 기존 세 함수의 출력은 그대로다 */
  contract_day?: number | null;
  floor?: number | null;
};

/* [1253 · 2·6] 공용 매매 행은 배포가 바뀌어도 남는 캐시에서(tradeRowsCached) — 단지 렌더의 가장 무거운 조회다
   (운영 5.4시간 블록 읽기 상위). 그 단지에 새 행이 생기면 실거래 적재가 단지 태그로 비운다. React cache 는 렌더 안 중복 제거로 그대로 둔다. */
const loadTradeRowsShared = cache((region: string, name: string): Promise<TradeRowLite[]> => tradeRowsCached(region, name));
const loadCancelledTradeRowsShared = cache(
  (region: string, name: string): Promise<TradeRowLite[]> => cancelledTradeRowsCached(region, name),
);

const queryTradeRows = async (region: string, name: string): Promise<TradeRowLite[]> => {
  const sb = getServiceSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("market_transactions")
    /* [1009 · C] contract_day·floor 두 열 추가 — 둘 다 부분 인덱스 mt_trade_complex_cov2_idx 의 INCLUDE 에 있어
       Index Only Scan 이 그대로다(운영 EXPLAIN 확인). 허브의 대표가·최근 실거래 목록이 **추가 질의 없이** 이 행을 쓴다 */
    .select("contract_ym, deal_amount_krw, area_m2, contract_day, floor")
    .eq("complex_name", name)
    .eq("region_name", region)
    .eq("transaction_type", "trade")
    /* [1025] 인덱스 mt_trade_complex_cov2_idx 의 INCLUDE 에 property_type 이 있어(release-1007 V19) 조건을 더해도 Index Only Scan */
    .eq("property_type", "apartment")
    .eq("is_cancelled", false)
    .gt("deal_amount_krw", 0)
    .order("contract_ym", { ascending: false });
  if (error) throw dbError(`market_transactions (단지 실거래 ${name})`, error);
  return (data as TradeRowLite[] | null) ?? [];
};
const tradeRowsCached = (region: string, name: string) =>
  perComplexCached("complex-trade-rows-v2", region, name, queryTradeRows);

/**
 * [1025] 해제 신고된 매매 행만 — getComplexDeals({ includeCancelled: true }) 가 공용 행에 덧붙인다.
 * 공용 행(위)은 그대로 둔다: 부분 인덱스·1,000행 상한·대표가·신고가 계산이 전부 그 행 위에 서 있고, 해제분이
 * 거기 섞이면 상한을 해제 행이 먹는다. 해제 행은 단지당 소수(실측 전체 12,725건)라 따로 한 번 더 읽는다(렌더당 1회).
 */
const queryCancelledTradeRows = async (region: string, name: string): Promise<TradeRowLite[]> => {
  const sb = getServiceSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("market_transactions")
    .select("contract_ym, deal_amount_krw, area_m2, contract_day, floor")
    .eq("complex_name", name)
    .eq("region_name", region)
    // tx-filters-allow: 해제 신고 행 자체를 취소선으로 보이는 표(단지 상세 최근 실거래)용 — 시세 계산에는 쓰지 않는다
    .eq("transaction_type", "trade")
    .eq("property_type", "apartment")
    .eq("is_cancelled", true)
    .gt("deal_amount_krw", 0)
    .order("contract_ym", { ascending: false })
    .limit(200);
  if (error) throw dbError(`market_transactions (단지 해제 실거래 ${name})`, error);
  return (data as TradeRowLite[] | null) ?? [];
};
const cancelledTradeRowsCached = (region: string, name: string) =>
  perComplexCached("complex-cancelled-trade-rows-v2", region, name, queryCancelledTradeRows);

// ── 실거래가 (market_transactions 월별 집계) ──────────────────────────

/**
 * 단지 월별 실거래 추이. 해제(취소) 신고된 계약은 제외한다(is_cancelled=false).
 *
 * 해제분은 행 자체는 남아 있다 — 해제됐다는 사실도 데이터이기 때문이다. 다만
 * "이 단지가 얼마에 거래됐나"를 묻는 화면에는 들어가면 안 된다. 실측(2026-07-25)
 * 기준 매매 22,869행 중 402행이 해제분이었고, 321개 단지의 평균가를 최대 21.7%
 * 움직이고 있었다. — #150
 */
export async function getTransactionHistory(
  complexId: string,
  limit = 12,
): Promise<ComplexTransactionRow[]> {
  const dec = decodeComplexIdForQuery(complexId, "getTransactionHistory");
  if (!dec) return [];
  const sb = getServiceSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("market_transactions")
    .select("contract_ym, deal_amount_krw")
    .eq("complex_name", dec.name)
    .eq("region_name", dec.region)
    .eq("transaction_type", "trade")
    .eq("is_cancelled", false)
    .gt("deal_amount_krw", 0)
    /* [1002] PostgREST 기본 상한(1,000행)에 걸리는 대단지는 잘린다 — 최신 계약월부터 받아
       잘려도 "최근 limit 개월"이 온전하게 남게 한다(잘리지 않는 단지는 결과 동일). */
    .order("contract_ym", { ascending: false });
  /* 이 값은 시세 화면의 근거다. 빈 배열은 "신고된 거래가 없다"는 강한 주장이고,
     price-analysis 는 그때 실거래 대신 추정 경로로 넘어간다 — 못 읽었을 뿐인데
     추정치가 실거래인 척 자리를 채우면 안 된다. */
  if (error) throw dbError(`market_transactions (실거래 이력 ${dec.name})`, error);

  const rows = (data as { contract_ym: string; deal_amount_krw: number }[] | null) ?? [];
  const byYm = new Map<string, { sum: number; n: number; min: number; max: number }>();
  for (const r of rows) {
    const ym = r.contract_ym;
    const amt = Number(r.deal_amount_krw);
    if (!ym || !Number.isFinite(amt) || amt <= 0) continue;
    const cur = byYm.get(ym) ?? { sum: 0, n: 0, min: amt, max: amt };
    cur.sum += amt;
    cur.n += 1;
    cur.min = Math.min(cur.min, amt);
    cur.max = Math.max(cur.max, amt);
    byYm.set(ym, cur);
  }

  // 만원 단위 변환(원→만원) + 과거→최신 정렬, 최근 limit개월
  return [...byYm.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-limit)
    .map(([ym, v]) => ({
      complex_id: complexId,
      yyyymm: ym,
      area_m2: null,
      avg_manwon: Math.round(v.sum / v.n / 10_000),
      min_manwon: Math.round(v.min / 10_000),
      max_manwon: Math.round(v.max / 10_000),
      deal_count: v.n,
      source: "molit",
    }));
}

/* [967 · 16] 월별 집계 + 면적대 분할 — 단지 허브 시세 표의 면적 필터용.
   getTransactionHistory 와 같은 조건(매매·해제 제외·금액>0)에 area_m2 한 컬럼만
   더 읽는다(행은 어차피 전부 읽어 월별로 접으므로 비용은 컬럼 하나). 월별 숫자는
   기존 함수와 같은 규칙으로 접힌다(lib/complex/tx-month-fold.ts, 단위테스트로 고정).
   기존 함수를 바꾸지 않은 이유: 여섯 곳(지도·임베드·상세 API·노트 근거…)이 그
   반환 모양을 그대로 내보낸다. */
export type ComplexTxBandSlice = TxMonthBandSlice;
export type ComplexTransactionRowWithBands = ComplexTransactionRow & {
  bands: ComplexTxBandSlice[];
};

export async function getTransactionHistoryWithBands(
  complexId: string,
  limit = 12,
): Promise<ComplexTransactionRowWithBands[]> {
  const dec = decodeComplexIdForQuery(complexId, "getTransactionHistoryWithBands");
  if (!dec) return [];
  /* [1007] 공용 행(렌더당 1회) — 조건·정렬은 예전 이 함수의 질의와 같다 */
  const rows = await loadTradeRowsShared(dec.region, dec.name);
  return foldTradesByMonth(rows, complexId, limit);
}

/**
 * [1009 · C] 단지 매매 실거래 **한 건 단위**(계약월·일·금액·전용면적·층) — 허브 첫 화면 대표 실거래가(AI 분석과 같은
 * 규칙, lib/complex/hub-price)·평형별 추이·"최근 실거래" 목록의 재료.
 *
 * 렌더당 한 번 읽는 공용 행(loadTradeRowsShared)을 그대로 쓴다 — 허브는 이미 월별 이력·면적대·지역 대비로 같은 행을
 * 읽고 있어 **추가 질의가 없다**. 조건도 같다(매매 · 해제 신고 제외 · 금액>0, 최신 계약월부터). 조회 실패는 던진다
 * (빈 배열은 "거래 없음"이라는 강한 주장이다 — 위장하지 않는다). kapt id 는 조회 키가 아니다(canonical_id 를 넘긴다).
 */
/** [1025] 해제 신고 표식 — includeCancelled 로 부를 때만 채워진다(기본 경로는 예전과 같은 HubDeal) */
export type HubDealMaybeCancelled = HubDeal & { cancelled?: boolean };

function toHubDeal(r: TradeRowLite): HubDeal | null {
  const ym = String(r.contract_ym ?? "");
  const krw = Number(r.deal_amount_krw);
  if (!/^\d{6}$/.test(ym) || !Number.isFinite(krw) || krw <= 0) return null;
  const area = r.area_m2 == null ? null : Number(r.area_m2);
  const day = r.contract_day == null ? null : Number(r.contract_day);
  const floor = r.floor == null ? null : Number(r.floor);
  return {
    ym,
    day: day != null && Number.isFinite(day) && day >= 1 && day <= 31 ? day : null,
    man: Math.round(krw / 10_000),
    area: area != null && Number.isFinite(area) && area > 0 ? area : null,
    /* 지하층(음수)은 그대로 둔다 — 0 만 "모름" */
    floor: floor != null && Number.isFinite(floor) && floor !== 0 ? floor : null,
  };
}

/**
 * [1025] opts.includeCancelled(기본 false) — true 면 해제 신고 행을 `cancelled: true` 로 덧붙여 최신 계약월순으로 섞어
 * 돌려준다. 단지 상세 **최근 실거래 표**만 이 옵션을 켠다(취소선 + "해제" 배지). 대표가·신고가·추이·비교·임베드는
 * 기본(false)이라 예전과 같다 — 해제분은 시세가 아니다(#150). 신고가/신저가는 complex-v2-model.recentDealRows 가
 * `!d.cancelled` 로 다시 거른다.
 */
export async function getComplexDeals(complexId: string, opts?: { includeCancelled?: boolean }): Promise<HubDealMaybeCancelled[]> {
  const dec = decodeComplexIdForQuery(complexId, "getComplexDeals");
  if (!dec) return [];
  const rows = await loadTradeRowsShared(dec.region, dec.name);
  const out: HubDealMaybeCancelled[] = [];
  for (const r of rows) {
    const d = toHubDeal(r);
    if (d) out.push(d);
  }
  if (!opts?.includeCancelled) return out;
  const cancelledRows = await loadCancelledTradeRowsShared(dec.region, dec.name);
  for (const r of cancelledRows) {
    const d = toHubDeal(r);
    if (d) out.push({ ...d, cancelled: true });
  }
  /* 공용 행과 같은 순서(최신 계약월 먼저) — 같은 달 안은 계약일 내림차순 */
  out.sort((a, b) => b.ym.localeCompare(a.ym) || (b.day ?? -1) - (a.day ?? -1));
  return out;
}

/* ── [1028] 거래 표식(직거래 · 등기) ─────────────────────────────────────────────────────────────
   국토교통부 실거래 원문에는 거래유형(dealingGbn: 중개거래·직거래)과 등기일자(rgstDate)가 있다. 2026년 계약분부터
   raw 에 실려 있고(운영 실측 2026-10-03: 매매 354,763행 전부 · 직거래 25,617행), 2025년 채우기분에는 없다.
   직거래는 당사자끼리 맺은 계약이라 값이 주변 거래와 크게 다를 수 있다(가족 간 거래 등) — 화면이 그 사실을 적는다.
   공용 행(loadTradeRowsShared)은 건드리지 않는다: 부분 인덱스만 읽는 질의라(Index Only Scan) raw 를 더하면 힙을 읽는다.
   표식은 단지 상세만 쓰므로 여기서 따로, 작게 읽는다 — ① 직거래 행 전부(단지당 소수) ② 최근 40행의 등기일(최근 실거래 표용). */
type TradeMarkRow = TradeRowLite & { dealing?: string | null; rgst?: string | null };

const loadTradeMarkRowsShared = cache(
  async (region: string, name: string): Promise<{ direct: TradeMarkRow[]; recent: TradeMarkRow[] }> => {
    const sb = getServiceSupabase();
    if (!sb) return { direct: [], recent: [] };
    const cols = "contract_ym, deal_amount_krw, area_m2, contract_day, floor, dealing:raw->>dealingGbn, rgst:raw->>rgstDate";
    const [direct, recent] = await Promise.all([
      sb
        .from("market_transactions")
        .select(cols)
        .eq("complex_name", name)
        .eq("region_name", region)
        .eq("transaction_type", "trade")
        .eq("property_type", "apartment")
        .eq("is_cancelled", false)
        .gt("deal_amount_krw", 0)
        .eq("raw->>dealingGbn", "직거래")
        .order("contract_ym", { ascending: false })
        .limit(300),
      sb
        .from("market_transactions")
        .select(cols)
        .eq("complex_name", name)
        .eq("region_name", region)
        .eq("transaction_type", "trade")
        .eq("property_type", "apartment")
        .eq("is_cancelled", false)
        .gt("deal_amount_krw", 0)
        .order("contract_ym", { ascending: false })
        .order("contract_day", { ascending: false, nullsFirst: false })
        .limit(40),
    ]);
    if (direct.error) throw dbError(`market_transactions (단지 직거래 표식 ${name})`, direct.error);
    if (recent.error) throw dbError(`market_transactions (단지 등기 표식 ${name})`, recent.error);
    return {
      direct: (direct.data as TradeMarkRow[] | null) ?? [],
      recent: (recent.data as TradeMarkRow[] | null) ?? [],
    };
  },
);

/** [1028] 단지 매매 거래의 직거래·등기 표식 — 못 읽으면 던진다(부르는 쪽이 표식 없이 그린다) */
export async function getComplexDealMarks(complexId: string): Promise<DealMarks> {
  const dec = decodeComplexIdForQuery(complexId, "getComplexDealMarks");
  const marks: DealMarks = { direct: new Set(), registered: new Map() };
  if (!dec) return marks;
  const rows = await loadTradeMarkRowsShared(dec.region, dec.name);
  for (const r of rows.direct) {
    const d = toHubDeal(r);
    if (d) marks.direct.add(dealMarkKey(d));
  }
  for (const r of rows.recent) {
    const d = toHubDeal(r);
    if (!d) continue;
    if ((r.dealing ?? "").trim() === "직거래") marks.direct.add(dealMarkKey(d));
    const rgst = (r.rgst ?? "").trim();
    if (rgst) marks.registered.set(dealMarkKey(d), rgst);
  }
  return marks;
}

/** 공용 행이 PostgREST 기본 상한(1,000행)에 닿았는가 — 닿았으면 가장 이른 달은 일부만 읽혔을 수 있다 */
export const COMPLEX_DEALS_ROW_CAP = 1_000;

export async function upsertTransactions(_rows: ComplexTransactionRow[]): Promise<void> {
  // 실거래 적재는 market_transactions ETL(molit-transactions-ingest)이 담당 — 여기선 no-op
  return;
}

// ── 단지별 커뮤니티 글 ─────────────────────────────────────────────────

export async function getComplexPosts(
  complexId: string,
  limit = 10,
  /** 곁다리 예산 신호 (항목 25) */
  signal?: AbortSignal,
) {
  const sb = getServiceSupabase();
  if (!sb) return [];
  let q = sb
    .from("posts")
    .select("id,title,created_at,district,city,like_count,comment_count,view_count")
    .eq("complex_id", complexId)
    .eq("visibility", "public")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  /* "아직 이 단지 이야기가 없어요"와 "지금 못 불러왔어요"는 다른 문장이다.
     앞의 문장은 글을 쓴 사람에게 자기 글이 사라진 것처럼 보인다. */
  if (error) throw dbError("posts (단지 이야기)", error);
  return data ?? [];
}
