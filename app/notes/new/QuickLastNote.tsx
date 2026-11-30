"use client";
/* [1218 · 14] "지난번 ★4 · 3일 전" — 30초 노트에서 단지를 고르면 같은 단지의 가장 최근 내 노트 한 줄.
   로그인 = /api/inspection/notes/mine 한 번(약속은 NoteForm 의 ref 에 — 다시 골라도 재사용) · 비회원 = 이 기기 목록.
   실패 · 없음 = 줄 없음. 단지를 고른 뒤에만 필요해 NoteForm 이 지연 로드한다(/notes/new 첫 로드 예산 470KB). */
/* [1219 · 15] 같은 줄 오른쪽 "지난 탭 값 불러오기" — 그 편에 항목 탭이 적혀 있을 때만(이 기기 편 = 초안 · 내 노트 = 상세 한 번).
   누르면 지금 비어 있는 탭 · 별점만 채운다(NoteForm 의 onFill — 지금 고른 값은 그대로). 채운 뒤 버튼은 사라진다. */
import { useEffect, useState, type MutableRefObject } from "react";
import { fetchMineNotes, lastNoteLine, listDeviceNotes, pickLastNote, type MineNoteLite } from "@/lib/notes/device-notes";
import { loadLastTaps, type LastTaps } from "@/lib/notes/last-taps";

export function QuickLastNote(p: {
  complexId: string | null;
  aptName: string;
  guest: boolean;
  /** 지금 올리는 이 기기 편(?device=) — 자기 자신을 "지난번"으로 말하지 않게 */
  excludeId: string | null;
  mineRef: MutableRefObject<Promise<MineNoteLite[]> | null>;
  /** [1219 · 15] 지난 탭 값 채우기 — 없으면 버튼 없음 */
  onFill?: (taps: LastTaps) => void;
}) {
  const [line, setLine] = useState<string | null>(null);
  const [taps, setTaps] = useState<LastTaps | null>(null);
  const { complexId, aptName, guest, excludeId, mineRef } = p;
  useEffect(() => {
    let alive = true;
    const target = { complexId, aptName };
    setTaps(null);
    const mine = guest ? Promise.resolve([]) : (mineRef.current ??= fetchMineNotes());
    void mine.then((m) => {
      const device = guest ? listDeviceNotes().filter((n) => n.id !== excludeId) : [];
      if (!alive) return;
      setLine(lastNoteLine(target, m, device));
      void loadLastTaps(pickLastNote(target, m, device)).then((t) => {
        if (alive) setTaps(t);
      });
    });
    return () => {
      alive = false;
    };
  }, [complexId, aptName, guest, excludeId, mineRef]);
  if (!line) return null;
  return (
    <div className="-mt-1 flex items-center justify-between gap-2 px-1">
      <p className="m-0 min-w-0 truncate t-caption text-text-3">{line}</p>
      {taps && p.onFill ? (
        <button
          type="button"
          onClick={() => {
            p.onFill?.(taps);
            setTaps(null);
          }}
          className="shrink-0 py-[5px] t-caption font-bold text-primary"
        >
          지난 탭 값 불러오기
        </button>
      ) : null}
    </div>
  );
}
