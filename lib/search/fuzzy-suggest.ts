/**
 * [1222 · 22] 검색 0건 → "혹시 이 단지?" 후보 (순수 함수 · 서버·클라이언트·테스트 공용).
 *
 * 운영 실측(7일): search_no_result 3회. 통합 검색은 이미 표기 접기(lib/search/complex-match BRAND_FOLDS · BRAND_ALTS —
 * e편한세상↔이편한세상 · 아이파크↔ipark …)와 토큰 완화 제안(lib/complex/complex-store suggestComplexes)을 거친다.
 * 그래도 0건인 것은 대개 ① 브랜드 **오타·줄임**(레미안 · 힐스 · 이편한 · 프루지오 · 롯데케슬 …) ② 이름 뒤쪽이 틀린 긴 질의다.
 * 여기서는 그 둘만 싸게 다룬다:
 *   · suggestQueryVariants — 원문과 다른 다시 묻기 질의(브랜드 오타를 정식 표기로 · 끝 낱말 빼기 · 첫 낱말만) 최대 3개.
 *     각 질의는 이미 있는 이름 색인(search_complexes_preview RPC)이 받는다 — 새 표 · 새 색인 없음.
 *   · fuzzyNameScore — 후보 이름이 원문과 얼마나 닮았나(정규화 키의 같음 · 앞부분 · 포함 · 두 글자 조각 겹침).
 *   · rankFuzzySuggestions — 후보 묶음 → 점수 순 상위 5곳(같은 id 한 번 · 문턱 미만 버림).
 * "레미안"은 complex-match 가 접지 않는다(대동레미안 13곳이 실재하는 다른 브랜드) — 여기서는 **제안용 다시 묻기**로만 래미안을 더 본다
 * (원래 결과를 바꾸지 않고, 0건일 때 "혹시"로만 보인다).
 */
import { complexNameKey, foldBrands, stripAptTail, stripDanjiTail } from "./complex-match";

/** 제안 칸 수 — 0건 화면의 "혹시 이 단지?" */
export const FUZZY_SUGGEST_MAX = 5;
/** 이 점수 미만 후보는 버린다(엉뚱한 제안은 제안 없음보다 나쁘다) */
export const FUZZY_SCORE_FLOOR = 0.34;

/**
 * 브랜드 오타·줄임 → 정식 표기. 질의 쪽에만 쓴다(정규화 키 · 소문자 · 공백 없음 기준). 순서가 의미 있다(긴 것 먼저).
 * 정식 표기끼리의 다른 표기(e편한세상↔이편한세상 등)는 complex-match 의 BRAND_FOLDS 가 이미 맡는다.
 */
export const BRAND_TYPO_FOLDS: ReadonlyArray<readonly [from: RegExp, to: string]> = [
  [/(?:이|e|이e)편한(?!세상)/g, "e편한세상"],
  [/레미안/g, "래미안"],
  [/라미안/g, "래미안"],
  [/힐스테잇|힐스테이드|힐스태이트/g, "힐스테이트"],
  [/힐스(?!테이트)/g, "힐스테이트"],
  [/프루지오|푸루지오|푸르지요/g, "푸르지오"],
  [/롯데케슬|롯대캐슬/g, "롯데캐슬"],
  [/아이팍|아이파그/g, "아이파크"],
  [/쟈이|(?<![a-z])xi(?![a-z])/g, "자이"],
  [/더샾/g, "더샵"],
  [/센트래빌|샌트레빌/g, "센트레빌"],
  [/꿈에그린|꿈애그린/g, "꿈에그린"],
  [/에스케이(?!뷰)/g, "sk"],
];

/** 브랜드 오타만 정식 표기로(키 · 공백 없는 형) */
export function foldBrandTypos(key: string): string {
  let k = key;
  for (const [from, to] of BRAND_TYPO_FOLDS) k = k.replace(from, to);
  return k;
}

/** 제안 비교용 키 — 소문자 · 기호/공백 제거 · 브랜드 표기 접기(오타 포함) · '아파트'·'N단지' 꼬리 정리 */
export function suggestKey(s: string): string {
  return stripDanjiTail(stripAptTail(foldBrands(foldBrandTypos(complexNameKey(s)))));
}

/** 낱말 단위 오타 접기 — 띄어쓰기는 남긴다(RPC 가 낱말을 이름·지역 토큰으로 읽는다) */
function foldWords(q: string): string {
  return q
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const k = complexNameKey(w);
      const f = foldBrandTypos(k);
      return f !== k ? f : w;
    })
    .join(" ");
}

/**
 * 다시 묻기 질의 — 원문(공백 정리 · 소문자 비교)과 다른 것만, 중복 없이 최대 max 개.
 *   ① 브랜드 오타를 정식 표기로("레미안 크레시티" → "래미안 크레시티", "힐스 광교" → "힐스테이트 광교")
 *   ② 낱말이 둘 이상이면 끝 낱말을 뺀 앞부분("래미안 크레시티 2차" → "래미안 크레시티")
 *   ③ 첫 낱말(2자 이상)만("마포래미안푸르지오 3단지" → "마포래미안푸르지오")
 */
export function suggestQueryVariants(raw: string, max = 3): string[] {
  const q = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!q) return [];
  const base = q.toLowerCase();
  const folded = foldWords(q);
  const words = folded.split(" ").filter(Boolean);
  const cands = [
    folded,
    words.length >= 2 ? words.slice(0, -1).join(" ") : "",
    words.length >= 2 && complexNameKey(words[0]).length >= 2 ? words[0] : "",
  ];
  const out: string[] = [];
  for (const c of cands) {
    const v = c.trim();
    if (complexNameKey(v).length < 2 || v.toLowerCase() === base || out.includes(v)) continue;
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

/** 두 글자 조각(바이그램) 다이스 계수 — 한글 단지명은 짧아 트라이그램보다 덜 깐깐한 이쪽이 맞다 */
export function bigramDice(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b && a.length > 0 ? 1 : 0;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i + 2 <= s.length; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };
  const x = grams(a);
  const y = grams(b);
  let common = 0;
  for (const [g, n] of x) common += Math.min(n, y.get(g) ?? 0);
  return (2 * common) / (a.length - 1 + (b.length - 1));
}

/**
 * 원문 ↔ 후보 이름 닮음(0~1). 같음 1 · 이름이 원문으로 시작 0.9 · 이름에 원문 포함 0.8 · 원문이 이름으로 시작 0.75
 * (원문이 더 길다 — "래미안크레시티2차" ↔ 래미안크레시티) · 그 밖은 두 글자 조각 겹침 × 0.7.
 * 질의 낱말이 여럿이면(지역 + 이름) 낱말마다 재서 가장 높은 것과 전체 중 큰 쪽.
 */
export function fuzzyNameScore(query: string, name: string): number {
  const n = suggestKey(name);
  if (!n) return 0;
  const one = (q: string): number => {
    if (!q) return 0;
    if (q === n) return 1;
    if (n.startsWith(q)) return q.length >= 2 ? 0.9 : 0;
    if (n.includes(q)) return q.length >= 2 ? 0.8 : 0;
    if (q.startsWith(n) && n.length >= 3) return 0.75;
    return bigramDice(q, n) * 0.7;
  };
  const whole = one(suggestKey(query));
  const words = (query ?? "").split(/\s+/).map(suggestKey).filter((w) => w.length >= 2);
  /* 낱말 하나만 맞은 것은 전체가 맞은 것보다 낮게(지역 낱말 "사천" 만 맞는 아무 단지가 1위가 되지 않게) */
  const part = words.length >= 2 ? Math.max(...words.map(one)) * 0.85 : 0;
  return Math.max(whole, part);
}

/** 후보 묶음 → 점수 순 상위 max 곳. 같은 id 는 한 번(앞의 것) · 문턱 미만 버림 · 같은 점수면 들어온 순서(= 각 경로의 순위) */
export function rankFuzzySuggestions<T extends { id: string; name: string }>(
  query: string,
  candidates: readonly T[],
  max = FUZZY_SUGGEST_MAX,
  floor = FUZZY_SCORE_FLOOR,
): T[] {
  const seen = new Set<string>();
  const scored: Array<{ c: T; s: number; i: number }> = [];
  candidates.forEach((c, i) => {
    if (!c?.id || seen.has(c.id)) return;
    seen.add(c.id);
    const s = fuzzyNameScore(query, c.name);
    if (s >= floor) scored.push({ c, s, i });
  });
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  return scored.slice(0, max).map((x) => x.c);
}
