"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "@/app/components/IntentLink";
import { useRouter } from "next/navigation";
import { Icon } from "@/app/components/Icon";
import { CoverageRequestCard } from "./CoverageRequestCard";
import {
  RECENT_SEARCH_MAX,
  readRecentSearches,
  shownRecentSearches,
  writeRecentSearches,
} from "@/lib/search/recent-searches";
import { useSettledSearchQuery } from "@/lib/search/settle";
import { complexHrefFromId } from "@/lib/seo/complex-slug";
import { trackPlatformEvent } from "@/lib/platform-events-client";
import { searchOutcome } from "@/lib/search/search-outcome";
import { whenHumanVisit } from "@/lib/client/human-input";
import { WatchAlertCta } from "@/app/components/WatchAlertCta";
import { useScrollRestore } from "@/lib/client/use-scroll-restore";
import { formatKrwManwon } from "@/lib/format/krw";
import { newsHref, storyHref } from "@/lib/town/post-href";
import { relativeTimeLabel } from "@/lib/format/relative-time";
/* [1015 · 규칙 H] 임장노트 행 40px 정사각 썸네일 — 커버가 없으면 단색 칸(값은 단색 토큰) */
import { seedGradient } from "@/lib/town/shared";
import { CoverImage } from "@/app/components/CoverImage";
import { FuzzyBadge, Hl, complexMetaLine } from "./complex-hit";
import { NaverMap } from "@/components/map/NaverMapLazy";
import type { MapMarkerData } from "@/components/map/NaverMap";
import { RelatedChips, ScopeBar, areaDetail, hasScope, nameHighlightQuery } from "./SearchScope";
import type { AreaJson, IntentJson, NextWordJson, RelatedJson } from "./unified-suggest";
import { ghostRest, keywordPhrases } from "@/lib/search/ghost";
import GhostText from "./GhostText";
import {
  NO_MATCH_HINT,
  QUERY_TOO_LONG,
  SEARCH_QUERY_MAX,
  badRequestNotice,
  noMatchTitle,
  type ComplexPreview,
} from "@/lib/search/complex-preview";

/* ============================================================
   통합 검색 경험 — 단지·지역·동네(이야기)·매물·임장노트·뉴스 통합 결과
   /api/search/unified?q= (대기 규칙은 lib/search/settle) · 그룹별 섹션 + 더 보기
   각 항목 → 상세(/complex·/listings·/notes·/town/story·/town/news)
   최근 검색 5개 localStorage · 빈/로딩 상태 처리

   [1007 · P2] 이야기(이웃 글)와 뉴스(자동수집 기사)를 **다른 재질**로 그린다 —
   1006 규칙(globals.css .story-* / .news-*)의 축약형: 이야기는 작성자 머리글자·동네 배지가
   있는 흰 카드, 뉴스는 출처·시각이 앞에 오는 구분선 행. 예전엔 board_posts 를 한 종류
   ("뉴스")로 그리고 전부 /town/news/ 로 보냈다. 결과 위 필터 줄에 "이야기"·"뉴스"가 따로 선다.

   [1026d · 검색] 소유자(2026-09-30) "낱말만 쳐도 키워드·조건으로 원하는 아파트나 지역을". 입력 아래 "검색 범위" 줄
   (지역 · 조건 칩 ✕ 로 빼기 · 단지 N곳 · 순서) · 연관 검색(지역만 쳤을 때 "신축 23 · 대단지 19") 또는 조건 더하기 ·
   지역 묶음(누르면 그 지역 검색) · 단지 줄은 음영 두 줄(도로명 (동 번지) / 준공·세대·6개월 거래) + 오른쪽 평균 매매가.
   단지 묶음은 20곳까지 받는다(?cx=20). 입력칸 음영 자동완성(Tab/→/누르기).
   ============================================================ */

/** [1222 · 22] "혹시 이 단지?" 칸 수 — lib/search/fuzzy-suggest FUZZY_SUGGEST_MAX 와 같은 값(그 모듈은 서버 쪽이라 화면 번들에 싣지 않는다) */
const SUGGEST_SHOWN = 5;

/** [1026d] 조건 더하기 — 지역·조건 검색에서 아직 안 건 종류만(누르면 검색어 끝에 붙는다) */
const ADD_CONDITIONS: Array<{ key: string; word: string }> = [
  { key: "year", word: "신축" },
  { key: "year", word: "준신축" },
  { key: "households", word: "대단지" },
  { key: "area", word: "20평대" },
  { key: "area", word: "30평대" },
  { key: "area", word: "40평대" },
  { key: "price", word: "10억 이하" },
];

/** [1026d 보강] 폰에서는 칩 줄을 한 줄 가로 스크롤로(홈 칩 줄과 같은 방식) — 결과가 첫 화면 아래로 밀리지 않게 */
const SCROLL_ROW =
  "scroll-x-hidden-bar flex flex-wrap items-center gap-x-1 max-md:-mx-3.5 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-3.5";

/** [1026d 보강] 정렬 — 검색어의 순서 낱말을 바꿔 끼운다(기본 = 거래 많은 순, 낱말 없음) */
const SORTS: Array<{ word: string | null; label: string; match: RegExp }> = [
  { word: null, label: "거래 많은 순", match: /거래/ },
  { word: "신축 순", label: "신축 순", match: /신축 순/ },
  { word: "저렴한 순", label: "평균가 낮은 순", match: /낮은/ },
  { word: "비싼 순", label: "평균가 높은 순", match: /높은/ },
  { word: "세대 많은 순", label: "세대 많은 순", match: /세대/ },
];

/** 검색어에서 낱말(조건 원문) 하나를 뺀다 */
function removeToken(q: string, token: string): string {
  const t = token.trim();
  if (!t) return q;
  const i = q.indexOf(t);
  return (i < 0 ? q : q.slice(0, i) + " " + q.slice(i + t.length)).replace(/\s+/g, " ").trim();
}

interface UnifiedStory {
  id: string;
  title: string;
  author: string;
  region: string;
  createdAt: string | null;
  commentCount: number | null;
}
interface UnifiedNews {
  id: string;
  title: string;
  source: string;
  publishedAt: string | null;
}

interface UnifiedResults {
  /** [1008 · S] 미리보기 값(읍면동·세대수·6개월 거래·비슷한 이름)은 선택 — 옛 응답엔 없다 */
  complexes: ComplexPreview[];
  listings: { id: string; title: string; price: string }[];
  /** [1015] cover·region 은 선택 — 통합 검색 API 가 붙이면 그대로 그린다(정사각 40px 자리) */
  notes: { id: string; title: string; cover?: string | null; region?: string | null }[];
  stories: UnifiedStory[];
  news: UnifiedNews[];
}

const EMPTY: UnifiedResults = { complexes: [], listings: [], notes: [], stories: [], news: [] };
/** 전 그룹 실패 시 클라이언트가 적는 이름 — API 의 failed 라벨과 같은 말 */
const ALL_GROUP_LABELS = ["단지", "동네", "매물", "임장노트", "뉴스"];

/** 측정된 인기가 아님 — 전국 주요 권역 추천 검색어 (가짜 KPI 금지)
 *  [1026d] 지역 + 조건 예시 — 낱말만 쳐도 지역·조건으로 찾는다는 것을 칩 자체로 보여 준다(운영 DB 에서 결과가 나오는 조합) */
const SUGGESTED_REGIONS = ["강남구", "마포구 신축", "잠실 30평대", "분당 10억 이하", "해운대구 대단지"] as const;

/* 최근 검색어 읽기/쓰기는 헤더 검색과 공유한다(항목 12) — lib/search/recent-searches */

type SectionKey = keyof UnifiedResults;

/** [937 검색] 결과 제목에서 검색어 일치 구간만 강조 — 왜 이 결과가 나왔는지
 *  한눈에 보이게 한다. 대소문자 무시, 첫 일치 구간만(과한 강조는 소음). */
function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-transparent font-bold text-primary">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function hrefFor(key: SectionKey, id: string): string {
  const enc = encodeURIComponent(id);
  switch (key) {
    case "complexes":
      return complexHrefFromId(id);
    case "listings":
      return `/listings/${enc}`;
    case "notes":
      return `/notes/${enc}`;
    case "stories":
      return storyHref(id);
    case "news":
      return newsHref(id);
  }
}

interface Row {
  id: string;
  title: string;
  meta?: string;
  /** [1008 · S] 단지 행 — 검색어 강조(괄호·띄어쓰기 건너뜀) · 읍면동·세대수·6개월 거래 · 비슷한 이름 */
  complex?: ComplexPreview;
  /** [1007] 이야기 행 — 작성자·동네·댓글(뉴스 행과 다른 재질로 그린다) */
  story?: UnifiedStory;
  /** [1007] 뉴스 행 — 출처·발행시각 */
  news?: UnifiedNews;
  /** [1015] 임장노트 행 — 썸네일(없으면 단색 칸) */
  note?: { cover: string | null; seed: string };
}
interface Group {
  key: SectionKey;
  label: string;
  more: string;
  rows: Row[];
}

/** [1196] 단지 줄 둘째 줄 — "양덕동 · 2009년 · 거래 15건"(있는 값만) */
function compactComplexLine(c: ComplexPreview): string {
  return [
    (c.area ?? "").trim() || c.region,
    c.buildYear ? `${c.buildYear}년` : "",
    c.households ? `${c.households.toLocaleString("ko-KR")}세대` : "",
    c.recentTradeCount ? `거래 ${c.recentTradeCount}건` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** [1196] 검색 결과 지도 — 좌표가 있는 단지가 둘 이상이면 목록 위에. 핀을 누르면 그 단지로
    [1249 · 디자인 9] 소유자 승인 — 폰에선 240px 지도가 첫 화면 절반을 차지해 결과 목록이 접힌 아래로 밀렸다.
    폰은 한 줄 단추("지도로 보기 · N곳")로 접어 두고 누르면 펼친다(지도 스크립트도 그때 받는다). PC(md 이상)는 처음부터 펼친다. */
function SearchResultMap({ rows, onPick }: { rows: ComplexPreview[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(min-width: 768px)").matches) setOpen(true);
  }, []);
  const markers: MapMarkerData[] = rows
    .filter((c) => typeof c.lat === "number" && typeof c.lng === "number")
    .map((c) => {
      const v = c.bandPriceManwon ?? c.avgPriceManwon;
      return {
        id: c.id,
        lat: c.lat as number,
        lng: c.lng as number,
        label: c.name,
        ...(v != null && v > 0 ? { priceLabel: formatKrwManwon(v, { style: "eok1" }) } : {}),
      };
    });
  if (markers.length < 2) return null;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="press rise-in card flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-left t-body font-bold text-ink"
      >
        <Icon name="map" size={18} />
        <span className="min-w-0 flex-1 truncate">지도로 보기</span>
        <span className="shrink-0 t-sub font-medium tabular-nums text-text-3">{markers.length}곳</span>
      </button>
    );
  }
  return (
    <div className="rise-in card relative h-[240px] overflow-hidden rounded-2xl p-0 md:h-[320px]" aria-label="검색 결과 지도">
      <button
        type="button"
        onClick={() => setOpen(false)}
        aria-expanded={true}
        className="absolute right-2 top-2 z-10 min-h-9 rounded-full border border-line bg-surface px-3 t-caption font-bold text-text-2 shadow-[var(--shadow-sm)] md:hidden"
      >
        지도 접기
      </button>
      <NaverMap
        markers={markers}
        fitToMarkers
        showControls={false}
        rounded={false}
        declutter
        className="h-full w-full"
        onMarkerClick={(m) => onPick(m.id)}
        fallback={<div className="flex h-[240px] items-center justify-center t-sub text-text-3 md:h-[320px]">지도 불러오기 실패 · 목록은 아래</div>}
      />
    </div>
  );
}

export function SearchClient() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<UnifiedResults>(EMPTY);
  const [suggestions, setSuggestions] = useState<UnifiedResults["complexes"]>([]);
  /* 못 불러온 그룹 이름. "결과가 없어요"와 "지금 못 불러왔어요"는 다른 문장이라
     따로 들고 있는다 — 예전엔 조회가 실패해도 빈 결과가 되어 검색어를 의심하게
     만들었다. failed 가 비어 있지 않으면 아래 빈 결과 문구를 쓰지 않는다. */
  const [failed, setFailed] = useState<string[]>([]);
  /* [1008 · 리뷰 B] 장애도 결과 없음도 아닌 안내 — 80자 넘는 검색어(서버 400). 예전엔 전 그룹 실패로 적었다. */
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /* [1026d] 검색 범위 · 지역 줄 · 연관 검색 */
  const [intent, setIntent] = useState<IntentJson | null>(null);
  const [areas, setAreas] = useState<AreaJson[]>([]);
  const [related, setRelated] = useState<RelatedJson[]>([]);
  /* [1026d 보강] 동네로 좁히기 · 단지 더 보기(쪽 넘김) */
  const [children, setChildren] = useState<AreaJson[]>([]);
  /* [1026e] 연관 검색어(다음 낱말 · 낱말 완성) — 입력칸 음영 자동완성의 첫 후보 */
  const [kwNext, setKwNext] = useState<NextWordJson[]>([]);
  const [kwComplete, setKwComplete] = useState<NextWordJson[]>([]);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  /* [937 검색] 빈 화면의 "많이 찾는 단지" — 추측이 아니라 실측(최근 6개월
     실거래 + 조회수, popular_complexes RPC). 실패하면 섹션째 조용히 접는다 —
     부가 정보가 검색 화면을 볼모로 잡지 않는다. */
  const [popular, setPopular] = useState<
    Array<{ id: string; name: string; regionName: string; recentTradeCount: number; avgPriceManwon: number | null }>
  >([]);
  const abortRef = useRef<AbortController | null>(null);
  /* [1253 · E45] 깔때기 1칸(search_results)은 이 화면에서 한 번 */
  const resultsTrackedRef = useRef(false);
  const { query: settledQuery, compositionProps } = useSettledSearchQuery(q);
  const settledQueryRef = useRef(settledQuery);
  settledQueryRef.current = settledQuery;
  /* 아직 굳지 않은 입력은 "아직 안 물어본 상태"다. 이걸 대기로 안 치면 치는
     도중에 "검색 결과 없음"가 떴다 사라진다 — 확인한 적 없는 사실을
     화면에 쓰는 셈이다. */
  const busy = loading || (q.trim() !== "" && q.trim() !== settledQuery);
  const inputRef = useRef<HTMLInputElement>(null);

  /* 마운트: 최근 검색 로드 + URL(?q=) 프리필 */
  useEffect(() => {
    setRecent(readRecentSearches());
    try {
      const initial = new URLSearchParams(window.location.search).get("q")?.trim();
      if (initial) {
        setQ(initial);
      } else {
        /* 제안 모바일7 — 빈 검색으로 새로 들어온 경우는 검색 의도가 명확하다:
           바로 입력할 수 있게 포커스(모바일은 키보드가 올라온다). ?q= 가 있는
           복귀·공유 진입은 결과를 읽는 상황이라 포커스하지 않는다. */
        inputRef.current?.focus();
      }
    } catch {
      // URL 파싱 실패 — 무시
    }
  }, []);

  /* [937 검색] 많이 찾는 단지 로드 — 마운트 1회, 전국 기준 상위 6곳 */
  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/map/popular?limit=6", { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: { items?: typeof popular }) => {
        if (!ac.signal.aborted && Array.isArray(json.items)) setPopular(json.items);
      })
      .catch(() => {
        /* 실패 시 섹션 미노출 — 검색 자체와 무관 */
      });
    return () => ac.abort();
  }, []);

  /* 통합 검색 — 대기 규칙은 lib/search/settle 한 군데에서만 정한다.
     한글 조합 중에는 더 길게 기다린다(조합 중간 상태 "ㄹ","래ㅁ" 로는 아무도
     검색하지 않는데, 예전에는 그 상태가 그대로 요청으로 나갔다). */
  useEffect(() => {
    const query = settledQuery;
    if (!query) {
      setResults(EMPTY);
      setSuggestions([]);
      setFailed([]);
      setNotice(null);
      setIntent(null);
      setAreas([]);
      setRelated([]);
      setChildren([]);
      setKwNext([]);
      setKwComplete([]);
      setLoading(false);
      abortRef.current?.abort();
      return;
    }
    abortRef.current?.abort();
    if (query.trim().length > SEARCH_QUERY_MAX) {
      setResults(EMPTY);
      setSuggestions([]);
      setFailed([]);
      setNotice(QUERY_TOO_LONG);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ac = new AbortController();
    abortRef.current = ac;
    void (async () => {
      try {
        const res = await fetch(`/api/search/unified?q=${encodeURIComponent(query)}&cx=20&kids=1`, {
          signal: ac.signal,
        });
        if (!res.ok) {
          const n = await badRequestNotice(res);
          if (n) {
            if (ac.signal.aborted) return;
            setResults(EMPTY);
            setSuggestions([]);
            setFailed([]);
            setNotice(n);
            return;
          }
          throw new Error("unified failed");
        }
        setNotice(null);
        const json = (await res.json()) as Partial<UnifiedResults> & {
          suggestions?: UnifiedResults["complexes"];
          failed?: string[];
          intent?: IntentJson | null;
          areas?: AreaJson[];
          related?: RelatedJson[];
          children?: AreaJson[];
          next?: NextWordJson[];
          complete?: NextWordJson[];
        };
        setKwNext(Array.isArray(json.next) ? json.next : []);
        setKwComplete(Array.isArray(json.complete) ? json.complete : []);
        setIntent(json.intent ?? null);
        setAreas(Array.isArray(json.areas) ? json.areas : []);
        setRelated(Array.isArray(json.related) ? json.related : []);
        setChildren(Array.isArray(json.children) ? json.children : []);
        setMoreFailed(false);
        setResults({
          complexes: json.complexes ?? [],
          listings: json.listings ?? [],
          notes: json.notes ?? [],
          stories: json.stories ?? [],
          news: json.news ?? [],
        });
        setSuggestions(Array.isArray(json.suggestions) ? json.suggestions : []);
        /* [1215 · 47] 응답의 묶음 이름 "이야기" → 화면 이름 "동네"(한 검색 · 같은 이름) */
        setFailed(Array.isArray(json.failed) ? json.failed.map((f) => (f === "이야기" ? "동네" : f)) : []);
        /* [937 검색] 무결과 실측 — 커버리지 카드는 버튼을 눌러야 남지만,
           "찾았는데 없었다"는 사실 자체가 확장 우선순위 데이터다.
           [1008 · 리뷰 B] 단지가 '비슷한 이름'(오타 추정)뿐이면 그것도 무결과로 센다 — metadata.fuzzyOnly=true 로
           따로 적는다(예전엔 결과 있음으로 세어 "결과 없음 82%" 개선 수치가 부풀 수 있었다). */
        /* [1229 · C9] "혹시 이 단지?"(suggestions) 나 비슷한 이름 단지 줄을 보여 준 검색은 search_no_result 가 아니다 —
           사용자는 후보를 봤다. 그때는 search_fuzzy_result 로 따로 센다(무엇을 보였는지는 lib/search/search-outcome).
           1008 의 metadata.fuzzyOnly 는 이 이벤트로 옮겼다 — search_no_result 는 이제 정말 아무것도 못 본 검색만이다. */
        const fuzzyComplexes = (json.complexes ?? []).filter((c) => c.fuzzy).length;
        const suggestionCount = Array.isArray(json.suggestions) ? json.suggestions.length : 0;
        const outcome = searchOutcome({
          sureComplexes: (json.complexes?.length ?? 0) - fuzzyComplexes,
          fuzzyComplexes,
          suggestions: suggestionCount,
          others:
            (json.listings?.length ?? 0) +
            (json.notes?.length ?? 0) +
            (json.stories?.length ?? 0) +
            (json.news?.length ?? 0),
          failed: json.failed?.length ?? 0,
        });
        if (outcome === "none") {
          trackPlatformEvent({
            eventName: "search_no_result",
            source: "client",
            campaign: "funnel",
            metadata: { query: query.slice(0, 80) },
          });
        } else if (outcome === "fuzzy") {
          trackPlatformEvent({
            eventName: "search_fuzzy_result",
            source: "client",
            campaign: "funnel",
            metadata: { query: query.slice(0, 80), fuzzyComplexes, suggestions: suggestionCount },
          });
        } else if (outcome === "results" && !resultsTrackedRef.current) {
          /* [1253 · E45] 깔때기 1칸 "검색해서 결과를 봤다"(검색 → 단지 보기 → 관심·알림 → 가입) — 이 화면에서 한 번 ·
             사람 방문일 때(?q= 주소로 들어와 아무것도 누르지 않은 컴퓨터는 첫 입력 뒤 · lib/client/human-input) */
          resultsTrackedRef.current = true;
          const sure = (json.complexes?.length ?? 0) - fuzzyComplexes;
          whenHumanVisit(() =>
            trackPlatformEvent({
              eventName: "search_results",
              source: "client",
              campaign: "funnel",
              path: "/search",
              metadata: { funnel: "core", query: query.slice(0, 80), complexes: sure },
            }),
          );
        }
      } catch {
        if (!ac.signal.aborted) {
          setResults(EMPTY);
          setSuggestions([]);
          setNotice(null);
          setIntent(null);
          setAreas([]);
          setRelated([]);
          setChildren([]);
          setKwNext([]);
          setKwComplete([]);
          /* 503(전 그룹 실패)·네트워크 오류 — 결과가 없는 게 아니라 못 물어본 것이다. */
          setFailed(ALL_GROUP_LABELS);
        }
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    /* 검색어가 바뀌면 직전 요청을 취소한다 — 늦게 온 옛 응답이 새 결과를
       덮으면 화면이 사용자가 치지 않은 말에 답하게 된다. */
    return () => ac.abort();
  }, [settledQuery]);

  const saveRecent = useCallback((keyword: string) => {
    const k = keyword.trim();
    if (!k) return;
    setRecent((prev) => {
      const next = [k, ...prev.filter((v) => v !== k)].slice(0, RECENT_SEARCH_MAX);
      writeRecentSearches(next);
      return next;
    });
  }, []);

  /* [1219 · 35] 줄마다 ✕ 는 걷었다 — 최근 검색은 3개까지 · "지우기" 하나 */
  const recentShown = shownRecentSearches(recent);

  /* [1053] 사용자가 손댄 검색어만 주소에 싣는다(아래 effect). 마운트 때 ?q= 로 채운 값은 굳기 전
     (settledQuery 가 아직 "")에 effect 가 한 번 돌기 때문에, 이 표시 없이 쓰면 공유·복귀로 들어온
     주소의 ?q= 를 빈 값으로 지운다. */
  const editedRef = useRef(false);
  const editQ = useCallback((v: string) => {
    editedRef.current = true;
    setQ(v);
  }, []);

  const runSearch = useCallback(
    (keyword: string) => {
      const k = keyword.trim();
      if (!k) return;
      editedRef.current = true;
      setQ(k);
      saveRecent(k);
      try {
        window.history.replaceState(null, "", `/search?q=${encodeURIComponent(k)}`);
      } catch {
        // history 갱신 실패 — 무시
      }
    },
    [saveRecent],
  );

  /* [1053] 타이핑한 검색어도 굳으면(settledQuery — 250ms, 한글 조합 중 500ms 대기) 주소에 싣는다.
     예전엔 Enter·칩(runSearch)만 ?q= 를 썼다 — 쳐서 결과를 보고 단지를 연 뒤 뒤로 오면 주소에
     검색어가 없어 빈 검색 화면으로 돌아왔다. replaceState 라 기록은 쌓이지 않고(뒤로 한 번 = 이전
     화면), 지우면 ?q= 도 지운다. 같은 값이면 쓰지 않는다. */
  useEffect(() => {
    if (!editedRef.current) return;
    try {
      const sp = new URLSearchParams(window.location.search);
      if ((sp.get("q") ?? "").trim() === settledQuery) return;
      if (settledQuery) sp.set("q", settledQuery);
      else sp.delete("q");
      const qs = sp.toString();
      window.history.replaceState(null, "", qs ? `/search?${qs}` : "/search");
    } catch {
      // history 갱신 실패 — 무시
    }
  }, [settledQuery]);

  const hasQuery = q.trim().length > 0;
  const total =
    results.complexes.length +
    results.listings.length +
    results.notes.length +
    results.stories.length +
    results.news.length;

  /* [966] 결과 → 상세 → 뒤로가기 스크롤 복원. 키는 URL 과 같은 꼴(/search?q=)로 직접
     조립한다 — runSearch 가 replaceState 로 ?q= 를 바꾸므로 마운트 때 한 번 읽는 기본
     키로는 나갈 때와 돌아올 때가 어긋난다. ready = 그 검색어의 응답이 그려진 뒤. */
  useScrollRestore(
    hasQuery ? `/search?q=${encodeURIComponent(q.trim())}` : "/search",
    hasQuery && !busy && (total > 0 || failed.length > 0),
  );

  const groups: Group[] = [
    {
      key: "complexes",
      label: "단지",
      more: "/complex/browse",
      rows: results.complexes.map((c) => ({ id: c.id, title: c.name, complex: c })),
    },
    /* [1215 · 47] 한 검색 — 단지 · 지역(위 줄) · 동네(이웃 이야기)가 한 화면에 이어서. 동네 묶음을 단지 바로 아래로 올리고
       이름을 "동네"로(지도 검색 · 동네 검색이 따로 있던 것을 여기 하나로 모은다 — 다른 화면은 /search?q= 로 잇는다). */
    {
      key: "stories",
      label: "동네",
      more: "/town",
      rows: results.stories.map((p) => ({ id: p.id, title: p.title, story: p })),
    },
    {
      key: "listings",
      label: "매물",
      more: "/listings",
      rows: results.listings.map((l) => ({ id: l.id, title: l.title, meta: l.price })),
    },
    {
      key: "notes",
      label: "임장노트",
      more: "/notes",
      rows: results.notes.map((n) => ({
        id: n.id,
        title: n.title,
        note: { cover: typeof n.cover === "string" && n.cover ? n.cover : null, seed: n.region || n.id },
      })),
    },
    {
      key: "news",
      label: "뉴스",
      more: "/town/news",
      rows: results.news.map((n) => ({ id: n.id, title: n.title, meta: n.source, news: n })),
    },
  ];
  /* [1007] 결과 필터 — "전체" 또는 그룹 하나. 결과가 있는 그룹만 탭으로 선다(빈 탭 금지).
     검색어가 바뀌면 전체로 돌아간다 — 다른 검색어의 결과를 이전 필터로 가리지 않는다. */
  const [filter, setFilter] = useState<SectionKey | "all">("all");
  useEffect(() => setFilter("all"), [settledQuery]);
  const presentGroups = groups.filter((g) => g.rows.length > 0);
  const visibleGroups =
    filter === "all" ? presentGroups : presentGroups.filter((g) => g.key === filter);

  /* [941] 키보드 내비게이션 — ↑↓ 로 결과를 훑고 Enter 로 연다(표준 콤보박스
     관행). 포커스는 입력창에 남는다 — 계속 타이핑해 검색을 좁힐 수 있게. */
  const flatRows = useMemo(
    () =>
      visibleGroups.flatMap((g) =>
        g.rows.map((r) => ({ key: `${g.key}:${r.id}`, group: g.key, href: hrefFor(g.key, r.id) })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results, filter],
  );
  const [activeIdx, setActiveIdx] = useState(-1);
  useEffect(() => setActiveIdx(-1), [results, filter]); // [1055] 필터 칩을 바꾸면 가리키던 자리도 뜻을 잃는다
  useEffect(() => {
    if (activeIdx < 0) return;
    document
      .getElementById(`search-opt-${activeIdx}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);
  const flatIndexOf = useMemo(() => {
    const m = new Map<string, number>();
    flatRows.forEach((r, i) => m.set(r.key, i));
    return m;
  }, [flatRows]);
  const router = useRouter();
  const openActive = useCallback(() => {
    const row = activeIdx >= 0 ? flatRows[activeIdx] : null;
    if (!row) return false;
    saveRecent(q);
    trackPlatformEvent({
      eventName: "search_result_click",
      source: "client",
      campaign: "funnel",
      metadata: { group: row.group, query: q.trim().slice(0, 80), via: "keyboard" },
    });
    router.push(row.href);
    return true;
  }, [activeIdx, flatRows, q, router, saveRecent]);

  /* [1026d] 음영 자동완성 — 지역(다시 검색할 말) · 단지 이름 순 */
  const ghost =
    hasQuery && !busy && !notice
      ? ghostRest(q, [
          ...keywordPhrases(q, settledQuery, kwNext, kwComplete).map((k) => k.q),
          ...areas.map((a) => a.q),
          ...results.complexes.map((c) => c.name),
        ])
      : "";
  /* [1026d] 조건 칩 ✕ · 조건 더하기 · 연관 검색 · 지역 줄 — 모두 검색어를 바꿔 다시 찾는다 */
  /* [1026e] 연관 검색어 칩 — "동네로 좁히기" 줄이 있으면 동네·지역 낱말은 그 줄에 맡긴다(같은 말 두 번) */
  const relatedShown = children.length ? related.filter((r) => r.kind !== "dong" && r.kind !== "sgg") : related;
  const presentKeys = new Set((intent?.chips ?? []).map((c) => c.key));
  const addable =
    intent && intent.mode !== "name" && relatedShown.length === 0
      ? ADD_CONDITIONS.filter((c) => !presentKeys.has(c.key))
      : [];
  const filterMode = !!intent && intent.mode !== "name";
  /* [1253 · E44] 이름으로 찾은 첫 단지(비슷한 이름 아님)에 "관심 + 가격 알림" 한 줄 — 조건 검색(목록 훑기)에는 달지 않는다 */
  const watchTarget = !filterMode && results.complexes[0] && !results.complexes[0].fuzzy ? results.complexes[0] : null;
  /* [1026d 보강] 범위와 같은 지역 줄은 지역 묶음에서 뺀다(범위 줄에 이미 있다) */
  const shownAreas = areas.filter((a) => !(filterMode && intent?.scope && a.label === intent.scope.label));
  const sortNow = intent?.chips.find((c) => c.key === "sort");
  const setSort = (word: string | null) => {
    const base = sortNow ? removeToken(q, sortNow.token) : q.trim();
    runSearch(word ? `${base} ${word}` : base);
  };
  /* [1026d 보강] 단지 더 보기 — 같은 조건으로 다음 20곳(자동완성 API 의 쪽 넘김) */
  const canMore = filterMode && intent?.total != null && intent.total > results.complexes.length && results.complexes.length < 300;
  const loadMore = async () => {
    if (moreBusy) return;
    setMoreBusy(true);
    setMoreFailed(false);
    const asked = settledQuery;
    try {
      const res = await fetch(
        `/api/search/suggest?q=${encodeURIComponent(asked)}&limit=20&offset=${results.complexes.length}`,
      );
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as { suggestions?: ComplexPreview[]; failed?: boolean };
      if (j.failed) throw new Error("failed");
      /* [1055] 늦게 온 "더 보기" 응답이 새 검색어의 목록에 붙지 않게 — 전엔 같은 클로저 값끼리 비교해 늘 통과했다 */
      if (asked !== settledQueryRef.current) return;
      setResults((prev) => {
        const seen = new Set(prev.complexes.map((c) => c.id));
        return { ...prev, complexes: [...prev.complexes, ...(j.suggestions ?? []).filter((c) => !seen.has(c.id))] };
      });
    } catch {
      setMoreFailed(true);
    } finally {
      setMoreBusy(false);
    }
  };

  /* [1230 · D7] 어느 묶음에도 결과가 없음(실패 · 너무 긴 검색어 · 검색 중 제외) — 아래 "결과 없음" 칸이 그려지는 조건 하나 */
  const noResults = hasQuery && !busy && !notice && failed.length === 0 && total === 0;

  return (
    /* [1031 · 성능] min-h — 서버 HTML 은 빈 상태, 마운트 뒤 ?q= 를 읽어 결과로 바뀐다. 아래 영역 높이를 미리 잡아
       푸터가 튀지 않게(CLS p75 0.816 → 실측 뒤 재확인). 결과가 더 길면 그대로 늘어난다. */
    /* [1043 · 성능] 70vh → 100dvh. 70vh 로는 데스크톱(높이 768~900)에서 푸터 윗부분이 첫 화면에 걸려 있다가 결과가 오면 밀려났다
       (머리 190px + 70vh < 화면 높이). 한 화면 높이를 잡으면 푸터는 처음부터 화면 밖이라 결과가 와도 보이는 것이 움직이지 않는다. */
    <div className="flex min-h-[100dvh] flex-col gap-4">
      {/* 큰 검색 입력 */}
      {/* [1230 · D6] 입력 칸 테두리 파랑 → 잉크(채움 단추 · 머리 메뉴와 같은 테마) */}
      <div className="rise-in flex w-full max-w-[560px] items-center gap-2.5 rounded-2xl border-[1.5px] border-ink bg-surface px-4 py-3 text-ink shadow-[0_8px_28px_rgba(16,28,54,.08)]">
        <Icon name="search" size={19} className="shrink-0 text-text-3" />
        <span className="relative min-w-0 flex-1">
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(e) => editQ(e.target.value)}
          {...compositionProps}
          onKeyDown={(e) => {
            /* [1026d] 음영 자동완성 채우기 — Tab(조합 중이어도) · →(글자 끝) */
            if (ghost && (e.key === "Tab" || (e.key === "ArrowRight" && !e.nativeEvent.isComposing && e.currentTarget.selectionStart === q.length))) {
              e.preventDefault();
              editQ(q + ghost);
              return;
            }
            /* [941] 한글 조합 중 방향키/Enter 는 IME 몫 — 가로채지 않는다 */
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" && flatRows.length > 0) {
              e.preventDefault();
              setActiveIdx((i) => Math.min(i + 1, flatRows.length - 1));
              return;
            }
            if (e.key === "ArrowUp" && flatRows.length > 0) {
              e.preventDefault();
              setActiveIdx((i) => Math.max(i - 1, -1));
              return;
            }
            if (e.key === "Escape") {
              setActiveIdx(-1);
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (!openActive()) runSearch(q);
            }
          }}
          /* [1055] 콤보박스 표식을 걷었다 — 결과 칸은 필터·제목·카드가 섞인 일반 목록이라 listbox/option 이 아니고,
             activedescendant 가 option 아닌 요소를 가리켜 보조기기가 ↑↓ 이동을 읽지 못했다. 이동은 aria-current 로 알린다. */
          aria-describedby="search-kbd-hint"
          /* [1230 · D6] 안내가 길어 폰에서 "…잠실 3(" 로 잘렸다 — 한 줄에 다 보이는 길이로 */
          placeholder="단지 · 지역 · 예: 마포구 신축"
          aria-label="통합 검색"
          autoComplete="off"
          /* [968 · 29] <form> 밖의 입력이라 iOS 자판에 "검색" 키가 없었다 — 힌트로 붙인다 */
          enterKeyHint="search"
          // 16px 미만 입력은 iOS 가 포커스 시 화면을 강제 줌한다(모바일 실측 7).
          // 모바일 16px, md+ 는 기존 15px 유지.
          className="w-full bg-transparent t-body text-ink outline-none placeholder:text-text-3 md:t-body"
        />
        {ghost && <GhostText inputRef={inputRef} value={q} rest={ghost} onAccept={() => editQ(q + ghost)} />}
        </span>
        {hasQuery && (
          /* [1053] 폰 탭 하한 40px — 보이는 ✕ 는 그대로, 음수 여백으로 입력 줄 높이는 안 늘린다 */
          <button
            type="button"
            onClick={() => editQ("")}
            className="-my-2 -mr-2 inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center t-sub text-text-3"
            aria-label="검색어 지우기"
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </div>
      <span id="search-kbd-hint" className="sr-only">
        위·아래 화살표로 결과를 옮기고 Enter 로 연다
      </span>

      {/* 검색↔지도 연동 (#9b) — 현재 검색어로 지도 이동
          [1102] 단지 결과가 있으면 그 묶음 머리의 "지도 ›"가 같은 주소라 큰 알약은 그리지 않는다(첫 화면에 같은 링크 두 개) */}
      {/* [1230 · D7] 결과가 아예 없으면 아래 "결과 없음" 칸의 "지도에서 찾기"와 같은 곳이라 이 알약은 그리지 않는다(같은 링크 두 개) */}
      {hasQuery && results.complexes.length === 0 && !noResults && (
        <Link
          href={`/map?q=${encodeURIComponent(q.trim())}`}
          onClick={() => saveRecent(q)}
          className="btn-soft rise-in inline-flex w-fit max-w-full items-center gap-1.5 rounded-xl px-3.5 py-2 t-body font-bold text-ink"
        >
          <Icon name="🗺" size={16} className="shrink-0" />
          {/* 띄어쓰기 없는 긴 검색어(최대 80자)도 390px 안에서 접힌다 — body 의 keep-all 이 낱말 안에서 끊지 않았다 */}
          <span className="min-w-0 break-all">‘{q.trim()}’ 지도에서 보기 ›</span>
        </Link>
      )}

      {/* [1026d] 검색 범위 — 지역 · 조건 칩(✕ 로 빼기) · 단지 N곳 · 순서 */}
      {hasQuery && hasScope(intent) && (
        <div className="rise-in flex flex-col gap-2">
          <ScopeBar
            intent={intent}
            onRemove={(t) => {
              const next = removeToken(q, t);
              if (next) runSearch(next);
              else editQ("");
            }}
          />
          {relatedShown.length > 0 ? (
            <RelatedChips related={relatedShown} onPick={runSearch} className={SCROLL_ROW} />
          ) : addable.length > 0 ? (
            <div className={SCROLL_ROW}>
              <span className="mr-0.5 shrink-0 whitespace-nowrap t-caption font-bold text-text-3">조건 더하기</span>
              {addable.map((c) => (
                <button
                  key={c.word}
                  type="button"
                  onClick={() => runSearch(`${q.trim()} ${c.word}`)}
                  className="group inline-flex h-[40px] shrink-0 items-center whitespace-nowrap md:h-9"
                >
                  <span className="inline-flex min-h-[26px] items-center rounded-full border border-line bg-surface px-2.5 t-caption font-bold text-text-2 group-hover:border-primary group-hover:text-primary">
                    + {c.word}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          {/* [1026d 보강] 동네로 좁히기 — 시군구 → 읍면동 · 시도/시 → 시군구(6개월 거래 많은 순) */}
          {children.length > 0 && (
            <div className={SCROLL_ROW}>
              <span className="mr-0.5 shrink-0 whitespace-nowrap t-caption font-bold text-text-3">
                {intent?.scope?.kind === "sigungu" ? "동네로 좁히기" : "구·군으로 좁히기"}
              </span>
              {children.map((c) => (
                <button key={c.key} type="button" onClick={() => runSearch(c.q)} className="group inline-flex h-[40px] shrink-0 items-center whitespace-nowrap md:h-9">
                  <span className="inline-flex min-h-[26px] items-center gap-1 rounded-full bg-bg px-2.5 t-caption font-bold text-text-2 group-hover:text-primary">
                    {c.label.split(" ").pop()}
                    {intent?.chips.length ? null : (
                      <span className="font-medium text-text-3">{c.complexCount.toLocaleString("ko-KR")}</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
          {/* [1026d 보강] 정렬 — 지역·조건 검색에서만(이름 검색은 이름이 맞는 순) */}
          {filterMode && (
            <div className={SCROLL_ROW} role="group" aria-label="정렬">
              <span className="mr-0.5 shrink-0 whitespace-nowrap t-caption font-bold text-text-3">정렬</span>
              {SORTS.map((o) => {
                const on = o.word === null ? !sortNow || /거래/.test(sortNow.label) : !!sortNow && o.match.test(sortNow.label);
                return (
                  <button
                    key={o.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => !on && setSort(o.word)}
                    className="group inline-flex h-[40px] shrink-0 items-center whitespace-nowrap md:h-9"
                  >
                    <span
                      className={`inline-flex min-h-[26px] items-center rounded-full px-2.5 t-caption font-bold ${
                        on ? "bg-primary-soft text-primary" : "text-text-3 group-hover:text-primary"
                      }`}
                    >
                      {o.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      {hasQuery && !hasScope(intent) && related.length > 0 && (
        <RelatedChips related={related} onPick={runSearch} className={SCROLL_ROW} />
      )}

      {/* 검색어 없음 — 최근·인기 검색 */}
      {!hasQuery && (
        <div className="rise-in mt-2 flex flex-col gap-5">
          {/* [1219 · 35] 최근 검색 — 입력칸 바로 아래 3개까지. 누르면 그 말로 찾고, 지우기 하나로 비운다(localStorage — 실패는 조용히 빈 목록) */}
          {recentShown.length > 0 && (
            <div data-testid="search-recent">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="t-caption font-bold text-text-3">최근 검색</span>
                <button
                  type="button"
                  onClick={() => {
                    setRecent([]);
                    writeRecentSearches([]);
                  }}
                  className="tap t-caption text-text-3 underline underline-offset-2"
                >
                  지우기
                </button>
              </div>
              <div className="flex flex-wrap gap-[6px]">
                {recentShown.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => runSearch(k)}
                    className="chip flex min-h-10 items-center border border-line bg-bg px-3 t-sub font-semibold text-text-2"
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            {/* [1230 · D6] 괄호 단서("인기 순위 아님") 걷기 — 제목만 */}
            <div className="mb-2 px-1 t-caption font-bold text-text-3">추천 검색</div>
            <div className="flex flex-wrap gap-[6px]">
              {SUGGESTED_REGIONS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => runSearch(k)}
                  /* [1230 · D6] bg-bg 칩이 화면 바탕(bg-bg)과 같은 색이라 칩 모양이 안 보이고 글자만 떠 있었다 — 최근 검색 칩과 같은 흰 칩 + 선 */
                  className="chip flex min-h-10 items-center border border-line bg-surface px-3 t-sub font-semibold text-text-2"
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
          {/* [937 검색] 많이 찾는 단지 — 실측 순위(최근 6개월 실거래 + 조회수).
              추천 지역과 달리 이건 진짜 측정값이라 근거를 그대로 적는다. */}
          {popular.length > 0 && (
            <div>
              {/* [1230 · D6] 근거 괄호("최근 6개월 실거래·조회 기준") 걷기 — 줄마다 "6개월 거래 N건"이 이미 적혀 있다 */}
              <div className="mb-2 px-1 t-caption font-bold text-text-3">많이 찾는 단지</div>
              <div className="flex flex-col gap-1.5">
                {popular.map((c) => (
                  <Link
                    key={c.id}
                    href={complexHrefFromId(c.id)}
                    onClick={() =>
                      trackPlatformEvent({
                        eventName: "search_popular_click",
                        source: "client",
                        campaign: "funnel",
                        metadata: { complexId: c.id },
                      })
                    }
                    className="card tile flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 no-underline"
                  >
                    <div className="min-w-0">
                      <div className="truncate t-body font-bold text-ink">{c.name}</div>
                      <div className="truncate t-caption text-text-3">
                        {c.regionName}
                        {c.recentTradeCount > 0 ? ` · 6개월 거래 ${c.recentTradeCount}건` : ""}
                      </div>
                    </div>
                    {c.avgPriceManwon != null && c.avgPriceManwon > 0 && (
                      <span className="shrink-0 t-sub font-bold text-text-2">
                        {/* [967 · 31] 단지 허브와 같은 "eok1" 얼굴 — 값은 bigint 라 만 분기 반올림 무영향 */}
                        {formatKrwManwon(c.avgPriceManwon, { style: "eok1" })}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 로딩 */}
      {hasQuery && busy && total === 0 && (
        <div className="mt-6 text-center t-body text-text-3">검색 중…</div>
      )}

      {/* [1008 · 리뷰 B] 검색어가 너무 길다 — 장애도 결과 없음도 아니다 */}
      {hasQuery && !busy && notice && (
        <div role="status" className="mt-8 text-center t-section text-ink">
          {notice}
        </div>
      )}

      {/* 조회 실패 — "없음"이 아니라 "못 불러왔음"으로 적는다 */}
      {hasQuery && !busy && !notice && failed.length > 0 && (
        <div className="mt-8 flex flex-col items-center gap-2 text-center">
          <div className="t-section text-ink">
            {failed.join("·")}검색 결과 불러오기 실패
          </div>
          <div className="t-sub text-text-3">잠시 후 다시 시도해 주세요.</div>
        </div>
      )}

      {/* 빈 결과 + A8 대안 단지 제안 */}
      {noResults && (
        <div className="mt-8 flex flex-col items-center gap-2 text-center">
          {/* [1008 · S] 결과 없음 — 사실 한 줄 + 다음 할 일(띄어 쓰는 요령). 예전 문구("검색 결과가 없어요")는
              무엇을 바꿔 쳐야 하는지 말해 주지 않았다 — 결과 없음 82% 의 대부분이 띄어쓰기·괄호 차이였다. */}
          {filterMode ? (
            <>
              <div className="break-words t-section text-ink">조건에 맞는 단지 없음</div>
              <div className="break-words t-sub text-text-3">조건 칩을 줄이면 결과가 나올 수 있어요</div>
            </>
          ) : (
            <>
              <div className="break-words t-section text-ink">{noMatchTitle(q.trim())}</div>
              {/* [1230 · D7] 안내 두 줄(요령 · 예시) → 요령 한 줄. "매물·임장노트·이웃 이야기·뉴스에도 없음" 줄은 걷는다(결과 없음 제목이 이미 말한다) */}
              <div className="break-words t-sub text-text-3">{NO_MATCH_HINT}</div>
            </>
          )}

          {/* 항목 13 — 막다른 화면 금지: 결과가 없어도 다음 행동은 있어야 한다.
              지도는 텍스트 매칭이 아니라 위치 탐색이라 같은 검색어로도 찾아질 수
              있고, 둘러보기·실거래 허브는 검색어 없이 시작하는 대안 경로다. */}
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Link
              href={`/map?q=${encodeURIComponent(q.trim())}`}
              onClick={() => saveRecent(q)}
              className="chip border border-line bg-surface px-3.5 py-2 t-sub font-bold text-ink"
            >
              지도에서 찾기
            </Link>
            <Link
              href="/complex/browse"
              className="chip border border-line bg-surface px-3.5 py-2 t-sub font-bold text-text-2"
            >
              단지 둘러보기
            </Link>
            <Link
              href="/tx"
              className="chip border border-line bg-surface px-3.5 py-2 t-sub font-bold text-text-2"
            >
              실거래가 허브
            </Link>
          </div>

          {suggestions.length > 0 && (
            <div className="mt-5 w-full max-w-[520px] text-left">
              {/* [1222 · 22] 제목 한 줄 "혹시 이 단지?" · 최대 5곳 — 후보는 API(토큰 완화 + 다시 묻기 · lib/search/fuzzy-suggest)가 닮음 순으로 준다 */}
              <div className="mb-2 px-1 t-body font-bold text-ink">
                혹시 이 단지?{" "}
                <span className="t-caption font-semibold text-text-3">이름이 비슷한 단지</span>
              </div>
              <div className="flex flex-col gap-2">
                {suggestions.slice(0, SUGGEST_SHOWN).map((c) => (
                  <Link
                    key={c.id}
                    href={complexHrefFromId(c.id)}
                    className="card tile flex items-center justify-between gap-3 rounded-2xl px-4 py-3 no-underline"
                  >
                    <div className="min-w-0">
                      <div className="truncate t-section text-ink">
                        {c.name}
                      </div>
                      {c.region && (
                        <div className="truncate t-sub text-text-3">{complexMetaLine(c)}</div>
                      )}
                    </div>
                    <span className="shrink-0 t-body text-on-dark-muted">›</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* #413 — 커버리지 수요 수집: 무결과를 그냥 보내지 않고 확장 우선순위
              데이터로 바꾼다. 유사 단지 제안이 있어도 함께 보여준다(제안이
              틀렸을 수 있고, 지역 검색은 제안 자체가 안 뜬다). */}
          <CoverageRequestCard query={q.trim()} />
        </div>
      )}

      {/* [1026d] 지역 — 누르면 그 지역(거래 많은 순)을 다시 찾는다 */}
      {hasQuery && !notice && shownAreas.length > 0 && (
        <section className="rise-in card rounded-2xl p-[18px] max-md:p-3.5" aria-label="지역">
          <div className="mb-1 t-body font-bold text-ink">
            지역 <span className="text-text-3">{shownAreas.length}</span>
          </div>
          <div className="lq-panel mt-1 flex flex-col divide-y" data-tone="blue">
            {shownAreas.map((a) => (
              /* [1094 · 기능] 동 줄은 두 갈래 — 단지 보기(범위 검색) · 실거래(법정동 실거래 화면 /dong · 1083). 구 · 시 줄은 전처럼 하나 */
              <div key={a.key} className="flex items-stretch gap-2">
                <button
                  type="button"
                  onClick={() => runSearch(a.q)}
                  className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 py-2.5 text-left transition-colors hover:text-primary"
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-bg text-text-2">
                    <Icon name="pin" size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate t-body font-bold text-ink">
                      <Hl text={a.label} q={settledQuery} />
                    </span>
                    <span className="block truncate t-caption text-text-3">{areaDetail(a)}</span>
                  </span>
                  <span className="shrink-0 t-sub font-semibold text-text-2">단지 보기 ›</span>
                </button>
                {a.href && (
                  <Link
                    href={a.href}
                    className="inline-flex min-h-10 shrink-0 items-center self-center rounded-full border border-line px-3 t-sub font-bold text-ink no-underline hover:border-primary hover:text-primary"
                  >
                    실거래 ›
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 그룹별 결과 섹션 */}
      {hasQuery && total > 0 && (
        <div id="search-results" className="mt-1 flex flex-col gap-4">
          {/* [1007] 필터 줄 — 전체 + 결과가 있는 그룹(이야기·뉴스가 따로 선다). 40px 터치. */}
          {presentGroups.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="결과 종류">
              {[{ key: "all" as const, label: "전체", count: total }, ...presentGroups.map((g) => ({ key: g.key, label: g.label, count: g.rows.length }))].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  aria-pressed={filter === t.key}
                  onClick={() => setFilter(t.key)}
                  /* [1230 · D8] 고른 칸 = 파랑 테두리 + 연파랑 면 → 사이트 공용 선택 칩(잉크 채움 · .chip-active) */
                  className={`inline-flex min-h-10 items-center gap-1 rounded-full border px-3.5 py-2 t-sub font-bold ${
                    filter === t.key ? "chip-active" : "chip border-line bg-surface text-text-2"
                  }`}
                >
                  {t.label}
                  <span className={`t-caption font-semibold ${filter === t.key ? "opacity-70" : "text-text-3"}`}>{t.count}</span>
                </button>
              ))}
            </div>
          )}
          {/* [1196] 지역·조건 검색이면 지도도 — 소유자 2026-11-18 "이런 건 지도도 나오고 목록도 나오게" */}
          {(filter === "all" || filter === "complexes") && results.complexes.length > 1 && (
            <SearchResultMap
              rows={results.complexes}
              onPick={(id) => {
                saveRecent(q);
                router.push(hrefFor("complexes", id));
              }}
            />
          )}
          {visibleGroups
            .map((g) => (
              <section key={g.key} className="rise-in card rounded-2xl p-[18px] max-md:p-3.5">
                <header className="mb-1 flex items-center justify-between">
                  <div className="t-body font-bold text-ink">
                    {g.label}{" "}
                    <span className="text-text-3">
                      {g.key === "complexes" && intent?.total != null
                        ? `${intent.total.toLocaleString("ko-KR")}곳${intent.total > g.rows.length ? ` 중 ${g.rows.length}` : ""}`
                        : g.rows.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {g.key === "complexes" && (
                      <Link
                        href={`/map?q=${encodeURIComponent(q.trim())}`}
                        onClick={() => saveRecent(q)}
                        className="tap-line inline-flex min-h-[24px] items-center t-sub font-semibold text-text-2"
                      >
                        지도 ›
                      </Link>
                    )}
                    {/* [1030 · 2차] 폰 조작 검사: 43×20 → 세로 24px */}
                    <Link href={g.more} className="inline-flex min-h-[24px] items-center t-sub font-semibold text-text-2">
                      더 보기 ›
                    </Link>
                  </div>
                </header>
                {/* [1015 · 규칙 I] 행 목록은 리퀴드 판 — 단지 blue · 매물 mint · 임장노트 hanji(이야기 카드·뉴스 행은 제 재질 그대로) */}
                <div
                  className={
                    g.key === "news"
                      ? "news-list"
                      : g.key === "stories"
                        ? "mt-1 flex flex-col gap-2"
                        : "lq-panel mt-1 flex flex-col divide-y"
                  }
                  /* [1230 · D8] 묶음 판 색(단지 파랑 · 매물 민트 · 노트 한지) → 흰 카드 안 목록 한 꼴(plain — 카드 안에 액자를 또 두지 않는다) */
                  data-tone={g.key === "news" || g.key === "stories" ? undefined : "plain"}
                >
                  {g.rows.map((r) => {
                    const optId = `search-opt-${flatIndexOf.get(`${g.key}:${r.id}`) ?? ""}`;
                    const active = flatIndexOf.get(`${g.key}:${r.id}`) === activeIdx;
                    const onClick = () => {
                      saveRecent(q);
                      /* [937 검색] 그룹별 클릭 실측 — 어떤 결과 묶음이 실제로
                         쓰이는지 없이는 검색 개선의 다음 순서를 정할 수 없다. */
                      trackPlatformEvent({
                        eventName: "search_result_click",
                        source: "client",
                        campaign: "funnel",
                        metadata: { group: g.key, query: q.trim().slice(0, 80) },
                      });
                    };
                    if (r.story) {
                      /* [1007] 이야기 — .story-card 축약: 머리글자 · 작성자 · 동네 배지 · 제목 · 댓글 */
                      const author = r.story.author.trim() || "이웃";
                      return (
                        <Link
                          key={r.id}
                          id={optId}
                        aria-current={active ? "true" : undefined}
                          href={hrefFor(g.key, r.id)}
                          onClick={onClick}
                          className={`story-card tile flex min-h-10 flex-col gap-1.5 px-3 py-2.5 no-underline ${
                            active ? "border-primary" : ""
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span className="story-avatar" aria-hidden="true">
                              {author.slice(0, 1)}
                            </span>
                            <span className="min-w-0 flex-1 truncate t-sub font-bold text-ink">{author}</span>
                            <span className="story-kind t-caption">이야기</span>
                          </span>
                          <span className="line-clamp-2 t-body font-bold leading-snug text-ink">
                            {highlightMatch(r.title, settledQuery)}
                          </span>
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 t-sub text-text-3">
                            {r.story.region && (
                              <span className="rounded-md bg-primary-soft px-1.5 py-px t-caption font-bold text-primary">
                                {r.story.region}
                              </span>
                            )}
                            {r.story.createdAt && (
                              <time dateTime={r.story.createdAt}>{relativeTimeLabel(r.story.createdAt)}</time>
                            )}
                            {typeof r.story.commentCount === "number" && (
                              <span className="inline-flex items-center gap-1">
                                <Icon name="messages-square" size={12} />
                                댓글 {r.story.commentCount}
                              </span>
                            )}
                          </span>
                        </Link>
                      );
                    }
                    if (r.complex) {
                      /* [1008 · S] 단지 — 이름(검색어 강조: 괄호·띄어쓰기 건너뜀) + [비슷한 이름] ·
                         둘째 줄 시군구 읍면동 · 세대수 · 6개월 거래(같은 이름 단지 가르기) */
                      return (
                        <div
                          key={r.id}
                          className={`flex items-center gap-2 ${active ? "-mx-1.5 bg-primary-soft px-1.5" : ""}`}
                        >
                        <Link
                          id={optId}
                        aria-current={active ? "true" : undefined}
                          href={hrefFor(g.key, r.id)}
                          onClick={onClick}
                          className="flex min-h-10 min-w-0 flex-1 flex-col gap-0.5 py-2.5 transition-colors hover:text-primary"
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="min-w-0 truncate t-body font-bold text-ink">
                              <Hl text={r.title} q={nameHighlightQuery(settledQuery, intent)} />
                            </span>
                            {r.complex.fuzzy && <FuzzyBadge />}
                            {(() => {
                              /* [1026d] 평균 매매가 — 면적 조건이면 그 면적의 평균 */
                              const v = r.complex.bandPriceManwon ?? r.complex.avgPriceManwon;
                              return v != null && v > 0 ? (
                                <span className="ml-auto shrink-0 t-sub font-bold text-text-2">
                                  <span className="mr-1 t-caption font-medium text-text-3">
                                    {r.complex.bandPriceManwon != null ? "그 면적 평균" : "평균"}
                                  </span>
                                  {formatKrwManwon(v, { style: "eok1" })}
                                </span>
                              ) : null;
                            })()}
                          </span>
                          {/* [1196] 둘째 줄 하나로 — 동 · 준공 · 6개월 거래(소유자 2026-11-18 "목록은 간결하고 심플하게") */}
                          <span className="truncate t-caption text-text-3">{compactComplexLine(r.complex)}</span>
                        </Link>
                        {/* [1249 · 디자인 8] 줄 오른쪽 "노트 쓰기"를 걷었다 — 결과 스무 줄마다 같은 글자가 반복됐다(운영 캡처).
                            노트 쓰기는 단지 화면(하단 바 · 레일)과 탭바 가운데 "기록"이 맡는다. 줄 전체가 단지 화면 링크 하나 */}
                        </div>
                      );
                    }
                    if (r.news) {
                      /* [1007] 뉴스 — .news-row 축약: 출처 · 시각 → 제목. 카드가 아니라 구분선 행 */
                      return (
                        <Link
                          key={r.id}
                          id={optId}
                        aria-current={active ? "true" : undefined}
                          href={hrefFor(g.key, r.id)}
                          onClick={onClick}
                          className={`news-row min-h-10 no-underline ${active ? "-mx-1.5 bg-primary-soft px-1.5" : ""}`}
                        >
                          <span className="flex min-w-0 flex-col gap-0.5">
                            <span className="news-row__meta">
                              <span className="news-source">{r.news.source}</span>
                              {r.news.publishedAt && (
                                <time dateTime={r.news.publishedAt}>{relativeTimeLabel(r.news.publishedAt)}</time>
                              )}
                            </span>
                            <span className="news-row__title line-clamp-2">
                              {highlightMatch(r.title, settledQuery)}
                            </span>
                          </span>
                          <span aria-hidden="true" />
                        </Link>
                      );
                    }
                    return (
                      <Link
                        key={r.id}
                        id={optId}
                        aria-current={active ? "true" : undefined}
                        href={hrefFor(g.key, r.id)}
                        onClick={onClick}
                        className={`flex items-center justify-between gap-3 py-2.5 transition-colors hover:text-primary ${
                          active ? "-mx-1.5 bg-primary-soft px-1.5" : ""
                        }`}
                      >
                        {r.note && (
                          /* [1015 · 규칙 H] 40px 정사각 썸네일 — 고른 템플릿 → 첫 사진 → 단색 칸 */
                          <span
                            className="h-10 w-10 shrink-0 overflow-hidden rounded-lg"
                            style={r.note.cover ? undefined : { background: seedGradient(r.note.seed) }}
                            aria-hidden="true"
                          >
                            {/* [1253 · 18] 40px 칸에 원본(1080×1350 PNG · 장당 0.2~1MB · 다섯 장 3.2MB)을 그대로 받던 것 —
                                CoverImage 가 /_next/image 변환 후보(sizes 40px → 48·96·128w, AVIF/WebP · 장당 몇 KB)만 내려보낸다.
                                변환이 죽으면 원본 한 번 → 그것도 죽으면 같은 단색 칸 */}
                            {r.note.cover && (
                              <CoverImage
                                src={r.note.cover}
                                sizes="40px"
                                imgClassName="block h-10 w-10 object-cover"
                                fallback={<span className="block h-full w-full" style={{ background: seedGradient(r.note.seed) }} />}
                              />
                            )}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate t-body font-bold text-ink">
                          {highlightMatch(r.title, settledQuery)}
                        </span>
                        {r.meta && (
                          <span className="shrink-0 t-sub t-num">{r.meta}</span>
                        )}
                      </Link>
                    );
                  })}
                </div>
                {g.key === "complexes" && watchTarget && (
                  <WatchAlertCta variant="strip" source="search" complexId={watchTarget.id} complexName={watchTarget.name} />
                )}
                {/* [1026d 보강] 같은 조건으로 다음 20곳 */}
                {g.key === "complexes" && canMore && (
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={moreBusy}
                    className="btn-outline mt-2.5 min-h-[40px] w-full rounded-xl t-sub font-bold"
                  >
                    {moreBusy
                      ? "불러오는 중…"
                      : moreFailed
                        ? "다시 불러오기"
                        : `단지 ${Math.min(20, (intent?.total ?? 0) - results.complexes.length)}곳 더 보기 (${results.complexes.length.toLocaleString("ko-KR")} / ${(intent?.total ?? 0).toLocaleString("ko-KR")})`}
                  </button>
                )}
              </section>
            ))}
        </div>
      )}
    </div>
  );
}
