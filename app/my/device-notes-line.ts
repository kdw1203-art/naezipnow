/* [1218 · 39] 이 기기 노트 한 줄 — "{단지} · ★{별} · {요약}". 빈 칸은 건너뛴다(별 0 = 미입력이라 "★0" 을 쓰지 않는다).
   순수 함수 — 화면(DeviceNotesCard)과 node:test 가 같이 쓴다. */
import type { DeviceNote } from "@/lib/notes/device-notes";

export function deviceNoteLine(n: Pick<DeviceNote, "aptName" | "stars" | "summary">): string {
  return [n.aptName.trim() || "이름 없는 노트", n.stars > 0 ? `★${n.stars}` : "", n.summary.trim()]
    .filter(Boolean)
    .join(" · ");
}

/** 작성 화면이 이 노트를 폼으로 불러오는 주소(/notes/new 쪽이 ?device= 를 읽는다) */
export function deviceNoteHref(id: string): string {
  return `/notes/new?device=${encodeURIComponent(id)}`;
}
