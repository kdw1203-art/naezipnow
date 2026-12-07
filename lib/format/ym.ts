import { kstParts } from "@/lib/format/kst";

/* [1055] yyyymm 산술 — 한국 달 기준 · 날짜 넘침 없음.
 * 서버(Vercel)는 UTC 라 `new Date().getMonth()` 가 매월 1일 00~09시(KST)엔 전달을 가리키고,
 * `setMonth(getMonth() - n)` 은 31일에 날짜가 넘쳐 한 달이 밀린다(10/31 → "11/31" → 12/1).
 * 운영에서 같은 셈이 열 곳 넘게 각자 적혀 있어 한 곳으로 모은다(lib/complex/complex-facts 는 여기서 다시 내보낸다). */

/** 이번 달 yyyymm — KST. KST 를 못 구하면 UTC 달로 후퇴 */
export function currentYm(d: Date = new Date()): string {
  const p = kstParts(d);
  if (p) return `${p.year}${String(p.month).padStart(2, "0")}`;
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** nowYm 에서 n 개월 전 yyyymm (n=0 이면 그대로). 창은 [from, now] 양끝 포함 → 달 수 = n+1 */
export function ymMonthsBefore(nowYm: string, n: number): string {
  const y = Number(nowYm.slice(0, 4));
  const m = Number(nowYm.slice(4, 6));
  const total = y * 12 + (m - 1) - n;
  const yy = Math.floor(total / 12);
  const mm = (total % 12) + 1;
  return `${yy}${String(mm).padStart(2, "0")}`;
}

/** "yyyymm" → "yyyy.mm" (형식이 아니면 그대로) */
export function ymDotLabel(ym: string): string {
  return /^\d{6}$/.test(ym) ? `${ym.slice(0, 4)}.${ym.slice(4, 6)}` : ym;
}

/* [1097 · 통폐합] 같은 yyyymm 셈이 lib·app 열 곳에 따로 적혀 있었다(shiftYm 5벌 · ymDot 3벌 · formatYmKo 2벌 · ymShort 2벌 · ymDotLabel 2벌).
   본체는 여기 하나 — 예전 모듈은 같은 이름으로 다시 내보낸다(호출부 · 테스트 그대로). */

/** ym ± n 개월 — 음수면 전. ymMonthsBefore(ym, n) === shiftYm(ym, -n) */
export function shiftYm(ym: string, deltaMonths: number): string {
  return ymMonthsBefore(ym, -deltaMonths);
}

/** "202609" → "2026년 9월" (형식이 아니면 그대로) */
export function ymKoLabel(ym: string): string {
  return /^\d{6}$/.test(ym) ? `${ym.slice(0, 4)}년 ${Number(ym.slice(4, 6))}월` : ym;
}

/** "202609" → "26.09" — 좁은 칸(달 변화 · 지역 개요) */
export function ymShortLabel(ym: string): string {
  return `${ym.slice(2, 4)}.${ym.slice(4, 6)}`;
}

/* [1253 · 16] date 열(market_region_series.period — 달 계열은 "YYYY-MM-01")에 yyyymm 을 그대로 넣으면 Postgres 가
   '202611'::date 로 읽다 "date/time field value out of range" 로 문장째 실패한다(운영 로그 12-07 · 지역 월간 리포트).
   보낼 때 날짜로 바꾸고, 받은 날짜는 yyyymm 으로 되돌려 견준다. */

/** "202611" → "2026-11-01" (형식이 아니면 null — 날짜 열에 보내지 않는다) */
export function ymToMonthDate(ym: string): string | null {
  if (!/^\d{6}$/.test(ym)) return null;
  const m = Number(ym.slice(4, 6));
  if (m < 1 || m > 12) return null;
  return `${ym.slice(0, 4)}-${ym.slice(4, 6)}-01`;
}

/** "2026-11-01" · "2026-11-01T00:00:00Z" → "202611" (형식이 아니면 "") */
export function monthDateToYm(v: unknown): string {
  const m = /^(\d{4})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[1]}${m[2]}` : "";
}
