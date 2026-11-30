/**
 * [1218 · 13 · 39] 이 기기에 저장한 노트(가입 전) — 여러 편 보관.
 *
 * 30초 노트(1217)는 비회원이 저장하면 초안 키(nz_note_draft) 하나에만 남아, 두 번째 노트를 쓰면 첫 노트가 덮였다.
 * 비회원 저장(401) 때 초안 전체를 이 목록에 한 편으로 쌓는다. 가입 뒤 "올리기"는 한 편씩 초안 키로 옮겨 NoteForm 이 저장한다.
 *
 * 브라우저 전용(localStorage) — useEffect/핸들러 안에서만 부를 것. 순수 함수(parse/serialize)는 node:test 가 부른다.
 */

export const DEVICE_NOTES_KEY = "nz_device_notes";
export const DEVICE_NOTES_MAX = 20;

export type DeviceNote = {
  id: string;
  savedAt: string;
  aptName: string;
  region: string;
  /** 별 0~5(0 = 미입력) */
  stars: number;
  /** 한 줄 또는 탭 요약(없으면 "") */
  summary: string;
  /** NoteForm 초안(buildDraft 결과) 그대로 — 올릴 때 nz_note_draft 로 옮긴다 */
  draft: Record<string, unknown>;
};

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** 저장 문자열 → 목록(모양이 틀린 항목은 버린다 · 최신순) */
export function parseDeviceNotes(raw: string | null | undefined): DeviceNote[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    const out: DeviceNote[] = [];
    for (const it of arr) {
      if (!it || typeof it !== "object") continue;
      const o = it as Record<string, unknown>;
      const id = str(o.id);
      const savedAt = str(o.savedAt);
      const draft = o.draft && typeof o.draft === "object" ? (o.draft as Record<string, unknown>) : null;
      if (!id || !savedAt || !draft) continue;
      const stars = typeof o.stars === "number" && Number.isFinite(o.stars) ? Math.max(0, Math.min(5, Math.round(o.stars))) : 0;
      out.push({ id, savedAt, aptName: str(o.aptName), region: str(o.region), stars, summary: str(o.summary), draft });
    }
    return out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0)).slice(0, DEVICE_NOTES_MAX);
  } catch {
    return [];
  }
}

/** 한 편을 앞에 더한 새 목록(같은 id 는 바꾼다 · 최대 20편) */
export function withDeviceNote(list: readonly DeviceNote[], note: DeviceNote): DeviceNote[] {
  return [note, ...list.filter((n) => n.id !== note.id)].slice(0, DEVICE_NOTES_MAX);
}

export function newDeviceNoteId(now = Date.now()): string {
  return `dn_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/* ── 브라우저 ─────────────────────────────────────────── */

export function listDeviceNotes(): DeviceNote[] {
  try {
    return parseDeviceNotes(window.localStorage.getItem(DEVICE_NOTES_KEY));
  } catch {
    return [];
  }
}

/** 저장 성공이면 그 노트, 저장소가 막혔으면 null */
export function addDeviceNote(input: Omit<DeviceNote, "id" | "savedAt"> & { id?: string; savedAt?: string }): DeviceNote | null {
  const note: DeviceNote = {
    id: input.id || newDeviceNoteId(),
    savedAt: input.savedAt || new Date().toISOString(),
    aptName: input.aptName.trim(),
    region: input.region.trim(),
    stars: Math.max(0, Math.min(5, Math.round(input.stars || 0))),
    summary: input.summary.trim(),
    draft: input.draft,
  };
  try {
    window.localStorage.setItem(DEVICE_NOTES_KEY, JSON.stringify(withDeviceNote(listDeviceNotes(), note)));
    window.dispatchEvent(new Event("nz-device-notes"));
    return note;
  } catch {
    return null;
  }
}

export function removeDeviceNote(id: string): void {
  try {
    const next = listDeviceNotes().filter((n) => n.id !== id);
    window.localStorage.setItem(DEVICE_NOTES_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("nz-device-notes"));
  } catch {
    /* 저장소 막힘 — 목록 그대로 */
  }
}

/** 한 편을 작성 화면 초안 키(nz_note_draft)로 옮긴다 — /notes/new 가 "작성하던 노트 복원"으로 채우고 저장을 잇는다 */
export function moveDeviceNoteToDraft(id: string, draftKey = "nz_note_draft"): boolean {
  const n = listDeviceNotes().find((x) => x.id === id);
  if (!n) return false;
  try {
    window.localStorage.setItem(draftKey, JSON.stringify(n.draft));
    return true;
  } catch {
    return false;
  }
}

/** [1218 · 13] 주소에 ?device=<id> 를 단다(id 가 없으면 그대로) — 가입 뒤 돌아올 주소가 그 편을 다시 초안으로 옮기게 */
export function withDeviceParam(path: string, id: string | null | undefined): string {
  if (!id) return path;
  const [head, hash = ""] = path.split("#");
  const [base, query = ""] = head.split("?");
  const sp = new URLSearchParams(query);
  sp.set("device", id);
  return `${base}?${sp.toString()}${hash ? `#${hash}` : ""}`;
}
