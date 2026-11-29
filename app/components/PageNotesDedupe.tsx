"use client";
/* [1213 · 중복은 하나로] 푸터 "이 화면의 기준 · 출처"(#page-notes-body)에 같은 글이 두 번 모이면 뒤의 것을 숨긴다.
   화면 곳곳의 FooterNote 가 같은 출처("국토교통부 실거래 · 해제 신고 제외" 등)를 각자 보내기 때문 — 글은 지우지 않고 겹친 것만 감춘다. */
import { useEffect } from "react";
import { PAGE_NOTES_BODY_ID } from "./FooterNote";
import { dedupeNotes } from "@/lib/ui/dedupe-notes";

export function PageNotesDedupe() {
  useEffect(() => {
    const body = document.getElementById(PAGE_NOTES_BODY_ID);
    if (!body) return;
    const run = () => {
      const items = Array.from(body.querySelectorAll<HTMLElement>(":scope > .page-note"));
      const hide = dedupeNotes(items.map((el) => el.textContent ?? ""));
      items.forEach((el, i) => {
        if (el.hidden !== hide[i]) el.hidden = hide[i];
      });
    };
    run();
    const mo = new MutationObserver(run);
    mo.observe(body, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, []);
  return null;
}

export default PageNotesDedupe;
