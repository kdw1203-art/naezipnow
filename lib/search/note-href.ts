/**
 * [1219 · 36] 검색 결과 단지 줄의 "노트 쓰기" — 임장노트 작성기(app/notes/new/NoteForm.tsx)가 읽는
 * ?apt=&region=&complexId= 그대로. 지도 단지 시트(ComplexInfoPanel noteHref)와 같은 파라미터 이름이다.
 * 클라이언트 번들에 실리는 파일 — 작게, 서버 import 금지.
 */
export function complexNoteHref(c: { id?: string | null; name?: string | null; region?: string | null }): string {
  const params = new URLSearchParams();
  const name = (c.name ?? "").trim();
  const region = (c.region ?? "").trim();
  const id = (c.id ?? "").trim();
  if (name) params.set("apt", name.slice(0, 60));
  if (region) params.set("region", region.slice(0, 60));
  /* 시연용 가짜 id(mock-)는 싣지 않는다 — 작성기가 없는 단지에 노트를 묶는다 */
  if (id && !id.startsWith("mock-")) params.set("complexId", id);
  const qs = params.toString();
  return qs ? `/notes/new?${qs}` : "/notes/new";
}
