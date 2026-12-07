"use client";

/* 공매·경매 목록 (2026-08-10 ISR 전환, 사용량 절감 8차)
 *
 * 다른 목록과 다른 제약: 진행 물건 1,130건 > 페치 상한 200 — 전량을 내려보내
 * 클라이언트에서 거르면 필터 결과가 조용히 축소된다(DB 필터는 전체에서 거른다,
 * 실측). 그래서 구조가 셋으로 갈린다:
 *   · 기본 화면(파라미터 없음, 봇이 치는 URL): 서버가 내려준 initialItems —
 *     SSR HTML 에 전부 실린다. 페이지는 ISR(10분).
 *   · 필터(usage·gu): /api/auctions 를 fetch — DB 가 전체에서 거른 결과.
 *     API 는 조합별로 CDN 캐시(s-maxage=600)라 함수 호출이 조합당 10분에 1회.
 *   · (경매 탭은 2026-08-22 폐지 — 개선 #23. ?source=court 구 링크는 온비드로 수렴)
 *
 * 시각 파생값(D-day·진행/마감 분리·캘린더)은 builtAtMs(서버 렌더 시각)로
 * SSR/하이드레이션을 일치시키고, 마운트 후 실제 현재 시각으로 재계산한다 —
 * 예전 force-dynamic 판은 요청 시각, ISR 판은 조회 시각 기준이라 더 신선하다.
 *
 * useSearchParams 금지(프리렌더 HTML 소실 — /town/news 실측). 필터 상태는
 * 마운트 후 location.search + popstate, 칩은 얕은 pushState.
 */

import { auctionDisplayName } from "@/lib/onbid/display-name";
import Link from "@/app/components/IntentLink";
import { HScroll } from "@/app/components/HScroll";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Explain } from "@/app/components/explain/Explain";
import { MiniBar } from "@/app/components/compact/MiniBar";
import { PopupSheet } from "@/app/components/PopupSheet";
import type { AuctionApiItem } from "@/app/api/auctions/route";
import { sigunguDistribution } from "@/lib/onbid/region-summary";
import { FooterNote } from "@/app/components/FooterNote";
import { AUCTION_DEFAULT_SIDO } from "@/lib/onbid/sido";

/* ── lib/onbid/store 는 server-only(supabase) 를 끌고 와 값 import 불가.
      아래 둘은 원본(lib/onbid/store.ts)에서 복제 — 의미 변경 금지. ── */
const AUCTION_USAGE_FILTERS: { key: string; label: string; match: string[] }[] = [
  { key: "apt", label: "아파트", match: ["아파트"] },
  { key: "officetel", label: "오피스텔", match: ["오피스텔"] },
  { key: "villa", label: "빌라·연립", match: ["다세대", "연립", "빌라"] },
  { key: "house", label: "단독·다가구", match: ["단독", "다가구"] },
  { key: "land", label: "토지", match: ["대지", "토지", "전", "답", "임야"] },
  { key: "comm", label: "상가·업무", match: ["상가", "근린", "業務", "업무", "사무"] },
];
function isPastBidEnd(bidEnd: string | null, now: Date): boolean {
  if (!bidEnd) return false;
  const digits = bidEnd.replace(/\D/g, "");
  if (digits.length < 8) return false;
  const y = Number(digits.slice(0, 4));
  const mo = Number(digits.slice(4, 6));
  const da = Number(digits.slice(6, 8));
  if (!y || !mo || !da) return false;
  const end = new Date(y, mo - 1, da);
  if (Number.isNaN(end.getTime())) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return end.getTime() < today.getTime();
}

/* ── 포맷·파생 헬퍼 (page.tsx 에서 이동, now 를 인자로 받게만 바꿈) ── */
function fmtKrw(won: number | null): string {
  if (!won || won <= 0) return "—";
  const eok = won / 100_000_000;
  if (eok >= 1) return `${eok >= 10 ? eok.toFixed(1) : eok.toFixed(2)}억`;
  return `${Math.round(won / 10_000).toLocaleString()}만`;
}
function fmtDt(v: string | null): string {
  if (!v || v.length < 8) return "—";
  return `${v.slice(0, 4)}.${v.slice(4, 6)}.${v.slice(6, 8)}`;
}
/* [1075] 처음~끝 날짜 — 같은 해면 뒤의 해를, 같은 달이면 달까지 줄인다(2026.10.19~21 · 2026.10.19~11.02 · 2026.12.30~2027.01.05) */
function fmtDtRange(a: string, b: string): string {
  if (a.length < 8 || b.length < 8) return `${fmtDt(a)}~${fmtDt(b)}`;
  if (a === b) return fmtDt(a);
  if (a.slice(0, 6) === b.slice(0, 6)) return `${fmtDt(a)}~${b.slice(6, 8)}`;
  if (a.slice(0, 4) === b.slice(0, 4)) return `${fmtDt(a)}~${b.slice(4, 6)}.${b.slice(6, 8)}`;
  return `${fmtDt(a)}~${fmtDt(b)}`;
}
function parseDigitsDate(v: string | null): Date | null {
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const y = Number(digits.slice(0, 4));
  const mo = Number(digits.slice(4, 6));
  const da = Number(digits.slice(6, 8));
  if (!y || !mo || !da) return null;
  const d = new Date(y, mo - 1, da);
  return Number.isNaN(d.getTime()) ? null : d;
}
function ddayFrom(v: string | null, now: Date): { label: string; urgent: boolean } | null {
  const target = parseDigitsDate(v);
  if (!target) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (diff < 0) return null;
  if (diff === 0) return { label: "D-DAY", urgent: true };
  return { label: `D-${diff}`, urgent: diff <= 3 };
}

function usageDistribution(
  items: { usage: string | null }[],
): { label: string; count: number }[] {
  return AUCTION_USAGE_FILTERS.map((f) => ({
    label: f.label,
    count: items.filter((it) => {
      const u = it.usage;
      if (!u || f.match.length === 0) return false;
      const lower = u.toLowerCase();
      /* 서버(lib/onbid/store.ts)와 동일 규칙: 한 글자("전"·"답")는 정확일치 —
         %전% 부분일치는 "전시장"류를 토지로 세는 과매칭이었다(2026-08-22). */
      return f.match.some((m) =>
        m.length === 1 ? u.trim() === m : lower.includes(m.toLowerCase()),
      );
    }).length,
  }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
}

type CalCell = { day: number; muted: boolean; mark: boolean };
function buildCalendar(
  dates: (string | null)[],
  now: Date,
): { monthLabel: string; cells: CalCell[] } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const parsed = dates.map(parseDigitsDate).filter((d): d is Date => d !== null);
  const future = parsed
    .filter((d) => d.getTime() >= today.getTime())
    .sort((a, b) => a.getTime() - b.getTime());
  const anchor = future.length > 0 ? future[0] : today;
  const year = anchor.getFullYear();
  const month = anchor.getMonth();

  const marked = new Set<number>();
  for (const d of parsed) {
    if (d.getFullYear() === year && d.getMonth() === month) marked.add(d.getDate());
  }

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: CalCell[] = [];
  for (let i = firstWeekday; i > 0; i--) {
    cells.push({ day: prevMonthDays - i + 1, muted: true, mark: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, muted: false, mark: marked.has(d) });
  }
  let trail = 1;
  while (cells.length % 7 !== 0) cells.push({ day: trail++, muted: true, mark: false });
  /* 연도 포함(2026-08-22) — 앵커가 내년 첫 마감월일 수 있는데 "3월"만 적으면
     올해 3월로 읽힌다. 올해가 아닐 때만 연도를 붙여 소음을 줄인다. */
  const yearPrefix = year === now.getFullYear() ? "" : `${year}년 `;
  return { monthLabel: `${yearPrefix}${month + 1}월`, cells };
}

type AuctionCardData = {
  key: string;
  href: string;
  name: string;
  region: string;
  usage: string | null;
  status: string | null;
  targetDate: string | null;
  dday: { label: string; urgent: boolean } | null;
  minBidValue: string;
  appraisalValue: string;
  /** [1038 · 19] 최저입찰가 ÷ 감정가(%) — 둘 다 있을 때만 */
  bidRatio: number | null;
  dateValue: string;
  /** [1213 간결] 폰 한 줄의 마감일 — 올해면 MM.DD, 아니면 YY.MM.DD */
  dayShort: string;
};

const ONBID_SEARCH_URL =
  "https://www.onbid.co.kr/op/cltrpbancinf/toppagemng/unfsrch/UnfSrchController/mvmnUnfSrchClg.do";
function onbidSearchHref(a: AuctionApiItem): string {
  const keyword = a.cltrMngNo ?? a.onbidCltrno;
  if (!keyword) return "https://www.onbid.co.kr";
  const params = new URLSearchParams({ swd: keyword, srvcDiv: "search", bfhdDiv: "Y" });
  return `${ONBID_SEARCH_URL}?${params.toString()}`;
}

function onbidToCard(a: AuctionApiItem, now: Date): AuctionCardData {
  return {
    key: a.externalKey,
    href: onbidSearchHref(a),
    name: auctionDisplayName(a.name, a.usage) || "물건",
    region: [a.sido, a.sigungu, a.emd].filter(Boolean).join(" "),
    usage: a.usage,
    status: a.status,
    targetDate: a.bidEnd,
    dday: ddayFrom(a.bidEnd, now),
    minBidValue: fmtKrw(a.minBidKrw),
    appraisalValue: fmtKrw(a.appraisalKrw),
    bidRatio: a.minBidKrw && a.appraisalKrw && a.appraisalKrw > 0 ? Math.round((a.minBidKrw / a.appraisalKrw) * 100) : null,
    dateValue: fmtDt(a.bidEnd),
    dayShort: shortDay(a.bidEnd, now),
  };
}

/* [개선 #23] SourceTabs·CourtAuctionPlaceholder 제거 — 경매 탭 폐지(위 주석). */

/* [1063 · 표·그래프] 물건 한 줄 — 예전에는 묶음마다 테두리 카드가 4~6장 쌓였다(장마다 3줄 + 오른쪽 버튼).
   이제 한 판 안 머리카락 선 줄이고, 줄 전체가 온비드 검색 링크다(폰 탭 면 40px).
   [1213 간결] 소유자 2026-11-29 "1줄 이상은 1줄로" — 보조 줄(소재지 · 감정가 · % · 입찰마감)을 걷고 한 줄:
   D-day · 물건 이름(말줄임) · 마감일(MM.DD) · 지역(이름에 없을 때만 시군구) | 최저 n억 · 감정가 대비 % 칩.
   감정가는 PC 표 칸 · 줄의 aria-label · title 에 그대로 있다(사실은 지우지 않는다 — 자리만). */
function shortDay(raw: string | null, now: Date): string {
  const v = (raw ?? "").replace(/\D/g, "");
  if (v.length < 8) return "—";
  return v.slice(0, 4) === String(now.getFullYear()) ? `${v.slice(4, 6)}.${v.slice(6, 8)}` : `${v.slice(2, 4)}.${v.slice(4, 6)}.${v.slice(6, 8)}`;
}
function shortRegion(region: string): string {
  const parts = region.trim().split(/\s+/).filter(Boolean);
  return parts[1] ?? parts[0] ?? "";
}
/* [1247] 물건명이 "대구광역시 수성구 …" 처럼 시도 전체 이름으로 시작해 폰 한 줄이 "대구광역시 수성…" 에서 잘렸다
   (줄마다 같은 글자 — 어느 동 · 몇 번지인지가 안 보였다). 보이는 글만 "대구 수성구 …" 로 줄인다 — 원문은 title · aria-label 에 그대로. */
const SIDO_SHORT: readonly [string, string][] = [
  ["서울특별시", "서울"], ["부산광역시", "부산"], ["대구광역시", "대구"], ["인천광역시", "인천"],
  ["광주광역시", "광주"], ["대전광역시", "대전"], ["울산광역시", "울산"], ["세종특별자치시", "세종"],
  ["경기도", "경기"], ["강원특별자치도", "강원"], ["강원도", "강원"], ["충청북도", "충북"], ["충청남도", "충남"],
  ["전북특별자치도", "전북"], ["전라북도", "전북"], ["전라남도", "전남"], ["경상북도", "경북"], ["경상남도", "경남"],
  ["제주특별자치도", "제주"],
];
export function shortAuctionName(name: string): string {
  const t = name.trim();
  for (const [full, short] of SIDO_SHORT) {
    if (t.startsWith(full + " ")) return short + t.slice(full.length);
  }
  return t;
}
function AuctionLine({ c }: { c: AuctionCardData }) {
  const region = c.region && !nameHasRegion(c.name, c.region) ? shortRegion(c.region) : "";
  /* [1253 · 35] 한 줄 목록에서 물건 이름이 7자 안팎에서 잘려 지번 · 호수가 안 보였다(폰 24곳) — 두 줄로 나눈다.
     1줄: 마감 배지 + 물건 이름(끝까지 · 줄바꿈) · 2줄: 마감일 · 지역 | 최저가 · 감정가 대비 %.
     [1253 · 43] aria-label(사실 한 줄 — 온비드 검색)을 뺐다 — 보이는 글과 낭독 이름이 달랐다. 이름 = 보이는 글 + 화면에 없는 사실(sr-only) */
  const hidden = ` · ${c.usage ?? "용도 미상"} · 감정가 ${c.appraisalValue} · 입찰마감 ${c.dateValue} · 온비드 검색(새 창)`;
  return (
    <a
      href={c.href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-[40px] flex-col gap-1 py-2.5 no-underline"
    >
      <span className="flex min-w-0 items-baseline gap-1.5">
        {c.dday && (
          /* [970 · B-35] 좁은 카드에서 "D-17"이 두 줄로 꺾였다 — 줄바꿈·수축 금지
             [1104] 임박 = bg-danger-fill(테마 고정) — bg-danger 는 다크에서 #ff6b6b 로 밝아져 흰 "D-DAY" 가 2.77:1(실측 · 폰 목록 전 줄) */
          <span
            className={`shrink-0 whitespace-nowrap rounded-md chip-pad t-caption font-bold text-white ${
              c.dday.urgent ? "bg-danger-fill" : "bg-primary"
            }`}
          >
            {c.dday.label}
          </span>
        )}
        <span className="min-w-0 t-body font-bold text-ink [overflow-wrap:anywhere]">{shortAuctionName(c.name)}</span>
      </span>
      <span className="flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 truncate t-caption tabular-nums text-text-3">
          {c.dayShort}
          {region ? ` · ${region}` : ""}
        </span>
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
          <b className="t-num t-sub text-primary">최저 {c.minBidValue}</b>
          {/* [1038 · 19] 감정가 대비 최저입찰가 % — 낮을수록 유찰이 쌓인 물건(70% 미만 빨강 · 90% 미만 노랑)
              [1104] t-num → tabular-nums — 목록 판(divide-y)의 `.t-num { color: var(--lq-ink) }` 가 빨강·노랑을 덮어 전부 잉크로 그려졌다(실측) */}
          {c.bidRatio != null && (
            <span
              className={`rounded bg-bg px-1 t-caption font-bold tabular-nums ${
                c.bidRatio < 70 ? "text-danger" : c.bidRatio < 90 ? "text-warning" : "text-text-2"
              }`}
            >
              {c.bidRatio}%
            </span>
          )}
        </span>
      </span>
      <span className="sr-only">{hidden}</span>
    </a>
  );
}

/* [1030 · G6] 시도 칩 — 값은 온비드 소재지 시도 원문(DB sido 열과 같은 글자). 2026-10-04 진행 물건이 있는 시도 7곳. */
const AUCTION_SIDO_CHIPS: readonly { value: string; label: string }[] = [
  { value: "서울특별시", label: "서울" },
  { value: "경기도", label: "경기" },
  { value: "인천광역시", label: "인천" },
  { value: "부산광역시", label: "부산" },
  { value: "대구광역시", label: "대구" },
  { value: "울산광역시", label: "울산" },
  { value: "대전광역시", label: "대전" },
];

/* [1248 · 사용자 친화] 첫 화면 기본 = 수도권(서울 · 경기 · 인천). 전국 마감 임박순 200건은 지방 물건이 앞을 채워
   수도권 이용자(가입자 관심 지역 대부분)가 첫 화면에서 볼 물건이 적었다. 전국은 칩 한 번(주소 ?sido=전국).
   마지막으로 고른 칩은 이 기기에 기억한다 — 다음 방문 첫 화면이 그 지역이다(주소에 sido 가 있으면 주소가 이긴다). */
const AUCTION_ALL_SIDO = "전국";
const SIDO_PREF_KEY = "nz-auction-sido";

/** 시도 칩 이름("서울특별시" → "서울" · "수도권" 그대로) */
function sidoChipLabel(sido: string): string {
  return AUCTION_SIDO_CHIPS.find((x) => x.value === sido)?.label ?? sido;
}

/* 필터 상태 — source 필드는 구 딥링크 호환용으로 남긴다(값은 이제 "onbid" 고정) · sido null = 전국 */
type Filter = { usage: string | null; gu: string | null; sido: string | null; source: "onbid" | "court" };

function pushFilterUrl(f: Filter) {
  const url = new URL(window.location.href);
  const sp = url.searchParams;
  if (f.usage) sp.set("usage", f.usage);
  else sp.delete("usage");
  if (f.gu) sp.set("gu", f.gu);
  else sp.delete("gu");
  /* [1030 · G6] 시도는 시군구 없이도 선다(시도 칩 줄) · [1248] 기본(수도권)은 주소에 적지 않고, 전국은 적는다 */
  if (f.sido === AUCTION_DEFAULT_SIDO) sp.delete("sido");
  else sp.set("sido", f.sido ?? AUCTION_ALL_SIDO);
  sp.delete("source"); // 경매 탭 폐지(#23) — 구 파라미터는 지운다
  window.history.pushState(null, "", url);
}

type Fetched =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ok"; items: AuctionApiItem[]; activeTotal: number; matchTotal: number }
  | { state: "error" };

/** [1084 · D-054] 물건명(온비드 "물건명" = 대개 소재지 전체)에 지역의 첫 토막(시·도)이 이미 들어 있는가 */
export function nameHasRegion(name: string, region: string): boolean {
  const head = region.trim().split(/\s+/)[0];
  return head.length > 0 && name.includes(head);
}

export function AuctionsClient({
  initialItems,
  initialActiveTotal,
  initialMatchTotal,
  builtAtMs,
  adSlot,
}: {
  initialItems: AuctionApiItem[];
  initialActiveTotal: number;
  /** [1248] 첫 목록(수도권) 조건의 진행·예정 건수(DB 집계) */
  initialMatchTotal: number | null;
  /** 서버 렌더 시각 — SSR/하이드레이션의 시간 파생값을 일치시키는 기준 */
  builtAtMs: number;
  /** 서버 조각 — AdSlot 은 server-only 의존이라 여기서 못 그린다 */
  adSlot: ReactNode;
}) {
  const [f, setF] = useState<Filter>({ usage: null, gu: null, sido: AUCTION_DEFAULT_SIDO, source: "onbid" });
  const [fetched, setFetched] = useState<Fetched>({ state: "idle" });
  const [nowMs, setNowMs] = useState(builtAtMs);
  /* 표 표시 상한(2026-08-22) — "실데이터 1,130건" 헤더 아래 24행에서 뚝 끊기고
     끝이었다(페이지네이션 없음). 더보기로 48행씩 연다. 필터를 바꾸면 목록이
     새로 오므로 상한도 처음으로 되돌린다. */
  const [rowCap, setRowCap] = useState(24);

  useEffect(() => {
    setNowMs(Date.now());
    const read = () => {
      const p = new URLSearchParams(window.location.search);
      const u = (p.get("usage") ?? "").trim();
      const g = (p.get("gu") ?? "").trim();
      const sd = (p.get("sido") ?? "").trim();
      const gu = /^[가-힣]{1,10}( [가-힣]{1,10})?$/.test(g) ? g : null; // [941] "성남시 분당구" 공백 1칸 허용
      /* [1248] 주소에 sido 가 없으면 이 기기에 기억한 칩 → 없으면 수도권. "전국" 은 null */
      let pref: string | null = null;
      try {
        pref = window.localStorage.getItem(SIDO_PREF_KEY);
      } catch {
        /* 저장소 불가 — 기본값 */
      }
      const raw = sd || (pref && /^[가-힣]{2,10}$/.test(pref) ? pref : "") || AUCTION_DEFAULT_SIDO;
      setF({
        usage: AUCTION_USAGE_FILTERS.some((x) => x.key === u) ? u : null,
        gu,
        // [1028] 한글 2~10자 · [1030] 시군구 없이도 받는다(시도 칩)
        sido: raw === AUCTION_ALL_SIDO ? null : /^[가-힣]{2,10}$/.test(raw) ? raw : AUCTION_DEFAULT_SIDO,
        source: "onbid", // 경매 탭 폐지(#23)
      });
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  /* 필터가 걸리면 DB 필터 결과를 API 로 받아온다(전체 1,130건 대상 — 축소 없음).
     [1248] 서버가 처음 그린 목록 = 수도권 · 조건 없음 — 그때만 받아 둔 목록을 쓰고, 전국(sido null)은 API 로 받는다 */
  const isInitial = !f.usage && !f.gu && f.sido === AUCTION_DEFAULT_SIDO;
  const filterKey = isInitial ? null : `${f.usage ?? ""}|${f.gu ?? ""}|${f.sido ?? ""}`;
  useEffect(() => {
    if (!filterKey) {
      setFetched({ state: "idle" });
      return;
    }
    let alive = true;
    setFetched({ state: "loading" });
    const sp = new URLSearchParams();
    const [u, g, sd] = filterKey.split("|");
    if (u) sp.set("usage", u);
    if (g) sp.set("gu", g);
    if (sd) sp.set("sido", sd);
    fetch(`/api/auctions?${sp.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { ok: boolean; items?: AuctionApiItem[]; activeTotal?: number; matchTotal?: number }) => {
        if (!alive) return;
        if (d.ok && Array.isArray(d.items)) {
          setFetched({ state: "ok", items: d.items, activeTotal: d.activeTotal ?? 0, matchTotal: d.matchTotal ?? d.items.length });
          setNowMs(Date.now());
        } else setFetched({ state: "error" });
      })
      .catch(() => {
        if (alive) setFetched({ state: "error" });
      });
    return () => {
      alive = false;
    };
  }, [filterKey]);

  const set = (patch: Partial<Filter>) => {
    const next = { ...f, ...patch };
    setF(next);
    setRowCap(24); // 새 조건 = 새 목록 — 표 상한도 처음부터
    pushFilterUrl(next);
    /* [1248] 시도 칩을 고르면 이 기기에 기억한다(다음 방문 첫 화면) */
    if ("sido" in patch) {
      try {
        window.localStorage.setItem(SIDO_PREF_KEY, next.sido ?? AUCTION_ALL_SIDO);
      } catch {
        /* 저장소 불가 — 이번 방문만 */
      }
    }
  };

  const usingFetched = filterKey !== null && fetched.state === "ok";
  const items = usingFetched ? fetched.items : initialItems;
  const activeTotal = usingFetched ? fetched.activeTotal : initialActiveTotal;
  /* [1028] 조건에 맞는 진행·예정 건수(DB 집계) — 목록은 마감 임박순 200건까지만 온다 */
  const matchTotal = usingFetched ? fetched.matchTotal : isInitial ? initialMatchTotal : null;
  const fetchFailed = filterKey !== null && fetched.state === "error";
  const fetchLoading = filterKey !== null && (fetched.state === "loading" || fetched.state === "idle");

  const derived = useMemo(() => {
    const now = new Date(nowMs);
    const activeItems = items.filter((it) => !isPastBidEnd(it.bidEnd, now));
    const pastItems = items
      .filter((it) => isPastBidEnd(it.bidEnd, now))
      .sort((a, b) => (b.bidEnd ?? "").localeCompare(a.bidEnd ?? ""))
      .slice(0, 8);
    const cards = activeItems.map((a) => onbidToCard(a, now));
    const pastCards = pastItems.map((a) => onbidToCard(a, now));
    const dist = usageDistribution(activeItems);
    const guDist = sigunguDistribution(activeItems);
    const withDday = cards.filter((c) => c.dday !== null);
    /* [1063 · 표·그래프] 머리 숫자 — 지금 보이는 목록에서 **직접 센** 값만. 임박 건수는 묶음에 그리는 4장이 아니라 전체이고,
       마감 범위는 가진 입찰마감일의 처음·끝이다(없는 날짜를 만들지 않는다). */
    const urgentCount = withDday.filter((c) => c.dday?.urgent).length;
    const endDigits = cards
      /* [1084] 날짜 8자리만 — 시각까지 붙은 채 비교해 같은 날이 "2026.10.21~21"로 나왔다(운영 실측) */
      .map((c) => (c.targetDate ?? "").replace(/\D/g, "").slice(0, 8))
      .filter((d) => d.length >= 8)
      .sort();
    /* [1075] "2026.10.19~2026.10.21" 은 PC 넉 칸에서도 두 줄로 접혔다(실측) — 같은 해·달은 한 번만 적는다(fmtDtRange) */
    const endRange =
      endDigits.length > 0 ? fmtDtRange(endDigits[0], endDigits[endDigits.length - 1]) : null;
    const { monthLabel, cells } = buildCalendar(cards.map((c) => c.targetDate), now);
    return { cards, pastCards, dist, guDist, urgentCount, endRange, monthLabel, cells };
  }, [items, nowMs]);

  const { cards, pastCards, dist, guDist, urgentCount, endRange, monthLabel, cells } = derived;
  /* [1028] 요약 칸(지역별·용도별)의 기준 — 받은 목록이 전체(또는 조건 전체)보다 적을 때만 적는다 */
  const listTotal = f.usage || f.gu || f.sido ? matchTotal : activeTotal;
  const basisNote = listTotal != null && cards.length > 0 && cards.length < listTotal ? `표시 중 ${cards.length.toLocaleString()}건 기준` : null;
  const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

  /* [1253 · 35] 고른 칩에 칩의 기본 꼴(.chip — 둥근 끝 · 굵기 · 줄바꿈 금지)과 테두리가 빠져 있었다(chip-active 만) — 모양은 같고 색만 갈린다 */
  const chip = (on: boolean) =>
    `press chip border px-3 py-1.5 text-xs ${on ? "chip-active" : "border-line bg-surface text-text-2"}`;

  /* [개선 #23, 2026-08-22] 경매(법원) 탭 제거 — 결정 근거:
     대법원 법원경매정보는 공개 API 를 제공하지 않고, 동기화 코드는 소스 키
     미설정 스텁 상태였다(court_auctions 1행 실측). 상시 "준비 중" 탭은
     신뢰만 깎는다 — 탭을 내리고 아래 외부 링크 한 줄로 대체한다. 백엔드
     (store·sync·크론)는 소스가 생기는 날을 위해 남겨 둔다.
     구 딥링크(?source=court)는 온비드 화면으로 자연 수렴한다. */
  return (
    <>
      {/* [1030 · G6] 시도 칩 줄 — 기본 목록(마감 임박순 200건)이 전부 대전·대구라 서울·경기 이용자에게 보이는 물건이
          없었다(2026-10-04 운영 실측 · 진행 8,351건 중 서울 2,465). 시도만 고르면 /api/auctions?sido= 로 그 시도 전체에서
          마감 임박순 200건 · 지역별 요약도 그 시도 기준. 시군구를 고르면 시도는 그대로 두고 좁힌다. */}
      {/* [1215 · 27] 폰에서 시도 칩 두 줄 · 용도 칩 두 줄 → 각각 가로로 미는 한 줄(뉴스룸 지역 칩과 같은 꼴) · PC 는 줄바꿈 그대로 */}
      <div className="scroll-x-hidden-bar rise-in mb-2 flex items-center gap-1.5 max-md:-mx-3.5 max-md:overflow-x-auto max-md:px-3.5 md:flex-wrap [&>*]:shrink-0" role="group" aria-label="시도">
        <button
          type="button"
          onClick={() => set({ sido: AUCTION_DEFAULT_SIDO, gu: null })}
          aria-pressed={f.sido === AUCTION_DEFAULT_SIDO}
          className={chip(f.sido === AUCTION_DEFAULT_SIDO)}
        >
          수도권
        </button>
        <button
          type="button"
          onClick={() => set({ sido: null, gu: null })}
          aria-pressed={!f.sido}
          className={chip(!f.sido)}
        >
          전국
        </button>
        {AUCTION_SIDO_CHIPS.map((x) => (
          <button
            key={x.value}
            type="button"
            onClick={() => set({ sido: f.sido === x.value ? AUCTION_DEFAULT_SIDO : x.value, gu: null })}
            aria-pressed={f.sido === x.value}
            className={chip(f.sido === x.value)}
          >
            {x.label}
          </button>
        ))}
      </div>
      {/* 용도 필터 한 줄 — [1215 · 28] 단추(온비드 · 알림)는 이 줄에서 숫자 줄로 */}
      <div className="scroll-x-hidden-bar rise-in mb-3 flex items-center gap-1.5 max-md:-mx-3.5 max-md:overflow-x-auto max-md:px-3.5 md:flex-wrap [&>*]:shrink-0" role="group" aria-label="용도">
          <button
            type="button"
            onClick={() => set({ usage: null })}
            aria-pressed={!f.usage}
            /* [975] 예전엔 여기 style={{color:"#fff"}} 가 있었다. 962 에서 chip-active
               배경이 잉크 채움 → 한지(#F6F1E7)로 바뀌었는데 이 인라인만 남아서
               크림 위 흰 글자, 1.13:1 이 됐다. 색은 클래스가 정한다.
               [1253 · 35] 옆 칩들과 같은 chip() — 따로 적은 문자열이 고른 칩의 기본 꼴을 빠뜨렸다 */
            className={chip(!f.usage)}
          >
            전체
          </button>
          {AUCTION_USAGE_FILTERS.map((x) => (
            <button
              key={x.key}
              type="button"
              onClick={() => set({ usage: f.usage === x.key ? null : x.key })}
              aria-pressed={f.usage === x.key}
              /* [1030 · G6] 인라인 흰 글자 삭제 — chip-active 는 한지(크림) 바탕이라 고른 용도 칩 글자가 안 보였다("전체" 칩은 [975]에서 이미 뺐다) */
              className={chip(f.usage === x.key)}
            >
              {x.label}
            </button>
          ))}
      </div>

      {fetchFailed ? (
        /* 필터 조회 실패 — "0건"이 아니라 실패라고 말한다 */
        <div className="rise-in-1 card p-[var(--pad-card)]">
          <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center t-body text-text-3 max-md:py-6">
이 조건의 목록 불러오기 실패 · 잠시 후 다시{" "}
            <button
              type="button"
              onClick={() => set({ usage: null, gu: null, sido: AUCTION_DEFAULT_SIDO })}
              className="font-bold text-primary underline"
            >
              처음 목록 보기
            </button>
          </div>
        </div>
      ) : fetchLoading ? (
        <div className="rise-in-1 card p-[var(--pad-card)]">
          <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center t-body text-text-3">
            조건에 맞는 물건을 불러오는 중…
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 max-md:gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex flex-col gap-3">
            {/* a) [1063 · 표·그래프] 숫자 넉 칸 + 용도 막대 + 접기 한 판.
                예전에 이 자리는 42칸 달력이었고, 건수 문장은 그 위 한 줄, 용도 막대는 오른쪽 레일 맨 아래였다 —
                폰 첫 화면이 날짜 격자로 덮여 "지금 몇 건이 어떤 용도로 떠 있나"를 스크롤해야 알았다.
                달력은 표 아래로 내렸고(날짜 표시는 그대로), 숫자는 전부 받은 목록에서 센 값이다. */}
            {/* [1190] 숫자 석 칸 + 용도 막대 + 접기 한 판 → 한 줄. 소유자(2026-11-16): "다른 페이지들(동네이야기)도 같은 개선".
                입찰 중·예정 건수는 바로 아래 목록 머리("진행·예정 물건 N건")가 말한다 — 여기는 그 줄에 없는 둘(임박 · 마감 기간)만.
                용도 막대 · 기준 · 출처 · 면책은 문장 그대로 창 안으로. */}
            {/* [1215 · 28] 소유자 "1줄 이상은 1줄로 · 단추는 하나" — 단추 둘(온비드 바로가기 · 저장 검색으로 알림 받기) + 요약 석 줄
                (마감 임박 · 용도별 요약 · 출처 › · 진행·예정 물건 N건 · 마감 임박순 N건 표시) → **숫자 한 줄 + 단추 하나**.
                온비드 바로가기는 요약 창 안(출처 옆), 진행 · 조건 · 표시 건수는 같은 줄의 숫자로. */}
            <section className="rise-in-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1" aria-label="공매 물건 요약">
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 t-sub text-text-2">
                <span>
                  진행 <strong className="tabular-nums text-ink">{activeTotal.toLocaleString()}건</strong>
                </span>
                {f.usage || f.gu ? (
                  <span>
                    · 조건 <strong className="tabular-nums text-ink">{(matchTotal ?? cards.length).toLocaleString()}건</strong>
                  </span>
                ) : f.sido && matchTotal != null ? (
                  /* [1248] 시도 칩만 고른 상태(기본 수도권 포함) — 그 지역 건수 */
                  <span>
                    · {sidoChipLabel(f.sido)} <strong className="tabular-nums text-ink">{matchTotal.toLocaleString()}건</strong>
                  </span>
                ) : null}
                <span>
                  · D-3 <strong className="tabular-nums text-ink">{urgentCount.toLocaleString()}건</strong>
                </span>
                {endRange ? <span className="tabular-nums">· 마감 {endRange}</span> : null}
                <PopupSheet
                  title="용도별 요약 · 기준 · 출처"
                  className="tap-line inline-flex min-h-10 items-center t-sub font-bold text-primary md:min-h-8"
                  trigger="요약 ›"
                >
              {/* 용도별 요약 — 한 그래프에 한 단위(건)만. 값은 지금 받은 목록에서 센 수다 */}
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <h2 className="m-0 t-section font-bold text-ink">용도별 요약</h2>
                  {/* [1028] 이 건수는 지금 받은 목록(마감 임박순 최대 200건)에서 센 값이다 — 전체 건수로 읽히지 않게 기준을 적는다 */}
                  {basisNote && <span className="t-caption font-medium tabular-nums text-text-3">{basisNote}</span>}
                </div>
                {dist.length > 0 ? (
                  <MiniBar
                    className="mt-2"
                    rows={dist.map((d) => ({ label: d.label, value: d.count }))}
                    unit="건"
                    label="용도별 물건 수"
                  />
                ) : (
                  <p className="mt-2 t-caption text-text-3">표시할 용도 분포 없음</p>
                )}
              </div>

              <div className="mt-3 t-caption text-text-3">
                <span className="flex flex-wrap items-center gap-x-1">
                  <span>
                    온비드 입찰 중·예정 물건{" "}
                    <strong className="text-ink">{activeTotal.toLocaleString()}건</strong> · 한국자산관리공사 공공데이터
                  </span>
                  <Explain
                    title="공매 물건 자료"
                    body={[
                      "감정가·최저입찰가·입찰일정은 한국자산관리공사 온비드 공공데이터 기준이고 매일 갱신됩니다.",
                      "갱신 사이에 변경·취소될 수 있어 실제 입찰·명도 조건은 온비드(onbid.co.kr) 공고 원문이 우선합니다.",
                    ]}
                    how={[
                      "진행·예정 = 입찰 마감일이 오늘 이후인 물건. 마감 임박 = D-3 이내.",
                      "용도 분류(아파트·오피스텔·빌라·단독·토지·상가)는 온비드 용도 문자열을 그대로 묶은 것입니다.",
                    ]}
                    source="한국자산관리공사 온비드(공공데이터포털) · 매일 갱신"
                  />
                </span>
                {/* [1185] 아래에 따로 있던 "출처 · 면책" 접기를 여기로 합쳤다 — 문장은 그대로 */}
                {/* [1213 간결] 출처는 바로 위 줄 · 푸터에 있다 — 고지만 한 줄로 */}
                <span className="mt-1 block">참고용 · 권리분석 · 명도 · 입찰조건은 온비드 원문과 전문가 확인</span>
                {/* [1215 · 28] 머리 줄에 따로 서던 "온비드 바로가기 ↗" 단추 → 출처 옆 링크 한 줄 */}
                <a
                  href="https://www.onbid.co.kr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex min-h-10 items-center font-bold text-primary no-underline md:min-h-8"
                >
                  온비드 바로가기 ↗
                </a>
                {cards.length < (listTotal ?? cards.length) ? (
                  <span className="block">목록은 마감 임박순 {cards.length.toLocaleString()}건까지</span>
                ) : null}
              </div>
                </PopupSheet>
              </div>
              {/* 이 화면의 주 액션 하나(1063) — 필터를 걸어 둔 채 알림 */}
              <Link
                href="/my/watchlist?tab=searches"
                aria-label="저장 검색으로 알림 받기"
                className="btn-primary press inline-flex min-h-10 items-center rounded-full px-4 t-sub no-underline md:min-h-9"
              >
                알림 받기
              </Link>
            </section>

            {/* [1102 → 1103 · 같은 사실 한 번] "진행 중 물건" 6줄 · "마감 임박" 4줄 묶음을 걷었다 — 둘 다 바로 아래 목록(마감 임박순)의
                맨 윗줄들과 같은 물건이었다(운영: 표의 첫 4줄 = 임박 4줄). 폰은 그 줄 꼴(AuctionLine)을 목록 자체에 쓴다. */}
            {/* d) 진행·예정 물건 표 — [1215 · 28] 표 위 "진행·예정 물건 N건 · 마감 임박순 N건 표시" 줄은 위 숫자 한 줄(진행 · 조건)과 요약 창으로 합쳤다 */}
            {cards.length === 0 ? (
              <div className="rise-in-4 card p-[var(--pad-card)]">
                <div className="rounded-lg border border-line bg-surface px-4 py-12 text-center t-body text-text-3 max-md:py-6">
현재 조건의 진행·예정 공매 물건 없음
                </div>
              </div>
            ) : (
              /* [1015] 표 껍데기 = 리퀴드 판(sand — 공매 톤, 브리프 규칙 I)
                 [1103] 폰은 다섯 칸 표(560px · 옆으로 밀기) 대신 한 줄 목록(AuctionLine — 이름 · 용도 · 소재지 · 감정가 · 대비 % · 마감 · 최저가) */
              <>
              <section className="rise-in-4 card p-[var(--pad-card)] md:hidden" aria-label="진행·예정 물건">
                <div data-tone="plain" className="flex flex-col divide-y divide-line">
                  {cards.slice(0, rowCap).map((c) => (
                    <AuctionLine key={c.key} c={c} />
                  ))}
                </div>
                {cards.length > rowCap && (
                  <button
                    type="button"
                    onClick={() => setRowCap((n) => n + 48)}
                    className="press mt-2 min-h-10 w-full rounded-xl bg-bg py-2.5 text-center t-sub font-bold text-primary"
                  >
                    더보기 ({Math.min(rowCap, cards.length).toLocaleString()} / {cards.length.toLocaleString()}건)
                  </button>
                )}
              </section>
              <div data-tone="sand" className="max-md:hidden"><HScroll className="rise-in-4 lq-panel py-1">
                <div className="min-w-[560px]">
                  <div className="grid grid-cols-[1.9fr_.8fr_.8fr_.8fr_1fr] gap-2 border-b border-divider py-2 t-caption text-text-3">
                    <span>물건 · 소재지</span>
                    <span className="text-center">용도</span>
                    <span className="text-center">감정가</span>
                    <span className="text-center">최저가</span>
                    <span className="text-center">입찰마감</span>
                  </div>
                  {cards.slice(0, rowCap).map((c, i, arr) => (
                    <div
                      key={c.key}
                      className={`grid grid-cols-[1.9fr_.8fr_.8fr_.8fr_1fr] items-center gap-2 py-2.5 text-xs ${
                        i < arr.length - 1 ? "border-b border-divider" : ""
                      }`}
                    >
                      {/* [1253 · 35] 물건 이름 한 줄 말줄임 → 두 줄(지번 · 호수가 이름 끝에 있다) */}
                      <span className="clamp-2 font-bold text-ink [overflow-wrap:anywhere]">
                        {shortAuctionName(c.name)}
                        {/* [1084 · D-054] 물건명이 이미 소재지(시·도부터)로 시작하면 회색 지역을 다시 붙이지 않는다 — 같은 주소가 두 번 나와 말줄임됐다 */}
                        {c.region && !nameHasRegion(c.name, c.region) ? (
                          <span className="ml-1 t-caption font-medium text-text-3">{c.region}</span>
                        ) : null}
                      </span>
                      <span className="truncate-1 text-center font-bold text-text-1">
                        {c.usage ?? "—"}
                      </span>
                      <span className="text-center font-bold text-text-1">{c.appraisalValue}</span>
                      {/* [1038 · 19] 최저가 아래 감정가 대비 % 막대 — 짧을수록 유찰이 쌓인 물건(70% 미만 빨강 · 90% 미만 노랑) */}
                      <span className="flex flex-col items-stretch gap-0.5 text-center font-bold text-primary">
                        {c.minBidValue}
                        {c.bidRatio != null && (
                          <span className="flex items-center gap-1" aria-label={`감정가 대비 ${c.bidRatio}%`}>
                            <span className="relative h-1.5 flex-1 rounded bg-bg">
                              <span className={`absolute left-0 h-1.5 rounded ${c.bidRatio < 70 ? "bg-danger" : c.bidRatio < 90 ? "bg-warning" : "bg-primary"}`} style={{ width: `${Math.min(100, c.bidRatio)}%` }} />
                            </span>
                            {/* [1104] t-num → tabular-nums — 판 톤의 .t-num 색 규칙이 빨강·노랑을 남색으로 덮었다(실측 · 폰 목록과 같은 원인) */}
                            <span className={`t-caption tabular-nums font-medium ${c.bidRatio < 70 ? "text-danger" : c.bidRatio < 90 ? "text-warning" : "text-text-3"}`}>{c.bidRatio}%</span>
                          </span>
                        )}
                      </span>
                      <span className="text-center font-bold text-text-1">{c.dateValue}</span>
                    </div>
                  ))}
                  {cards.length > rowCap && (
                    <button
                      type="button"
                      onClick={() => setRowCap((n) => n + 48)}
                      className="press my-2 min-h-10 w-full rounded-xl bg-bg py-2.5 text-center t-sub font-bold text-primary"
                    >
                      더보기 ({Math.min(rowCap, cards.length).toLocaleString()} /{" "}
                      {cards.length.toLocaleString()}건)
                    </button>
                  )}
                </div>
              </HScroll></div>
              {/* [1213 간결] 폰 목록 · PC 표에 같은 출처 줄이 두 번(둘 다 푸터로 가 같은 글 두 줄) — 한 번만 */}
              <FooterNote as="p" className="px-1 t-caption text-text-3">마감 임박순 · 출처 한국자산관리공사 온비드 · 매일 갱신</FooterNote>
              </>
            )}

            {/* d-2) 입찰 캘린더 — [1063] 첫 화면의 42칸 격자를 표 아래로 내렸다(값·표시 규칙은 그대로).
                이 달에 마감이 걸린 날을 한 장으로 보는 자리이고, 날짜 자체는 위 표의 "입찰마감" 칸이 먼저 말한다. */}
            <details className="rise-in-4 card rounded-2xl px-[18px] py-3">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-2 t-sub font-bold text-text-2">
                {/* [1084] summary 가 flex 라 기본 펼침 표식이 사라져 빈 카드처럼 보였다(운영 실측) — 표식을 글자로 */}
                <span>
                  {monthLabel} 입찰 캘린더{" "}
                  {/* dead-control-ok: <summary>(펼침 컨트롤) 안의 표식 — 검사기는 summary 를 컨트롤로 보지 않는다 */}
                  <span aria-hidden="true" className="font-medium text-text-3">펼치기 ▾</span>
                </span>
                <span className="flex items-center gap-1 t-caption font-medium text-text-3">
                  <span className="h-2 w-2 rounded-sm bg-primary" />
                  입찰마감일
                </span>
              </summary>
              <div className="mt-2 grid grid-cols-7 gap-1 text-center t-caption text-text-3">
                {weekdays.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {cells.map((c, i) => (
                  <div
                    key={i}
                    className={`h-11 rounded-lg px-1.5 py-1 t-caption ${
                      c.mark
                        ? "border border-line bg-primary-soft text-text-1"
                        : c.muted
                          /* [975] on-dark-* 는 어두운 면 위 글자용이다. 밝은 칸에
                             얹혀서 1.05:1 이었다. 흐린 날은 색 단계로 낮춘다. */
                          ? "bg-bg text-text-3"
                          : "bg-bg text-text-2"
                    }`}
                  >
                    {c.day}
                    {c.mark && <div className="mt-0.5 h-1.5 rounded-sm bg-primary" />}
                  </div>
                ))}
              </div>
            </details>

            {/* e) 지난 공고 */}
            {pastCards.length > 0 && (
              <details className="rise-in-4 card rounded-2xl px-[18px] py-3">
                <summary className="cursor-pointer text-xs font-bold text-text-3">
                  지난 공고 (최근 마감 {pastCards.length}건 보기)
                </summary>
                <HScroll className="mt-2">
                  <div className="min-w-[560px]">
                    <div className="grid grid-cols-[1.9fr_.8fr_.8fr_.8fr_1fr] gap-2 border-b border-divider py-2 t-caption text-text-3">
                      <span>물건 · 소재지</span>
                      <span className="text-center">용도</span>
                      <span className="text-center">감정가</span>
                      <span className="text-center">최저가</span>
                      <span className="text-center">입찰마감</span>
                    </div>
                    {pastCards.map((c, i, arr) => (
                      <div
                        key={c.key}
                        className={`grid grid-cols-[1.9fr_.8fr_.8fr_.8fr_1fr] items-center gap-2 py-2.5 text-xs opacity-70 ${
                          i < arr.length - 1 ? "border-b border-divider" : ""
                        }`}
                      >
                        <span className="clamp-2 font-bold text-ink [overflow-wrap:anywhere]">
                          {c.name}
                          {c.region && !nameHasRegion(c.name, c.region) ? (
                            <span className="ml-1 t-caption font-medium text-text-3">
                              {c.region}
                            </span>
                          ) : null}
                        </span>
                        <span className="truncate-1 text-center font-bold text-text-1">
                          {c.usage ?? "—"}
                        </span>
                        <span className="text-center font-bold text-text-1">{c.appraisalValue}</span>
                        <span className="text-center font-bold text-text-1">{c.minBidValue}</span>
                        <span className="text-center font-bold text-text-1">{c.dateValue}</span>
                      </div>
                    ))}
                    <FooterNote as="div" className="pb-1 pt-1 t-caption text-text-3">
                      입찰 마감 공고 · 결과·재공고 여부는 온비드 원문 기준
                    </FooterNote>
                  </div>
                </HScroll>
              </details>
            )}

          </div>

          {/* 우측 사이드 */}
          <aside className="flex flex-col gap-3.5 max-md:gap-3">
            {/* [1075] 어두운 남색 "공매 요약" 판을 걷었다 — 입찰 중·예정 건수 · 표시 건수는 본문 머리 숫자 칸에, 최다 용도는 바로 아래
                용도 막대에, "저장 검색으로 알림 받기"는 머리 줄 단추에 이미 있다(같은 사실 두 곳 금지 · 한 가지 테마). */}
            {/* 지역(자치구)별 요약 — 버튼이 gu 필터를 세팅한다 */}
            <div className="rise-in-3 card flex flex-col gap-2 p-[18px]">
              <div className="flex items-center justify-between gap-2 t-body font-bold text-ink">
                <span>
                  지역별 요약
                  {/* [1028] 아래 건수는 지금 받은 목록(마감 임박순 최대 200건)에서 센 값이다 — 전체 건수로 읽히지 않게 기준을 적는다 */}
                  {basisNote && <span className="ml-1.5 t-caption font-medium text-text-3 tabular-nums">{basisNote}</span>}
                </span>
                {f.gu && (
                  <button
                    type="button"
                    onClick={() => set({ gu: null })}
                    className="inline-flex min-h-[24px] items-center t-sub font-bold text-primary"
                  >
                    {/* [1030] 시군구만 푼다 — 시도 칩은 그대로(시도 전체 목록으로 돌아간다) */}
                    {f.gu} 해제 ×
                  </button>
                )}
              </div>
              {/* [1015] 자치구 행 목록 = 리퀴드 판(blue — 이웃 표(sand)와 다른 톤, 브리프 규칙 I).
                  "지역을 선택하면 …볼 수 있어요" 사용법 문장은 걷었다(규칙 B). */}
              {guDist.length > 0 ? (
                <div className="lq-panel flex flex-col" data-tone="blue">
                  {guDist.map((g) => {
                    /* 옛 링크(?gu=동구 — 시도 없음)는 이름이 같은 줄을 모두 고른 것으로 본다 */
                    const on = f.gu === g.gu && (f.sido == null || f.sido === g.sido);
                    return (
                    <button
                      key={`${g.sido ?? ""}|${g.gu}`}
                      type="button"
                      onClick={() => set(on ? { gu: null } : { gu: g.gu, sido: g.sido })}
                      aria-current={on ? "page" : undefined}
                      className={`press flex min-h-10 items-center justify-between border-b py-2 text-xs last:border-b-0 ${
                        on ? "font-bold" : ""
                      }`}
                    >
                      <span className="font-bold text-ink">{g.name}</span>
                      <span className="t-num text-text-2">{g.count}건</span>
                    </button>
                    );
                  })}
                </div>
              ) : (
                <p className="t-caption text-text-3">표시할 지역 분포 없음</p>
              )}
            </div>

            {/* [1063] 용도별 요약은 본문 머리 판으로 올렸다(공용 비율 막대 MiniBar) — 레일 맨 아래에 있어
                폰에서는 목록을 다 지나야 보이던 분포다. 손으로 그린 막대와 값은 같고, 단위도 "건" 하나뿐이다. */}

            {/* 광고 — 서버 조각 */}
            <div className="rise-in-4">{adSlot}</div>
          </aside>
        </div>
      )}
    </>
  );
}

export default AuctionsClient;
