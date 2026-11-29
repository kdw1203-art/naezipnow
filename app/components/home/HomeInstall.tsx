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

type Mode = "none" | "prompt" | "ios" | "inapp";

export function HomeInstall() {
  const promptReady = useInstallPromptAvailable();
  const [env, setEnv] = useState<{ standalone: boolean; ios: boolean; inapp: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    captureInstallPrompt();
    setEnv({ standalone: isInstalled(), ios: isIosSafari(), inapp: isInAppBrowser() });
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

  return (
    <div className="card mt-3 flex flex-col gap-2 rounded-2xl px-4 py-3 md:mt-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bg text-ink" aria-hidden="true">
            <Icon name="square-plus" size={20} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="t-body font-bold text-ink">홈 화면에 추가</span>
            <span className="truncate t-caption text-text-3">앱처럼 바로 열기</span>
          </span>
        </span>
        <button
          type="button"
          onClick={onClick}
          aria-expanded={mode === "inapp" ? open : undefined}
          className="btn-outline inline-flex min-h-[40px] shrink-0 items-center rounded-xl px-3.5 t-sub font-bold"
        >
          추가
        </button>
      </div>
      {mode === "inapp" && open && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-2">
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
