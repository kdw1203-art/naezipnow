/**
 * [1253 · 13] 요약 한 줄 자르기 — 순수 함수(tests/unit/review-1253-b).
 *
 * 왜: 뉴스 상세의 "3줄 요약"은 본문 앞 세 문단을 55자에서 그냥 잘랐다(t.slice(0, 55)). 신고가 자동 글의 줄
 * "· 서울 강남구 ○○ 84.97㎡(전용 26평) — 25.00억 신고 (직전 3년 최고 3.10억 …)" 이 "(직전 3년 최고 3" 처럼 괄호 안 ·
 * 숫자 한가운데서 끊기고, 줄 머리의 "·" 가 ①②③ 뒤에 덩그러니 남았다("② · 서울 …").
 *
 * 규칙:
 *  · 줄 머리의 글머리표(· • - — *)는 걷는다(호출부가 ①②③ 을 붙인다).
 *  · 한도 안이면 그대로(끝의 구분자만 걷는다).
 *  · 넘치면 한도 안에서 끊을 자리를 고른다 — 문장 끝 > 구절 경계(" — " · " · " · " → " · ", " · 괄호 앞) > 낱말 사이.
 *    괄호 안에서는 끊지 않는다(열린 괄호 앞으로 물러난다) · 숫자 한가운데("3.1" · "3억 5,000만")에서는 끊지 않는다.
 *  · 너무 앞(한도의 40% 미만)에서만 끊을 수 있으면 한도에서 자르되 숫자 · 괄호 밖으로 물러난다.
 *  · 끝에 남은 구분자(· — , : → 여는 괄호 등)를 걷고, 문장 끝이 아니면 "…" 를 붙인다.
 */

const LEADING_BULLET = /^[\s·•∙\-–—*]+/;
const TRAILING_SEP = /[\s·•∙,，、:;\-–—→/|(（[]+$/;
const OPEN = new Set(["(", "（", "["]);
const CLOSE = new Set([")", "）", "]"]);
/** " — " · " · " · " → " · " / " · " | " — 앞 공백 자리에서 끊는다 */
const CLAUSE_AFTER_SPACE = /^ [·•∙—–\-→/|] /;

/** i 자리(공백)에서 끊으면 금액이 갈라지나 — "3억 5,000만" · "2025 11" */
function splitsNumber(text: string, i: number): boolean {
  return /\d[조억만]?$/.test(text.slice(0, i)) && /^ ?\d/.test(text.slice(i));
}

function tidyEnd(s: string): string {
  return s.replace(TRAILING_SEP, "").trimEnd();
}

/** 앞에서부터 i 까지 닫히지 않은 괄호가 있으면 가장 바깥 여는 괄호 자리, 없으면 -1 */
function outermostOpenParen(s: string): number {
  const stack: number[] = [];
  for (let i = 0; i < s.length; i += 1) {
    if (OPEN.has(s[i])) stack.push(i);
    else if (CLOSE.has(s[i]) && stack.length > 0) stack.pop();
  }
  return stack.length > 0 ? stack[0] : -1;
}

export function clipSummaryLine(input: string, max = 55): string {
  const text = input.replace(LEADING_BULLET, "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return tidyEnd(text);

  const minKeep = Math.max(8, Math.floor(max * 0.4));
  let sentence = -1;
  let clause = -1;
  let word = -1;
  let depth = 0;
  for (let i = 0; i <= max && i < text.length; i += 1) {
    const ch = text[i];
    /* i = text.slice(0, i) 를 남기는 자리 — 괄호 밖일 때만 */
    if (depth === 0 && i >= minKeep) {
      if (ch === " ") {
        if (/[.!?。]$/.test(text.slice(0, i)) && !/\d\.$/.test(text.slice(0, i))) sentence = i;
        else if (CLAUSE_AFTER_SPACE.test(text.slice(i))) clause = i;
        else if (!splitsNumber(text, i)) word = i;
      } else if ((ch === "," || ch === "，") && text[i + 1] === " ") {
        clause = i;
      } else if (OPEN.has(ch)) {
        clause = i;
      }
    }
    if (OPEN.has(ch)) depth += 1;
    else if (CLOSE.has(ch) && depth > 0) depth -= 1;
  }

  if (sentence > 0) return tidyEnd(text.slice(0, sentence));
  const cut = clause > 0 ? clause : word > 0 ? word : -1;
  if (cut > 0) return `${tidyEnd(text.slice(0, cut))}…`;

  /* 끊을 자리가 너무 앞뿐 — 한도에서 자르되 숫자 · 괄호 밖으로 물러난다 */
  let start = 0;
  let end = max;
  const open = outermostOpenParen(text.slice(0, max));
  if (open > 0) end = open;
  else if (open === 0) start = 1; /* 줄 전체가 괄호 — 여는 괄호를 걷고 안쪽 글을 쓴다 */
  /* 숫자 한가운데("3.1|0억")면 그 숫자를 통째로 · "25억 |5,000만"처럼 금액이 이어지면 앞 덩어리("25억")까지 */
  if (/\d/.test(text[end - 1] ?? "") && /[\d.,]/.test(text[end] ?? "")) {
    while (end > start && /[\d.,]/.test(text[end - 1])) end -= 1;
  }
  const kept = text.slice(start, end);
  const amount = /[\d.,]+[조억]\s*$/.exec(kept);
  if (amount && /^\s?\d/.test(text.slice(end))) end -= amount[0].length;
  const out = tidyEnd(text.slice(start, end));
  return out ? `${out}…` : `${tidyEnd(text.slice(start, max))}…`;
}
