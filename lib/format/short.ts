/* [1215 · 날짜 표기 하나] 소유자 2026-11-29 "중복은 하나로 · 간결하게" — 화면 날짜는 "26.11.29", 달은 "26.11" 한 꼴.
   예전엔 formatKstDate("2026.11.29") · ymDot · ymLong("2026년 11월") · ymDash("2026-11") 네 갈래가 섞여 있었다.
   새 화면 표기는 이 둘만 쓴다(문장 · JSON-LD · 기계용 값은 그대로). */
import { kstParts } from "./kst";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "26.11.29" — 실패 시 "" */
export function shortDate(input: string | number | Date | null | undefined): string {
  const p = kstParts(input);
  if (!p) return "";
  return `${String(p.year).slice(2)}.${pad2(p.month)}.${pad2(p.day)}`;
}

/** "202611" · "2026-11" · "2026.11" → "26.11" — 실패 시 "" */
export function shortYm(ym: string | null | undefined): string {
  const m = /^(\d{4})[-.]?(\d{2})/.exec((ym ?? "").trim());
  if (!m) return "";
  const mm = Number(m[2]);
  if (mm < 1 || mm > 12) return "";
  return `${m[1].slice(2)}.${m[2]}`;
}
