/**
 * F2 — 데이터 신선도 대시보드 집계 (서버 전용, 읽기 전용).
 *
 * 기존 `/admin/data` 는 market_ingest_log 의 마지막 성공 시각 하나만 "최근 실거래 반영"
 * 이라는 라벨로 보여줬는데, 실제로 그 값은 REB 지수 적재 시각이라 라벨과 내용이 어긋났다.
 * 여기서는 테이블별로 (1) 데이터 자체의 기준 시점, (2) 마지막 쓰기 시각, (3) 경과일,
 * (4) 행 수를 각각 실집계해 표시한다. 추정·보정 없이 DB 값을 그대로 읽는다.
 *
 * ── #148 에서 고친 두 가지 거짓말 ────────────────────────────────────────────
 *
 * (1) "마지막 적재" 로 `max(updated_at)` 을 읽고 있었다. 그런데 이 테이블들에는
 *     `set_updated_at` BEFORE UPDATE 트리거가 걸려 있어서, 수집과 아무 상관 없는
 *     UPDATE 한 방에도 값이 오늘로 올라간다. 2026-07-25 프로덕션에서 실제로:
 *
 *       market_transactions max(created_at) = 02:59:05  ← 진짜 마지막 수집
 *       market_transactions max(updated_at) = 04:26:11  ← #150 is_cancelled 백필 402행
 *
 *     화면은 04:26 을 "마지막 적재" 라고 표시했다. 그 시각에 들어온 실거래는 0건이다.
 *     불리언 하나 백필한 것이 수집으로 둔갑하면, 수집이 멎어도 계속 초록으로 보인다.
 *     그래서 신규 행 시각(created_at)이 있는 테이블은 그쪽을 판정 기준으로 쓰고,
 *     쓰기 시각은 따로 남겨 둘을 나란히 보여준다.
 *
 * (2) 수집이 "부분적으로" 실패한 걸 표현할 방법이 없었다. 같은 날 MOLIT 실행은
 *
 *       status=error rows=2096 message="slice=8 시도=16 기존커버=0 빈응답=1 오류=13"
 *
 *     이었다. 2,096행은 실제로 들어왔고, 동시에 시군구 16곳 중 13곳이 실패했다.
 *     로그 패널은 이걸 빨간 "오류" 한 칸으로 뭉갰다 — 읽는 사람은 "아무것도 안 들어왔다"
 *     로 이해한다. 반대로 status 만 보고 초록으로 칠했다면 "다 잘 됐다" 가 된다.
 *     둘 다 틀렸다. 부분 실패는 부분 실패라고 말해야 한다.
 */
import "server-only";
import { getServiceSupabase } from "@/lib/supabase/service";
import { logger } from "@/lib/log";
import {
  classifyIngestRun,
  parseRunTally,
  type IngestOutcome,
  type RunTally,
} from "@/lib/market/ingest-outcome";

/*
 * 판정 규칙(어떤 실행이 정상이고 어떤 게 부분 실패인지)은 lib/market/ingest-outcome.ts
 * 한 곳에만 둔다. 원래 이 파일 안에 있었는데, 같은 규칙이 /admin ETL 패널과
 * /api/health 에도 각자 다른 모습으로 또 있었다 — 그래서 셋이 같은 사건을 다르게
 * 읽었다. 기존 import 경로를 깨지 않도록 여기서 그대로 다시 내보낸다.
 */
export {
  classifyIngestRun,
  parseRunTally,
  tallyText,
  isHardFailure,
  OUTCOME_LABEL,
  OUTCOME_COLOR,
  OUTCOME_MARK,
} from "@/lib/market/ingest-outcome";
export type { IngestOutcome, RunTally } from "@/lib/market/ingest-outcome";

export type FreshnessStatus = "fresh" | "aging" | "stale" | "empty" | "unknown";

/** 판정 경과일을 무엇으로 쟀는지 — 신규 행(insert) 인지 마지막 쓰기(write) 인지 */
export type LagBasis = "insert" | "write";

export interface IngestRunInfo {
  source: string;
  dataset: string;
  origin: string;
  /** DB 에 적힌 원래 status 문자열 그대로 */
  status: string;
  rows: number;
  at: string;
  lagDays: number | null;
  message: string | null;
  outcome: IngestOutcome;
  tally: RunTally;
}

export interface FreshnessRow {
  key: string;
  /** 표시명 */
  label: string;
  /** 원천 표기 */
  source: string;
  table: string;
  /**
   * 총 행 수. `null` 은 **행이 0개라는 뜻이 아니라 집계 자체가 실패했다**는 뜻이다.
   * 화면은 이 값을 0 으로 그리면 안 된다 — "테이블이 비었다" 로 읽히기 때문이다.
   */
  rows: number | null;
  /** 예시(is_sample) 행 수 — 해당 테이블만 */
  sampleRows?: number;
  /** 데이터 자체의 기준 시점 (계약월·기준월 등) */
  dataAsOf: string | null;
  /** 마지막 쓰기 시각 (ISO) — UPDATE 도 포함되므로 수집 시각이 아니다 */
  lastWriteAt: string | null;
  /** 마지막 신규 행 시각 (ISO) — created_at 이 있는 테이블만. 백필에 흔들리지 않는다 */
  lastInsertAt: string | null;
  /** 판정에 쓴 경과 일수 */
  lagDays: number | null;
  /** 그 경과일을 무엇으로 쟀는지 */
  lagBasis: LagBasis;
  /** 기대 갱신 주기(일) — 초과 시 aging/stale */
  expectedDays: number;
  status: FreshnessStatus;
  /** 이 데이터셋을 채우는 수집 실행의 마지막 결과 — 매칭되는 로그가 없으면 null */
  ingest: IngestRunInfo | null;
  note?: string;
}

export interface IngestSourceSummary {
  source: string;
  dataset: string;
  status: string;
  origin: string;
  rows: number;
  lastAt: string;
  lagDays: number;
  outcome: IngestOutcome;
  message: string | null;
  tally: RunTally;
}

interface Spec {
  key: string;
  label: string;
  source: string;
  table: string;
  /** 쓰기 시각 컬럼 (UPDATE 포함) */
  writeCol: string;
  /**
   * 신규 행 시각 컬럼. 있으면 신선도 판정을 이쪽으로 한다 — 백필 UPDATE 에
   * 흔들리지 않는 유일한 값이라서. 없는 테이블은 writeCol 로 떨어진다.
   */
  insertCol?: string;
  /** 데이터 기준 시점 컬럼 (없으면 생략) */
  asOfCol?: string;
  expectedDays: number;
  /** is_sample 컬럼 보유 여부 */
  hasSample?: boolean;
  /** [1230 · A6] 큰 표 — 행 수를 실집계(count(*)) 대신 통계 추정으로 */
  estimateRows?: boolean;
  /** [1250 · 8] 큰 표 — 최신 시각 · 기준 시점 조회를 부분 색인의 조건과 같게 건다(조건 없는 정렬 = 표 전체 읽기 → 시간 제한) */
  filters?: { column: string; value: boolean | string | number }[];
  /** [1250 · 8] 기준 시점을 asOfCol 전체 최댓값 대신 "최근 적재 N행 안의 최댓값"으로(asOfCol 이 앞에 오는 색인이 없는 표) */
  asOfRecentRows?: number;
  /**
   * market_ingest_log.source 중 이 테이블을 채우는 것들. 여러 개면 가장 최근 실행을 쓴다.
   * 비워 두면 "수집 로그 없음" 으로 표시한다 — 아무 로그나 갖다 붙이지 않는다.
   */
  logSources?: string[];
  note?: string;
}

const SPECS: Spec[] = [
  {
    key: "transactions",
    label: "실거래 (아파트 매매·전월세)",
    source: "국토교통부 RTMS",
    table: "market_transactions",
    /* [1250 · 8] 점검표의 "실거래 마지막 수집"이 비어 있었다 — 조건 없는 max(updated_at) · max(created_at) · max(contract_ym) 세 조회가
       새 DB(11-10)에서 맞는 색인 없이 표 전체를 읽다 시간 제한에 걸렸다(try 전체가 실패 → "확인불가"). 수집이 멎어도 같은 칸이라 경보가 될 수 없었다.
       · 판정 기준인 신규 행 시각은 적재 시각 부분 색인(mt_trade_apt_created_idx · 20261122010000)의 조건으로 읽는다(색인 첫 줄).
       · updated_at 은 색인이 없고 백필에 흔들리는 값이라(머리말 (1)) 따로 읽지 않는다 — 쓰기 시각 = 신규 행 시각.
       · 기준 시점(계약월)은 같은 색인이 함께 들고 있는 contract_ym 으로 최근 적재 200행 안의 최댓값을 본다(매일 적재가 이번 달 · 지난달을 받는다). */
    writeCol: "created_at",
    insertCol: "created_at",
    asOfCol: "contract_ym",
    filters: [
      { column: "transaction_type", value: "trade" },
      { column: "property_type", value: "apartment" },
      { column: "is_cancelled", value: false },
    ],
    asOfRecentRows: 200,
    expectedDays: 10,
    logSources: ["molit"],
    /* [1230 · A6] 수십만 행 count(*) 가 /admin 렌더 중 DB 상한에 걸려 "행 수 집계 실패"(빈 메시지)로 행 전체가 "확인불가"가 됐다 */
    estimateRows: true,
    note: "신규 행 · 기준 시점은 아파트 매매(취소 제외) 기준 — 적재 시각 색인으로 읽는다.",
  },
  {
    key: "apt-master",
    label: "공동주택 단지 마스터",
    source: "공공데이터포털",
    table: "apartment_complexes",
    writeCol: "updated_at",
    expectedDays: 30,
    logSources: ["apt-master"],
  },
  {
    key: "region-price",
    label: "지역 시세 (매매·전세)",
    source: "R-ONE · KB",
    table: "market_region_price",
    writeCol: "updated_at",
    asOfCol: "period",
    expectedDays: 10,
    logSources: ["reb", "kb"],
  },
  {
    key: "region-series",
    label: "지수 시계열",
    source: "R-ONE · KB · KOSIS",
    table: "market_region_series",
    writeCol: "updated_at",
    asOfCol: "period",
    expectedDays: 10,
    logSources: ["reb", "kosis", "ecos"],
  },
  {
    key: "region-monthly",
    label: "지역 월간 집계",
    source: "국토교통부 RTMS",
    table: "market_region_monthly",
    writeCol: "updated_at",
    asOfCol: "month",
    expectedDays: 30,
    note: "이 테이블을 채우는 크론이 적재 로그를 남기지 않는다 — 아래 '마지막 수집' 은 비어 있는 게 맞다.",
  },
  {
    key: "complex-price",
    label: "단지 시세",
    source: "수집(crawl)",
    table: "market_complex_price",
    writeCol: "updated_at",
    expectedDays: 10,
    logSources: ["crawl"],
  },
  {
    key: "geocode",
    label: "단지 좌표 (지오코딩 캐시)",
    source: "NAVER Maps",
    table: "complex_geocode",
    writeCol: "geocoded_at",
    expectedDays: 7,
    logSources: ["geocode"],
  },
  {
    key: "supply",
    label: "입주 물량",
    source: "공공데이터포털",
    table: "apartment_supply",
    writeCol: "created_at",
    insertCol: "created_at",
    asOfCol: "move_in_ym",
    expectedDays: 90,
    /* [993] supply-ingest 는 로그를 남긴다(source=supply) — 예전 주석("로그 없음")은 낡았다 */
    logSources: ["supply"],
  },
  {
    key: "applyhome",
    label: "청약 공고·경쟁률",
    source: "청약홈(공공데이터포털)",
    table: "applyhome_announcements",
    writeCol: "updated_at",
    insertCol: "first_seen_at",
    asOfCol: "rcept_bgnde",
    expectedDays: 2,
    logSources: ["applyhome"],
    note: "[994] supply-ingest 가 같은 상세 행을 함께 적재 — 캘린더·알림·기준일의 출처",
  },
  {
    key: "onbid",
    label: "공매 물건",
    source: "온비드",
    table: "onbid_auctions",
    writeCol: "updated_at",
    expectedDays: 3,
    logSources: ["onbid"],
  },
  /* [993] 법원경매 행 제거 — lib/court-auction/sync.ts 는 아직 fetch 가 없는 스텁이다(TODO).
     시드 표본 1행이 "3일 주기 정상" 으로 읽혀 표가 거짓말을 했다. 소스가 구현되고 크론에
     다시 붙을 때 이 행도 같이 돌아온다(expectedDays 는 그때 정한다). */
  {
    key: "redevelopment",
    label: "서울 도시계획 결정 조서",
    source: "서울 열린데이터광장",
    table: "seoul_upis_records",
    /* [1253 · 29] fetched_at = 그 행이 마지막으로 바뀐(또는 처음 들어온) 시각 — 적재가 내용이 같은 행은 다시 쓰지 않는다(DB 트리거
       upis_skip_unchanged). 그래서 이 줄은 "원천이 마지막으로 바뀐 때"다. 새 결정은 한 주에 몇 건(최근 3주 조서 13건)이라 기대 주기를
       2 → 14일로. 적재가 살아 있는지는 운영 경보(source-freshness · seoul_upis_sync.last_full_at · 48시간)와 아래 적재 기록이 본다. */
    writeCol: "fetched_at",
    expectedDays: 14,
    hasSample: false,
    logSources: ["redevelopment"],
  },
];

/** "202607" · "20260717" · "2026-07-20" → "2026.07" / "2026.07.17" */
export function formatDataAsOf(raw: unknown): string | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (/^\d{6}$/.test(v)) return `${v.slice(0, 4)}.${v.slice(4, 6)}`;
  if (/^\d{8}$/.test(v)) return `${v.slice(0, 4)}.${v.slice(4, 6)}.${v.slice(6, 8)}`;
  const d = new Date(v);
  if (!Number.isNaN(d.getTime())) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  }
  return v;
}

function daysSince(iso: string | null, now: number): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}

function statusOf(rows: number, lagDays: number | null, expectedDays: number): FreshnessStatus {
  if (rows === 0) return "empty";
  if (lagDays == null) return "unknown";
  if (lagDays <= expectedDays) return "fresh";
  if (lagDays <= expectedDays * 3) return "aging";
  return "stale";
}

interface RawLogRow {
  source: string;
  dataset: string;
  origin: string;
  rows: number;
  status: string;
  message: string | null;
  created_at: string;
}

function toRunInfo(r: RawLogRow, now: number): IngestRunInfo {
  const rows = Number(r.rows) || 0;
  const status = String(r.status);
  return {
    source: String(r.source),
    dataset: String(r.dataset),
    origin: String(r.origin),
    status,
    rows,
    at: String(r.created_at),
    lagDays: daysSince(String(r.created_at), now),
    message: r.message ? String(r.message) : null,
    outcome: classifyIngestRun(status, rows),
    tally: parseRunTally(r.message),
  };
}

/** market_ingest_log 최신 N건을 한 번만 읽는다 — 신선도 표와 로그 패널이 같이 쓴다. */
async function loadRecentLog(limit: number): Promise<RawLogRow[]> {
  /* 2026-07-26: 여기가 실패를 `[]` 로 삼켰다. 적재 로그가 비면 /admin/data 는
     "최근 적재 기록이 없어요" 라고 쓰고, 신선도 표의 "마지막 수집" 칸도 통째로
     비운다 — 수집이 멎은 것과 로그를 못 읽은 것이 화면에서 똑같이 보였다.
     이 화면은 파이프라인이 죽었을 때 가장 먼저 여는 곳이라 그 구분이 전부다.
     실패는 던지고, 행이 0개인 것만 `[]` 로 남긴다. */
  const sb = getServiceSupabase();
  if (!sb) {
    throw new Error(
      "[data-freshness] Supabase 서비스 클라이언트를 만들 수 없습니다 (SUPABASE_SERVICE_ROLE_KEY 누락)",
    );
  }
  const { data, error } = await sb
    .from("market_ingest_log")
    .select("source,dataset,origin,rows,status,message,created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    logger.error("[data-freshness] market_ingest_log 조회 실패", error.message);
    throw new Error(`market_ingest_log 조회 실패: ${error.message}`);
  }
  if (!Array.isArray(data)) throw new Error("market_ingest_log 응답이 배열이 아닙니다");
  return data as unknown as RawLogRow[];
}

/** 테이블 1개의 신선도 — count · 최신 쓰기 · 신규 행 · 데이터 기준 시점. */
async function loadOne(
  sb: NonNullable<ReturnType<typeof getServiceSupabase>>,
  spec: Spec,
  now: number,
): Promise<FreshnessRow> {
  const base: FreshnessRow = {
    key: spec.key,
    label: spec.label,
    source: spec.source,
    table: spec.table,
    /* 실패했을 때 돌려주는 기본값이므로 0 이 아니라 null 이다 — 0 으로 두면
       "이 테이블은 비어 있다" 는 사실 주장이 되고, status:"unknown" 과도 어긋난다. */
    rows: null,
    dataAsOf: null,
    lastWriteAt: null,
    lastInsertAt: null,
    lagDays: null,
    lagBasis: spec.insertCol ? "insert" : "write",
    expectedDays: spec.expectedDays,
    status: "unknown",
    ingest: null,
    note: spec.note,
  };

  /** [1250 · 8] 부분 색인 조건(spec.filters)을 건 조회 — 조건 없는 정렬이 큰 표 전체를 읽지 않게 */
  const scoped = (cols: string) => {
    let q = sb.from(spec.table).select(cols);
    for (const f of spec.filters ?? []) q = q.eq(f.column, f.value);
    return q;
  };

  /** 컬럼 1개의 최댓값 — 정렬 후 1건. */
  const latest = async (col: string): Promise<string | null> => {
    const res = await scoped(col).not(col, "is", null).order(col, { ascending: false }).limit(1);
    /* [1250 · 8] 실패가 조용하면 "멈춤"과 "못 읽음"이 같은 빈칸이다 — 사유를 표본 로그로 남긴다(판정은 그대로 "확인불가") */
    if (res.error) {
      logger.warnSampled(`data-freshness:latest:${spec.table}.${col}`, `[data-freshness] ${spec.table}.${col} 최신값 조회 실패`, res.error.message || res.error.code || "");
      return null;
    }
    const row = (res as unknown as { data?: Record<string, unknown>[] | null }).data?.[0];
    return row ? ((row[col] as string | null) ?? null) : null;
  };

  /** [1250 · 8] 최근 적재 N행 안의 기준 시점 최댓값 — asOfCol 이 앞에 오는 색인이 없는 큰 표 */
  const recentAsOf = async (insertCol: string, asOfCol: string, n: number) => {
    const res = await scoped(`${insertCol},${asOfCol}`).not(insertCol, "is", null).order(insertCol, { ascending: false }).limit(n);
    if (res.error) return res;
    const rows = ((res.data ?? []) as unknown as Record<string, unknown>[])
      .map((r) => String(r[asOfCol] ?? ""))
      .filter(Boolean)
      .sort();
    return { data: rows.length ? [{ [asOfCol]: rows[rows.length - 1] }] : [], error: null };
  };

  try {
    const [countRes, writeAt, insertAt, asOfRes, sampleRes] = await Promise.all([
      sb.from(spec.table).select("*", { count: spec.estimateRows ? "estimated" : "exact", head: true }),
      latest(spec.writeCol),
      /* insertCol 이 writeCol 과 같으면 한 번만 읽는다 (apartment_supply) */
      spec.insertCol && spec.insertCol !== spec.writeCol
        ? latest(spec.insertCol)
        : Promise.resolve(null),
      spec.asOfCol
        ? spec.asOfRecentRows && spec.insertCol
          ? recentAsOf(spec.insertCol, spec.asOfCol, spec.asOfRecentRows)
          : scoped(spec.asOfCol).order(spec.asOfCol, { ascending: false }).limit(1)
        : Promise.resolve({ data: null }),
      spec.hasSample
        ? sb.from(spec.table).select("*", { count: "exact", head: true }).eq("is_sample", true)
        : Promise.resolve({ count: null }),
    ]);

    /* count 가 null 이 되는 건 행이 0개일 때가 아니라 쿼리가 실패했을 때다.
       `?? 0` 으로 눌러 버리면 읽지 못한 테이블이 "0행 · 비어 있음" 으로 그려진다. */
    /* [1230 · A6] 행 수만 못 셌으면 나머지(최신 쓰기 · 기준 시점)는 살린다 — 행 수 칸만 비우고(null, 0 으로 누르지 않는다)
       지연 판정은 그대로 한다. 경고 한 줄(표본) — 화면이 이미 "확인불가"로 말한다. */
    let rows: number | null = null;
    if (countRes.error || typeof countRes.count !== "number") {
      logger.warnSampled(
        `data-freshness:count:${spec.table}`,
        `[data-freshness] ${spec.table} 행 수 집계 실패 — 행 수 칸만 비움`,
        countRes.error?.message || countRes.error?.code || "count 없음",
      );
    } else {
      rows = countRes.count;
    }
    const lastWriteAt = writeAt;
    const lastInsertAt = spec.insertCol
      ? spec.insertCol === spec.writeCol
        ? writeAt
        : insertAt
      : null;
    const asOfRow = (asOfRes as { data?: Record<string, unknown>[] | null }).data?.[0];
    const dataAsOf = spec.asOfCol && asOfRow ? formatDataAsOf(asOfRow[spec.asOfCol]) : null;
    const sampleRows = (sampleRes as { count?: number | null }).count ?? undefined;

    /* 판정 기준: 신규 행 시각이 있으면 그것. 백필 UPDATE 로 오늘이 되는 값이 아니다. */
    const basis: LagBasis = lastInsertAt ? "insert" : "write";
    const lagDays = daysSince(basis === "insert" ? lastInsertAt : lastWriteAt, now);

    return {
      ...base,
      rows,
      sampleRows: sampleRows ?? undefined,
      dataAsOf,
      lastWriteAt,
      lastInsertAt,
      lagDays,
      lagBasis: basis,
      status: rows == null ? (lagDays == null ? "unknown" : statusOf(1, lagDays, spec.expectedDays)) : statusOf(rows, lagDays, spec.expectedDays),
    };
  } catch (e) {
    /* 테이블 1개가 안 읽힌다고 화면 전체를 죽이지는 않는다 — 나머지 12개 데이터셋의
       신선도는 여전히 볼 가치가 있다. 대신 이 행은 rows:null · status:"unknown"
       ("확인불가")로 남아서, 0행/최신 어느 쪽으로도 읽히지 않는다. */
    logger.error("[data-freshness]", spec.table, e instanceof Error ? e.message : String(e));
    return base;
  }
}

/**
 * 전체 데이터셋 신선도 — 실집계.
 * 적재 로그는 한 번만 읽어서 각 행에 붙인다(테이블당 재조회 없음).
 *
 * 조회에 실패하면 **던진다**. 예전에는 빈 배열이었는데, 그러면 화면이
 * "총 적재 행 0 · 최신 0개 데이터셋 · 지연 0개" 라는 전면 0 화면을 그리고
 * 운영자는 그걸 "이상 없음" 으로 읽는다. 개별 테이블 하나가 안 읽히는 것은
 * loadOne 안에서 rows:null·status:"unknown" 으로 흡수한다(전체는 살린다).
 */
export async function loadDataFreshness(): Promise<FreshnessRow[]> {
  const sb = getServiceSupabase();
  if (!sb) {
    throw new Error(
      "[data-freshness] Supabase 서비스 클라이언트를 만들 수 없습니다 (SUPABASE_SERVICE_ROLE_KEY 누락)",
    );
  }
  const now = Date.now();

  const [rows, log] = await Promise.all([
    Promise.all(SPECS.map((s) => loadOne(sb, s, now))),
    loadRecentLog(200),
  ]);

  /* source 별 가장 최근 실행 1건 (로그는 이미 created_at desc) */
  const latestBySource = new Map<string, RawLogRow>();
  for (const r of log) {
    if (!latestBySource.has(r.source)) latestBySource.set(r.source, r);
  }

  return rows.map((row) => {
    const spec = SPECS.find((s) => s.key === row.key);
    const candidates = (spec?.logSources ?? [])
      .map((s) => latestBySource.get(s))
      .filter((r): r is RawLogRow => Boolean(r))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const run = candidates[0];
    return { ...row, ingest: run ? toRunInfo(run, now) : null };
  });
}

/**
 * 소스별 최근 적재 로그 요약 — market_ingest_log 최신 행에서 source+dataset 별 1건씩.
 * F3 계측 확대 이후 실거래·단지마스터·금리·공매·정비사업·지오코딩도 여기에 나타난다.
 */
export async function loadIngestSourceSummary(limit = 200): Promise<IngestSourceSummary[]> {
  const data = await loadRecentLog(limit);
  if (data.length === 0) return [];

  const now = Date.now();
  const seen = new Map<string, IngestSourceSummary>();
  for (const r of data) {
    const key = `${r.source}|${r.dataset}`;
    if (seen.has(key)) continue;
    const info = toRunInfo(r, now);
    seen.set(key, {
      source: info.source,
      dataset: info.dataset,
      status: info.status,
      origin: info.origin,
      rows: info.rows,
      lastAt: info.at,
      lagDays: info.lagDays ?? 0,
      outcome: info.outcome,
      message: info.message,
      tally: info.tally,
    });
  }
  return [...seen.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
