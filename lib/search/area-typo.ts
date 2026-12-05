/**
 * [1248 · 검색 0건] 지역 이름 오타·덜 친 말 바로잡기 (순수 함수 · 서버·테스트 공용).
 *
 * 운영 무결과(45일): "부편구"(부평구) 2회 · "부펴"(부평 — 받침 치기 전) 1회. 지역 해석(search_areas)은 이름 그대로 ·
 * 줄인 이름 · 앞글자 일치만 보므로 한 글자 틀리거나 마지막 글자 받침을 아직 안 친 말은 아무것도 못 찾았다.
 * 여기서는 시·군·구 이름(전국 시군구 코드표 lib/national-data/region-codes)과 견줘 **하나로만** 맞을 때 바로잡는다.
 * 후보가 둘 이상이면 손대지 않는다 — 엉뚱한 지역으로 보내는 것은 0건보다 나쁘다.
 *
 *   ① 덜 친 말: 마지막 글자에 받침이 없고, 그 글자의 첫소리·가운뎃소리가 같은 이름이 하나 → "부펴" → "부평구"
 *   ② 한 글자 오타: '구·시·군'으로 끝나는 같은 길이 이름 중 한 글자만 다른 것이 하나 → "부편구" → "부평구"
 *      (여럿이면 받침만 다른 쪽 → 첫소리가 같은 쪽 순으로 하나로 좁혀 본다 — 자판에서 흔한 오타)
 */
import { getAllSido, getSigunguBySido } from "@/lib/national-data/region-codes";

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;

type Syllable = { cho: number; jung: number; jong: number };

function syllable(ch: string | undefined): Syllable | null {
  if (!ch) return null;
  const c = ch.charCodeAt(0);
  if (c < HANGUL_BASE || c > HANGUL_LAST) return null;
  const i = c - HANGUL_BASE;
  return { cho: Math.floor(i / 588), jung: Math.floor((i % 588) / 28), jong: i % 28 };
}

/** 첫소리·가운뎃소리가 같다(받침만 다르거나 같다) */
function sameOnset(a: string | undefined, b: string | undefined): boolean {
  const x = syllable(a);
  const y = syllable(b);
  return !!x && !!y && x.cho === y.cho && x.jung === y.jung;
}

let cached: string[] | null = null;

/** 견줄 이름 — 시·군·구(일반구는 끝 낱말 "장안구", 상위 시 "수원시"도) · 중복 없음 */
export function areaNameList(): string[] {
  if (cached) return cached;
  const set = new Set<string>();
  for (const sido of getAllSido()) {
    for (const i of getSigunguBySido(sido)) {
      for (const w of i.sigungu.split(" ")) if (/^[가-힣]{2,}[시군구]$/.test(w)) set.add(w);
    }
  }
  cached = [...set];
  return cached;
}

/**
 * 낱말 하나를 바로잡는다 — 바로잡을 게 없거나 후보가 하나로 좁혀지지 않으면 null.
 * 호출부는 지역 해석이 **아무것도** 못 찾았을 때만 부른다(lib/search/intent-server planSearch).
 */
export function correctAreaToken(tok: string, names: readonly string[] = areaNameList()): string | null {
  const t = (tok ?? "").trim();
  if (!/^[가-힣]{2,5}$/.test(t) || names.includes(t)) return null;

  /* ① 덜 친 말 — 마지막 글자 받침 없음 */
  const last = syllable(t.at(-1));
  if (last && last.jong === 0) {
    const head = t.slice(0, -1);
    const hit = names.filter((n) => n.length > t.length - 1 && n.startsWith(head) && sameOnset(n[t.length - 1], t.at(-1)));
    if (hit.length === 1) return hit[0];
  }

  /* ② 한 글자 오타 — '구·시·군' 꼬리는 맞게 친 경우만 */
  const tail = t.at(-1);
  if (t.length >= 3 && (tail === "구" || tail === "시" || tail === "군")) {
    const diffAt = (n: string): number => {
      let at = -1;
      for (let i = 0; i < t.length; i += 1) {
        if (n[i] === t[i]) continue;
        if (at >= 0) return -2;
        at = i;
      }
      return at;
    };
    const hit = names.filter((n) => n.length === t.length && n.at(-1) === tail && diffAt(n) >= 0);
    if (hit.length === 1) return hit[0];
    /* 여럿이면 가까운 오타부터 — 받침만 다름(편↔평) → 첫소리가 같음(쵸↔초) 순으로, 하나로 좁혀질 때만 */
    const near = hit.filter((n) => {
      const i = diffAt(n);
      return sameOnset(n[i], t[i]);
    });
    if (near.length === 1) return near[0];
    if (near.length === 0) {
      const sameCho = hit.filter((n) => {
        const i = diffAt(n);
        return syllable(n[i])?.cho === syllable(t[i])?.cho;
      });
      if (sameCho.length === 1) return sameCho[0];
    }
  }
  return null;
}
