"use client";
/* [1216 · 홈 화면에 추가] 소유자 2026-11-29 "홈화면 추가도 할 수 있게" — 노트 중심 홈에 한 줄.
   · 크롬 계열(beforeinstallprompt 받음) → 누르면 설치 창
   · 아이폰 사파리 → 공유 › 홈 화면에 추가 안내(IosInstallHint · 전체 메뉴와 같은 길)
   · 인앱(카카오톡 · 네이버 · 인스타 등) → 그 앱에는 메뉴가 없다 → "사파리 · 크롬에서 열기" 한 줄 + 주소 복사
   · 이미 앱으로 실행 중이거나 어느 쪽도 아니면(PC 등) 그리지 않는다 — 눌러도 아무 일 없는 단추는 만들지 않는다 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/app/components/Icon";
import { isInstalled, trackPwa } from "@/lib/client/pwa-install";
import {
  captureInstallPrompt,
  isInAppBrowser,
  isIosSafari,
  requestIosInstallHint,
  takeDeferredInstallPrompt,
  useInstallPromptAvailable,
} from "@/lib/client/pwa-install-prompt";
import { homeInstallVisitReady } from "./home-install-visit";

type Mode = "none" | "prompt" | "ios" | "inapp";

/* [1217 · 개선 8] 닫기(×) — 안 쓰는 사람에게 홈 첫 판 아래 카드가 매번 섰다. 이 기기에서 닫으면 30일 동안 안 보인다(메뉴의 "홈 화면에 추가"는 그대로) */
const DISMISS_KEY = "nz_home_install_dismissed_at";
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
function dismissedRecently(): boolean {
  try {
    const t = Number(window.localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(t) && t > 0 && Date.now() - t < DISMISS_MS;
  } catch {
    return false;
  }
}

export function HomeInstall() {
  const promptReady = useInstallPromptAvailable();
  const [env, setEnv] = useState<{ standalone: boolean; ios: boolean; inapp: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    captureInstallPrompt();
    /* [1222 · 25] 첫 방문에는 띄우지 않는다 — 두 번째 방문부터(home-install-visit · 세션당 한 번 셈). 닫기(30일)는 그대로 */
    const firstVisit = !homeInstallVisitReady();
    setEnv({ standalone: isInstalled() || dismissedRecently() || firstVisit, ios: isIosSafari(), inapp: isInAppBrowser() });
  }, []);
  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* 저장이 막혀도 이 화면에서는 닫힌다 */
    }
    setEnv((e) => (e ? { ...e, standalone: true } : e));
  }, []);

  const mode: Mode = !env || env.standalone ? "none" : promptReady ? "prompt" : env.ios ? "ios" : env.inapp ? "inapp" : "none";

  const onClick = useCallback(async () => {
    if (mode === "prompt") {
      const deferred = takeDeferredInstallPrompt();
      if (!deferred) return;
      trackPwa("pwa_install_menu_click", { via: "prompt", source: "home" });
      try {
        await deferred.prompt();
        const choice = await deferred.userChoice;
        trackPwa("pwa_install_prompt_result", { outcome: choice.outcome, source: "home" });
      } catch {
        /* 이미 쓴 이벤트 — 다음 방문에 다시 온다 */
      }
      return;
    }
    if (mode === "ios") {
      trackPwa("pwa_install_menu_click", { via: "ios-hint", source: "home" });
      requestIosInstallHint();
      return;
    }
    if (mode === "inapp") {
      trackPwa("pwa_install_menu_click", { via: "inapp-guide", source: "home" });
      setOpen((v) => !v);
    }
  }, [mode]);

  const copyUrl = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + "/");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }, []);

  if (mode === "none") return null;

  /* [1217 · 개선 8] 카드(아이콘 원 · 두 줄 · 테두리 단추) → 얇은 한 줄(누르면 추가 · 오른쪽 ×). 홈 첫 판(노트 쓰기)보다 무겁지 않게 */
  return (
    <div className="mt-3 flex flex-col gap-1.5 rounded-2xl bg-surface px-3 py-1.5 md:mt-4">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onClick}
          aria-expanded={mode === "inapp" ? open : undefined}
          className="press flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left"
        >
          <Icon name="square-plus" size={18} className="shrink-0 text-text-2" />
          <span className="truncate t-sub font-bold text-ink">홈 화면에 추가</span>
          <span className="truncate t-caption text-text-3">앱처럼 바로 열기</span>
          <span className="ml-auto shrink-0 t-sub font-bold text-primary">추가 ›</span>
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label="홈 화면에 추가 안내 닫기"
          className="flex h-10 w-10 shrink-0 items-center justify-center text-text-3"
        >
          <Icon name="x" size={16} />
        </button>
      </div>
      {mode === "inapp" && open && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider py-1.5">
          <span className="t-sub text-text-2">이 앱에서는 안 됨 · 사파리 · 크롬에서 열기</span>
          <button type="button" onClick={copyUrl} className="tap-line t-sub font-bold text-text-2">
            {copied ? "주소 복사됨" : "주소 복사"}
          </button>
        </div>
      )}
    </div>
  );
}

export default HomeInstall;
