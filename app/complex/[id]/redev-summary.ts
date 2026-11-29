/* [1213 간결] 카드마다 같은 단서("위치는 대표 지번 기준 · 구역 경계 아님")가 되풀이됐고 "공표 단계 …"는 단계 배지와 같은 말이었다.
   카드에는 남은 낱말만 한 줄 · 단서는 모아서 푸터 한 줄로(글은 지우지 않는다). */
const CAVEAT_PART = /위치|구역 경계|법정동 중심|기준점/;
export function splitRedevSummary(summary: string | null | undefined): { line: string; caveats: string[] } {
  const parts = (summary ?? "").split(" · ").map((x) => x.trim()).filter(Boolean);
  const caveats = parts.filter((x) => CAVEAT_PART.test(x));
  const line = parts.filter((x) => !CAVEAT_PART.test(x) && !/^공표 단계 /.test(x)).join(" · ");
  return { line, caveats };
}
