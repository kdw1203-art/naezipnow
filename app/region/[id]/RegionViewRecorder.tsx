"use client";
/* [1215 · 이어보기] 지역 화면 방문 기록기 — 그리는 것 없음. 기기에만 남긴다(lib/client/recent-viewed · 서버로 보내지 않는다).
   홈 검색 아래 "최근 본" 칩 줄이 이 기록과 최근 본 단지(nz_recent_complexes)를 시각순으로 섞어 최대 3칸을 보인다. */
import { useEffect } from "react";
import { recordRegionView } from "@/lib/client/recent-viewed";

export function RegionViewRecorder({ id, name }: { id: string; name: string }) {
  useEffect(() => {
    recordRegionView({ id, name });
  }, [id, name]);
  return null;
}

export default RegionViewRecorder;
