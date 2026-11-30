/**
 * [1219 · 15] "지난 탭 값 불러오기" — 30초 노트에서 같은 단지를 다시 쓸 때 지난 노트의 항목 탭(9항목) · 별점.
 * 고르기(어느 편인가)는 지난번 한 줄과 같은 pickLastNote(lib/notes/device-notes). 작성 화면은 지연 조각 QuickLastNote 로만 부른다.
 */
import { CHECK_ITEMS, isNoteLevel, type NoteLevel } from "@/lib/notes/note-scores";
import type { LastNotePick } from "@/lib/notes/device-notes";

/* 이 기기 편 = 초안(draft.checks · draft.satisfaction) 그대로 · 내 노트 = 목록(mine)에 체크가 없어 상세(GET /api/inspection/notes/[id] ·
   주인은 note 전체) 한 번(metadata.fieldRatings · metadata.satisfaction). 축 점수에서 거꾸로 지어내지 않는다 — 적힌 탭만. */

export type LastTaps = { checks: Record<string, NoteLevel>; satisfaction: number | null };

/** 저장 모양(체크 맵 · 만족도 0~10) → 지난 탭 값. 탭이 하나도 없으면 null(버튼 없음) */
export function tapsFromSaved(checksRaw: unknown, satisfactionRaw: unknown): LastTaps | null {
  if (!checksRaw || typeof checksRaw !== "object") return null;
  const checks: Record<string, NoteLevel> = {};
  for (const k of CHECK_ITEMS) {
    const v = (checksRaw as Record<string, unknown>)[k];
    if (isNoteLevel(v)) checks[k] = v;
  }
  if (Object.keys(checks).length === 0) return null;
  const n = typeof satisfactionRaw === "number" ? satisfactionRaw : NaN;
  return { checks, satisfaction: Number.isFinite(n) && n >= 0 && n <= 10 ? n : null };
}

/** 고른 지난 노트 → 지난 탭 값(없음 · 실패 = null) */
export function loadLastTaps(pick: LastNotePick | null, fetcher: typeof fetch = fetch): Promise<LastTaps | null> {
  if (!pick) return Promise.resolve(null);
  if (pick.draft) return Promise.resolve(tapsFromSaved(pick.draft.checks, pick.draft.satisfaction));
  if (!pick.mineId) return Promise.resolve(null);
  return fetcher(`/api/inspection/notes/${encodeURIComponent(pick.mineId)}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { note?: { metadata?: Record<string, unknown> | null } } | null) =>
      tapsFromSaved(j?.note?.metadata?.fieldRatings, j?.note?.metadata?.satisfaction),
    )
    .catch(() => null);
}
