"use client";
/* [1248 · 간결화] 폰 푸터 "더보기" — 링크 묶음 전체를 펼치고 접는다(PC 는 늘 펼침이라 이 단추가 없다).
   링크는 접혀 있어도 HTML 에 그대로 있다(크롤 경로 · 찾기). 펼침 표식은 nav 의 data-more 하나 — CSS(group-data)가 나머지를 한다. */
import { useState } from "react";

export function FooterMoreToggle() {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={(e) => {
        const nav = e.currentTarget.closest("nav");
        const next = !open;
        if (nav) {
          if (next) nav.setAttribute("data-more", "1");
          else nav.removeAttribute("data-more");
        }
        setOpen(next);
      }}
      className="tap-line font-bold text-text-2 md:hidden"
    >
      {open ? "접기" : "더보기"}
    </button>
  );
}
