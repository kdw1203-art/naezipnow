"use client";

/* [1227] 소유자 PC 캡처 "내 노트 위치가 이상해" — 노트 쓰기 카드 안 단추 아래 따로 있던 링크를 "임장노트" 제목 줄 오른쪽(다른 칸의 "전체 ›" 자리)으로.
   처음 온 사람 = 임장 가이드 · 다시 온 사람(세션 · 최근 본 단지) = 내 노트 ([1218 · 2] 규칙 그대로).
   서버 · 첫 그림은 늘 "처음 온 사람"(useRecentComplexes 첫 값 [] · returning false) → 마운트 뒤에만 바뀐다(하이드레이션 어긋남 없음) */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { useRecentComplexes } from "@/app/components/RecentComplexes";
import { getSessionLite } from "@/lib/client/session-lite";

export function HomeNoteHeadLink() {
  const { items: recents } = useRecentComplexes(true);
  const [authed, setAuthed] = useState(false);
  useEffect(() => {
    let alive = true;
    getSessionLite()
      .then((s) => {
        if (alive && s?.user) setAuthed(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const returning = authed || recents.length > 0;
  return returning ? (
    <Link href="/notes?tab=mine" prefetch={false} className="tap-line inline-block py-[5px] t-sub font-bold text-text-2 no-underline">
      내 노트 ›
    </Link>
  ) : (
    <Link href="/imjang" prefetch={false} className="tap-line inline-block py-[5px] t-sub font-bold text-text-2 no-underline">
      임장 가이드 ›
    </Link>
  );
}

export default HomeNoteHeadLink;
