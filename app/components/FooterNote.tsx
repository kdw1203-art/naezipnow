"use client";
/* [1213 · 설명은 푸터로] 소유자 2026-11-29 "복잡해 보여 · 별도의 설명이나 참조 같은 건 푸터에 다 몰아넣자".
   화면 곳곳의 기준 · 출처 · 반영일 줄을 푸터의 "이 화면의 기준 · 출처" 한 칸(#page-notes-body, Footer.tsx)으로 옮긴다.
   글은 지우지 않는다(사실 표기 유지) — 자리만 바꾼다. 푸터가 없는 화면(지도 등)에서는 제자리에 그린다. */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const PAGE_NOTES_BODY_ID = "page-notes-body";

export function FooterNote({
  label,
  children,
  fallback,
  as: Tag = "p",
  className,
}: {
  label?: string;
  children: ReactNode;
  /** 푸터가 없을 때 제자리에 그릴 것 — 없으면 as · className 으로 원래 꼴을 그린다 */
  fallback?: ReactNode;
  as?: "p" | "span" | "div";
  className?: string;
}) {
  const [target, setTarget] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => {
    setTarget(document.getElementById(PAGE_NOTES_BODY_ID));
  }, []);
  if (target === undefined) return null;
  if (target === null) return <>{fallback ?? (className !== undefined ? <Tag className={className}>{children}</Tag> : null)}</>;
  return createPortal(
    <div className="page-note">
      {label ? <span className="font-bold text-text-2">{label} </span> : null}
      {children}
    </div>,
    target,
  );
}

export default FooterNote;
