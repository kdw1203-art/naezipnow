"use client";

import { useEffect, useRef, useState } from "react";
import { useCopy } from "@/lib/ui/use-copy";
import { trackPlatformEvent } from "@/lib/platform-events-client";
import { KAKAO_JS_KEY } from "@/lib/kakao/sdk";
import { NoteKakaoShareLazy } from "./NoteLazyParts";

/* [1218 · 20] 노트 상세 "공유" 단추 하나 — 예전엔 "공유 링크" · "카카오톡" 두 단추가 나란히 섰다.
   ① 시스템 공유 시트(navigator.share)가 있으면 그것이 첫 선택(카카오톡 · 문자가 시트 안에 있다).
   ② 없거나 시트가 못 뜨면 단추 아래 작은 메뉴 한 겹 — "링크 복사" · "카카오톡"(키가 있을 때만, SDK 는 메뉴를 열 때 받는다).
   카카오 키가 없으면 메뉴 없이 바로 복사한다(고를 것이 하나뿐). 이벤트 이름은 ShareLinkButton 과 같다(같은 표에 남는다). */
const EV_SHARE_LINK_COPY = "share_link_copy";
const EV_CARD_SHARE = "card_share";

export function NoteShareMenu({
  url,
  kakaoUrl,
  title,
  description,
  className = "",
}: {
  /** 링크 복사 · 시스템 시트 주소(상대 경로 허용) */
  url: string;
  /** 카카오톡 공유 주소(utm 이 다르다) */
  kakaoUrl: string;
  title: string;
  description: string;
  className?: string;
}) {
  const { copy, copied } = useCopy("링크를 복사했어요");
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const absolute = (u: string) => new URL(u, window.location.href).toString();

  const copyLink = async () => {
    if (await copy(absolute(url))) {
      trackPlatformEvent({ eventName: EV_SHARE_LINK_COPY, source: "share", campaign: "funnel" });
    }
    setOpen(false);
  };

  const onShare = async () => {
    if (typeof window === "undefined") return;
    if (open) {
      setOpen(false);
      return;
    }
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: description || title, url: absolute(url) });
        trackPlatformEvent({ eventName: EV_CARD_SHARE, source: "share", campaign: "funnel", metadata: { channel: "webshare" } });
        return;
      } catch (e) {
        /* 시트를 닫은 것은 취소 — 메뉴를 다시 띄우지 않는다 */
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    if (!KAKAO_JS_KEY) {
      await copyLink();
      return;
    }
    setOpen(true);
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => void onShare()}
        aria-haspopup="menu"
        aria-expanded={open}
        className={className}
      >
        {copied ? "복사했어요" : "공유"}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="공유"
          className="absolute right-0 top-full z-30 mt-1.5 flex min-w-[148px] flex-col gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void copyLink()}
            className="flex min-h-10 items-center rounded-lg px-3 text-left t-sub font-bold text-ink hover:bg-bg"
          >
            링크 복사
          </button>
          <NoteKakaoShareLazy
            url={kakaoUrl}
            title={title}
            description={description}
            buttonTitle="노트 보기"
            className="!min-h-10 !justify-start !rounded-lg !border-0 !bg-transparent !px-3 hover:!bg-bg"
          />
        </div>
      )}
    </div>
  );
}
