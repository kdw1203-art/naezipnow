"use client";

/* [1218 · 39] 비회원 마이 — 이 기기에 저장한 노트(가입 전) 목록. 로그인 카드 위에 붙는다.
   localStorage 는 서버가 모른다 — 마운트 전엔 null(하이드레이션 불일치 없음), 0편이어도 null.
   같은 탭 변경은 "nz-device-notes" 이벤트, 다른 탭 변경은 storage 이벤트로 다시 읽는다.
   줄을 누르면 작성 화면(/notes/new?device=id)이 그 노트를 폼에 불러온다. 채움 파랑은 로그인 단추 하나 — 여기는 글자 링크. */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { DEVICE_NOTES_KEY, listDeviceNotes, type DeviceNote } from "@/lib/notes/device-notes";
import { deviceNoteHref, deviceNoteLine } from "./device-notes-line";

export function DeviceNotesCard({ signupHref }: { signupHref: string }) {
  const [notes, setNotes] = useState<DeviceNote[] | null>(null);

  useEffect(() => {
    const read = () => setNotes(listDeviceNotes());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === DEVICE_NOTES_KEY) read();
    };
    read();
    window.addEventListener("nz-device-notes", read);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("nz-device-notes", read);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  if (!notes || notes.length === 0) return null;

  return (
    <section
      aria-label="이 기기 노트"
      className="rise-in card mx-auto mb-3 flex w-full max-w-[560px] flex-col rounded-lg px-4 py-1"
    >
      <p className="m-0 pb-1 pt-3 t-sub font-bold text-text-3">이 기기 노트 {notes.length}편</p>
      <ul className="m-0 flex list-none flex-col p-0">
        {notes.map((n) => (
          <li key={n.id} className="border-b border-divider">
            {/* [1230 · C12] min-h-11(44px 의도)은 폰 간격 눈금 3px 에서 33px 였다 → 40px 로 고정된 min-h-10 */}
            <Link
              href={deviceNoteHref(n.id)}
              className="flex min-h-10 items-center justify-between gap-3 py-2.5 no-underline"
            >
              <span className="min-w-0 truncate t-body font-semibold text-text-1">{deviceNoteLine(n)}</span>
              <span className="shrink-0 text-text-3" aria-hidden="true">›</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={signupHref}
        className="tap-line inline-flex min-h-10 items-center t-body font-bold text-primary no-underline"
      >
        가입하고 올리기 ›
      </Link>
    </section>
  );
}

export default DeviceNotesCard;
