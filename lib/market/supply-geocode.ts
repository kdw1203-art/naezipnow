import "server-only";

import { getServiceSupabase } from "@/lib/supabase/service";
import { geocodeAndCache } from "@/lib/map/complex-geocode";
import { SUPPLY_GEOCODE_RULES_SINCE, supplyLotQueries } from "@/lib/map/geocode-query";
import {
  chunk,
  pgErrorText,
  regionsByName,
  NAME_IN_CHUNK,
  REGION_IN_MAX,
} from "@/lib/map/geocode-chunk";
import { logger } from "@/lib/log";

/* [#74] 입주 예정 단지 좌표 채우기 — 기존 complex_geocode 파이프라인 재사용.
 * 수집 크론(supply-ingest) 끝에 하루 상한(기본 25건)만큼 점진 백필한다.
 * [1043] 못 찾음(notfound)으로 굳은 키도 7일 뒤 다시 묻는다 — 예전엔 한 번 못 찾으면 영영 "좌표 준비 중"이었다
 * (분양 공고 주소의 "번지 일원" 꼬리 때문에 못 찾던 348건이 그렇게 남아 있었다. 꼬리는 이제 떼고 묻는다 —
 * lib/map/geocode-query.ts cleanLotAddress).
 *
 * [1003 · 2026-09-17] 이 함수가 매일 ETL 을 죽이고 있었다. "이미 시도한 키"를
 * 한 번의 `.in()` 로 물었는데, 실측 582개(한글 9,140자)면 GET URL 이 ~82KB 라
 * 프록시가 요청을 잘랐다. 돌아온 오류는 message 가 빈 문자열이라 로그에는
 * "complex_geocode 조회 실패: " 만 남았고, 백필은 한 건도 못 했다.
 * 이제 lib/map/geocode-chunk.ts 의 규칙대로 끊어 묻는다(계산은 그 파일 주석).
 *
 * [1250 · 9] 운영 실측(2026-12-07 · 입주 예정 809단지): 좌표 109 · 못 찾음 412 · **한 번도 안 물음 288**.
 *  · 안 물은 288곳: 후보를 입주월 순 600행에서만 뽑았다 — 표는 1,070행이라 2028년 말 이후 입주 단지는 영영 후보에 못 들었다.
 *    이제 입주 예정 행을 전부 읽고(작은 표 · 1.5MB), 안 물은 단지를 먼저 묻는다.
 *  · 못 찾음 412곳: 지번 후보를 넷까지 세운다(geocode-query supplyLotQueries). 규칙이 바뀌기 전(SUPPLY_GEOCODE_RULES_SINCE)에
 *    못 찾은 행은 7일을 기다리지 않고 한 번 다시 묻는다. 블록만 있어 후보가 없는 못 찾음은 다시 묻지 않는다(답이 바뀔 근거가 없다).
 *  · 후보가 늘어 한 단지에 최대 4회 호출 — 크론 수명(120초) 안에 끝나게 시간 예산(기본 50초)에서 멈춘다. 다음 날 이어서 돈다.
 */

export type SupplyGeocodeResult = {
  candidates: number;
  attempted: number;
  ok: number;
  notfound: number;
};

function currentYm(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** 못 찾음 재시도 주기 — 단지 백필(complexes_needing_geocode)과 같은 7일 */
const SUPPLY_RETRY_MS = 7 * 86_400_000;

export async function backfillSupplyGeocode(cap = 25, budgetMs = 50_000): Promise<SupplyGeocodeResult> {
  const startedAt = Date.now();
  const sb = getServiceSupabase();
  const empty: SupplyGeocodeResult = { candidates: 0, attempted: 0, ok: 0, notfound: 0 };
  if (!sb) return empty;

  const { data, error } = await sb
    .from("apartment_supply")
    .select("region, apt_name, address")
    .gte("move_in_ym", currentYm())
    .not("apt_name", "is", null)
    .order("move_in_ym", { ascending: true })
    .limit(3000);
  if (error) throw new Error(`apartment_supply 조회 실패: ${pgErrorText(error)}`);

  // (region, name) 중복 제거
  const seen = new Set<string>();
  const rows: Array<{ region: string; name: string; address: string | null }> = [];
  for (const r of data ?? []) {
    const region = String(r.region ?? "").trim();
    const name = String(r.apt_name ?? "").trim();
    if (!region || !name) continue;
    const k = `${region}${name}`;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push({ region, name, address: r.address ? String(r.address) : null });
  }
  if (rows.length === 0) return empty;

  /* 이미 좌표가 있는 키와 **최근 7일 안에** 못 찾은 키는 후보에서 뺀다 — cap 은 실제 API 시도 수.
     필요한 건 "어떤 짝이 끝났나" 하나뿐이라, 나눠 물어도 답은 같다(합집합). */
  const byName = regionsByName(rows);
  const done = new Set<string>();
  /** [1250 · 9] 한 번이라도 물어본 키 — 안 물은 단지를 먼저 묻는다 */
  const tried = new Set<string>();
  for (const namePart of chunk([...byName.keys()], NAME_IN_CHUNK)) {
    const regionPart = [...new Set(namePart.flatMap((n) => byName.get(n) ?? []))];
    let q = sb
      .from("complex_geocode")
      .select("region_name, complex_name, status, geocoded_at")
      .in("complex_name", namePart);
    /* 지역은 이 조각에 실린 이름들의 것만(실측 17곳). PK(region_name,
       complex_name) 인덱스를 계속 타기 위해서다. 그래도 많으면 빼는데 결과는
       같다 — done 은 (지역+단지명) 짝으로만 맞으므로 남는 행은 아무 키와도
       걸리지 않는다. */
    if (regionPart.length <= REGION_IN_MAX) q = q.in("region_name", regionPart);
    const { data: existing, error: exErr } = await q;
    if (exErr) {
      throw new Error(`complex_geocode 조회 실패: ${pgErrorText(exErr, namePart.length)}`);
    }
    for (const r of existing ?? []) {
      const at = r.geocoded_at ? Date.parse(String(r.geocoded_at)) : NaN;
      /* 규칙이 바뀌기 전에 못 찾은 행은 7일을 기다리지 않고 한 번 다시 묻는다 — [1250 · 9] SUPPLY_GEOCODE_RULES_SINCE([1043] GEOCODE_RULES_SINCE 보다 뒤) */
      const stale =
        r.status === "notfound" &&
        (!Number.isFinite(at) || Date.now() - at >= SUPPLY_RETRY_MS || at < Date.parse(SUPPLY_GEOCODE_RULES_SINCE));
      tried.add(`${r.region_name}${r.complex_name}`);
      if (!stale) done.add(`${r.region_name}${r.complex_name}`);
    }
  }
  /* [1250 · 9] 안 물은 단지 먼저 → 다시 물을 못 찾음. 후보 지번이 없는 못 찾음(블록만 있는 공고)은 다시 묻지 않는다 */
  const open = rows.filter((r) => !done.has(`${r.region}${r.name}`));
  const todo = [
    ...open.filter((r) => !tried.has(`${r.region}${r.name}`)),
    ...open.filter((r) => tried.has(`${r.region}${r.name}`) && supplyLotQueries(r.address).length > 0),
  ];

  const result: SupplyGeocodeResult = {
    candidates: todo.length,
    attempted: 0,
    ok: 0,
    notfound: 0,
  };
  for (const r of todo.slice(0, cap)) {
    if (Date.now() - startedAt > budgetMs) break;
    result.attempted += 1;
    try {
      const coord = await geocodeAndCache(r.region, r.name, r.address ? r.address : undefined, {
        retryNotfound: true,
      });
      if (coord) result.ok += 1;
      else result.notfound += 1;
    } catch (e) {
      logger.warn(`[supply-geocode] ${r.region} ${r.name} 실패`, e);
      result.notfound += 1;
    }
  }
  return result;
}
