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
 *
 * [1254 · 검색 0건] 자판 오타 — "이마크빙"(리마크빌 · 첫소리 ㄹ→ㅇ · 받침 ㄹ→ㅇ) · "시그닟니"(시그니처 · 낱자 밀림)는 글자(음절) 단위로는
 * 한 조각도 안 겹쳐 트라이그램 · 두 글자 조각 어느 쪽으로도 못 찾았다. 그래서 같은 점수(fuzzyNameScore)에 **자판 낱자 단위** 닮음을 더한다:
 *   · jamoKeys — 음절을 두벌식 자판으로 친 낱자 줄로(겹받침 · 겹모음은 두 타로 · 첫소리/받침은 같은 자판 글자)
 *   · jamoTypoScore — 질의 낱자 줄이 후보 이름 **어딘가에** 몇 타 차이로 들어 있나(앞뒤는 공짜인 편집 거리) — 허용 타수 안일 때만 점수
 *   · typoNeedles — 후보를 모을 조각: 3음절 이상 낱말의 두 글자 조각("이마크빙" → 마크 · 크빙). 틀린 음절을 피한 조각이 하나는 남는다.
 * 새 표 · 새 색인은 없다 — 0건일 때만 도는 제안 경로(lib/complex/complex-store suggestComplexes)가 조각을 한 번 더 묻고, 순위는 이 점수로.
 */
import { complexNameKey, foldBrands, stripAptTail, stripDanjiTail, trigramSimilarity } from "./complex-match";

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
 * (원문이 더 길다 — "래미안크레시티2차" ↔ 래미안크레시티) · 그 밖은 두 글자 조각 겹침 × 0.7 과
 * [1254] 자판 낱자 오타 닮음(jamoTypoScore) × 0.85 중 큰 쪽.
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
    /* [1254] 자판 낱자 단위 오타("이마크빙" ↔ 리마크빌 · "시그닟니" ↔ 시그니처) — 포함(0.8)보다는 낮게 */
    return Math.max(bigramDice(q, n) * 0.7, jamoKeyScore(q, n) * JAMO_TYPO_WEIGHT);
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
  /* [1255] 같은 점수면 낱자 오타가 이름 첫머리에서 맞은 쪽 먼저("이마크빙" → 리마크빌구의 > 월영마크리움) → 들어온 순서 */
  const anchorOf = (c: T) => jamoTypoAnchored(query, c.name);
  scored.sort((a, b) => b.s - a.s || anchorOf(b.c) - anchorOf(a.c) || a.i - b.i);
  return scored.slice(0, max).map((x) => x.c);
}

/* ── [1254] 자판 낱자 단위 오타 ─────────────────────────────────────────── */

/** 낱자 오타 점수의 무게 — "포함"(0.8) 아래 · 두 글자 조각 겹침(×0.7) 위. 두 타 틀린 9타 질의 = 0.78 × 0.85 ≈ 0.66 */
export const JAMO_TYPO_WEIGHT = 0.85;

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
/* 두벌식 자판 글자(호환 낱자). 겹모음 · 겹받침은 친 순서대로 두 글자 */
const CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const JUNG = [
  "ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅗㅏ", "ㅗㅐ", "ㅗㅣ", "ㅛ", "ㅜ", "ㅜㅓ", "ㅜㅔ", "ㅜㅣ", "ㅠ", "ㅡ", "ㅡㅣ", "ㅣ",
];
const JONG = [
  "", "ㄱ", "ㄲ", "ㄱㅅ", "ㄴ", "ㄴㅈ", "ㄴㅎ", "ㄷ", "ㄹ", "ㄹㄱ", "ㄹㅁ", "ㄹㅂ", "ㄹㅅ", "ㄹㅌ", "ㄹㅍ", "ㄹㅎ", "ㅁ", "ㅂ", "ㅂㅅ", "ㅅ",
  "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ",
];

/**
 * 두벌식 자판으로 친 낱자 줄 — "리마크빌" → "ㄹㅣㅁㅏㅋㅡㅂㅣㄹ". 한글 음절이 아닌 글자(영숫자)는 그대로.
 * 첫소리와 받침을 같은 자판 글자로 둔다 — "닟니"(ㄴㅣㅊ ㄴㅣ)와 "니처"(ㄴㅣ ㅊㅓ)는 자판에서 한 타 밀린 것이다.
 */
export function jamoKeys(s: string): string {
  let out = "";
  for (const ch of s ?? "") {
    const c = ch.codePointAt(0) ?? 0;
    if (c < HANGUL_BASE || c > HANGUL_LAST) {
      out += ch;
      continue;
    }
    const i = c - HANGUL_BASE;
    out += CHO[Math.floor(i / 588)] + JUNG[Math.floor((i % 588) / 28)] + JONG[i % 28];
  }
  return out;
}

/**
 * 질의 a 를 글자 줄 b 의 **어딘가에** 맞출 때의 최소 편집 거리(b 의 앞뒤는 공짜 — 이름 가운데 든 단지명도 찾는다).
 * anchored = true 면 b 의 앞은 공짜가 아니다(이름 첫머리부터 맞춘 거리 — [1255] 같은 타수끼리 순위 가르기).
 */
function infixDistance(a: string, b: string, anchored = false): number {
  const m = a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => (anchored ? j : 0));
  for (let i = 1; i <= m; i++) {
    const cur = new Array<number>(b.length + 1);
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return Math.min(...prev);
}

/** 허용 타수 — 짧은 질의일수록 깐깐하게(9타 미만 1타 · 16타 미만 2타 · 그 이상 3타) */
function allowedJamoEdits(len: number): number {
  return len < 9 ? 1 : len < 16 ? 2 : 3;
}

/** 키(suggestKey) 둘의 낱자 오타 점수 — 질의 6~60타만 · 허용 타수 밖이면 0 · 안이면 1 − 틀린 타수/질의 타수 */
function jamoKeyScore(qKey: string, nKey: string): number {
  const a = jamoKeys(qKey);
  if (a.length < 6 || a.length > 60 || !nKey) return 0;
  const b = jamoKeys(nKey).slice(0, 120);
  const d = infixDistance(a, b);
  return d <= allowedJamoEdits(a.length) ? 1 - d / a.length : 0;
}

/**
 * [1255] 낱자 오타 맞춤이 이름 **첫머리**에서 시작하나(1/0) — 같은 타수 후보끼리의 순위 가르기.
 * "이마크빙" ↔ 리마크빌구의 = 1(첫머리) · 월영마크리움주상복합 = 0(가운데). 허용 타수 밖이면 0.
 */
function jamoKeyAnchored(qKey: string, nKey: string): number {
  const a = jamoKeys(qKey);
  if (a.length < 6 || a.length > 60 || !nKey) return 0;
  const b = jamoKeys(nKey).slice(0, 120);
  const d = infixDistance(a, b);
  if (d > allowedJamoEdits(a.length)) return 0;
  return infixDistance(a, b, true) === d ? 1 : 0;
}

export function jamoTypoAnchored(query: string, name: string): number {
  return jamoKeyAnchored(suggestKey(query), suggestKey(name));
}

/**
 * [1254] 원문이 후보 이름 어딘가에 자판 몇 타 차이로 들어 있나(0~1) — "이마크빙" ↔ 리마크빌구의 = 1 − 2/9 ≈ 0.78 ·
 * "시그닟니" ↔ 호반써밋시그니처 ≈ 0.78 · "시그닟니" ↔ 시그마 = 0(다섯 타 차이). 비교는 suggestKey(브랜드 접기 · 꼬리 정리) 위에서.
 */
export function jamoTypoScore(query: string, name: string): number {
  return jamoKeyScore(suggestKey(query), suggestKey(name));
}

/**
 * [1254] 낱자 오타 후보를 모을 조각 — 3음절 이상 한글 낱말의 두 글자 조각(첫 조각 제외: 부르는 쪽이 이미 앞 두 글자로 묻는다).
 * "이마크빙" → [마크, 크빙] · "시그닟니" → [그닟, 닟니]. 틀린 음절을 피한 조각이 대개 하나는 남는다. 최대 max 개.
 */
export function typoNeedles(raw: string, max = 6): string[] {
  const out: string[] = [];
  for (const w of (raw ?? "").split(/\s+/)) {
    const k = foldBrandTypos(complexNameKey(w));
    if (!/^[가-힣]{3,}$/.test(k)) continue;
    for (let i = 1; i + 2 <= k.length; i++) {
      const g = k.slice(i, i + 2);
      if (!out.includes(g)) out.push(g);
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** [1254] 질의 두 글자 조각 중 이름에 든 비율(0~1) — 지역이 이미 맞은 후보끼리 견줄 때("롯데캐슬시그니처" ↔ 철산역롯데캐슬… = 3/7) */
export function bigramCoverage(query: string, name: string): number {
  const q = suggestKey(query);
  const n = suggestKey(name);
  if (q.length < 2 || !n) return 0;
  let hit = 0;
  for (let i = 0; i + 2 <= q.length; i++) if (n.includes(q.slice(i, i + 2))) hit++;
  return hit / (q.length - 1);
}

/**
 * [1254] 토큰 완화 제안(lib/complex/complex-store suggestComplexes)의 순위 — 자판 낱자 오타 점수(허용 타수 밖이면 0) →
 * [1255] 이름 첫머리에서 맞았나 → 조각(needles)이 이름 · 지역 · 주소에 든 수 → 트라이그램 유사도 → 최근 6개월 거래. 낱자 오타가 없으면 예전 순서 그대로다.
 */
export function rankTokenSuggestions<
  T extends { region_name: string; complex_name: string; address: string | null; recent_trade_count: number | null },
>(raw: string, needles: Iterable<string>, rows: readonly T[], limit: number): T[] {
  const ns = [...needles];
  return rows
    .map((r) => {
      const hay = `${complexNameKey(r.complex_name)} ${r.region_name} ${r.address ?? ""}`.toLowerCase();
      return {
        r,
        typo: jamoTypoScore(raw, r.complex_name),
        anchor: jamoTypoAnchored(raw, r.complex_name),
        hits: ns.filter((t) => hay.includes(t)).length,
        sim: trigramSimilarity(r.complex_name, raw),
        recent: r.recent_trade_count ?? 0,
      };
    })
    .sort((a, b) => b.typo - a.typo || b.anchor - a.anchor || b.hits - a.hits || b.sim - a.sim || b.recent - a.recent)
    .slice(0, limit)
    .map((x) => x.r);
}
