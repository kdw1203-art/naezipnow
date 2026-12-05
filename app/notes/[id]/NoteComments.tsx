"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useEffect, useState, type FormEvent } from "react";
import { ExpertBadge, type ExpertBadgeData } from "@/app/components/ExpertBadge";
import { useRouter } from "next/navigation";
import { loginHrefWithNext } from "@/lib/auth/auth-ux";
import { ReportButton } from "@/app/components/ReportButton";
import { CharCount } from "@/app/components/ui/CharCount";
import { useSoftSignup } from "@/app/components/soft-signup/soft-signup-context";
import { useToast } from "@/app/components/toast/use-toast";

/* [967 · 12] 임장노트 댓글 — app/town/news/[id]/CommentThread 를 본떴다(1단계 답글).
 *
 * 노트 상세는 force-dynamic 이라 서버가 뷰어를 안다 — 댓글 목록·상대시각·"내 댓글"
 * 판정을 서버가 계산해 props 로 준다(커뮤니티 스레드는 ISR 이라 클라이언트가 GET 으로
 * 다시 물었지만, 여기서는 그 왕복이 필요 없다). 상대시각을 클라에서 다시 계산하면
 * hydration 이 어긋나므로 라벨은 서버 것을 그대로 쓴다. 등록·삭제 뒤에는
 * router.refresh() 로 서버 목록을 다시 받는다 — 권한의 진실은 늘 서버 API 다.
 *
 * 삭제 권한: 내 댓글(ownCommentIds) 또는 노트 소유자·관리자(canModerate). 확인은
 * 댓글 줄 안에서 2단계 인라인으로(confirm 없음). 신고는 공용 ReportButton 에
 * postId=노트 id + commentId 를 그대로 싣는다 — /api/moderation/content-report 가
 * 노트 댓글도 target_note_id 로 받도록 고쳤다. */

export type NoteCommentView = {
  id: string;
  authorLabel: string;
  body: string;
  createdAt: string;
  parentId: string | null;
  deleted: boolean;
  /** [1047] 인증 전문가 마크 — 서버(lib/inspection/note-comments)가 채운다 */
  expertBadge?: ExpertBadgeData | null;
};

const MAX_LEN = 1000;

/* [1057 · C7] 등록이 401 이면(세션 만료) 로그인 시트 → 전체 이동으로 입력한 글이 사라졌다. 로그인으로 가기 전에 sessionStorage(노트 id 키)에
   두고, 돌아와 마운트하면 맨 위 댓글칸에 되살린다(한 번 읽고 지운다). */
const draftKey = (noteId: string) => `nz:note-comment-draft:${noteId}`;
function stashDraft(noteId: string, text: string) {
  try {
    if (text) window.sessionStorage.setItem(draftKey(noteId), text);
  } catch {
    /* 저장 공간 막힘 — 이번엔 못 남긴다 */
  }
}

export function NoteComments({
  noteId,
  comments,
  relativeLabels,
  ownCommentIds,
  canModerate,
  loggedIn,
}: {
  noteId: string;
  comments: NoteCommentView[];
  /** 서버에서 계산한 상대시각(comment.id → "3시간 전") — 클라 재계산 금지 */
  relativeLabels: Record<string, string>;
  /** 뷰어가 쓴 댓글 id — 이메일 대신 이것만 내려온다 */
  ownCommentIds: string[];
  /** 노트 소유자·관리자 — 모든 댓글을 지울 수 있다 */
  canModerate: boolean;
  loggedIn: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const own = new Set(ownCommentIds);

  async function remove(commentId: string) {
    if (busyId) return;
    setBusyId(commentId);
    setError(null);
    try {
      const res = await fetch(`/api/inspection/notes/${noteId}/comments`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId }),
      });
      if (res.status === 401) {
        /* [1054] 로그인 뒤 이 노트의 댓글 자리로 */
        router.push(loginHrefWithNext(`/notes/${encodeURIComponent(noteId)}#comments`));
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "댓글 삭제 실패 · 잠시 후 다시");
        return;
      }
      setConfirmId(null);
      showToast("댓글을 삭제했어요");
      router.refresh();
    } catch {
      setError("연결이 끊겼어요. 다시 시도해 주세요");
    } finally {
      setBusyId(null);
    }
  }

  const live = comments.filter((c) => !c.deleted || comments.some((r) => r.parentId === c.id));
  const topLevel = live.filter((c) => !c.parentId);
  const repliesOf = (id: string) => live.filter((c) => c.parentId === id);
  const visibleCount = comments.filter((c) => !c.deleted).length;

  return (
    <div className="flex flex-col gap-3">
      {/* [1249 · 디자인 14] 소유자 승인 — 빈 노트 끝에 "독자 평가 0 · 평가 없음 · 댓글 0 · 댓글 없음" 네 줄이 섰다.
          댓글이 없으면 머리("댓글 0")와 "댓글 없음" 줄을 걷고 아래 입력칸 하나만(입력칸 안내가 같은 말을 한다) */}
      {visibleCount > 0 && <div className="t-body font-bold text-ink">댓글 {visibleCount}</div>}
      {error && (
        <p role="alert" className="t-sub font-bold text-danger">
          {error}
        </p>
      )}
      {topLevel.length === 0 ? null : (
        topLevel.map((c) => (
          <div key={c.id} className="flex flex-col gap-2">
            <CommentRow
              noteId={noteId}
              c={c}
              label={relativeLabels[c.id] ?? ""}
              canDelete={!c.deleted && (own.has(c.id) || canModerate)}
              confirming={confirmId === c.id}
              busy={busyId === c.id}
              onAskDelete={() => setConfirmId(confirmId === c.id ? null : c.id)}
              onConfirmDelete={() => void remove(c.id)}
              onCancelDelete={() => setConfirmId(null)}
              onReply={
                loggedIn && !c.deleted
                  ? () => setReplyTo(replyTo === c.id ? null : c.id)
                  : undefined
              }
              replying={replyTo === c.id}
            />
            {repliesOf(c.id).map((r) => (
              <div key={r.id} className="ml-9 border-l-2 border-line pl-3">
                <CommentRow
                  noteId={noteId}
                  c={r}
                  label={relativeLabels[r.id] ?? ""}
                  canDelete={!r.deleted && (own.has(r.id) || canModerate)}
                  confirming={confirmId === r.id}
                  busy={busyId === r.id}
                  onAskDelete={() => setConfirmId(confirmId === r.id ? null : r.id)}
                  onConfirmDelete={() => void remove(r.id)}
                  onCancelDelete={() => setConfirmId(null)}
                />
              </div>
            ))}
            {replyTo === c.id && (
              <div className="ml-9">
                <NoteCommentForm
                  noteId={noteId}
                  parentId={c.id}
                  onDone={() => setReplyTo(null)}
                />
              </div>
            )}
          </div>
        ))
      )}
      <NoteCommentForm noteId={noteId} loggedIn={loggedIn} />
    </div>
  );
}

function CommentRow({
  noteId,
  c,
  label,
  canDelete,
  confirming,
  busy,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
  onReply,
  replying,
}: {
  noteId: string;
  c: NoteCommentView;
  label: string;
  canDelete: boolean;
  confirming: boolean;
  busy: boolean;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onReply?: () => void;
  replying?: boolean;
}) {
  return (
    <div className="flex gap-2.5">
      <div className="h-8 w-8 shrink-0 rounded-full bg-divider" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="t-sub font-bold text-ink">{c.authorLabel}</span>
          <ExpertBadge badge={c.expertBadge} />
          <span className="t-caption text-text-3">{label}</span>
        </div>
        <p
          className={`whitespace-pre-wrap break-words t-body leading-[1.55] ${
            c.deleted ? "text-text-3" : "text-text-1"
          }`}
        >
          {c.body}
        </p>
        {!c.deleted && (
          <div className="flex flex-wrap items-center gap-3">
            {onReply && (
              <button type="button" onClick={onReply} className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center t-sub font-bold text-text-3">
                {replying ? "답글 닫기" : "답글"}
              </button>
            )}
            {canDelete && !confirming && (
              <button
                type="button"
                onClick={onAskDelete}
                className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center t-sub font-bold text-text-3 hover:text-danger"
              >
                삭제
              </button>
            )}
            {canDelete && confirming && (
              <span
                role="alertdialog"
                aria-label="댓글 삭제 확인"
                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-danger-soft px-2 py-1"
              >
                <span className="t-sub font-bold text-ink">이 댓글을 삭제할까요?</span>
                <button
                  type="button"
                  onClick={onConfirmDelete}
                  disabled={busy}
                  className="inline-flex min-h-[24px] items-center rounded-md bg-danger px-2 t-sub font-bold text-on-dark disabled:opacity-60"
                >
                  {busy ? "삭제 중…" : "삭제"}
                </button>
                <button
                  type="button"
                  onClick={onCancelDelete}
                  disabled={busy}
                  className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center t-sub font-bold text-text-2"
                >
                  취소
                </button>
              </span>
            )}
            {/* 내 댓글은 신고 대상이 아니다 — 남의 댓글에만 */}
            {!canDelete && <ReportButton postId={noteId} commentId={c.id} />}
          </div>
        )}
      </div>
    </div>
  );
}

function NoteCommentForm({
  noteId,
  parentId,
  loggedIn = true,
  onDone,
}: {
  noteId: string;
  parentId?: string;
  loggedIn?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const { promptSignup } = useSoftSignup();
  const { showToast } = useToast();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* [1057 · C7] 로그인 전에 남긴 초안 복원 — 맨 위 댓글칸만(답글칸은 돌아왔을 때 열려 있지 않다) */
  useEffect(() => {
    if (parentId) return;
    try {
      const d = window.sessionStorage.getItem(draftKey(noteId));
      if (d) {
        setBody(d);
        window.sessionStorage.removeItem(draftKey(noteId));
      }
    } catch {
      /* 읽기 막힘 — 빈 칸 */
    }
  }, [noteId, parentId]);

  const askLogin = () =>
    promptSignup({
      action: "note_comment",
      title: "로그인 필요 · 댓글",
      benefit: "로그인하면 댓글이 계정에 남아 노트 작성자에게 알림이 가요.",
    });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!loggedIn) {
      stashDraft(noteId, body.trim());
      askLogin();
      return;
    }
    const text = body.trim();
    if (text.length < 1) {
      setError("댓글 내용을 입력해 주세요");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/inspection/notes/${noteId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text, ...(parentId ? { parentId } : {}) }),
      });
      if (res.status === 401) {
        /* [1057 · C7] 세션 만료 — 초안을 남기고 로그인으로 */
        stashDraft(noteId, text);
        askLogin();
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "댓글 등록 실패 · 잠시 후 다시");
        return;
      }
      setBody("");
      onDone?.();
      /* [1009 · T] 결과 토스트 — 목록은 서버에서 다시 받아 조금 늦게 바뀐다(router.refresh). 그 사이에도 됐다는 걸 말한다 */
      showToast(parentId ? "답글을 남겼어요" : "댓글을 남겼어요");
      router.refresh();
    } catch {
      setError("연결이 끊겼어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="field-focus flex items-end gap-2 rounded-xl bg-bg px-3.5 py-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onFocus={() => {
            if (!loggedIn) askLogin();
          }}
          maxLength={MAX_LEN}
          rows={parentId ? 1 : 2}
          aria-label={parentId ? "답글 내용" : "댓글 내용"}
          placeholder={parentId ? "답글 남기기…" : "이 노트에 댓글 남기기…"}
          className="min-w-0 flex-1 resize-none bg-transparent py-[6px] t-body leading-[1.5] text-ink outline-none placeholder:text-text-3"
        />
        {/* [1009 · T] 실측 390px: "등록" 20×22px(주요 조작인데 24px 미만) → 40×40 히트. 글자는 아래·오른쪽 정렬로
            입력칸 마지막 줄 높이(6px 띄움)에 그대로 둔다. 답글·삭제(20×24)는 가로 24px 로. */}
        <button
          type="submit"
          disabled={busy || (loggedIn && body.trim().length === 0)}
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-end justify-end pb-[6px] t-sub font-bold text-primary disabled:opacity-40"
        >
          {busy ? "등록 중…" : "등록"}
        </button>
      </div>
      <div className="flex items-center justify-between px-1">
        {error ? (
          <p role="alert" className="t-sub font-bold text-danger">
            {error}
          </p>
        ) : (
          <span />
        )}
        <CharCount value={body} max={MAX_LEN} />
      </div>
    </form>
  );
}
