"use client";
/* [1218 · 49] 전체 메뉴 "화면 · 알림" 줄의 "글자 크게" 스위치 — ThemeToggle 과 같은 줄 모양. 상태는 <html data-font> 가 원본. */

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { isFontLarge, setFontLarge } from "./font-size-pref";

export function FontSizeToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isFontLarge()), []);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => {
        setFontLarge(!on);
        setOn(!on);
      }}
      className="flex items-center gap-2.5 rounded-lg px-3 py-[9px] t-body font-semibold text-text-2 transition-colors active:text-primary"
    >
      <Icon name="eye" size={17} />
      <span className="truncate">글자 크게</span>
      <span aria-hidden="true" className={`ml-auto t-sub font-bold ${on ? "text-primary" : "text-text-3"}`}>
        {on ? "켬" : "끔"}
      </span>
    </button>
  );
}
