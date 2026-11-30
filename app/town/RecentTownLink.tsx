"use client";
/* [1222 · 21] 동네 허브 맨 위 한 줄 "최근 본 동네: ○○구 ›" — 다시 온 사람이 107곳 고르기를 다시 하지 않게.
   이 화면은 ISR(하루)이라 서버는 보는 사람을 모른다 — 기기 기록(최근 본 지역 · 최근 본 단지)만 마운트 뒤에 읽는다.
   서버 HTML 과 첫 그림은 아무것도 없다(null) → 하이드레이션 일치. 기록이 없으면 끝까지 그리지 않는다.
   재료 · 고르는 규칙은 ./recent-town(순수 함수). 카탈로그(lib/region/catalog)는 피드(feed-client)가 이미 싣는 모듈이라 더 늘지 않는다. */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { findCatalogRegionById, findCatalogRegionStrict } from "@/lib/region/catalog";
import { readRecentRegions } from "@/lib/client/recent-viewed";
import { readRecents } from "@/lib/recent-complexes/storage";
import { pickRecentTown, type RecentTown } from "./recent-town";

export function RecentTownLink() {
  const [town, setTown] = useState<RecentTown | null>(null);
  useEffect(() => {
    try {
      setTown(pickRecentTown(readRecentRegions(), readRecents(), findCatalogRegionById, findCatalogRegionStrict));
    } catch {
      /* 저장소 차단 — 줄을 그리지 않는다 */
    }
  }, []);
  if (!town) return null;
  return (
    <Link href={town.href} className="tap-line mb-2 inline-flex items-baseline gap-1 px-1 t-sub text-text-2 no-underline">
      최근 본 동네: <b className="text-ink">{town.name} ›</b>
    </Link>
  );
}

export default RecentTownLink;
