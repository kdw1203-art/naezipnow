/* [1222 · 16] 노트 상세 본문 앞부분 / 나머지 — **순수 함수**(서버 page · 테스트 공용).
 *
 * 왜: Lab 자료 노트의 본문(요약)이 "■ 소제목" 마디를 여럿 이어 붙인 글이라 폰에서 약 8,000px 였다.
 * 앞부분(첫 문단 + ■ 마디 둘, 또는 약 900자)만 펼쳐 두고 나머지는 <details> "전체 읽기" 안에 둔다 —
 * 글은 전부 HTML 에 남는다(검색 · JS 0). 자르는 자리는 마디 시작 → 줄바꿈 → 문장 끝 순으로 찾고, 셋 다 없으면 글자 수.
 * 남는 쪽이 짧으면(minRest 미만) 접지 않는다 — 한두 줄을 숨기려고 단추를 다는 것은 손해다. */

export type BodyPreview = { head: string; rest: string };

const SECTION_RE = /^■/gm;

export function splitBodyPreview(
  body: string,
  opts: { sections?: number; maxChars?: number; minRest?: number } = {},
): BodyPreview {
  const sections = opts.sections ?? 2;
  const maxChars = opts.maxChars ?? 900;
  const minRest = opts.minRest ?? 200;
  const text = (body ?? "").trim();
  if (text.length <= maxChars + minRest) return { head: text, rest: "" };

  const floor = Math.floor(maxChars * 0.4);
  const marks = [...text.matchAll(SECTION_RE)].map((m) => m.index ?? 0).filter((i) => i > 0);
  let cut = -1;
  /* ① 첫 문단 + ■ 마디 둘 — (sections+1)번째 마디가 시작하는 자리. 마디가 첫 줄부터 시작하면(머리 문단 없음) 그 마디는 셈에서 빠진다 */
  const lead = /^■/.test(text) ? 1 : 0;
  const nth = marks[sections - lead];
  if (nth !== undefined && nth <= maxChars) cut = nth;
  /* ② 상한 안의 마지막 마디 시작 */
  if (cut < 0) {
    const within = marks.filter((i) => i <= maxChars && i >= floor);
    if (within.length > 0) cut = within[within.length - 1];
  }
  /* ③ 상한 안의 마지막 줄바꿈 */
  if (cut < 0) {
    const nl = text.lastIndexOf("\n", maxChars);
    if (nl >= floor) cut = nl;
  }
  /* ④ 상한 안의 마지막 문장 끝 */
  if (cut < 0) {
    const span = text.slice(0, maxChars);
    let end = -1;
    for (const m of span.matchAll(/[.!?。…](?=\s|$)/g)) end = (m.index ?? 0) + m[0].length;
    if (end >= floor) cut = end;
  }
  if (cut < 0) cut = maxChars;

  const head = text.slice(0, cut).trimEnd();
  const rest = text.slice(cut).trimStart();
  if (rest.length < minRest) return { head: text, rest: "" };
  return { head, rest };
}
