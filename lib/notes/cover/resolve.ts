/**
 * 목록 커버 한 곳 — "이 노트의 썸네일 주소는 무엇인가". **순수 모듈**.
 *
 * 노트 목록 격자·피드(lib/notes/feed-note)·동네 피드(lib/town/feed)·(보고서의 한 줄 변경으로) 공개 프로필·서재·
 * OG 가 전부 이 함수를 부른다 — 커버 규칙이 화면마다 따로 늙지 않게.
 *
 *  · metadata.cover 가 있고 **지금 노트 원문으로 다시 검증해도 통과**하면 → `/api/og/note-cover/{id}?v=…`
 *    (저장 뒤 본문에서 그 숫자가 지워졌으면 옛 숫자를 계속 걸어 두지 않는다 — 사진으로 돌아간다)
 *  · 아니면 지금처럼 첫 사진(없으면 null → 화면의 단색 타일) — [1222 · 12] Lab 노트는 지도 카드(card_07)가 먼저
 */
import { coverImagePath, coverVersion, readCoverSpec, type CoverShape, type CoverSpec } from "./spec";
import { buildNumberCorpus, verifyCoverText, type CoverNote } from "./verify";
import { coverPhotoOf, isLabCoverNote } from "./rules";

export type ResolvedCover = {
  /** 목록에 거는 주소 — 템플릿이면 렌더 라우트, 아니면 첫 사진 */
  url: string | null;
  /** 템플릿 썸네일인가(글자가 그림 안에 있으므로 목록이 제목 오버레이를 다시 그릴 필요가 없다) */
  template: boolean;
  /** 검증을 통과한 저장값(없으면 null) */
  spec: CoverSpec | null;
  /** photo 변형이 깔 사진(허용 주소) — 그 밖에는 null */
  photoUrl: string | null;
};

function firstPhoto(note: CoverNote): string | null {
  const photos = Array.isArray(note.photos) ? note.photos : [];
  const first = photos.find((p) => typeof p === "string" && p.trim());
  return typeof first === "string" ? first : null;
}

/* [1222 · 12] Lab 노트 목록 썸네일 = 지도 카드. Lab 노트의 12장은 전부 같은 진초록 데이터 카드라 첫 장(card_01 · 표지)을
   걸면 목록이 한 장을 30번 찍은 것처럼 보였다. Lab 규격상 7번째 장(card_07)이 실제 OSM 지도 카드라 단지마다 그림이 다르다 —
   파일 이름(card_07)을 먼저 찾고, 없으면 7번째 자리(photos[6]). 둘 다 없으면 지금처럼 첫 장. 사람 노트는 그대로(첫 사진).
   목록 커버 규칙 한 곳이라 노트 목록 · 홈 "공개 임장노트" · 동네 · 프로필이 같이 따른다(상세 · 사진 넘김은 photos 를 그대로 쓴다). */
const LAB_MAP_CARD_RE = /(?:^|\/)card_07\.(?:png|jpe?g|webp|avif)(?:[?#]|$)/i;
/** Lab 규격의 지도 카드 자리(0부터) — card_07 */
export const LAB_MAP_CARD_INDEX = 6;

/** Lab 노트인가 — 작성자 표기 · 제목 표식(isLabCoverNote) 또는 slug "lab-…"(자동 작성 노트의 주소 꼴) */
export function isLabListNote(note: CoverNote & { slug?: string | null }): boolean {
  if (isLabCoverNote(note)) return true;
  const meta = note.metadata && typeof note.metadata === "object" ? (note.metadata as Record<string, unknown>) : null;
  const slug = typeof note.slug === "string" ? note.slug : typeof meta?.slug === "string" ? (meta.slug as string) : "";
  return slug.trim().toLowerCase().startsWith("lab-");
}

/** Lab 노트의 지도 카드 주소 — 없으면 null(호출부가 첫 장으로 내려간다) */
export function labMapCardPhoto(note: CoverNote): string | null {
  const photos = (Array.isArray(note.photos) ? note.photos : []).filter(
    (p): p is string => typeof p === "string" && p.trim().length > 0,
  );
  const named = photos.find((p) => LAB_MAP_CARD_RE.test(p));
  if (named) return named;
  const raw = Array.isArray(note.photos) ? note.photos[LAB_MAP_CARD_INDEX] : undefined;
  return typeof raw === "string" && raw.trim() ? raw : null;
}

/** 목록 썸네일로 걸 사진 — Lab 은 지도 카드 → 첫 장, 사람 노트는 첫 사진 */
export function listPhotoOf(note: CoverNote & { slug?: string | null }): string | null {
  if (isLabListNote(note)) return labMapCardPhoto(note) ?? firstPhoto(note);
  return firstPhoto(note);
}

/** 저장된 커버가 지금 노트로도 유효한가 — 렌더 라우트도 같은 판정을 쓴다 */
export function validCoverSpec(note: CoverNote): CoverSpec | null {
  const spec = readCoverSpec(note.metadata);
  if (!spec) return null;
  return verifyCoverText(spec, buildNumberCorpus(note)).ok ? spec : null;
}

export function resolveNoteCover(
  note: CoverNote & { id: string },
  opts: { photoHost?: string | null; shape?: CoverShape } = {},
): ResolvedCover {
  const spec = validCoverSpec(note);
  if (spec) {
    const photoUrl = spec.variant === "photo" ? (opts.photoHost === undefined ? coverPhotoOf(note) : coverPhotoOf(note, opts.photoHost)) : null;
    return { url: coverImagePath(note.id, coverVersion(spec, photoUrl), opts.shape), template: true, spec, photoUrl };
  }
  /* [1222 · 12] Lab 은 지도 카드(card_07) → 첫 장 · 사람 노트는 첫 사진 그대로 */
  return { url: listPhotoOf(note), template: false, spec: null, photoUrl: null };
}

/** 목록 카드용 한 줄 — 주소만. [1015] 넓은 카드 커버 자리는 shape="wide"(1200×630) */
export function noteCoverUrl(note: CoverNote & { id: string }, shape: CoverShape = "square"): string | null {
  return resolveNoteCover(note, { shape }).url;
}
