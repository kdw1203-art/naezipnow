"use client";
/* [1219 · 13 · 14] 30초 노트 맨 위 위치 제안 — 위치가 비었을 때만(NoteForm 이 그때만 그린다 · 고른 위치를 덮지 않는다).
   · "지금 여기: ○○ ›" — 위치 권한을 **이미 준** 기기만(permissions.query === "granted" · 권한 창을 띄우지 않는다)
   · "사진 위치: ○○ · 채우기" — 고른 사진의 촬영 GPS(lib/notes/photo-exif · 리사이즈 전 원본)
   가장 가까운 단지는 지도 고르기와 같은 /api/map/clusters(lib/notes/nearest-complex · 반경 400m). 없음 · 실패 = 줄 없음.
   누르면 NoteLocationSearch 와 같은 모양(NoteLocation)으로 위치를 정한다. 지연 조각(/notes/new 첫 로드 예산 470KB). */
import { useEffect, useState } from "react";
import { loadComplexDetail } from "@/lib/notes/complex-glance";
import {
  findNearestComplex,
  pointToLocation,
  regionFromDetail,
  type LatLng,
  type NearPoint,
} from "@/lib/notes/nearest-complex";
import type { NoteLocation } from "./NoteLocationSearch";

export function QuickLocHint({ photoXY, onPick }: { photoXY: LatLng | null; onPick: (loc: NoteLocation) => void }) {
  const [here, setHere] = useState<NearPoint | null>(null);
  const [fromPhoto, setFromPhoto] = useState<NearPoint | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation || !navigator.permissions?.query) return;
    let alive = true;
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((st) => {
        if (!alive || st.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void findNearestComplex({ lat: pos.coords.latitude, lng: pos.coords.longitude }).then((p) => {
              if (alive) setHere(p);
            });
          },
          () => {},
          { maximumAge: 300_000, timeout: 8000 },
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!photoXY) return;
    let alive = true;
    void findNearestComplex(photoXY).then((p) => {
      if (alive) setFromPhoto(p);
    });
    return () => {
      alive = false;
    };
  }, [photoXY]);

  const pick = (p: NearPoint) => {
    const loc = pointToLocation(p);
    onPick(loc);
    /* kapt.* 처럼 id 에서 지역이 안 풀리면 상세 응답으로 채운다(지도 고르기와 같은 길) */
    if (!loc.region) {
      void loadComplexDetail(p.id).then((raw) => {
        const region = regionFromDetail(raw);
        if (region) onPick({ ...loc, region });
      });
    }
  };

  const photoHit = fromPhoto && fromPhoto.id !== here?.id ? fromPhoto : null;
  if (!here && !photoHit) return null;
  return (
    <div className="flex flex-col gap-1">
      {photoHit ? (
        <button
          /* [1230 · C12] min-h-11(44px 의도)은 폰 간격 눈금 3px 에서 33px 였다 → 40px 로 고정된 min-h-10 */
          type="button"
          onClick={() => pick(photoHit)}
          className="card flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-left t-sub text-text-2"
        >
          <span className="min-w-0 flex-1 truncate">
            사진 위치: <b className="text-ink">{photoHit.name}</b>
          </span>
          <span className="shrink-0 font-bold text-primary">채우기</span>
        </button>
      ) : null}
      {here ? (
        <button
          type="button"
          onClick={() => pick(here)}
          className="card flex min-h-10 items-center gap-2 rounded-lg px-3.5 py-2 text-left t-sub text-text-2"
        >
          <span className="min-w-0 flex-1 truncate">
            지금 여기: <b className="text-ink">{here.name}</b>
          </span>
          <span aria-hidden className="shrink-0 font-bold text-primary">
            ›
          </span>
        </button>
      ) : null}
    </div>
  );
}
