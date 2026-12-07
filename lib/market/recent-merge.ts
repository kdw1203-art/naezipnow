/* [1253 · 25] 여러 지역 표기의 "최근 거래 N건" — 표기마다 따로 묻고 여기서 합친다(순수 · 테스트).

   region_name 은 같은 지역도 표기가 여럿이라("서울 강남구" · "강남구") 후보 목록으로 묻는다. 예전에는 region_name = ANY(후보)로
   한 번에 물었는데, 그러면 색인(mt_trade_region_recent_cov2_idx: region_name, 종류, 유형, contract_ym desc, contract_day desc)의
   순서를 못 써서 그 지역 매매를 전부 읽고 정렬했다 — 강남구 10,232행 · EXPLAIN 198ms(운영 7일 평균 167ms · 최대 2.1초).
   표기 하나씩이면 색인 순서대로 N건만 읽는다(0.27ms · 7블록). 후보마다 N건씩 받아 계약월 · 계약일(없는 날은 뒤) 내림차순으로
   합쳐 N건으로 자르면 한 번에 물은 결과와 같다(같은 날 거래끼리의 순서는 원래도 정해져 있지 않았다). */

export type ContractOrdered = { contract_ym: unknown; contract_day: unknown };

/** 계약월 내림차순 → 계약일 내림차순(날 없음은 뒤) — PostgREST order(contract_ym desc, contract_day desc nullslast)와 같다 */
export function compareContractDesc(a: ContractOrdered, b: ContractOrdered): number {
  const ay = String(a.contract_ym ?? "");
  const by = String(b.contract_ym ?? "");
  if (ay !== by) return ay < by ? 1 : -1;
  const ad = a.contract_day == null ? null : Number(a.contract_day);
  const bd = b.contract_day == null ? null : Number(b.contract_day);
  if (ad === bd) return 0;
  if (ad === null) return 1;
  if (bd === null) return -1;
  return bd - ad;
}

/** 표기별로 받은 목록(각각 이미 최신순 · 최대 limit 건)을 합쳐 최신 limit 건 */
export function mergeRecentByContract<T extends ContractOrdered>(lists: ReadonlyArray<ReadonlyArray<T>>, limit: number): T[] {
  const all: T[] = [];
  for (const l of lists) all.push(...l);
  /* Array.prototype.sort 는 안정 정렬 — 같은 날 거래는 후보 순서 · 받은 순서를 지킨다 */
  return all.sort(compareContractDesc).slice(0, Math.max(0, limit));
}
