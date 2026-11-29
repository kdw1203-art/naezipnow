/* [1215 · 26] 청약 7일 접수 묶음 — 이어진 같은 날 · 같은 구분 행을 한 묶음으로(순서 그대로). 행마다 "11.30 접수"를 되풀이하지 않게
   날짜 · 구분 머리를 한 번만 그린다(ApplyDailyStrip). 순수 함수(단위 테스트가 그대로 부른다). */
export function groupUpcoming<T extends { kind: "접수" | "마감"; date: string; it: unknown }>(rows: readonly T[]) {
  const out: { key: string; date: string; kind: T["kind"]; items: T["it"][] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.date && last.kind === r.kind) last.items.push(r.it);
    else out.push({ key: `${r.date}:${r.kind}:${out.length}`, date: r.date, kind: r.kind, items: [r.it] });
  }
  return out;
}
