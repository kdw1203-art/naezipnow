/**
 * [1232 · F1] 단지 링크 후보 고르기 — 순수 함수(서버 · 검사 공용). 조회는 lib/newui/complex-link 가 한다.
 * 이름 비교 · 지역 토큰 규칙은 예전 complex-link 안의 것을 그대로 옮겼다([1008 · S]).
 */
import type { ComplexRow } from "@/lib/complex/complex-store";
import { complexNameKey } from "@/lib/search/complex-match";

/* [1008 · S] 이름 비교 키 — 공백만 빼던 것을 검색과 같은 정규화 키(소문자·한글/영숫자만)로.
   노트에 적힌 "한가람삼성" 이 실거래 표기 "한가람(삼성)" 과 괄호 하나 차이로 링크를 잃었다. */
function normalize(s: string): string {
  return complexNameKey(s);
}

/** "관양동·평촌", "안양시 동안구" 등 지역 문자열 → 매칭용 토큰 (2자 이상) */
function regionTokens(region: string | null | undefined): string[] {
  return (region ?? "")
    .split(/[\s·,\/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function rowHaystack(r: ComplexRow): string {
  return `${r.city} ${r.district} ${r.address ?? ""} ${r.road_address ?? ""}`;
}

/* [1232 · F1] 지역이 어긋난 "유일 후보"로 남의 단지를 잇던 버그.
   운영 실측: "서울 노원구 · 건영(3차)" 노트의 단지 보기 · 대표 실거래가가 안양 동안구 "꿈마을건영3차"(이름 일부만 겹침)로 갔다 —
   검색 상위 10건에 노원 건영3차가 없고, 이름이 겹치는 후보가 하나뿐이라 지역 불일치인데도 그 단지를 돌려줬다.
   이제 ① 지역이 안 맞으면 시군구 이름으로 한 번 더 찾고 ② 그래도 없으면 숨긴다. 지역 문자열이 행정 이름(시 · 군 · 구 · 광역)을
   담고 있는데 어긋났다면 그건 다른 단지다. 별칭 지역("평촌" 등)만 이름이 똑같은 유일 후보를 받는다. */
const METRO_NAMES = new Set([
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원",
  "충북", "충남", "전북", "전남", "경북", "경남", "제주",
]);

function isAdminToken(t: string): boolean {
  return METRO_NAMES.has(t) || /(특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/.test(t);
}

/** 지역 문자열의 가장 작은 시군구 이름(다시 찾기용) — "서울 노원구 중계동" → "노원구" */
export function districtTokenOf(region: string | null | undefined): string | null {
  const ts = regionTokens(region).filter((t) => /(시|군|구)$/.test(t) && !METRO_NAMES.has(t));
  return ts.length > 0 ? ts[ts.length - 1] : null;
}

/** 후보 중 이 (단지명, 지역)의 단지 — 순수 함수(검사용으로 내보낸다). regionMiss: 이름은 겹치는데 지역이 어긋났다 */
export function pickComplexRow(
  rows: readonly ComplexRow[],
  query: string,
  region: string | null | undefined,
): { row: ComplexRow | null; regionMiss: boolean } {
  // 이름이 실제로 겹치는 후보만 (검색 RPC의 느슨한 결과에서 오매칭 방지)
  const nq = normalize(query);
  const nameMatches = rows.filter((r) => {
    const rn = normalize(r.name);
    /* 기호뿐인 이름은 정규화 키가 빈 문자열 — "".includes 는 늘 참이라 빼고 본다 */
    return !!rn && (rn.includes(nq) || nq.includes(rn));
  });
  if (nameMatches.length === 0) return { row: null, regionMiss: false };

  const tokens = regionTokens(region);
  if (tokens.length === 0) return { row: nameMatches[0], regionMiss: false };
  // 지역 정보가 있으면 지역까지 일치하는 단지만 신뢰
  const regionHit = nameMatches.find((r) => {
    const hay = rowHaystack(r);
    return tokens.some((t) => hay.includes(t));
  });
  if (regionHit) return { row: regionHit, regionMiss: false };
  /* 별칭 지역(행정 이름 없음)일 때만 — 이름이 똑같은 유일 후보 */
  const only = nameMatches.length === 1 ? nameMatches[0] : null;
  if (only && normalize(only.name) === nq && !tokens.some(isAdminToken)) {
    return { row: only, regionMiss: false };
  }
  return { row: null, regionMiss: true };
}

