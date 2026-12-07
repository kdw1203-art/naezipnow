import "server-only";
import { getReadOnlySupabase } from "@/lib/newui/supabase-read";
import { NATIONAL_PAGE_SIZE, stripOrdinal, type NationalListParams } from "@/lib/redevelopment/national";
import { locateId } from "@/lib/redevelopment/zone-locate-run";
import { logger } from "@/lib/log";
import { RangeOverflowError, lastPageFor, throwListError } from "@/lib/supabase/pg-error";

/* [1253 · 20] 전국 정비구역 목록 읽기 — 화면(app/redev-list · ISR 기본 첫 쪽)과 /api/redev-list(검색 · 쪽 번호 · CDN 캐시)가 같이 쓴다.
   예전에는 화면 파일 안에 있었고 화면이 force-dynamic 이라 방문마다 세 번(목록 count · 시도 3,000행 · 지도 구역) 읽었다.
   읽기 전용 클라이언트(요청 상한 · 503 재시도 · 빌드 중 짧은 상한)로 읽는다 — 화면이 빌드 때 미리 그려지게 되어 DB 가 멈춰도 빌드를 붙잡지 않게.
   행은 화면이 그리는 값만 · 표시 모양으로(단계 · 유형 · 시행자 앞 번호 떼기 · 지도 구역이면 그 id) 내려보낸다. */

export type NationalListRow = {
  id: string;
  /** "서울특별시 강북구" */
  region: string;
  name: string;
  /** 사업 유형 · 추진 단계 · 시행자 — 앞 번호("1) ")를 뗀 값, 없으면 null */
  type: string | null;
  stage: string | null;
  operator: string | null;
  households: number | null;
  /** 지도에 찍힌 구역이면 /redevelopment/{mapId} — 못 읽었거나 안 찍혔으면 null(잇지 않을 뿐) */
  mapId: string | null;
};

export type NationalListPayload =
  | { state: "ok"; page: number; total: number; rows: NationalListRow[] }
  /** 표 추가(sql 215) 전 */
  | { state: "missing" }
  | { state: "error" };

type RawRow = {
  id: string;
  sido: string;
  sigungu: string;
  name: string;
  stage: string | null;
  project_type: string | null;
  operator: string | null;
  households: number | null;
};

const MISSING_RE = /does not exist|schema cache|PGRST205|42P01/i;

export function loadNationalList(p: NationalListParams): Promise<NationalListPayload> {
  return load(p);
}

async function load(p: NationalListParams): Promise<NationalListPayload> {
  const sb = getReadOnlySupabase();
  if (!sb) return { state: "error" };
  try {
    const from = (p.page - 1) * NATIONAL_PAGE_SIZE;
    let q = sb
      .from("redev_national_zones")
      .select("id,sido,sigungu,name,stage,project_type,operator,households", { count: "exact" });
    /* [1154] 세대수 많은 순 — 세대수 모름은 뒤로 */
    if (p.sort === "households") q = q.order("households", { ascending: false, nullsFirst: false });
    q = q.order("sido").order("sigungu").order("name").range(from, from + NATIONAL_PAGE_SIZE - 1);
    if (p.stage) q = q.ilike("stage", `%${p.stage}`);
    if (p.sido) q = q.eq("sido", p.sido);
    if (p.sigungu) q = q.ilike("sigungu", `%${p.sigungu}%`);
    if (p.q) q = q.ilike("name", `%${p.q}%`);
    const list = await q;
    if (list.error) {
      if (MISSING_RE.test(`${list.error.code} ${list.error.message}`)) return { state: "missing" };
      throwListError(list.error);
    }
    const raw = (list.data ?? []) as RawRow[];
    /* [1154] 지도에 찍힌 구역은 이름을 상세(지도)로 잇는다 — 못 읽으면 잇지 않을 뿐 */
    const ids = raw.map((r) => locateId(r.id));
    const placedRes = ids.length ? await sb.from("redevelopment_projects").select("id").in("id", ids) : { data: [] };
    const placed = new Set(((placedRes.data ?? []) as Array<{ id: string }>).map((x) => x.id));
    const rows: NationalListRow[] = raw.map((r) => {
      const mapId = locateId(r.id);
      return {
        id: r.id,
        region: `${r.sido} ${r.sigungu}`,
        name: r.name,
        type: stripOrdinal(r.project_type),
        stage: stripOrdinal(r.stage),
        operator: stripOrdinal(r.operator),
        households: r.households,
        mapId: placed.has(mapId) ? mapId : null,
      };
    });
    return { state: "ok", page: p.page, total: list.count ?? 0, rows };
  } catch (e) {
    /* [1230 · A1] 쪽 번호가 끝을 넘었다(416) — 오류 대신 마지막 쪽을 보여 준다(한 번만) */
    if (e instanceof RangeOverflowError) {
      const last = lastPageFor(e.total, NATIONAL_PAGE_SIZE);
      if (last < p.page) return load({ ...p, page: last });
    }
    logger.error("[redev-list] 목록 조회 실패", e);
    return { state: "error" };
  }
}

/** 검색 양식의 시도 목록 — 화면(ISR)만 읽는다(검색 · 쪽 넘김마다 3,000행을 다시 읽지 않게). 못 읽으면 빈 목록("시도 전체"만) */
export async function loadNationalSidos(): Promise<string[]> {
  const sb = getReadOnlySupabase();
  if (!sb) return [];
  try {
    const { data, error } = await sb.from("redev_national_zones").select("sido").limit(3000);
    if (error) return [];
    return [...new Set(((data ?? []) as Array<{ sido: string }>).map((r) => r.sido))].sort((a, b) => a.localeCompare(b, "ko"));
  } catch {
    return [];
  }
}
