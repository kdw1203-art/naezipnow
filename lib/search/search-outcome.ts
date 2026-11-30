/**
 * [1229 · C9] 검색 한 번이 사용자에게 무엇을 보였나 — "results"(확실한 결과) · "fuzzy"(비슷한 이름만) · "none"(아무것도 없음) · null(실패라 모름).
 * 순수 함수 · 화면(app/search/search-client 의 search_no_result 기록)과 서버(app/api/search/unified 의 search_zero_results)가 같이 쓴다.
 *
 * 왜: "혹시 이 단지?"(lib/search/fuzzy-suggest · 0건일 때 서버가 주는 suggestions)를 보여 준 검색도 search_no_result 로 적혀
 * 결과 없음 수치가 부풀었다. 사용자가 정말 아무것도 못 본 검색만 none 이다 — 비슷한 이름(단지 줄의 fuzzy · suggestions)을
 * 하나라도 보였으면 fuzzy 로 따로 센다(화면 이벤트 search_fuzzy_result · 서버 표 fuzzy_only=true).
 */

export type SearchOutcome = "results" | "fuzzy" | "none";

export interface SearchOutcomeInput {
  /** 확실히 맞은 단지 수(fuzzy 아님) */
  sureComplexes: number;
  /** 단지 줄 중 '비슷한 이름' 배지가 붙은 수 */
  fuzzyComplexes: number;
  /** 0건 화면의 "혹시 이 단지?" 후보 수 */
  suggestions: number;
  /** 매물 · 노트 · 동네 · 뉴스 합 */
  others: number;
  /** 못 불러온 묶음 수 — 하나라도 있으면 없음인지 모른다 */
  failed: number;
}

export function searchOutcome(i: SearchOutcomeInput): SearchOutcome | null {
  if (i.failed > 0) return null;
  if (i.sureComplexes + i.others > 0) return "results";
  if (i.fuzzyComplexes + i.suggestions > 0) return "fuzzy";
  return "none";
}
