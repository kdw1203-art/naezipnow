"use client";

import { useEffect, useState, type ComponentProps } from "react";
import nextDynamic from "next/dynamic";
import type { MobileActionBar as Bar } from "./MobileActionBar";
import type { ComplexMiniBar as MiniBar } from "./ComplexMiniBar";

/* [1008 · Q] 모바일 하단 액션 바는 **처음 스크롤할 때** 받는다(번들 상쇄).
   왜: 바는 원래 CTA 가 화면 밖일 때만 보이므로(첫 화면에는 늘 없다) 첫 로드에 실을 이유가 없다.
   /complex/[id] 는 479/480KB 인데 이번 판에 "호가 점검" 입구가 더해진다 — 바 본체(관찰자·모달 감지·
   관심 버튼 배선)를 떼어 그 몫을 만든다. 착지 뒤 스크롤 없이 떠나는 방문(단지 착지 이탈 48%)·봇은
   이 청크를 아예 받지 않는다. 보이는 조건·동작은 MobileActionBar 그대로다. */
const MobileActionBar = nextDynamic(() => import("./MobileActionBar").then((m) => m.MobileActionBar), {
  ssr: false,
});
/* [1219 · 27] 머리를 지나면 위에 붙는 한 줄(단지명 · 최근가) — 하단 바와 같은 때(첫 스크롤 · 한가할 때) 따로 받는다.
   둘 다 "스크롤한 뒤에만 보이는 것"이라 첫 로드 JS 에 싣지 않는다(라우트 번들 상한 435KB · 래퍼를 하나 더 만들지 않고 여기 얹는다). */
const ComplexMiniBar = nextDynamic(() => import("./ComplexMiniBar").then((m) => m.ComplexMiniBar), {
  ssr: false,
});

export function MobileActionBarLazy({
  mini,
  ...props
}: ComponentProps<typeof Bar> & { mini?: ComponentProps<typeof MiniBar> }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const arm = () => setArmed(true);
    addEventListener("scroll", arm, { once: true, passive: true });
    /* 해시로 들어온 경우(…#asking-check) 브라우저가 이미 스크롤해 둔 상태일 수 있다 */
    if (scrollY > 0) arm();
    /* [1215 · 31] 첫 화면 = 최근 가격 · 등락 · 그래프 · 노트 쓰기 — 스크롤 전에도 한가할 때(첫 그림 뒤) 받는다.
       청크는 여전히 따로(라우트 번들 밖) · 바는 fixed 라 첫 화면 배치가 밀리지 않는다 */
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback(arm, { timeout: 2500 }) : null;
    const timer = idle == null ? setTimeout(arm, 1500) : null;
    return () => {
      removeEventListener("scroll", arm);
      if (idle != null) cancelIdleCallback(idle);
      if (timer != null) clearTimeout(timer);
    };
  }, []);
  if (!armed) return null;
  return (
    <>
      <MobileActionBar {...props} />
      {mini && <ComplexMiniBar {...mini} />}
    </>
  );
}
