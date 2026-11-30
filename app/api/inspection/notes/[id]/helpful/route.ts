import { NextResponse, type NextRequest } from "next/server";
import { safeAuth } from "@/lib/safe-auth";
import { getNote } from "@/lib/inspection/store-db";
import { getNoteHelpful, setNoteHelpful } from "@/lib/inspection/note-helpful";
import { appendInboxNotification } from "@/lib/notifications/inbox";
import { applyRateLimit, rateLimit, tooManyRequests, WRITE_RATE_LIMIT } from "@/lib/rate-limit";
import { dbUnavailable } from "@/lib/api/db-unavailable";
import { logger } from "@/lib/log";

export const runtime = "nodejs";

/* [1219 · 22] /api/inspection/notes/[id]/helpful — "도움됐어요"(공개 노트 · 한 사람 한 번 · 다시 누르면 취소).
 * GET: { count, mine } · POST { on: boolean }: 로그인 · 공개 노트 · 내 노트 아님(rating 라우트와 같은 규칙).
 * 보호: IP 한도 + 계정당 분당 30회. 첫 표시일 때만 작성자에게 인앱 알림. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await safeAuth();
  const email = session?.user?.email?.trim().toLowerCase() ?? null;
  try {
    const note = await getNote(id);
    if (!note || !note.isPublic) return NextResponse.json({ error: "없음" }, { status: 404 });
    const state = await getNoteHelpful(id, email);
    return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return dbUnavailable("note-helpful", e);
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limited = await applyRateLimit(req, WRITE_RATE_LIMIT);
  if (limited) return limited;
  const session = await safeAuth();
  const email = session?.user?.email?.trim().toLowerCase() ?? null;
  if (!email) return NextResponse.json({ error: "로그인 필요" }, { status: 401 });
  const rlUser = rateLimit(`note-helpful:${email}`, { limit: 30, windowMs: 60_000 });
  if (!rlUser.ok) return tooManyRequests(rlUser.retryAfterSec);

  let on = true;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    on = body.on !== false;
  } catch {
    /* 본문 없으면 켜기 */
  }
  const { id } = await params;
  let note: Awaited<ReturnType<typeof getNote>>;
  try {
    note = await getNote(id);
  } catch (e) {
    return dbUnavailable("inspection-note", e);
  }
  if (!note || !note.isPublic) return NextResponse.json({ error: "없음" }, { status: 404 });
  if (note.authorEmail && note.authorEmail.toLowerCase() === email) {
    return NextResponse.json({ error: "내 노트", code: "own_note" }, { status: 403 });
  }
  try {
    const { created } = await setNoteHelpful({ noteId: id, voterEmail: email, on });
    if (created && note.authorEmail) {
      const title = (note.aptName?.trim() || note.title).slice(0, 30);
      void appendInboxNotification({
        userEmail: note.authorEmail,
        title: "임장노트가 도움이 됐대요",
        body: `"${title}" · 도움됐어요 1건`,
        actionUrl: `/notes/${id}`,
      }).catch((e) => logger.error("[note-helpful-notify]", e));
    }
    const state = await getNoteHelpful(id, email);
    return NextResponse.json({ ok: true, ...state }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return dbUnavailable("note-helpful", e);
  }
}
