"use client";

import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { WatchlistButton } from "./hub-client";
import { CompareTrayButton } from "@/app/components/CompareTrayButton";
import { useTabBarCompact } from "@/lib/client/use-scroll-state";
import { WatchAlertCta } from "@/app/components/WatchAlertCta";
import { readWatching } from "./watchlist-status";

/** hub-client · WatchAlertCta 와 같은 이벤트 — 하트 · 알림 단추가 담고 빼면 바도 따라 바뀐다 */
const WATCHLIST_EVENT = "nuguzip:watchlist";

/* [967 · 17] 모바일 하단 액션 바 — 관심 등록 · 노트 쓰기 · 호가 점검 · AI 분석([1215 · 8] 아이콘 단추 + 채움 하나 한 줄).
   긴 단지 페이지의 중간에서도 다음 행동이 손에 닿게 한다. 세 행동 모두 페이지에
   이미 있는 것과 같은 컴포넌트·주소다(동작이 두 갈래가 아니다).

   보이는 조건 셋 — 모두 마운트 뒤에 판정하므로 ISR HTML(방문자 공용)에는 바가 없다:
   ① 원래 CTA 블록(상단 알약 줄·하단 CTA)이 화면 밖일 때만(같은 행동이 두 번
      보이지 않게, IntersectionObserver).
   ② 전체 화면 모달이 열려 있지 않을 때(ui/Modal 이 body 에 data-modal-open 을
      남긴다 — InstallPrompt·IosInstallHint 와 같은 판정).
   ③ md 미만(클래스 md:hidden). 데스크탑은 우측 사이드바 CTA 가 늘 보인다. */

export function MobileActionBar({
  complexId,
  complexName,
  noteHref,
  analysisHref,
  askingHref,
  sentinelIds,
  region,
}: {
  complexId: string;
  complexName: string;
  /** [1249 · 디자인 11] 비교 담기 칸 — 페이지 끝 단추 묶음(노트 쓰기 · 비교 담기 · 호가 점검)을 폰에서 걷고 이 바가 넷 다 맡는다 */
  region?: string;
  noteHref: string;
  /** [992] 이 단지 AI 분석(분석 허브 + complexId) — 예전 전문가 상담 칸 */
  analysisHref: string;
  /** [1008 · Q] 호가 점검 섹션 앵커(#asking-check) — 실거래가 없는 단지는 없음(칸을 만들지 않는다) */
  askingHref?: string;
  /** 이 id 의 요소 중 하나라도 화면에 있으면 바를 숨긴다 */
  sentinelIds: readonly string[];
}) {
  /* 처음엔 "가려져 있다"로 시작 — 관찰 결과가 오기 전 한 프레임 상단 알약 줄과
     겹쳐 뜨는 걸 막는다(첫 화면은 보통 상단 CTA 가 보이는 상태다). */
  const [ctaInView, setCtaInView] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  /* [1254 · 1] 이 단지를 관심으로 담았나 — 비로그인은 요청 없이 false(watchlist-status · 단지별 30초 공유 프라미스) */
  const [watching, setWatching] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    void readWatching(complexId).then((w) => {
      if (!cancelled) setWatching(w);
    });
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ complexId: string; watching: boolean }>).detail;
      if (d && d.complexId === complexId) setWatching(d.watching);
    };
    window.addEventListener(WATCHLIST_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(WATCHLIST_EVENT, onChange);
    };
  }, [complexId]);
  /* 배열 참조가 아니라 내용으로 의존 — 부모가 다시 그려도 관찰자를 새로 만들지 않는다 */
  const sentinelKey = sentinelIds.join("|");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const els = sentinelKey
      .split("|")
      .filter(Boolean)
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (els.length === 0) {
      setCtaInView(false);
      return;
    }
    const visible = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target);
          else visible.delete(e.target);
        }
        setCtaInView(visible.size > 0);
      },
      { threshold: 0 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sentinelKey]);

  useEffect(() => {
    const read = () => setModalOpen(document.body.dataset.modalOpen != null);
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-modal-open"] });
    return () => observer.disconnect();
  }, []);

  /* 본문이 바에 가리지 않게 body 아래 여백(globals.css `.nz-has-actionbar`).
     보일 때만 넣었다 뺐다 하면 스크롤 중 레이아웃이 튀므로 마운트 동안 고정한다. */
  useEffect(() => {
    document.body.classList.add("nz-has-actionbar");
    return () => document.body.classList.remove("nz-has-actionbar");
  }, []);

  /* [1249 · 디자인 11] 바가 탭바 위에 두 겹 — 아래로 읽는 동안(탭바가 접히는 같은 판정 · use-scroll-state)은 탭바를 내리고
     바가 그 자리로 내려간다(한 겹). 위로 올리면 탭바가 돌아오고 바는 다시 그 위. 판정은 탭바와 같은 공용 스크롤 상태 하나. */
  const compact = useTabBarCompact();
  const low = compact && !ctaInView && !modalOpen;
  useEffect(() => {
    document.body.toggleAttribute("data-nz-actionbar-low", low);
    return () => document.body.removeAttribute("data-nz-actionbar-low");
  }, [low]);

  if (ctaInView || modalOpen) return null;

  /* [1215 · 8] 소유자 "하단 바가 두 겹(탭바 위에 또 바)" — 네 칸 유리판(아이콘+글 칸 넷 = 탭바와 같은 꼴)을 걷고
     한 줄로: 둥근 아이콘 단추 둘~셋(관심 · 호가 점검 · AI 분석 — 이름은 aria-label · title) + 채움 하나(노트 쓰기).
     판이 없으니 탭바 위에 떠 있는 단추 줄로 읽힌다. 채움 파랑은 이 화면에서 하나 — 아래 CTA(같은 노트 쓰기)가 보이면 바는 숨는다.
     [1009 · C] 눌림 피드백(.press — scale .985, 모션 최소화면 꺼짐) — 누를 수 있는 칸마다 */
  /* [1218 · 27] 아이콘만으로는 뜻을 몰랐다 — 아이콘 아래 짧은 글(관심 · 호가 · AI). 폭 48px 이상(탭 영역 44px+)
     [1219 · 29] 소유자 "아이콘과 글이 겹쳐 답답하다" — 48 → 52px(h-13) · 아이콘 위 · 글 아래 간격 4px(gap-1) 한 값 ·
     글은 t-caption 한 줄(leading-none — 줄 높이가 아이콘 쪽으로 밀어 겹쳐 보였다). 채움 단추도 같은 52px 라 한 줄에 맞는다. */
  /* [1222 · 24] 소유자(폰 캡처) "떠 있는 단추 줄(관심 · 호가 · AI 유리 단추) + 큰 파란 노트 쓰기가 탭바 위에 두 겹 — 화면 ¼".
     단추마다 따로 뜬 유리판 · 그림자가 각자 한 층으로 읽혔다. 이제 **판 하나**(유리 · 그림자 한 번 · 높이 52px = 44px 단추 + 4px 테)
     안에 왼쪽 아이콘 단추 셋(판 없음 · 44px 탭 영역 · 아이콘 위 글 아래), 오른쪽 노트 쓰기(채움 하나)를 같은 줄에 둔다.
     행동 · 주소 · 이름(aria-label · title) · 숨는 조건은 그대로 — 꼴만 바뀐다(새 의존성 · 클라이언트 무게 0). */
  const icon =
    "press inline-flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-text-1 no-underline";

  return (
    <div
      data-noprint
      role="region"
      aria-label="단지 빠른 행동"
      className="complex-actionbar fixed inset-x-0 z-30 flex justify-center px-3 md:hidden"
      data-low={low ? "1" : undefined}
    >
      <div className="glass flex w-full max-w-[560px] items-center gap-1 rounded-2xl p-1 shadow-[var(--shadow-md)]">
        {/* [1254 · 1] 담기 전(비로그인 포함)에는 관심 하트 대신 노트 칸 — 채움 단추(가격 알림 받기)가 같은 관심 담기를 맡는다(같은 행동 두 번 X) */}
        {watching === true ? (
          <WatchlistButton complexId={complexId} complexName={complexName} variant="bar" />
        ) : (
          <Link href={noteHref} className={icon} aria-label="이 단지 노트 쓰기" title="이 단지 노트 쓰기">
            <Icon name="notebook-pen" size={18} />
            <span className="t-caption font-bold leading-none">노트</span>
          </Link>
        )}
        {/* [1008 · Q] 긴 페이지 중간에서도 결정 도구 하나 — 섹션으로 스크롤하며 펼친다(해시 링크, JS 없음) */}
        {askingHref && (
          <a href={askingHref} className={icon} aria-label="호가 점검" title="호가 점검">
            <Icon name="scale" size={18} />
            <span className="t-caption font-bold leading-none">호가</span>
          </a>
        )}
        <CompareTrayButton complexId={complexId} name={complexName} region={region} variant="bar" />
        <Link href={analysisHref} className={icon} aria-label="AI 분석" title="AI 분석">
          <Icon name="sparkles" size={18} />
          <span className="t-caption font-bold leading-none">AI</span>
        </Link>
        {watching === true ? (
          <Link
            href={noteHref}
            className="btn-primary press ml-1 inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 t-body font-bold whitespace-nowrap no-underline"
          >
            {/* [1249 · 디자인 11] 아이콘 칸이 넷(관심 · 호가 · 비교 · AI)이면 390px 폭에서 이름이 잘리지 않게 펜 아이콘은 뺀다 */}
            {!askingHref && <Icon name="notebook-pen" size={18} />}
            {/* [1230 · B4] 무엇에 쓰는지까지 — 아래 CTA · PC 레일과 같은 이름 */}
            이 단지 노트 쓰기
          </Link>
        ) : (
          /* [1254 · 1] 관심 전 채움 = 가격 알림 받기(관심 담기 + 새 실거래 · 시세 알림). 비로그인은 가입 창 → 가입 뒤 이 단지로 돌아와 마저 담는다 */
          <WatchAlertCta complexId={complexId} complexName={complexName} source="complex" variant="bar" />
        )}
      </div>
    </div>
  );
}
