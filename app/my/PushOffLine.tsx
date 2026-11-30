"use client";

import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { isPushSupported } from "@/lib/push/subscribe-client";
import { SETTINGS_NOTIFICATION_HREF } from "./settings/settings-tab";
import { shouldShowPushOff } from "./push-off";

/* [1219 · 38] 로그인 마이 맨 위 한 줄 — 앱(브라우저) 알림이 꺼져 있을 때만 "앱 알림 꺼짐 · 켜기 ›".
   켜는 조작은 설정 › 알림 묶음의 푸시 단추(PushSubscribe — 권한 요청은 그 탭 제스처 안에서만)다. 여기선 그리로 보낼 뿐.
   보이는 조건: 서버가 푸시를 보낼 수 있고(configured · VAPID) · 브라우저가 지원하고 · 권한이 granted 가 아닐 때.
   첫 렌더(서버 · 하이드레이션)는 null — Notification 은 브라우저에만 있다. */

export function PushOffLine({ configured }: { configured: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!configured) return;
    try {
      const supported = isPushSupported();
      const permission = supported ? Notification.permission : null;
      setShow(shouldShowPushOff({ configured, supported, permission }));
    } catch {
      /* 권한 조회 실패 — 줄을 그리지 않는다 */
    }
  }, [configured]);

  if (!show) return null;
  return (
    <div className="mx-auto mb-3 w-full max-w-[1040px]">
      <Link
        href={SETTINGS_NOTIFICATION_HREF}
        className="card flex min-h-10 items-center rounded-lg px-4 py-2 t-sub text-text-2 no-underline"
      >
        앱 알림 꺼짐 · <b className="ml-1 font-bold text-primary">켜기 ›</b>
      </Link>
    </div>
  );
}
