/**
 * 단지 허브 링크 해석 — 아파트명(+지역)으로 단지 id를 찾는 서버 헬퍼.
 * (id 는 실거래 market_transactions 의 region_name+complex_name 을 인코딩한 값이다.)
 *
 * 사실성 원칙: 이름이 실제로 일치하는 단지를 찾았을 때만 /complex/[id]를 반환하고,
 * 애매하거나(지역 불일치) 못 찾으면 null → 호출부는 링크를 숨긴다 (mock-1로 보내지 않음).
 */
import { cache } from "react";
import { unstable_cache } from "next/cache";
import {
  encodeKaptComplexId,
  searchComplexes,
  type ComplexRow,
} from "@/lib/complex/complex-store";
import { complexNameKey } from "@/lib/search/complex-match";
import { complexHrefFromId, pureIdFromParam } from "@/lib/seo/complex-slug";

function hrefForRow(r: ComplexRow): string {
  /* kapt 가 있으면 동명 충돌을 피한 안정 id 를 쓴다. 없으면 기존 name id. */
  if (r.kapt_code?.trim()) {
    return `/complex/${encodeKaptComplexId(r.kapt_code)}`;
  }
  return `/complex/${r.id}`;
}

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

/**
 * 아파트명(+지역)으로 실 단지 id를 찾아 `/complex/[id]` href를 반환.
 * React cache로 같은 렌더 요청 내 중복 조회를 방지한다.
 * env 미설정·검색 실패·미발견·지역 불일치 시 null.
 */
/**
 * 여러 (단지명, 지역) 쌍을 한꺼번에 해석 — 동시 상한 + 전체 마감 포함.
 *
 * 목록 페이지(/qna·/notes)가 항목마다 resolveComplexHref 를 Promise.all 로
 * 동시에 쏘면 렌더 한 번에 DB 왕복이 목록 크기만큼 난다(최대 50~100회) —
 * 연결 10개짜리 Auth 서버 프로젝트에서 525/57014 를 만든 패턴이다.
 * 여기서는 중복을 먼저 접고, 동시 4개 제한 + 전체 마감(기본 3초)으로 돈다.
 * 마감을 넘긴 나머지 키는 맵에 없다 → 호출부는 링크만 생략한다. 링크는 부가
 * 정보라 "조회 실패" 위장이 아니라 조회 자체를 하지 않은 것이다.
 */
export async function resolveComplexHrefs(
  targets: Iterable<{ name: string | null | undefined; region?: string | null }>,
  opts?: { concurrency?: number; deadlineMs?: number },
): Promise<Map<string, string | null>> {
  const concurrency = opts?.concurrency ?? 4;
  const deadlineMs = opts?.deadlineMs ?? 3_000;
  const keys: string[] = [];
  const byKey = new Map<string, { name: string; region: string | null }>();
  for (const t of targets) {
    const name = (t.name ?? "").trim();
    if (!name) continue;
    const key = complexHrefKey(name, t.region);
    if (!byKey.has(key)) {
      byKey.set(key, { name, region: t.region ?? null });
      keys.push(key);
    }
  }
  const resolved = new Map<string, string | null>();
  const startedAt = Date.now();
  let cursor = 0;
  const worker = async () => {
    while (cursor < keys.length) {
      if (Date.now() - startedAt > deadlineMs) return;
      const key = keys[cursor];
      cursor += 1;
      if (key === undefined) return;
      const target = byKey.get(key)!;
      try {
        resolved.set(key, await resolveComplexHref(target.name, target.region));
      } catch {
        resolved.set(key, null);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, keys.length) }, worker),
  );
  return resolved;
}

/** resolveComplexHrefs 결과 맵을 조회할 때 쓰는 키. */
export function complexHrefKey(
  name: string | null | undefined,
  region?: string | null,
): string {
  return `${(name ?? "").trim()}|${region ?? ""}`;
}

/* 실제 해석 — 조회 실패는 **던진다**(아래 데이터 캐시가 실패를 6시간 동안
   "링크 없음"으로 굳히지 않게). "못 찾음"(null)만 값으로 돌려준다. */
async function resolveComplexHrefUncached(
  query: string,
  region: string,
): Promise<string | null> {
  const rows = await searchComplexes(query, undefined, 10);
  if (rows.length === 0) return null;

  // 이름이 실제로 겹치는 후보만 (검색 RPC의 느슨한 결과에서 오매칭 방지)
  const nq = normalize(query);
  const nameMatches = rows.filter((r) => {
    const rn = normalize(r.name);
    /* 기호뿐인 이름은 정규화 키가 빈 문자열 — "".includes 는 늘 참이라 빼고 본다 */
    return !!rn && (rn.includes(nq) || nq.includes(rn));
  });
  if (nameMatches.length === 0) return null;

  const tokens = regionTokens(region);
  if (tokens.length > 0) {
    // 지역 정보가 있으면 지역까지 일치하는 단지만 신뢰
    const regionHit = nameMatches.find((r) => {
      const hay = rowHaystack(r);
      return tokens.some((t) => hay.includes(t));
    });
    if (regionHit) return hrefForRow(regionHit);
    // 동명 타지역 단지로의 오연결 방지 — 유일 후보가 아니면 숨김
    return nameMatches.length === 1 ? hrefForRow(nameMatches[0]) : null;
  }

  return hrefForRow(nameMatches[0]);
}

/* [948 · 최적화 2차] (단지명, 지역) → href 를 데이터 캐시에 6시간 보관.
   실측(2026-09-02, pg_stat_statements 11.5시간 델타): 이 해석이 부르는
   `complex_name ILIKE` 조회가 4,427회 · 평균 42ms = 187초로 DB 시간 1위였다.
   /notes·/qna·/notes/[id]·/map 은 동적 렌더라 요청마다 목록 전체(최대 50건)를
   다시 풀었고, 결과는 실거래 단지명에서만 나와 하루 안에 바뀌지 않는다.
   키는 (이름, 지역) 문자열 — 요청·사용자와 무관하게 같은 값이다.
   market 태그: 실거래 적재(molit) 뒤 invalidateAfterIngest 가 비운다. → [1089] 뗐다(아래).

   [1007] 데이터 캐시로 **남긴다**(단지 축·노트 id 캐시는 이번에 React cache 로 바꿨다).
   판단 근거: 이 키는 단지 id 가 아니라 (단지명, 지역) 이라 여러 화면·여러 요청이 같은 키를
   때린다 — /notes 는 공개 노트 34편의 단지명(≈34키)을 하루 398회 동적 렌더마다 풀고, /map
   (911회)·/notes/[id]·/my/follows 도 같은 키를 쓴다. 즉 미스(쓰기)는 키당 6시간에 1번, 히트는
   하루 수백 번이다 — "쓰기만 하고 안 읽히는" 항목이 아니다. 뉴스 상세(/town/news/[id], 985회)의
   태그 키(기사당 ≤8)는 재사용이 덜하지만 공통 태그("재건축"·구 이름)는 기사 사이에 겹치고,
   뉴스 상세가 6시간 ISR 로 바뀌어 재렌더 자체가 줄었다. 이걸 요청 캐시로 바꾸면 ILIKE 42ms
   질의가 렌더마다 최대 9번 돌아(하루 ≈ +4,000 질의) DB 쪽 손해가 ISR Write 절감(항목 1개 =
   수십 바이트, 하루 ≈4,000건 ≈ $0.02)보다 크다. */
/* [1008 · S] 키 v2 — 검색 규칙이 바뀌어(괄호·띄어쓰기·동네+단지명) 예전에 "못 찾음"으로 6시간 굳은
   값("한가람삼성" 등)을 배포 즉시 다시 풀게 한다. 키 수가 작아(공개 노트 단지명 ≈34) 재계산 부담은 작다. */
/* [1010] 6시간 → 7일. 태그("market")는 그대로다 — 실거래 적재(molit) 직후
   invalidateAfterIngest("market" 태그)가 비우므로 신선도는 시간이 아니라 적재가 맡는다.
   왜 올리나: unstable_cache 의 revalidate 는 이 캐시를 읽는 **라우트의 revalidate 를
   끌어내린다**(Next 는 둘 중 작은 값). 이 해석을 읽는 /qna/[id]·/town/news/[id] 의 라우트
   TTL 을 7일로 늘려도, 여기가 6시간이면 실제 TTL 은 6시간이 된다 — 늘린 값이 아무 일도
   하지 않는다. 같은 현상을 빌드 산출물로 확인했다(lib/town/cache-tags.ts 주석).
   원천(실거래 단지명)은 하루 1회 적재라 7일 TTL 이 값의 신선도를 떨어뜨리지 않는다. */
/* [1089 · 비용] "market" 태그를 뗀다(7일 TTL 만). 이 캐시를 읽는 화면(뉴스 상세 /town/news/[id] 1,400여 쪽 · /qna/[id])은 태그를
   그대로 물려받아, 실거래 · 부동산원 · KB 적재가 하루 세 번 revalidateTag("market") 할 때마다 통째로 비워졌다 — 기사 본문은
   그대로인데 다음 방문마다 다시 렌더 · 저장됐다. 원천(실거래 단지명 → 단지 주소)은 새 단지가 대장에 들어올 때만 바뀐다 —
   새 단지가 기사 속 링크로 잡히기까지 최대 7일 늦어지는 것이 대가다. */
const resolveComplexHrefCached = unstable_cache(
  async (query: string, region: string) => resolveComplexHrefUncached(query, region),
  ["complex-href-v2"],
  { revalidate: 604_800 },
);

/* [1232 · G6] 해석 결과(`/complex/{순수 id}`)를 정규 슬러그 주소로 — 예전엔 노트 · 뉴스 · 질문의 단지 링크가 순수 id 라
   누를 때마다 미들웨어 308 한 홉을 거쳤다(운영 크롤 실측: 노트 "단지 보기" · "대표 실거래가" · "○○ 실거래"). 7일 데이터 캐시에
   든 값도 꺼낼 때 바꾸므로 캐시를 비울 필요가 없다. 순수 id 가 필요한 곳은 complexIdFromHref 로 되짚는다. */
export function canonicalComplexHref(href: string | null): string | null {
  if (!href || !href.startsWith("/complex/")) return href;
  const rest = href.slice("/complex/".length);
  if (!rest || rest.includes("/") || rest.includes("?")) return href;
  return complexHrefFromId(safeDecode(rest));
}

/** 정규 단지 href → 순수 id(`/complex/<슬러그>.<id>` · `/complex/<id>` 둘 다). 단지 href 가 아니면 null. */
export function complexIdFromHref(href: string | null | undefined): string | null {
  if (!href || !href.startsWith("/complex/")) return null;
  const rest = href.slice("/complex/".length).split(/[?#]/)[0] ?? "";
  if (!rest) return null;
  return pureIdFromParam(safeDecode(rest)) || null;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export const resolveComplexHref = cache(
  async (
    name: string | null | undefined,
    region?: string | null,
  ): Promise<string | null> => {
    const query = (name ?? "").trim();
    if (!query) return null;
    try {
      return canonicalComplexHref(await resolveComplexHrefCached(query, (region ?? "").trim()));
    } catch {
      return null;
    }
  },
);
