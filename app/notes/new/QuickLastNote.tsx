"use client";
/* [1218 · 14] "지난번 ★4 · 3일 전" — 30초 노트에서 단지를 고르면 같은 단지의 가장 최근 내 노트 한 줄.
   로그인 = /api/inspection/notes/mine 한 번(약속은 NoteForm 의 ref 에 — 다시 골라도 재사용) · 비회원 = 이 기기 목록.
   실패 · 없음 = 줄 없음. 단지를 고른 뒤에만 필요해 NoteForm 이 지연 로드한다(/notes/new 첫 로드 예산 470KB). */
import { useEffect, useState, type MutableRefObject } from "react";
import { fetchMineNotes, lastNoteLine, listDeviceNotes, type MineNoteLite } from "@/lib/notes/device-notes";

export function QuickLastNote(p: {
  complexId: string | null;
  aptName: string;
  guest: boolean;
  /** 지금 올리는 이 기기 편(?device=) — 자기 자신을 "지난번"으로 말하지 않게 */
  excludeId: string | null;
  mineRef: MutableRefObject<Promise<MineNoteLite[]> | null>;
}) {
  const [line, setLine] = useState<string | null>(null);
  const { complexId, aptName, guest, excludeId, mineRef } = p;
  useEffect(() => {
    let alive = true;
    const target = { complexId, aptName };
    const mine = guest ? Promise.resolve([]) : (mineRef.current ??= fetchMineNotes());
    void mine.then((m) => {
      const device = guest ? listDeviceNotes().filter((n) => n.id !== excludeId) : [];
      if (alive) setLine(lastNoteLine(target, m, device));
    });
    return () => {
      alive = false;
    };
  }, [complexId, aptName, guest, excludeId, mineRef]);
  return line ? <p className="m-0 -mt-1 px-1 t-caption text-text-3">{line}</p> : null;
}
