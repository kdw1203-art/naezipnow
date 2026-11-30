/**
 * [1219 · 14] 사진을 고른 순간 원본에서 읽는 두 값 — 촬영 시각(방문일 재료 · 종전 exif-datetime) + 촬영 GPS(사진 위치 제안).
 *
 * 리사이즈(canvas 재인코딩)가 EXIF 를 지우고 서버 업로드도 GPS 를 지우므로(lib/storage/upload) 리사이즈 **전**에 읽는다.
 * GPS 는 "가장 가까운 단지" 제안에만 쓴다 — 좌표 둘레 단지 목록 조회(/api/map/clusters) 말고는 보내지도 저장하지도 않는다.
 * 작성 화면은 사진을 고를 때만 이 모듈을 동적 import 한다(/notes/new 첫 로드 예산 470KB). 실패는 전부 null.
 */
import { readExifTakenAt } from "@/lib/client/exif-datetime";

export type PhotoXY = { lat: number; lng: number };

/** 바이트에서 GPS(위도·경도, 도) — 단위 테스트의 진입점. JPEG APP1(Exif) → IFD0 의 GPSInfo(0x8825) → 1~4번 태그 */
export function readExifGpsFromBuffer(buf: ArrayBuffer): PhotoXY | null {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 < v.byteLength) {
      if (v.getUint8(off) !== 0xff) return null;
      const marker = v.getUint8(off + 1);
      const size = v.getUint16(off + 2);
      if (marker === 0xe1 && v.getUint32(off + 4) === 0x45786966 /* "Exif" */) {
        const tiff = off + 10;
        const little = v.getUint16(tiff) === 0x4949;
        const u16 = (p: number) => v.getUint16(p, little);
        const u32 = (p: number) => v.getUint32(p, little);
        if (u16(tiff + 2) !== 0x002a) return null;
        const findTag = (ifd: number, tag: number): number | null => {
          if (ifd + 2 > v.byteLength) return null;
          const n = u16(ifd);
          if (n > 4096 || ifd + 2 + n * 12 > v.byteLength) return null;
          for (let i = 0; i < n; i += 1) if (u16(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12;
          return null;
        };
        const gpsPtr = findTag(tiff + u32(tiff + 4), 0x8825);
        if (gpsPtr === null) return null;
        const gps = tiff + u32(gpsPtr + 8);
        /* 도·분·초 = RATIONAL 3개(분자·분모 u32) — 값은 TIFF 기준 오프셋에 있다 */
        const dms = (tag: number): number | null => {
          const e = findTag(gps, tag);
          if (e === null || u16(e + 2) !== 5 || u32(e + 4) !== 3) return null;
          const at = tiff + u32(e + 8);
          if (at + 24 > v.byteLength) return null;
          let deg = 0;
          for (let i = 0; i < 3; i += 1) {
            const den = u32(at + i * 8 + 4);
            if (den === 0) return null;
            deg += u32(at + i * 8) / den / 60 ** i;
          }
          return deg;
        };
        const ref = (tag: number): string => {
          const e = findTag(gps, tag);
          return e === null ? "" : String.fromCharCode(v.getUint8(e + 8));
        };
        const lat = dms(2);
        const lng = dms(4);
        if (lat === null || lng === null || (lat === 0 && lng === 0)) return null;
        const out = { lat: ref(1) === "S" ? -lat : lat, lng: ref(3) === "W" ? -lng : lng };
        return Number.isFinite(out.lat) && Number.isFinite(out.lng) && Math.abs(out.lat) <= 90 && Math.abs(out.lng) <= 180
          ? out
          : null;
      }
      if (marker === 0xda) return null;
      off += 2 + size;
    }
    return null;
  } catch {
    return null;
  }
}

export async function readExifGps(file: File): Promise<PhotoXY | null> {
  try {
    if (!/^image\/jpe?g$/i.test(file.type)) return null;
    return readExifGpsFromBuffer(await file.slice(0, 256 * 1024).arrayBuffer());
  } catch {
    return null;
  }
}

/** 고른 사진 묶음 → 촬영 시각들(빈 값 제외) + 첫 GPS 하나 */
export async function readPhotoExif(files: readonly File[]): Promise<{ times: string[]; xy: PhotoXY | null }> {
  const [times, xys] = await Promise.all([
    Promise.all(files.map((f) => readExifTakenAt(f))),
    Promise.all(files.map((f) => readExifGps(f))),
  ]);
  return { times: times.filter((t): t is string => Boolean(t)), xy: xys.find((x): x is PhotoXY => x !== null) ?? null };
}
