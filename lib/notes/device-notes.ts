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

/* ── [1218 · 14] "지난번 ★4 · 3일 전" — 같은 단지의 내 최근 노트 한 줄 ──────────────
   작성 화면(/notes/new)은 이 모듈을 지연 로드한다(첫 로드 예산 470KB) — 그래서 이 한 줄 셈도 여기 둔다. */

/** /api/inspection/notes/mine 의 items(FeedNote) 중 쓰는 필드만 — [1219 · 15] id 는 지난 탭 값(노트 상세 조회)의 열쇠 */
export type MineNoteLite = { id?: string; aptName?: string; complexHref?: string; score?: number; createdAt?: string };
/** 이 기기에 저장한 노트(lib/notes/device-notes DeviceNote) 중 쓰는 필드만 — [1219 · 15] draft = 지난 탭 값 재료 */
export type DeviceNoteLite = { aptName: string; stars: number; savedAt: string; draft?: Record<string, unknown> };

const nameKey = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "").toLowerCase();

function hrefHasComplex(href: string | undefined, complexId: string): boolean {
  if (!href || !complexId) return false;
  const tail = href.split("?")[0].split("/").pop() ?? "";
  let dec = tail;
  try {
    dec = decodeURIComponent(tail);
  } catch {
    /* 깨진 인코딩 — 원문으로 비교 */
  }
  return tail === complexId || dec === complexId;
}

function ageLabel(t: number, now: number): string {
  const days = Math.floor((now - t) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "오늘";
  if (days === 1) return "어제";
  return `${days}일 전`;
}

/**
 * 같은 단지(complexId 우선, 없으면 단지명)의 가장 최근 노트 → "지난번 ★4 · 3일 전". 없으면 null.
 * 내 노트 별 = 기록 점수(0~100) ÷ 20 반올림(0 이면 별 없이 "지난번 노트 · 3일 전").
 */
/** [1219 · 15] 같은 단지의 가장 최근 노트 하나 — 지난번 한 줄과 "지난 탭 값 불러오기"가 같은 편을 고른다 */
export type LastNotePick = { t: number; stars: number; mineId?: string; draft?: Record<string, unknown> };

export function pickLastNote(
  target: { complexId?: string | null; aptName?: string | null },
  mine: readonly MineNoteLite[],
  device: readonly DeviceNoteLite[],
): LastNotePick | null {
  const cid = (target.complexId ?? "").trim();
  const key = nameKey(target.aptName);
  if (!cid && !key) return null;
  let best: LastNotePick | null = null;
  const take = (pick: LastNotePick) => {
    if (Number.isFinite(pick.t) && (!best || pick.t > best.t)) best = pick;
  };
  for (const n of mine) {
    const hit = (cid && hrefHasComplex(n.complexHref, cid)) || (key && nameKey(n.aptName) === key);
    if (!hit || !n.createdAt) continue;
    const score = typeof n.score === "number" && Number.isFinite(n.score) ? n.score : 0;
    take({ t: Date.parse(n.createdAt), stars: Math.max(0, Math.min(5, Math.round(score / 20))), mineId: n.id || undefined });
  }
  for (const d of device) {
    if (!key || nameKey(d.aptName) !== key) continue;
    take({ t: Date.parse(d.savedAt), stars: Math.max(0, Math.min(5, Math.round(d.stars || 0))), draft: d.draft });
  }
  return best;
}

export function lastNoteLine(
  target: { complexId?: string | null; aptName?: string | null },
  mine: readonly MineNoteLite[],
  device: readonly DeviceNoteLite[],
  now: number = Date.now(),
): string | null {
  const b = pickLastNote(target, mine, device);
  if (!b) return null;
  return `지난번 ${b.stars > 0 ? `★${b.stars}` : "노트"} · ${ageLabel(b.t, now)}`;
}

/** [1218 · 14] 내 노트 목록(로그인) — 지난번 한 줄의 재료. 실패 · 비로그인은 [] */
export function fetchMineNotes(): Promise<MineNoteLite[]> {
  return fetch("/api/inspection/notes/mine", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { items?: unknown } | null) => (Array.isArray(j?.items) ? (j.items as MineNoteLite[]) : []))
    .catch(() => []);
}

/** [1218 · 13] 작성 화면 ?device=<id> — 그 편을 초안 키로 옮기고 표식을 주소에서 지운다(새로고침에 낡은 편으로 다시 덮지 않게) */
export function takeDeviceNote(id: string, draftKey = "nz_note_draft"): boolean {
  const moved = moveDeviceNoteToDraft(id, draftKey);
  /* [1250 · 7] 노트 깔때기 "기기 저장 편을 들고 돌아옴" — 7일 깔때기 "저장 시도 2 → 기기 저장 2 → 완료 0"에서 기기 저장 뒤가
     비어 있었다. resume=note_save 면 가입 · 로그인 뒤 돌아온 것(저장이 이어진다), 없으면 내 화면 "이 기기 노트"에서 연 것.
     계측은 여기(지연 모듈)서 — 작성 화면 첫 로드(470KB 예산)에 글자를 더하지 않는다. 실패해도 옮기기와 무관. */
  if (moved) {
    let resume: string | null = null;
    try {
      resume = new URLSearchParams(window.location.search).get("resume");
    } catch {
      /* 주소 접근 불가 — 돌아온 길만 모른다 */
    }
    void import("@/lib/platform-events-client")
      .then(({ trackPlatformEvent }) =>
        trackPlatformEvent({ eventName: "note_device_resume", source: "note_form", campaign: "funnel", metadata: { funnel: "note", resume } }),
      )
      .catch(() => {});
  }
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete("device");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  } catch {
    /* 주소 접근 불가 — 표식이 남아도 같은 편을 다시 옮길 뿐 */
  }
  return moved;
}
