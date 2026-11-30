"use client";

import { useRef, useState } from "react";
import Link from "@/app/components/IntentLink";
import { useRouter } from "next/navigation";
import { loginHrefWithNext } from "@/lib/auth/auth-ux";
import { useToast } from "../../components/toast/use-toast";
import { NoteShareMenu } from "./NoteShareMenu";
import { NoteSaveButton } from "./NoteSaveButton";

/* 노트 상세 실동작 액션 (더미 버튼 제거)
   - 공유(#바이럴 회로, 전략 정본 §5): 모바일은 OS 공유 시트(카카오톡·문자로
     바로), 데스크톱은 클립보드. 링크에 utm_source=share 를 실어 어드민
     트래픽의 기존 UTM 집계로 "공유 유입"이 그대로 잡히게 한다.
     비공개 노트는 복사부터 막는다 — 받은 사람이 못 여는 링크는 바이럴이
     아니라 신뢰 소모라서, 공개 전환을 먼저 안내한다.
     [966] 시트→클립보드→토스트 순서는 공용 ShareLinkButton 이 맡는다 — 여기는
     비공개 가드와 utm 붙은 주소만 정한다.
   - 소유자: 수정(/notes/[id]/edit) + 공개/비공개 토글 — PATCH /api/inspection/notes/[id]
   - [967 · 3] 소유자: 삭제 — DELETE /api/inspection/notes/[id](이미 있던 핸들러, 소유자만).
     화면에 삭제 버튼이 없어 API 만 살아 있었다. window.confirm 대신 같은 자리에서
     2단계 인라인 확인 — 되돌릴 수 없는 일이라 문구에 그 사실을 적는다. */

export function NoteDetailActions({
  noteId,
  isOwner,
  initialIsPublic,
  noteTitle,
  shareTitle,
  shareDescription = "",
}: {
  noteId: string;
  isOwner: boolean;
  initialIsPublic: boolean;
  /** [1059] 저장 목록에 적을 제목 */
  noteTitle?: string;
  /** [1218 · 20] 공유 시트 · 카카오 카드 제목/설명 — 없으면 noteTitle */
  shareTitle?: string;
  shareDescription?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPublic, setIsPublic] = useState(initialIsPublic);
  const [busy, setBusy] = useState(false);
  /* [967 · 3] 삭제 확인 단계 — 첫 탭은 확인 문구만 연다 */
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const deleteNote = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/inspection/notes/${noteId}`, { method: "DELETE" });
      if (res.status === 401) {
        /* [1054] 로그인 뒤 이 노트로 돌아온다(전에는 홈으로 떨어졌다) */
        router.push(loginHrefWithNext(`/notes/${encodeURIComponent(noteId)}`));
        return;
      }
      if (!res.ok) {
        showToast("삭제하지 못했어요. 다시 시도해 주세요");
        return;
      }
      showToast("노트를 삭제했어요");
      router.push("/notes");
      router.refresh();
    } catch {
      showToast("연결이 끊겼어요. 다시 시도해 주세요");
    } finally {
      setDeleting(false);
    }
  };

  /* 상대 경로 — ShareLinkButton 이 누를 때 현재 origin 으로 푼다(SSR 에서 window 불필요) */
  const shareUrl = `/notes/${encodeURIComponent(noteId)}?utm_source=share&utm_medium=note`;
  /* [1009 · T] 터치 화면에선 btn-soft 가 높이 44px(globals (pointer: coarse))인데 <a>(카드·수정)는 글자가 위에 붙어
     옆 <button>(가운데)과 7px 어긋났다(실측 390px) → 모두 inline-flex 가운데 정렬. */
  /* [1211 · 정리정돈] 상단 단추 줄은 한 꼴 — 높이 40 · 같은 글자(t-sub 굵게) · 같은 옅은 바탕 */
  const shareClass = "btn-soft inline-flex h-10 items-center px-3.5 t-sub font-bold";

  /* [1009 · T] 공개 ↔ 비공개 — 결과 토스트에 "되돌리기"(같은 PATCH 를 반대로). 예전엔 전환하면 되돌릴 길이 버튼을 다시
     찾아 누르는 것뿐이었고, 실패 문구는 원인을 말하지 않았다. 연타는 ref 로 막는다(토스트의 되돌리기는 다른 렌더에서 온다). */
  const busyRef = useRef(false);
  const setVisibility = async (nextPublic: boolean, undo = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await fetch(`/api/inspection/notes/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: nextPublic }),
      });
      if (res.status === 401) {
        router.push(loginHrefWithNext(`/notes/${encodeURIComponent(noteId)}`));
        return;
      }
      if (!res.ok) {
        showToast("전환하지 못했어요. 다시 시도해 주세요");
        return;
      }
      setIsPublic(nextPublic);
      if (undo) {
        showToast(nextPublic ? "다시 공개했어요" : "다시 비공개로 돌렸어요");
      } else {
        showToast(nextPublic ? "공개 노트로 전환했어요" : "비공개로 전환했어요", {
          label: "되돌리기",
          onClick: () => void setVisibility(!nextPublic, true),
        });
      }
      router.refresh();
    } catch {
      showToast("연결이 끊겼어요. 다시 시도해 주세요");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const toggleVisibility = () => void setVisibility(!isPublic);

  return (
    <div className="relative flex flex-wrap items-center gap-2">
      {/* 나만의 카드 — AI가 기록으로 자동 구성한 카드를 색상·장 선택으로 꾸민다.
          [970 · B-15] 이름을 화면 이름("나만의 카드")으로 고정하고 보조 버튼으로 — 옆의
          "카드 덱"(/deck)과 헷갈렸고, 상단 줄에 primary 가 둘("지도에서 비교"와)이었다. */}
      {/* [1217 · 상세 머리] 보는 사람의 "카드 보기"는 뺐다 — 카드 장은 본문 사진 칸에서 바로 넘겨 본다. 작성자만 "카드 만들기" */}
      {isOwner && (
        <Link
          href={`/notes/${noteId}/card`}
          className="btn-soft inline-flex h-10 items-center px-3.5 t-sub font-bold no-underline"
        >
          카드 만들기
        </Link>
      )}
      {/* [1059] 남의 공개 노트 저장 — 프로필 설정 jsonb 에 담긴다(마이 › 관심 › 저장) */}
      {!isOwner && isPublic && <NoteSaveButton noteId={noteId} label={noteTitle ?? ""} />}
      {isOwner && (
        <Link
          href={`/notes/${noteId}/edit`}
          className="btn-soft inline-flex h-10 items-center px-3.5 t-sub font-bold no-underline"
        >
          수정
        </Link>
      )}
      {/* [1012 · 썸네일] 목록에 보이는 썸네일(후보 3장 중 고르기)을 다시 고른다 — 작성자만 */}
      {isOwner && (
        <Link
          href={`/notes/${noteId}/cover`}
          className="btn-soft inline-flex h-10 items-center px-3.5 t-sub font-bold no-underline"
        >
          썸네일 바꾸기
        </Link>
      )}
      {isOwner && (
        <button
          type="button"
          onClick={toggleVisibility}
          disabled={busy}
          className="btn-soft inline-flex h-10 items-center px-3.5 t-sub font-bold disabled:opacity-60"
        >
          {busy ? "전환 중…" : isPublic ? "비공개로 전환" : "공개로 전환"}
        </button>
      )}
      {/* [1218 · 20] 공유는 단추 하나 — 시스템 시트 먼저, 없으면 작은 메뉴(링크 복사 · 카카오톡) */}
      {isPublic ? (
        <NoteShareMenu
          url={shareUrl}
          kakaoUrl={`/notes/${encodeURIComponent(noteId)}?utm_source=kakao&utm_medium=note`}
          title={shareTitle ?? noteTitle ?? ""}
          description={shareDescription}
          className={shareClass}
        />
      ) : (
        /* 비공개 — 시트·복사 대신 공개 전환 안내만(받아도 못 여는 링크는 만들지 않는다).
           [1009 · T] 토스트는 한 줄(390px 에서 잘리던 34자 문장 → 짧게) + 소유자에겐 바로 "공개로 전환" */
        <button
          type="button"
          onClick={() =>
            showToast(
              "비공개 노트는 링크로 볼 수 없어요",
              isOwner ? { label: "공개로 전환", onClick: () => void setVisibility(true) } : undefined,
            )
          }
          className={shareClass}
        >
          공유
        </button>
      )}
      {/* [967 · 3] 삭제 — 소유자만. 확인 단계는 버튼 줄 안에서 펼친다(모달·confirm 없이). */}
      {isOwner && !confirmDelete && (
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="btn-soft inline-flex h-10 items-center px-3.5 t-sub font-bold text-danger"
        >
          삭제
        </button>
      )}
      {isOwner && confirmDelete && (
        <div
          role="alertdialog"
          aria-label="노트 삭제 확인"
          className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5"
        >
          <span className="t-body font-bold text-ink">
            이 노트를 삭제할까요? 되돌릴 수 없어요
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void deleteNote()}
              disabled={deleting}
              className="rounded-lg bg-danger px-3.5 py-1.5 t-body font-bold text-on-dark disabled:opacity-60"
            >
              {deleting ? "삭제 중…" : "삭제"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="btn-soft px-3.5 py-1.5 t-body"
            >
              취소
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
