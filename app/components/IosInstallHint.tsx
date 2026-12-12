"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
/* [1012 · 규칙 8] 굵기 800 이상(font-bold·font-bold) → 700(font-bold). 기준 사이트 4곳은 굵기 3단(400·500·700)만 쓴다. */
/* [1012 · 규칙 2] 손으로 적은 큰 그림자(rgba 16~60px) → 토큰(--shadow-md/lg) 또는 그림자 없이 1px 선 · 호버 들림(-translate-y) 제거 */

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { iosHintHiddenOn } from "@/lib/client/pwa-install-prompt";
import {
  FALLBACK_BOTTOM,
  bottomAboveTabBar,
  cookieConsentDecided,
  dismissedRecently,
  isInstalled,
  rememberDismiss,
  trackPwa,
} from "@/lib/client/pwa-install";
import {
  IOS_INSTALL_HINT_EVENT,
  consumeIosInstallHintRequest,
  isIosSafari,
} from "@/lib/client/pwa-install-prompt";

/**
 * iOS Safari 전용 "홈 화면에 추가" 안내 (2026-08-04, 소유자 요청).
 *
 * 왜 만드는가 — 아이폰 사파리에서는 주소창(위)과 도구막대(아래)가 화면의
 * 상당 부분을 계속 차지한다. 웹 페이지가 그 막대를 지우는 방법은 없다.
 * 실제로 사라지는 경로는 **홈 화면에 추가**뿐이다(그때는 manifest 의
 * `display: standalone` 으로 열려 브라우저 UI 가 통째로 빠진다).
 * 그 경로를 아무도 알려주지 않으면 없는 기능이나 같다.
 *
 * InstallPrompt(=Chromium `beforeinstallprompt`) 는 iOS 에서 절대 뜨지 않는다.
 * iOS 사파리는 그 이벤트를 구현하지 않고, 공유 시트를 코드로 열 방법도 없다.
 * 그래서 여기서는 버튼이 아니라 **안내**만 한다 — 누르면 설치되는 척하지 않는다.
 *
 * UA 판정을 쓰는 이유와 그 위험을 줄이는 방법:
 *  - iOS 에는 "설치 가능"을 알려 주는 신호가 없어 UA 말고는 근거가 없다.
 *  - 대신 조건을 좁힌다. iOS + Safari 이면서, "홈 화면에 추가"가 **없는**
 *    인앱 브라우저(카카오톡·네이버·인스타 등)와 다른 브라우저(Chrome·Firefox·
 *    Edge iOS)는 제외한다. 없는 메뉴를 찾게 만드는 안내가 안 하느니만 못하다.
 *  - 판정이 틀려도 손해가 작도록 안내는 닫을 수 있고, 닫으면 30일간 안 뜬다.
 */

const DISMISS_KEY = "nuguzip:ios-a2hs-dismissed-at";
/** 첫 화면부터 안내로 가리지 않는다 — 두 번째 방문(문서 로드)부터 */
const VISIT_KEY = "nuguzip:visits";
const MIN_VISITS = 2;

/* [1249 · 디자인 10] 띄우지 않는 화면 판정은 lib/client/pwa-install-prompt(iosHintHiddenOn) — 순수 함수라 단위 시험이 바로 읽는다 */

/* [968 · 47] 예전엔 "베타 안내 **모달**이 안 끝났으면 양보"하는 betaNoticePending() 가
   있었다(모달이 600ms 뒤 이 안내를 덮던 실측 때문). 그 공지는 홈의 인라인 배너가 돼
   더는 이 안내와 겹치지 않는데, 가드는 남아 배너를 닫지 않은 사람에게 이 안내가
   영영 안 뜨게 막고 있었다 — 가드를 뺀다.
   UA 판정(isIosSafari)은 전체 메뉴의 "홈 화면에 추가"와 공유하려고
   lib/client/pwa-install-prompt 로 옮겼다(규칙은 그대로). */

/** 문서 로드 횟수를 세어 돌려준다(저장소가 막혀 있으면 0 — 그러면 안 띄운다) */
function bumpVisits(): number {
  try {
    const next = Number(localStorage.getItem(VISIT_KEY) ?? "0") + 1;
    localStorage.setItem(VISIT_KEY, String(next));
    return next;
  } catch {
    return 0;
  }
}

export function IosInstallHint() {
  const pathname = usePathname() ?? "/";
  const [visible, setVisible] = useState(false);
  const [bottom, setBottom] = useState(FALLBACK_BOTTOM);
  /* 전체 화면 모달이 열려 있는 동안에는 내린다(InstallPrompt 와 같은 이유 —
     보이는데 눌리지 않는 컨트롤은 없는 것보다 나쁘다). */
  const [modalOpen, setModalOpen] = useState(false);

  /* [968 · 47] 옵저버는 안내가 떠 있는 동안만(InstallPrompt 와 같은 이유) */
  useEffect(() => {
    if (!visible) return;
    const read = () => setModalOpen(document.body.dataset.modalOpen != null);
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-modal-open"] });
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (isInstalled()) return;
    if (!isIosSafari()) return;

    /* [968 · 47] 전체 메뉴 "홈 화면에 추가"가 부르면 — 닫은 기록·방문 수와 무관하게
       바로 연다(사용자가 직접 요청한 안내는 가드 대상이 아니다). 청크가 늦게 붙어
       요청이 먼저 왔을 수도 있으니 마운트 때 한 번 확인한다. */
    const openOnRequest = () => {
      if (!consumeIosInstallHintRequest()) return;
      setBottom(bottomAboveTabBar());
      setVisible(true);
      trackPwa("pwa_ios_hint_view", { source: "menu" });
    };
    window.addEventListener(IOS_INSTALL_HINT_EVENT, openOnRequest);
    openOnRequest();

    /* 방문 수는 다른 조건보다 **먼저** 센다 — 뒤에서 세면 가드에 걸린 방문이
       집계되지 않아 두 번을 더 채워야 안내가 뜬다(= 사실상 안 뜬다). */
    const visits = bumpVisits();
    const autoShow =
      cookieConsentDecided() && !dismissedRecently(DISMISS_KEY) && visits >= MIN_VISITS;
    if (autoShow) {
      setBottom(bottomAboveTabBar());
      setVisible(true);
      trackPwa("pwa_ios_hint_view");
    }
    return () => window.removeEventListener(IOS_INSTALL_HINT_EVENT, openOnRequest);
  }, []);

  const measure = useCallback(() => setBottom(bottomAboveTabBar()), []);
  useEffect(() => {
    if (!visible) return;
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [visible, measure]);

  const dismiss = useCallback(() => {
    setVisible(false);
    rememberDismiss(DISMISS_KEY);
    trackPwa("pwa_ios_hint_dismiss");
  }, []);

  if (!visible || modalOpen || iosHintHiddenOn(pathname)) return null;

  /* [1249 · 디자인 10] 두 줄 카드(약 130px · 탭바와 합쳐 화면 아래 30%) → **한 줄 띠**(약 48px).
     알릴 것은 그대로(공유 → 홈 화면에 추가 · 주소창 없는 화면) · 단추는 닫기 하나(설치되는 척하는 단추 없음). */
  return (
    <div
      role="region"
      aria-label="홈 화면에 추가 안내"
      /* z-50 은 탭바, z-[190] 은 소프트 가입 모달 — 그 사이(InstallPrompt 와 동일).
         정렬에 transform 을 쓰지 않는다(.fade-in 과 충돌 방지, InstallPrompt 주석 참고). */
      className="fade-in fixed inset-x-0 z-[60] mx-auto flex w-[min(420px,calc(100%-28px))] items-center gap-2.5 rounded-2xl border border-line bg-surface py-0.5 pl-3 pr-1 [box-shadow:var(--shadow-md)]"
      style={{ bottom }}
    >
      {/* iOS 공유 아이콘(위로 향한 화살표 + 상자) — 찾아야 할 버튼과 같은 모양 */}
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-ink"
      >
        <path d="M12 15V3" />
        <path d="m8 7 4-4 4 4" />
        <path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" />
      </svg>
      <p className="min-w-0 flex-1 truncate t-sub text-text-2">
        <span className="font-bold text-ink">공유 → 홈 화면에 추가</span> · 주소창 없이 앱처럼
      </p>
      <button
        type="button"
        onClick={dismiss}
        /* [1256 · E] 누름 면 40 → 44px(애플 최소 누름 크기 · E2E ios-install-hint 가 재는 값). min-h-11 이 아니라 px 고정값:
           폰 간격 눈금(3.75px · data-mscale 3px)에서 min-h-11 은 41.25 / 33px 로 줄어든다. 띠 위아래 여백을 py-1 → py-0.5 로 줄여 띠 높이는 거의 그대로(+0.25px) */
        className="min-h-[44px] shrink-0 rounded-lg px-3 t-sub font-medium text-text-2"
      >
        닫기
      </button>
    </div>
  );
}

export default IosInstallHint;
