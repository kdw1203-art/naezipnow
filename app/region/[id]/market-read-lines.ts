/* [1215 · 설명은 ⓘ · 기준은 푸터] 시세 흐름 카드 아래 "시장 흐름" 줄(lib/region/market-read.ts buildMarketRead 의 paragraphs)을
   숫자 줄 + 설명으로 가른다 — 순수 함수(페이지가 그리고, 단위 테스트가 그대로 부른다).
   소유자 2026-11-29 "1줄 이상은 1줄로 · 표현은 간결 · 설명은 ⓘ 또는 푸터":
     · "전세가율 44.5% · 전세가 ÷ 매매가 · 높을수록 갭 작음"  → "전세가율 44.5%" + ⓘ(전세가율 · 이 설명)
     · "입주 예정 … · 입주 집중 시기 = 전세 공급 증가"          → "입주 예정 …" + ⓘ(입주 물량 · 이 설명)
     · "… · 한국부동산원 지수 기준" · "… · 국토교통부 신고 기준 · 신고 지연분 이후 반영" → 숫자 줄만 · 기준은 푸터 한 줄
   숫자는 그대로 둔다(글을 지우지 않고 자리만 바꾼다). 꼬리 글이 바뀌어 맞지 않으면 그 줄은 손대지 않는다(원문 그대로). */
import type { ExplainTerm } from "@/lib/explain/term-index";

export type ReadLine = { text: string; term?: ExplainTerm; how?: string };

/** 줄 끝 설명 → ⓘ(용어 + 이 설명) */
const EXPLAIN_TAILS: ReadonlyArray<{ tail: string; term: ExplainTerm; how: string }> = [
  { tail: " · 전세가 ÷ 매매가 · 높을수록 갭 작음", term: "jeonse-garyul", how: "전세가 ÷ 매매가 · 높을수록 갭 작음" },
  { tail: " · 입주 집중 시기 = 전세 공급 증가", term: "ipju-mulryang", how: "입주 집중 시기 = 전세 공급 증가" },
];

/** 줄 끝 기준 · 출처 → 푸터 */
const NOTE_TAILS: readonly string[] = [" · 한국부동산원 지수 기준", " · 국토교통부 신고 기준 · 신고 지연분 이후 반영"];

export function splitMarketRead(paragraphs: readonly string[]): { lines: ReadLine[]; notes: string[] } {
  const lines: ReadLine[] = [];
  const notes: string[] = [];
  for (const p of paragraphs) {
    const ex = EXPLAIN_TAILS.find((e) => p.endsWith(e.tail));
    if (ex) {
      lines.push({ text: p.slice(0, -ex.tail.length), term: ex.term, how: ex.how });
      continue;
    }
    const note = NOTE_TAILS.find((t) => p.endsWith(t));
    if (note) {
      lines.push({ text: p.slice(0, -note.length) });
      const n = note.slice(3);
      if (!notes.includes(n)) notes.push(n);
      continue;
    }
    lines.push({ text: p });
  }
  return { lines, notes };
}
