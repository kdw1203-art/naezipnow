"use client";
/* [1026e · 연관 검색어] 띄어 쓰면 다음 낱말("마포 " → 마포 신축 23 · 마포 아현동 16 · 마포 래미안 20), 덜 친 낱말은 완성 —
   맨 위 검색어 줄 · 누르면 입력이 바뀌고 이어서 고른다 · 음영 자동완성도 띄어 쓴 뒤 잇는다. */
/* [1026d · 검색] 검색 범위 줄 · 지역 줄 · 음영 주소 줄 · 연관 검색(패널) + 입력칸 음영 자동완성(Tab/→) */
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { pushRecentSearch, readRecentSearches } from "@/lib/search/recent-searches";
import { useSettledSearchQuery } from "@/lib/search/settle";
import { useShellActive } from "@/lib/client/viewport-shell";
import {
  complexItem,
  flattenUnified,
  ghostCandidates,
  keywordItem,
  type FlatItem,
  type IntentJson,
  type NextWordJson,
  type RelatedJson,
  type UnifiedJson,
} from "@/app/search/unified-suggest";
import { QUERY_TOO_LONG, SEARCH_QUERY_MAX, badRequestNotice } from "@/lib/search/complex-preview";
import { ghostRest, keywordPhrases } from "@/lib/search/ghost";

/* P2-14: 데스크탑 GNB 검색 — input + 통합 자동완성.
   /api/search/unified?q= (대기 규칙은 lib/search/settle) · 단지·매물·노트·뉴스 그룹 제안.
   항목 클릭 → 각 상세 · Enter → /search?q=… · Esc 닫기. 스타일은 기존 글래스 인풋 유지.
   [966] 콤보박스 패턴(/search 와 동일) — ↑↓ 순환·Enter 로 활성 항목 열기·Esc 는 목록만
   닫고 포커스는 남긴다(한 번 더 누르면 인풋을 떠난다). 포커스는 늘 인풋에 있고
   활성 항목은 aria-activedescendant 로만 가리킨다 — 계속 타이핑해 좁힐 수 있게.
   [1008 · S] 드롭다운(최근 검색·제안·결과 없음)은 app/search/UnifiedSuggestPanel 로 옮겨 next/dynamic 으로
   싣는다 — 이 파일은 전 페이지 첫 묶음에 실리고 /complex/[id] 는 479/480KB 다. 입력창 포커스 때 미리 받는다.
   단지 줄은 검색어 강조·읍면동·세대수·6개월 거래, 0건이면 띄어 쓰는 요령·지도에서 찾기·비슷한 이름. */

const LISTBOX_ID = "hs-listbox";
const optionId = (i: number) => `hs-opt-${i}`;
const loadPanel = () => import("@/app/search/UnifiedSuggestPanel");
const Panel = dynamic(loadPanel, { ssr: false });
/* [1026d · 검색] 입력칸 음영 자동완성(첫 후보의 나머지 · Tab/→ 로 채움) — 그리는 부분은 동적 청크 */
const loadGhost = () => import("@/app/search/GhostText");
const Ghost = dynamic(loadGhost, { ssr: false });

export function HeaderSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<FlatItem[]>([]);
  /* [1008 · S] 전 그룹 0건일 때 오는 "비슷한 이름" 단지 · 결과를 받아 온 검색어(강조·없음 문구) */
  const [similar, setSimilar] = useState<FlatItem[]>([]);
  const [searched, setSearched] = useState("");
  /** 조회에 실패한 그룹 — 비어 있지 않으면 "결과 없음" 문구를 쓰지 않는다. */
  const [failed, setFailed] = useState(false);
  /** [1008 · 리뷰 B] 장애도 결과 없음도 아닌 안내(검색어 80자 초과) */
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  /* [1026d] 검색 범위(지역·조건 칩·단지 수) · 연관 검색 */
  const [intent, setIntent] = useState<IntentJson | null>(null);
  const [related, setRelated] = useState<RelatedJson[]>([]);
  /* [1026e] 연관 검색어 — 띄어 쓴 뒤 붙일 낱말 · 마지막 낱말 완성 */
  const [nextWords, setNextWords] = useState<NextWordJson[]>([]);
  const [completeWords, setCompleteWords] = useState<NextWordJson[]>([]);
  /* 항목 12 — 빈 입력 포커스 시 보여줄 최근 검색어 (/search 와 같은 저장소) */
  const [recents, setRecents] = useState<string[]>([]);
  /* [966] 키보드로 가리키는 항목 — -1 은 없음(Enter 가 통합 검색으로 간다) */
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const { query: settledQuery, compositionProps } = useSettledSearchQuery(q);
  /* [968 · 41] 이 인풋은 lg 미만에서 display:none(hidden lg:block)인데 전역 keydown·
     mousedown 리스너는 모든 뷰포트에서 등록됐다. 데스크톱 뷰포트(md+, 키보드가 있는
     쪽)에서만 리스너를 단다 — 서버 HTML(인풋 마크업)은 그대로. 판정·래치 규칙은
     lib/client/viewport-shell(홈 두 벌 섬과 동일). */
  const desktop = useShellActive("desktop");

  const hasQuery = q.trim().length > 0;
  const showRecents = open && !hasQuery && recents.length > 0;
  const showResults = open && hasQuery && !!searched;
  /* 한 번에 한 목록만 보이므로 옵션도 하나 — 최근 검색어 · 제안 · (0건이면) 비슷한 이름 */
  /* [1026e] 연관 검색어 줄(맨 위) — 띄어 썼으면 다음 낱말, 아니면 마지막 낱말 완성 */
  const kw = showResults && !notice ? keywordPhrases(q, searched, nextWords, completeWords) : [];
  /* 연관 검색어가 있으면 '비슷한 이름'(오타 추정) 단지는 뺀다 — 확실한 다음 말이 있는데 추측을 섞으면 소음이다("잠실 30") */
  const shownItems: FlatItem[] = kw.length ? [...kw.map(keywordItem), ...items.filter((it) => !it.fuzzy)] : items;
  const options: FlatItem[] = notice ? [] : shownItems.length ? shownItems : similar;
  const optionCount = showRecents ? recents.length : showResults ? options.length : 0;
  /* [1026d] 음영 자동완성 — 목록이 열려 있고 첫 후보가 친 글자로 시작할 때만(연관 검색어가 먼저) */
  const ghost = showResults && !notice ? ghostRest(q, [...kw.map((k) => k.q), ...ghostCandidates(items)]) : "";
  const acceptGhost = () => {
    if (ghost) setQ(q + ghost);
  };

  /* 목록이 바뀌면 가리키던 자리는 의미를 잃는다 */
  useEffect(() => setActive(-1), [items, similar, recents, open, hasQuery, kw.length]);

  /* 항목 12 — `/` 단축키로 검색 진입. 입력 중(폼 요소·contentEditable)에는
     끼어들지 않는다. 헤더 인풋이 화면에 없는 뷰포트(lg 미만)에서는 /search 로. */
  useEffect(() => {
    if (!desktop) return;
    function onKey(e: KeyboardEvent) {
      /* [OPT-45] ⌘K/Ctrl+K 도 검색 진입 — 다른 도구들에서 몸에 밴 단축키를 존중 */
      const isCmdK = (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k";
      const isSlash = e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!isSlash && !isCmdK) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      )
        return;
      e.preventDefault();
      const el = inputRef.current;
      // offsetParent === null ⇒ display:none (hidden lg:block 의 lg 미만)
      if (el && el.offsetParent !== null) el.focus();
      else router.push("/search");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, desktop]);

  /* 통합 서제스트 — 대기 시간은 lib/search/settle 에 모아 뒀다(값이 화면마다
     달랐던 이유가 어디에도 없었다). 한글 조합 중에는 더 길게 기다린다:
     예전 200ms 로는 380ms 간격으로 치는 사람에게 "ㄹ","라","래","램"… 이
     그대로 요청으로 나갔다(실측). */
  useEffect(() => {
    const query = settledQuery;
    if (!query) {
      setItems([]);
      setSimilar([]);
      setIntent(null);
      setRelated([]);
      setNextWords([]);
      setCompleteWords([]);
      setSearched("");
      setFailed(false);
      setNotice(null);
      setOpen(false);
      return;
    }
    abortRef.current?.abort();
    /* [1008 · 리뷰 B] 80자 넘는 입력은 보내지 않는다 — 서버가 400 을 내고, 예전 화면은 그걸 장애로 적었다 */
    const showNotice = (n: string) => {
      setItems([]);
      setSimilar([]);
      setIntent(null);
      setRelated([]);
      setFailed(false);
      setNotice(n);
      setSearched(query);
      setOpen(true);
    };
    if (query.trim().length > SEARCH_QUERY_MAX) {
      showNotice(QUERY_TOO_LONG);
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    void (async () => {
      try {
        const res = await fetch(`/api/search/unified?q=${encodeURIComponent(query)}`, {
          signal: ac.signal,
        });
        if (!res.ok) {
          const n = await badRequestNotice(res);
          if (n && !ac.signal.aborted) return showNotice(n);
          throw new Error("unified failed");
        }
        const json = (await res.json()) as UnifiedJson;
        setItems(flattenUnified(json));
        setSimilar((json.suggestions ?? []).map(complexItem));
        setIntent(json.intent ?? null);
        setRelated(json.related ?? []);
        setNextWords(json.next ?? []);
        setCompleteWords(json.complete ?? []);
        /* 조회가 실패한 그룹이 있으면 "일치하는 결과가 없어요"를 쓰지 않는다. */
        setFailed(Array.isArray(json.failed) && json.failed.length > 0);
        setNotice(null);
        setSearched(query);
        setOpen(true);
      } catch {
        if (!ac.signal.aborted) {
          setItems([]);
          setSimilar([]);
          setIntent(null);
          setRelated([]);
          setNextWords([]);
          setCompleteWords([]);
          setFailed(true);
          setNotice(null);
          setSearched(query);
          setOpen(true);
        }
      }
    })();
    /* 검색어가 바뀌면 이전 요청을 취소한다 — 늦게 도착한 옛 응답이 새 검색어의
       결과를 덮어쓰면, 화면은 사용자가 치지 않은 말에 답하게 된다. */
    return () => ac.abort();
  }, [settledQuery]);

  /* 바깥 클릭 시 드롭다운 닫기 — [968 · 41] 인풋이 보이는 뷰포트에서만 */
  useEffect(() => {
    if (!desktop) return;
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [desktop]);

  function submit() {
    const query = q.trim();
    if (!query) {
      router.push("/search");
      return;
    }
    pushRecentSearch(query);
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(query)}`);
  }

  /** 최근 검색어 클릭 → 통합 검색 결과로 (맨 앞 재승격 저장 포함) */
  function pickRecent(k: string) {
    pushRecentSearch(k);
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(k)}`);
  }

  /** 제안 클릭(링크가 이동한다) — 패널을 닫고 입력을 비운다 */
  function picked() {
    setOpen(false);
    setQ("");
  }

  /** 포커스·↓ 로 목록을 연다 — 검색어가 있으면 제안, 비어 있으면 최근 검색어 */
  function openForCurrent() {
    void loadPanel();
    void loadGhost();
    if (hasQuery) {
      if (searched) setOpen(true);
      return;
    }
    // 항목 12 — 빈 입력이면 최근 검색어를 보여준다 (없으면 열지 않음)
    const r = readRecentSearches();
    setRecents(r);
    if (r.length > 0) setOpen(true);
  }

  /** [1026e] 연관 검색어 — 입력을 그 말로 바꾸고(뒤에 한 칸) 목록을 이어서 보여 준다(이동하지 않는다) */
  function pickKeyword(k: string) {
    setQ(`${k} `);
    inputRef.current?.focus();
  }

  /** 활성 항목을 연다 — 없으면 false (호출부가 통합 검색으로 넘긴다) */
  function pickActive(): boolean {
    if (active < 0) return false;
    if (showRecents) {
      const k = recents[active];
      if (k === undefined) return false;
      pickRecent(k);
      return true;
    }
    const it = options[active];
    if (!it) return false;
    if (it.keyword) {
      pickKeyword(it.keyword);
      return true;
    }
    picked();
    router.push(it.href);
    return true;
  }

  function onInputKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    /* [1026d] 음영 자동완성 채우기 — Tab(조합 중이어도) · →(글자 끝에서) */
    if (ghost && (e.key === "Tab" || (e.key === "ArrowRight" && !e.nativeEvent.isComposing && e.currentTarget.selectionStart === q.length))) {
      e.preventDefault();
      acceptGhost();
      return;
    }
    /* 한글 조합 중 방향키·Enter 는 IME 몫 — 가로채지 않는다 */
    if (e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (optionCount === 0) {
          openForCurrent();
          return;
        }
        setActive((i) => (i + 1) % optionCount);
        return;
      case "ArrowUp":
        e.preventDefault();
        if (optionCount === 0) return;
        setActive((i) => (i <= 0 ? optionCount - 1 : i - 1));
        return;
      case "Home":
        if (optionCount === 0 || active < 0) return;
        e.preventDefault();
        setActive(0);
        return;
      case "End":
        if (optionCount === 0 || active < 0) return;
        e.preventDefault();
        setActive(optionCount - 1);
        return;
      case "Enter":
        e.preventDefault();
        if (!pickActive()) submit();
        return;
      case "Escape":
        /* 열려 있으면 목록만 닫는다(포커스 유지) · 이미 닫혀 있으면 인풋을 떠난다 */
        if (open) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
          return;
        }
        e.currentTarget.blur();
        return;
      default:
        return;
    }
  }

  return (
    <div ref={boxRef} className="relative hidden lg:block">
      {/* 폭 실측(2026-08-16 캡처): w-[200px]에서 입력부 가용폭이 ~125px 인데
          플레이스홀더가 ~150px 라 "검색"이 글자 중간에서 잘렸다. 문구가 온전히
          들어가는 폭으로 넓히고, 그래도 좁아지는 상황은 말줄임(…)으로 접는다. */}
      {/* [1108] lg 232 → 180px(대분류 7칸 가로 예산 · Header.tsx 주석) — 입력부가 좁아지면 플레이스홀더는 말줄임. xl 252 그대로 */}
      <div className="field-focus flex w-[180px] items-center gap-2 rounded-xl bg-[var(--glass-bg)] px-3 py-2 t-body text-text-3 xl:w-[252px] xl:px-3.5">
        <span aria-hidden>⌕</span>
        <span className="relative min-w-0 flex-1">
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          {...compositionProps}
          onFocus={openForCurrent}
          onKeyDown={onInputKeyDown}
          role="combobox"
          aria-expanded={showRecents || showResults}
          aria-controls={LISTBOX_ID}
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          aria-autocomplete="list"
          placeholder="단지 · 지역 · 동네 검색" /* [1215 · 47] 한 검색 — 결과는 /search 에서 묶음별로 */
          aria-label="통합 검색 (단축키 /)"
          autoComplete="off"
          className="w-full text-ellipsis bg-transparent t-body text-ink outline-none placeholder:text-text-3"
        />
        {ghost && <Ghost inputRef={inputRef} value={q} rest={ghost} onAccept={acceptGhost} />}
        </span>
        {/* 항목 12 — 단축키 발견성. 장식이므로 스크린리더에서는 숨긴다(aria-label 에 명시). */}
        <kbd
          aria-hidden
          className="shrink-0 rounded-md border border-line bg-[var(--glass-bg)] chip-pad-tight font-sans t-caption font-bold text-text-3"
        >
          /
        </kbd>
      </div>

      {/* [970 · A-02] 드롭다운 배경은 .popover-surface(surface 토큰 92%, 양 테마) — 패널 파일 참고 */}
      {(showRecents || showResults) && (
        <Panel
          variant="header"
          listId={LISTBOX_ID}
          optionId={optionId}
          query={searched}
          intent={intent}
          related={related}
          recents={showRecents ? recents : undefined}
          items={shownItems}
          onKeyword={pickKeyword}
          similar={similar}
          active={active}
          failed={failed}
          notice={notice}
          onHover={setActive}
          onPick={picked}
          onPickRecent={pickRecent}
          onSubmit={submit}
          submitLabel={`“${q.trim()}” 통합 검색 ›`}
        />
      )}
    </div>
  );
}
