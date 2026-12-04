/**
 * [1247] 온비드 쪽 돌려 받기 — 시도당 하루 상한(maxPages×100건)에 걸리면 매번 1~10쪽만 받아
 * 경기도 6천여 건 중 1,288건, 서울 2,900여 건 중 1,102건만 쌓였다. 실행마다 창(window)을 옮겨
 * 며칠에 걸쳐 전체 쪽을 한 바퀴 돈다. 1쪽은 전체 건수를 알아야 하므로 늘 받는다.
 */
export function onbidPagePlan(totalCount: number, maxPages: number, window: number): number[] {
  const perPage = 100;
  const totalPages = Math.max(1, Math.ceil(Math.max(0, totalCount) / perPage));
  const budget = Math.max(1, Math.floor(maxPages));
  if (totalPages <= budget) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const rest = totalPages - 1; // 2..totalPages
  const take = budget - 1;
  const w = Math.max(0, Math.floor(window));
  const start = (w * take) % rest; // 0-based within 2..totalPages
  const pages = [1];
  for (let i = 0; i < take; i += 1) pages.push(2 + ((start + i) % rest));
  return pages;
}
