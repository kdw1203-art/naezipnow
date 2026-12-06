/* [1252 · 3] 청약 공고 이름 → 한 줄 목록용(바탕 이름 + 구별 표시).
   운영 실측(390px · /apply/calendar 12월 7일): "세종스마트시티 엘 수자인(행정중심복합도시 5-1생활권 L8블록, 꽃나루마을 26단지)" 같은
   공식 이름이 한 줄에서 "세종스마트시티 엘 수자인(…"로 잘려, 같은 날 네 줄이 똑같아 보였다 — 서로 다른 것(L6 · L7 · L8 · L11블록)은 괄호 안에 있었다.
   바탕 이름(괄호 밖)은 말줄임해도 되고, 구별 표시(블록 · 공급 유형 · 회차)는 늘 보이게 따로 떼어 준다. 원래 이름은 호출부가 title 로 남긴다. */

export type HouseNameParts = {
  /** 괄호를 걷은 이름(끝의 "입주자모집공고" 같은 꼬리도 걷는다) */
  base: string;
  /** 같은 이름끼리 가르는 짧은 표시 — 블록(L8블록 · AC4BL · A-6BL · D1-2블록) 또는 짧은 괄호 말(민영 · 공공분양 · 2회차) */
  tag: string | null;
};

/** 블록 표시 — 영문 0~3자 + 숫자(하이픈 허용) + 블록/BL */
const BLOCK_RE = /[A-Za-z]{0,3}-?\d+(?:-\d+)?\s*(?:블록|BL\b)/;
/** 바탕 이름 속 단위(블록 · N단지) — 낱말 하나로 선 것만(앞뒤가 빈칸 · 끝) */
const UNIT_IN_BASE_RE = /(^|\s)([A-Za-z]{0,3}-?\d+(?:-\d+)?(?:블록|BL)|\d+단지)(?=\s|$)/;
const PAREN_RE = /\(([^()]*)\)/g;
/** 목록 공고 이름에 붙는 꼬리 — 캘린더 자체가 공고 목록이라 뺀다 */
const TAIL_RE = /\s*(?:추가\s*)?입주자\s*모집\s*공고$/;
/** 구별 표시로 쓸 괄호 말의 최대 길이(넘으면 title 로만) */
const TAG_MAX = 8;
/** 단위 + 괄호 말을 함께 달 때의 최대 길이(넘으면 단위만) — 폰 이름 칸(약 240px)의 절반 안 */
const TAG_BOTH_MAX = 9;

export function splitHouseName(raw: string | null | undefined): HouseNameParts {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!name) return { base: String(raw ?? ""), tag: null };
  const groups: string[] = [];
  const stripped = name
    .replace(PAREN_RE, (_m, inner: string) => {
      groups.push(inner.replace(/\s+/g, " ").trim());
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  const base = stripped.replace(TAIL_RE, "").trim() || stripped;
  if (!base) return { base: name, tag: null };
  const flatBase = base.replace(/\s+/g, "");

  /* 1) 괄호 속 블록 표시 — 바탕 이름에 이미 같은 표시가 있으면 다시 달지 않는다 */
  for (const g of groups) {
    const m = g.match(BLOCK_RE);
    if (!m) continue;
    const tok = m[0].replace(/\s+/g, "");
    if (!flatBase.includes(tok)) return { base, tag: tok };
  }

  /* 2) 바탕 이름 속 단위("의정부법조타운지구 S1블록 공공분양주택" · "시티프라디움 4단지") — 말줄임 뒤로 숨지 않게 표시로 옮긴다 */
  let rest = base;
  let unit: string | null = null;
  const um = base.match(UNIT_IN_BASE_RE);
  if (um && um.index != null) {
    const cut = `${base.slice(0, um.index)} ${base.slice(um.index + um[0].length)}`.replace(/\s+/g, " ").trim();
    if (cut) {
      rest = cut;
      unit = um[2];
    }
  }

  /* 3) 짧은 괄호 말(민영 · 공공분양 · 본청약 · 후속사업 · 2회차) — 여럿이면 마지막(회차처럼 가르는 말이 뒤에 온다) */
  const short = groups.filter((g) => g.length > 0 && g.length <= TAG_MAX && !flatBase.includes(g.replace(/\s+/g, "")));
  const note = short.length > 0 ? short[short.length - 1] : null;
  if (unit && note) {
    const both = `${unit} · ${note}`;
    return { base: rest, tag: both.length <= TAG_BOTH_MAX ? both : unit };
  }
  if (unit) return { base: rest, tag: unit };
  return { base, tag: note };
}
