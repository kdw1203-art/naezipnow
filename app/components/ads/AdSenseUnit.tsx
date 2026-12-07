"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import { useEffect, useRef, useState } from "react";
import { useRoutePath } from "@/lib/client/route-path";
import { getAdSenseClient, isAdsExcludedPath } from "@/lib/ads/adsense-policy";
import { getSessionLite } from "@/lib/client/session-lite";
import { adSenseAdFree } from "@/lib/ads/ad-free";
import { readAuthedHint } from "@/lib/auth/authed-hint";
import { collapseWhenSafe, holdBoxHeight, pushAdOnce, watchAdFill, whenBoxVisible } from "@/lib/ads/push-when-visible";

/**
 * AdSense 수동 디스플레이 유닛 — **데스크탑 전용** (소유자 요청 2026-08-03:
 * 모바일 제외, 서비스 이용에 불편 없는 빈공간에만).
 *
 * 게이트는 Auto ads 로더(AdSenseLoader)와 동일한 3중이다:
 *  1) NEXT_PUBLIC_ADSENSE_CLIENT 미설정 → 아무것도 렌더하지 않는다.
 *  2) 제외 경로(/payment·/my·/subscription 등) → 미렌더.
 *  3) 광고 없는 플랜(pro/expert/enterprise) → 미렌더. 판정 전에는 안 띄운다
 *     (모르면 안 띄운다 — 결제한 사람에게 광고가 나가는 쪽이 더 나쁜 실수).
 *
 * 슬롯 ID 는 NEXT_PUBLIC_ADSENSE_SLOT_WEB (애드센스 대시보드에서 만든
 * 디스플레이 광고 단위 ID). 미설정이면 유닛 미렌더 — Auto ads 만 동작한다.
 * "광고 준비 중" 같은 빈 상자는 만들지 않는다(AdSlot 과 같은 원칙).
 *
 * 스크립트는 AdSenseLoader 가 이미 실어 둔 것을 재사용한다(경로·플랜 게이트가
 * 같으므로, 이 유닛이 그려지는 조건에서는 스크립트도 로드돼 있다).
 */

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

export function AdSenseUnit({ className }: { className?: string }) {
  const client = getAdSenseClient();
  /* 슬롯 ID — 소유자 제공(2026-08-03, "nuguzip" 디스플레이 광고 단위).
     페이지 소스에 노출되는 공개 값이라 기본값으로 둔다. env 우선. */
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT_WEB?.trim() || "9196083291";
  const pathname = useRoutePath() ?? "/";
  const excluded = isAdsExcludedPath(pathname);
  const enabled = Boolean(client && slot) && !excluded;

  /** null = 판정 전(미렌더), false = 광고 대상 */
  const [adFree, setAdFree] = useState<boolean | null>(null);
  const pushedRef = useRef(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  /* [1229 · D10] 이 부품이 그린 <ins> — push 는 이 칸이 아직 처리 전일 때만(pushAdOnce) */
  const insRef = useRef<HTMLModElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (async () => {
      // 최적화 26 — 공유 세션 조회로 수렴. 조회 실패면 종전과 같이
      // "모르면 안 띄운다"(adFree=true) — 결제자에게 광고가 나가는 쪽이 더 나쁘다.
      const s = await getSessionLite();
      if (!alive) return;
      /* [1105] null = 힌트 없으면 비회원(광고 대상) · 힌트 있으면 조회 실패(안 띄운다) — 예전엔 비회원에게도 안 그렸다 */
      setAdFree(adSenseAdFree(s, readAuthedHint()));
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);

  const show = enabled && adFree === false;

  /* [1105] 칸 상자가 보일 때만 <ins> 를 그리고 push(lib/ads/push-when-visible 머리 주석) */
  const [boxVisible, setBoxVisible] = useState(false);
  useEffect(() => {
    if (!show) return;
    return whenBoxVisible(boxRef.current, () => setBoxVisible(true));
  }, [show]);

  useEffect(() => {
    if (!show || !boxVisible || pushedRef.current) return;
    /* [1229 · D10] 칸마다 한 번 — 이미 처리됐거나 민 칸이면 건너뛴다(중복 push 페이지 오류 방지) */
    pushedRef.current = pushAdOnce(insRef.current);
  }, [show, boxVisible]);

  /* [1201] 안 채워지면(차단·무광고) 칸째 접는다 — 라벨만 떠 있는 280px 빈 상자를 남기지 않는다 */
  /* [1253 · G1] AdZoneUnit 과 같은 규칙 — 홈 맨 아래(푸터 바로 위) 칸이라 화면 안에서 접히면 푸터가 밀렸다. 칸 높이를 붙잡고
     <ins> 는 그때 바로 빼되(push 멈춤 · 광고 요청은 예전과 같다) 칸은 화면 밖에서만 치운다 */
  const [dead, setDead] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!show || !boxVisible) return;
    const box = boxRef.current;
    holdBoxHeight(box);
    let stopCollapse = () => {};
    const stopWatch = watchAdFill(box, () => {
      setDead(true);
      stopCollapse = collapseWhenSafe(box, () => setGone(true));
    });
    return () => {
      stopWatch();
      stopCollapse();
    };
  }, [show, boxVisible]);

  if (!show || gone) return null;

  return (
    /* hidden lg:block — 모바일·태블릿 제외는 CSS 로도 이중 보장.
       라벨을 붙여 광고임을 명시한다(콘텐츠로 위장 금지). */
    <div ref={boxRef} className={`ad-zone hidden lg:block ${className ?? ""}`}>
      {/* [1201] 라벨은 채워졌을 때만(globals.css .ad-zone-label) */}
      <div className="ad-zone-label mb-1">광고</div>
      {boxVisible && !dead && (
      <ins
        ref={insRef}
        /* [1173] 고정 크기 336×280(globals.css .rect-ins) — 형식을 맡기면 넓은 글자 목록형이 들어왔다 */
        className="adsbygoogle rect-ins"
        style={{ display: "inline-block" }}
        data-ad-client={client ?? undefined}
        data-ad-slot={slot ?? undefined}
      />
      )}
    </div>
  );
}
