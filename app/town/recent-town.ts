/* [1222 · 21] 동네 허브 "최근 본 동네" 고르기 — 순수 함수(테스트 공용 · 브라우저 저장소를 직접 읽지 않는다).
   재료는 이미 기기에 있는 두 기록뿐이다(서버 조회 없음 · ISR 화면 그대로):
     ① 최근 본 지역(lib/client/recent-viewed · nz_recent_regions — 지역 시세 화면 /region/[id] 이 남긴다 · id 가 곧 동네 홈 id)
     ② 최근 본 단지(lib/recent-complexes/storage · nz_recent_complexes — region 칸이 "서울 강남구"처럼 구 이름을 담았을 때만)
   둘 중 가장 최근 것 하나 → /town/{id}. 카탈로그에 없거나 폐지된 지역은 건너뛴다(틀린 링크보다 없음이 낫다). */

export interface TownRef {
  id: string;
  name: string;
  /** 폐지 표시(카탈로그는 폐지 사유 글자를 담는다) — 값이 있으면 폐지 */
  retired?: string | boolean;
}

export interface RecentTown {
  id: string;
  name: string;
  href: string;
}

/** 여러 광역시에 같은 이름이 있는 구 — 앞 낱말이 서울일 때만 낱말 하나로 찾는다("인천 중구" 가 서울 중구로 가지 않게) */
const SHARED_GU = new Set(["중구", "동구", "서구", "남구", "북구"]);

/** 단지 기록의 region 글자 → 구 · 군 · 시 낱말 후보(긴 것 먼저: "서울 강남구" 전체 → "강남구") */
export function regionWordsOf(region: string | null | undefined): string[] {
  const r = String(region ?? "").trim();
  if (!r) return [];
  const parts = r.split(/\s+/);
  const seoul = parts[0] === "서울";
  const words = parts.filter((w) => /[구군시]$/.test(w) && (seoul || !SHARED_GU.has(w) || parts.length === 1));
  return [...new Set([r, ...words.reverse()])];
}

export function pickRecentTown(
  regions: ReadonlyArray<{ id: string; at: number }>,
  complexes: ReadonlyArray<{ region?: string | null; at: number }>,
  byId: (id: string) => TownRef | undefined,
  byName: (name: string) => TownRef | undefined,
): RecentTown | null {
  const cands: Array<{ ref: TownRef; at: number }> = [];
  for (const r of regions) {
    const ref = byId(r.id);
    if (ref && !ref.retired) cands.push({ ref, at: r.at });
  }
  for (const c of complexes) {
    for (const w of regionWordsOf(c.region)) {
      const ref = byName(w);
      if (ref && !ref.retired) {
        cands.push({ ref, at: c.at });
        break;
      }
    }
  }
  if (cands.length === 0) return null;
  const best = cands.reduce((a, b) => (b.at > a.at ? b : a));
  return { id: best.ref.id, name: best.ref.name, href: `/town/${encodeURIComponent(best.ref.id)}` };
}
