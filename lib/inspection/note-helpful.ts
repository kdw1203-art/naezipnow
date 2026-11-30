import { getServiceSupabase } from "@/lib/supabase/service";

/* [1219 · 22] "도움됐어요" — 공개 임장노트에 독자가 한 번 누르는 표시. 서버 전용(service role).
 * 표: note_helpful(supabase/migrations/20261130010000_note_helpful.sql) · RLS 켜고 정책 없음(note_ratings 와 같다).
 * 밖으로 나가는 것은 **수와 묻는 사람 자신이 눌렀는지**뿐 — 누가 눌렀는지는 나가지 않는다. */

type Row = { note_id: string; voter_email: string };

/** 로컬(키 없음) 개발용 메모리 폴백 */
const memory: Row[] = [];

export type HelpfulState = { count: number; mine: boolean };

export async function getNoteHelpful(noteId: string, viewerEmail: string | null): Promise<HelpfulState> {
  const id = String(noteId ?? "").trim();
  const me = viewerEmail?.trim().toLowerCase() ?? "";
  const sb = getServiceSupabase();
  if (!sb) {
    const rows = memory.filter((r) => r.note_id === id);
    return { count: rows.length, mine: Boolean(me && rows.some((r) => r.voter_email === me)) };
  }
  const { data, error } = await sb.from("note_helpful").select("voter_email").eq("note_id", id).limit(5000);
  if (error) throw new Error(`note_helpful 조회 실패: ${error.message}`);
  const rows = (data ?? []) as { voter_email: string }[];
  return { count: rows.length, mine: Boolean(me && rows.some((r) => String(r.voter_email).toLowerCase() === me)) };
}

/** 켜기/끄기 — created = 이 사람의 첫 표시인가(작성자 알림을 한 번만) */
export async function setNoteHelpful(input: { noteId: string; voterEmail: string; on: boolean }): Promise<{ created: boolean }> {
  const noteId = input.noteId.trim();
  const email = input.voterEmail.trim().toLowerCase();
  const sb = getServiceSupabase();
  if (!sb) {
    const i = memory.findIndex((r) => r.note_id === noteId && r.voter_email === email);
    if (input.on && i < 0) {
      memory.push({ note_id: noteId, voter_email: email });
      return { created: true };
    }
    if (!input.on && i >= 0) memory.splice(i, 1);
    return { created: false };
  }
  if (input.on) {
    const { data, error } = await sb
      .from("note_helpful")
      .upsert({ note_id: noteId, voter_email: email }, { onConflict: "note_id,voter_email", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error(`note_helpful 저장 실패: ${error.message}`);
    return { created: Array.isArray(data) && data.length > 0 };
  }
  const { error } = await sb.from("note_helpful").delete().eq("note_id", noteId).eq("voter_email", email);
  if (error) throw new Error(`note_helpful 삭제 실패: ${error.message}`);
  return { created: false };
}
