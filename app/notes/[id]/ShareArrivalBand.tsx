"use client";

import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import { readAuthedHint } from "@/lib/auth/authed-hint";
import { SHARE_BAND_SEEN_KEY, shouldShowShareBand } from "./share-arrival";

/* [1219 · 23] 공유 링크로 처음 온 사람에게 노트 위 한 줄 — "내집나우 · 임장노트를 쓰고 모으는 곳 ›"(→ /).
   판정은 ./share-arrival(주소의 utm_source=share|kakao · 이 기기 첫 방문 · 비로그인). 한 번만: 띄우는 순간 localStorage 표식.
   서버 HTML 에는 없다(주소 · 저장소를 봐야 안다) — NoteLazyParts 가 ssr:false 청크로 받는다. 채움 없는 흰 띠 · 닫기 ×. */
export function ShareArrivalBand() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = false;
    try {
      seen = window.localStorage.getItem(SHARE_BAND_SEEN_KEY) === "1";
    } catch {
      /* 저장소 차단 — 한 번만을 지킬 수 없으니 띄우지 않는다 */
      return;
    }
    if (!shouldShowShareBand({ search: window.location.search, seen, authed: readAuthedHint() })) return;
    try {
      window.localStorage.setItem(SHARE_BAND_SEEN_KEY, "1");
    } catch {
      return;
    }
    setShow(true);
  }, []);
  if (!show) return null;
  return (
    <div role="note" className="rise-in mb-3 flex items-center gap-2 rounded-xl border border-line bg-surface py-1 pl-3.5 pr-1">
      <Link href="/" className="min-w-0 flex-1 truncate py-2 t-sub font-bold text-ink no-underline">
        내집나우 · 임장노트를 쓰고 모으는 곳 ›
      </Link>
      <button
        type="button"
        onClick={() => setShow(false)}
        aria-label="안내 닫기"
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text-3"
      >
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

export default ShareArrivalBand;
