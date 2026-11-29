/* [1215 · 49] 비회원 관심 단지 — 가입 없이 이 브라우저에 3곳까지 담는다.

   왜: 관심 등록을 누르면 곧바로 가입 창이 떴다 — "일단 담아 두고 비교"하려는 첫 방문자가 첫 누름에서 막혔다.
   이제 3곳까지는 이 기기(localStorage)에 담고, 4번째에서만 한 줄로 가입을 권한다.

   지키는 것:
   · 이 브라우저에만 남는다 — 서버로 보내지 않는다. 단지 id · 이름 · 시각 셋뿐.
   · 저장소를 못 쓰면(사생활 보호 모드 · 차단) 조용히 "unavailable" — 호출부는 예전처럼 가입 창으로.
   · 모든 읽기 · 쓰기를 try/catch 로 감싼다. 깨진 값은 빈 목록으로 읽는다.
   · 로그인한 사람의 관심 단지(서버 /api/me/watchlist)와 섞지 않는다 — 로그인 동작은 그대로. */

export const GUEST_WATCH_KEY = "nz_guest_watch";
export const GUEST_WATCH_LIMIT = 3;
/** 같은 화면의 다른 버튼 · 목록이 같은 상태를 말하도록 알리는 창 이벤트 */
export const GUEST_WATCH_EVENT = "nz:guest-watch";
/** 4번째에서 보이는 한 줄 */
export const GUEST_WATCH_FULL_LINE = `관심 단지는 가입 없이 ${GUEST_WATCH_LIMIT}곳까지 · 더 담으려면 가입`;

export type GuestWatchItem = { complexId: string; complexName: string; at: number };
export type GuestWatchResult =
  | { status: "added" | "exists" | "removed"; items: GuestWatchItem[] }
  | { status: "full"; items: GuestWatchItem[] }
  | { status: "unavailable"; items: GuestWatchItem[] };

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): GuestWatchItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: GuestWatchItem[] = [];
    for (const it of v) {
      if (!it || typeof it !== "object") continue;
      const r = it as Partial<GuestWatchItem>;
      if (typeof r.complexId !== "string" || !r.complexId) continue;
      if (out.some((o) => o.complexId === r.complexId)) continue;
      out.push({
        complexId: r.complexId,
        complexName: typeof r.complexName === "string" ? r.complexName : "",
        at: typeof r.at === "number" ? r.at : 0,
      });
    }
    return out.slice(0, GUEST_WATCH_LIMIT);
  } catch {
    return [];
  }
}

/** 담아 둔 단지(최근 순서 그대로 · 최대 3) */
export function readGuestWatch(storage: StorageLike | null = defaultStorage()): GuestWatchItem[] {
  if (!storage) return [];
  try {
    return parse(storage.getItem(GUEST_WATCH_KEY));
  } catch {
    return [];
  }
}

export function isGuestWatching(complexId: string, storage: StorageLike | null = defaultStorage()): boolean {
  return readGuestWatch(storage).some((it) => it.complexId === complexId);
}

function write(storage: StorageLike, items: GuestWatchItem[]): boolean {
  try {
    if (items.length === 0) storage.removeItem(GUEST_WATCH_KEY);
    else storage.setItem(GUEST_WATCH_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function announce(items: GuestWatchItem[]): void {
  try {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent<GuestWatchItem[]>(GUEST_WATCH_EVENT, { detail: items }));
  } catch {
    /* 이벤트를 못 보내도 저장은 됐다 */
  }
}

/** 담기 — 이미 있으면 exists, 3곳이 차 있으면 full(저장하지 않는다), 저장소 불가면 unavailable */
export function addGuestWatch(
  complexId: string,
  complexName: string,
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): GuestWatchResult {
  if (!storage || !complexId) return { status: "unavailable", items: [] };
  const items = readGuestWatch(storage);
  if (items.some((it) => it.complexId === complexId)) return { status: "exists", items };
  if (items.length >= GUEST_WATCH_LIMIT) return { status: "full", items };
  const next = [...items, { complexId, complexName, at: now }];
  if (!write(storage, next)) return { status: "unavailable", items };
  announce(next);
  return { status: "added", items: next };
}

/** 빼기 */
export function removeGuestWatch(complexId: string, storage: StorageLike | null = defaultStorage()): GuestWatchResult {
  if (!storage) return { status: "unavailable", items: [] };
  const items = readGuestWatch(storage);
  const next = items.filter((it) => it.complexId !== complexId);
  if (next.length === items.length) return { status: "removed", items };
  if (!write(storage, next)) return { status: "unavailable", items };
  announce(next);
  return { status: "removed", items: next };
}
