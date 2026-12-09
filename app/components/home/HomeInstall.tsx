"use client";
/* [1216 · 홈 화면에 추가] 소유자 2026-11-29 "홈화면 추가도 할 수 있게".
   · 크롬 계열(beforeinstallprompt 받음) → 누르면 설치 창
   · 아이폰 사파리 → 공유 › 홈 화면에 추가 안내(IosInstallHint · 전체 메뉴와 같은 길)
   · 인앱(카카오톡 · 네이버 · 인스타 등) → 그 앱에는 메뉴가 없다 → "사파리 · 크롬에서 열기" 한 줄 + 주소 복사
   · 이미 앱으로 실행 중이거나 어느 쪽도 아니면(PC 사파리 · 파이어폭스 등) 그리지 않는다 — 눌러도 아무 일 없는 단추는 만들지 않는다
   [1255 · F] 소유자 2026-12-09(스크린샷) "임장노트는 지우고 홈에 추가 버튼" — 홈 첫 칸 제목("임장노트") 자리의 작은 단추로 옮겼다.
   예전 띠(HomeMine 아래 한 줄 · 두 번째 방문부터 · × 닫기 30일)는 걷었다 — 같은 일을 하는 칸이 둘이 되지 않게.
   제목 줄 안의 작은 단추라 첫 방문 · 닫기 규칙 없이 늘 보인다(설치할 수 있는 환경일 때만). */
import { useCallback, useEffect, useRef, useState } from "react";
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
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureInstallPrompt();
    setEnv({ standalone: isInstalled(), ios: isIosSafari(), inapp: isInAppBrowser() });
  }, []);

  /* 인앱 안내 말풍선 — 바깥을 누르면 닫는다 */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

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
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={onClick}
        aria-expanded={mode === "inapp" ? open : undefined}
        className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-surface px-3.5 t-sub font-bold text-ink"
      >
        <Icon name="square-plus" size={16} className="shrink-0 text-text-2" />
        홈에 추가
      </button>
      {mode === "inapp" && open && (
        <div className="card absolute left-0 top-full z-20 mt-1.5 flex w-[min(300px,calc(100vw-2rem))] flex-col gap-1.5 rounded-xl p-3 shadow-md">
          <span className="t-sub text-text-2">이 앱에서는 안 됨 · 사파리 · 크롬에서 열기</span>
          <button type="button" onClick={copyUrl} className="tap-line self-start t-sub font-bold text-ink">
            {copied ? "주소 복사됨" : "주소 복사"}
          </button>
        </div>
      )}
    </div>
  );
}

export default HomeInstall;
