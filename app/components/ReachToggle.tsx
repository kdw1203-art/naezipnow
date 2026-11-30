"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { isReachMode, setReachMode } from "@/lib/client/reach-mode";

/** [1219 · 50] "한 손 모드" 스위치 — 글자 크게(FontSizeToggle)와 같은 줄 모양. 상태는 <html data-reach> 가 원본(lib/client/reach-mode) */
export function ReachToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isReachMode()), []);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => {
        setReachMode(!on);
        setOn(!on);
      }}
      className="flex items-center gap-2.5 rounded-lg px-3 py-[9px] t-body font-semibold text-text-2 transition-colors active:text-primary"
    >
      <Icon name="phone" size={17} />
      <span className="truncate">한 손 모드</span>
      <span aria-hidden="true" className={`ml-auto t-sub font-bold ${on ? "text-primary" : "text-text-3"}`}>
        {on ? "켬" : "끔"}
      </span>
    </button>
  );
}


export default ReachToggle;
