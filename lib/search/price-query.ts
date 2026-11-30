/**
 * [1229 · C8] 검색어의 가격 말 → 가격 구간(순수 함수 · 서버 검색 해석 lib/search/query-intent 가 쓴다 · 테스트 tests/unit/p1229-search).
 *
 * 왜: 실제 검색어 "서초구 서초동 45평 50억" · "50억 짜리" · "15억5000" · "약 20억" 처럼 가격 말 뒤·앞에 붙는 낱말
 * ("짜리" · "안팎" · "정도" · "약" · "5000")이 이름 낱말로 남아 이름 조건이 되면서 0건이 났다. 가격 해석을 한 곳에 모으고
 * 그런 꾸밈말까지 같이 뗀다.
 *
 * 규칙(만원 · 원 둘 다 돌려준다 — 검색 RPC 는 만원):
 *   - 그냥 "50억" · "50억 안팎/정도/내외/전후/쯤/선/짜리" · "약 50억" → 그 값 ±10%(45억~55억), 이름 "50억 안팎"
 *   - "50억 이하/까지/이내/아래" · "최대 50억" · "~50억" → 50억 이하 · "10억 미만" → 10억 미만(끝 값 빼고)
 *   - "20억 이상/부터/위로" · "최소 20억" · "20억~" → 20억 이상 · "20억 초과/넘는" → 20억 초과(끝 값 빼고)
 *   - "30억~40억" · "30~40억" · "30억에서 40억(사이)" → 30억~40억
 *   - "9억대" → 9억~10억 미만 · "10억대 · 20억대"(10억 단위) → 10억 폭 · "9억대 초반/중반/후반" → 그 폭의 앞 3할/가운데/뒤 3할
 *   - 억 아래 자리: "15억5천" · "15억 5천만원" · "15억5000" · "15억 5000만" → 15.5억 (붙여 쓴 한 자리 "15억5" = 5천)
 */

export type PriceKind = "around" | "max" | "min" | "range" | "decade";

export interface PriceQuery {
  kind: PriceKind;
  /** 만원 — null 이면 그쪽으로 열림 */
  minManwon: number | null;
  maxManwon: number | null;
  /** 원 */
  minKrw: number | null;
  maxKrw: number | null;
  /** 한 줄 이름 — "50억 안팎" · "30억~40억" · "9억대" · "10억 미만" */
  label: string;
  /** 검색어에서 이 조건을 만든 원문(✕ 가 검색어에서 이 글자를 뺀다) */
  token: string;
}

/** 억 아래 자리(만원). 붙여 쓴 숫자 뒤에 평·㎡·세대 같은 단위가 오면 억 아래 자리가 아니다("50억45평") */
const SUB_SRC =
  "\\s*\\d\\s*천(?!\\s*세대)(?:\\s*만)?|\\s*\\d{1,4}\\s*만|\\d{1,4}(?![\\d.]|\\s*(?:평|㎡|m²|m2|제곱|세대|년|층|동|호|개))";
/** 억 금액 하나(잡기용 — 값은 parseKoreanAmount 가 다시 읽는다) */
const AMT_SRC = `\\d+(?:\\.\\d+)?\\s*억(?:${SUB_SRC})?(?:\\s*원)?`;
/** 낱말 끝 — 뒤에 다른 글자가 붙어 있으면 꾸밈말로 읽지 않는다("50억 선릉" 의 "선") */
const END = "(?=[\\s~,.)]|$)";
/** 꾸밈말 뒤 조사("이하로" · "이상의") */
const PARTICLE = "(?:으로|로|의|인)?";

const MAX_INCL = ["이하", "아래", "까지", "안쪽", "이내", "밑", "언더"];
const MAX_EXCL = ["미만"];
const MIN_INCL = ["이상", "부터", "위로", "위", "~"];
const MIN_EXCL = ["초과", "넘는", "넘게", "넘은", "넘"];
const AROUND = ["안팎", "정도", "내외", "전후", "쯤", "언저리", "근처", "짜리", "선"];
const QUAL_SRC = [...MAX_INCL, ...MAX_EXCL, ...MIN_EXCL, ...MIN_INCL, ...AROUND]
  .sort((a, b) => b.length - a.length)
  .map((w) => w.replace(/~/g, "\\~"))
  .join("|");

/** 범위 — "30억~40억" · "30~40억" · "30억에서 40억 사이" */
const RANGE_RE = new RegExp(
  `(${AMT_SRC}|\\d+(?:\\.\\d+)?)\\s*(?:~|∼|〜|-|–|에서|부터)\\s*(${AMT_SRC})(?:\\s*(?:까지|사이|대))?${PARTICLE}${END}`,
  "g",
);

/** 한 값 — 앞말(약 · 최대 · 최소 · ~) + 금액 + 꾸밈말(이하 · 미만 · 대 초반 · 안팎 …) */
const ONE_RE = new RegExp(
  `(?:(?<![가-힣A-Za-z0-9])(약|대략|최대|최고|최소|최저|~)\\s*)?(${AMT_SRC})(?:\\s*(?:(대)(?:\\s*(초반|중반|후반))?|(${QUAL_SRC}))${PARTICLE}${END})?`,
  "g",
);

const AMT_ONE = /^(\d+(?:\.\d+)?)\s*억(?:\s*(\d)\s*천(?:\s*만)?|\s*(\d{1,4})\s*만|(\d{1,4}))?/;

/** "15억5천" · "15억 5000만원" · "9.5억" → 만원. 억이 없으면 null */
export function parseKoreanAmount(text: string): number | null {
  const m = AMT_ONE.exec((text ?? "").trim());
  if (!m) return null;
  let v = Number(m[1]) * 10000;
  if (m[2]) v += Number(m[2]) * 1000;
  else if (m[3]) v += Number(m[3]);
  /* 붙여 쓴 한 자리는 천("15억5" = 15억 5천) · 그 밖은 만("15억5000") */
  else if (m[4]) v += m[4].length === 1 ? Number(m[4]) * 1000 : Number(m[4]);
  v = Math.round(v);
  return v > 0 && v <= 50_000_000 ? v : null;
}

/** 만원 → "50억" · "15.5억" · "9천만" */
export function fmtEok(manwon: number): string {
  if (manwon < 10000) return `${Math.round(manwon / 1000)}천만`;
  const eok = manwon / 10000;
  return Number.isInteger(eok) ? `${eok}억` : `${eok.toFixed(1).replace(/\.0$/, "")}억`;
}

function make(kind: PriceKind, min: number | null, max: number | null, label: string, token: string): PriceQuery {
  return {
    kind,
    minManwon: min,
    maxManwon: max,
    minKrw: min == null ? null : min * 10000,
    maxKrw: max == null ? null : max * 10000,
    label,
    token,
  };
}

function readRange(m: RegExpExecArray): PriceQuery | null {
  const hi0 = parseKoreanAmount(m[2]);
  if (hi0 == null) return null;
  /* 앞이 숫자만이면 뒤의 억 단위를 따른다("30~40억" = 30억~40억) */
  const lo0 = /억/.test(m[1]) ? parseKoreanAmount(m[1]) : Math.round(Number(m[1]) * 10000);
  if (lo0 == null || !(lo0 > 0)) return null;
  const lo = Math.min(lo0, hi0);
  const hi = Math.max(lo0, hi0);
  return make("range", lo, hi, `${fmtEok(lo)}~${fmtEok(hi)}`, m[0]);
}

function readOne(m: RegExpExecArray): PriceQuery | null {
  const v = parseKoreanAmount(m[2]);
  if (v == null) return null;
  const pre = m[1] ?? "";
  const decade = m[3];
  const part = m[4];
  const q = m[5] ?? "";
  const tok = m[0];
  if (decade) {
    /* 10억 단위 딱 떨어지는 10억 이상("10억대 · 20억대")은 10억 폭, 그 밖은 1억 폭 */
    const eok = v / 10000;
    const span = eok >= 10 && Number.isInteger(eok) && eok % 10 === 0 ? 100000 : 10000;
    if (part) {
      const [a, b] = part === "초반" ? [0, 0.3] : part === "중반" ? [0.3, 0.7] : [0.7, 1];
      return make("decade", Math.round(v + span * a), Math.round(v + span * b) - 1, `${fmtEok(v)}대 ${part}`, tok);
    }
    return make("decade", v, v + span - 1, `${fmtEok(v)}대`, tok);
  }
  if (MAX_EXCL.includes(q)) return make("max", null, v - 1, `${fmtEok(v)} 미만`, tok);
  if (MAX_INCL.includes(q)) return make("max", null, v, `${fmtEok(v)} 이하`, tok);
  if (MIN_EXCL.includes(q)) return make("min", v + 1, null, `${fmtEok(v)} 초과`, tok);
  if (MIN_INCL.includes(q)) return make("min", v, null, `${fmtEok(v)} 이상`, tok);
  if (!q && (pre === "최대" || pre === "최고" || pre === "~")) return make("max", null, v, `${fmtEok(v)} 이하`, tok);
  if (!q && (pre === "최소" || pre === "최저")) return make("min", v, null, `${fmtEok(v)} 이상`, tok);
  /* 그냥 "50억" · 안팎 · 정도 · 약 — 그 값 ±10% */
  return make("around", Math.round(v * 0.9), Math.round(v * 1.1), `${fmtEok(v)} 안팎`, tok);
}

/** 검색어 해석 규칙(query-intent 의 RULES 앞에 그대로 붙는다) — 범위가 먼저 */
export const PRICE_RULES: ReadonlyArray<{ re: RegExp; read: (m: RegExpExecArray) => PriceQuery | null }> = [
  { re: RANGE_RE, read: readRange },
  { re: ONE_RE, read: readOne },
];

/** 검색어에서 처음 읽히는 가격 조건 하나(없으면 null) */
export function parsePriceQuery(text: string): PriceQuery | null {
  const s = ` ${(text ?? "").replace(/\s+/g, " ").trim()} `;
  for (const rule of PRICE_RULES) {
    const re = new RegExp(rule.re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const got = rule.read(m);
      if (got) return got;
    }
  }
  return null;
}
