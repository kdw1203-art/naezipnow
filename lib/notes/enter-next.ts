/**
 * [1219 · 17] 자판 "다음" — 한 줄 입력칸에서 Enter 를 누르면 같은 묶음([data-enter-scope])의 다음 입력칸으로 포커스를 옮긴다.
 * enterKeyHint="next" 와 짝이다(자판 글자만 "다음"이고 눌러도 아무 일이 없던 칸들). 한글 조합 중 Enter 는 건드리지 않는다.
 * 다음 칸이 없으면 기본 동작(자판 닫기 · 폼 제출 없음 — 작성 화면엔 <form> 이 없다). 지연 조각(NoteUnitPick · NoteFieldDetail ·
 * NoteLocationManual)만 부른다.
 */
import type { KeyboardEvent } from "react";

/** 다음 칸 후보 — 글자 · 숫자 입력과 여러 줄 칸(체크 · 슬라이더 · 파일 · 버튼은 아니다) */
export const ENTER_NEXT_FIELDS =
  "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=button]):not([type=submit]):not([disabled]),textarea:not([disabled])";

/** 목록에서 지금 칸 다음 칸(없으면 null) — 순수 · 테스트 진입점 */
export function nextFieldOf<T>(fields: readonly T[], current: T): T | null {
  const i = fields.indexOf(current);
  return i >= 0 && i + 1 < fields.length ? fields[i + 1] : null;
}

export function focusNextOnEnter(e: KeyboardEvent<HTMLInputElement>): void {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  const el = e.currentTarget;
  const scope = el.closest("[data-enter-scope]");
  if (!scope) return;
  const next = nextFieldOf(Array.from(scope.querySelectorAll<HTMLElement>(ENTER_NEXT_FIELDS)), el as HTMLElement);
  if (!next) return;
  e.preventDefault();
  next.focus();
}
