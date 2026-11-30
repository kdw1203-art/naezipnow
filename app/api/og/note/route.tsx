/**
 * GET /api/og/note?title=&score=&badges=
 * 임장노트 공유용 동적 OG 카드 (1200×630, next/og ImageResponse).
 * - badges: 쉼표 구분 4축 평가 (예: "채광 상,소음 중,주차 하,교통 상")
 * - 흰 카드 + ✓ 직접 방문 배지 + 제목 + 평가 뱃지 + 점수 링
 * - 폰트: 시스템 기본만 사용 (커스텀 폰트 로드 금지)
 * - 쿼리 값은 60자 절단 후 JSX 텍스트로만 렌더 (XSS 안전)
 * - [1218 · 50] 공유 미리보기 = 노트 썸네일 + 점수 + 단지명.
 *     · apt: 단지명(제목 위 한 줄) · lab=1: 배지를 "자료 조사"로(Lab 노트에 "직접 방문"을 찍지 않는다)
 *     · photo: 대표 사진 주소 — 우리 스토리지 주소만 받는다(loadCoverPhotoDataUri: 허용 호스트 · 리다이렉트 거부 · 5초 · 12MB).
 *       못 받으면 사진 없이 지금 카드 그대로, 그 그림은 오래 굳히지 않는다(하루 캐시).
 */
import { ImageResponse } from "next/og";
import { OG_DYNAMIC_CACHE_CONTROL, OG_STATIC_CACHE_CONTROL } from "@/lib/og/cache";
import { loadCoverPhotoDataUri } from "@/lib/notes/cover/photo";
import { NextRequest } from "next/server";
import { OG_SIZE } from "@/lib/og/theme";
import { fetchStaticMapDataUri } from "@/lib/map/naver-maps-rest";
import { OG_FONT_FAMILY, ogFonts } from "@/lib/og/font";

/* [1218 · 50] 사진을 받아 sharp 로 줄인다 — Node 런타임(app/api/og/note-cover 와 같다) */
export const runtime = "nodejs";

/** 쿼리 값 정규화 — 60자 절단 + 공백 정리 */
function q(req: NextRequest, key: string, fallback: string): string {
  const raw = req.nextUrl.searchParams.get(key);
  const v = (raw ?? "").trim();
  return (v.length > 0 ? v : fallback).slice(0, 60);
}

/** 뱃지 톤 — 상=green, 하=red, 그 외=ink (노트 상세 axisToneClass 관례) */
function badgeColor(label: string): { fg: string; bg: string } {
  if (label.endsWith("상")) return { fg: "#177a4a", bg: "#e7f5ee" };
  if (label.endsWith("하")) return { fg: "#c62828", bg: "#fbecec" };
  return { fg: "#3a4150", bg: "#f2f4f8" };
}

export async function GET(req: NextRequest) {
  /* [1222 · 11] 값이 없으면 예시 값(81점 · 4축 뱃지)을 채우던 것을 걷었다 — 점수 없는 노트의 공유 카드에 지어낸 숫자가 실렸다.
     없으면 점수 "—" · 뱃지 없음 · 제목은 "내집나우 임장노트" */
  const title = q(req, "title", "내집나우 임장노트");
  const scoreRaw = q(req, "score", "-");
  const badgesRaw = q(req, "badges", ",");
  const apt = (req.nextUrl.searchParams.get("apt") ?? "").trim().slice(0, 40);
  const lab = req.nextUrl.searchParams.get("lab") === "1";
  const photoParam = (req.nextUrl.searchParams.get("photo") ?? "").trim();
  const photoSrc = photoParam ? await loadCoverPhotoDataUri(photoParam) : null;
  const photoMissing = Boolean(photoParam) && !photoSrc;

  const scoreNum = Number.parseInt(scoreRaw, 10);
  const score = Number.isFinite(scoreNum)
    ? String(Math.min(Math.max(scoreNum, 0), 100))
    : "—";
  const badges = badgesRaw
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 4);

  // 네이버 Static Map 썸네일(위치) — 좌표 + NCP Maps 키가 있을 때만. 없으면 지도 없이 폴백.
  const latNum = Number(req.nextUrl.searchParams.get("lat"));
  const lngNum = Number(req.nextUrl.searchParams.get("lng"));
  const mapDataUri =
    Number.isFinite(latNum) && Number.isFinite(lngNum)
      ? await fetchStaticMapDataUri(latNum, lngNum, { w: 320, h: 200, level: 15 })
      : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#f7f9fc",
          fontFamily: OG_FONT_FAMILY,
          position: "relative",
          overflow: "hidden",
          padding: "56px 72px",
        }}
      >
        {/* 좌상단 파란 radial 블롭 */}
        <div
          style={{
            position: "absolute",
            top: "-220px",
            left: "-180px",
            width: "600px",
            height: "600px",
            borderRadius: "9999px",
            background:
              "radial-gradient(circle at center, rgba(27, 75, 145,0.18) 0%, rgba(27, 75, 145,0.06) 45%, rgba(27, 75, 145,0) 70%)",
            display: "flex",
          }}
        />

        {/* 흰 노트 카드 */}
        <div
          style={{
            width: "100%",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            background: "#ffffff",
            borderRadius: "32px",
            border: "1px solid rgba(17,24,39,0.06)",
            boxShadow: "0 28px 70px rgba(27, 75, 145,0.10)",
            padding: "48px 56px",
          }}
        >
          {/* 상단: 로고 + 직접 방문 배지 */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "38px",
                  height: "38px",
                  borderRadius: "11px",
                  background: "#1b4b91",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "19px",
                  fontWeight: 800,
                }}
              >
                집
              </div>
              <div
                style={{
                  fontSize: "26px",
                  fontWeight: 800,
                  color: "#1b4b91",
                  display: "flex",
                }}
              >
                내집나우 임장노트
              </div>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "10px 20px",
                borderRadius: "12px",
                background: lab ? "#f2f4f8" : "#e7f5ee",
                color: lab ? "#3a4150" : "#177a4a",
                fontSize: "22px",
                fontWeight: 800,
              }}
            >
              {lab ? "자료 조사" : "✓ 직접 방문"}
            </div>
          </div>

          {/* 중단: [1218 · 50] 썸네일(있을 때) + 단지명 · 제목 + 점수 링 */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: photoSrc ? "36px" : "48px",
            }}
          >
            {photoSrc && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoSrc}
                alt=""
                width={200}
                height={200}
                style={{
                  width: "200px",
                  height: "200px",
                  borderRadius: "24px",
                  objectFit: "cover",
                  border: "1px solid rgba(17,24,39,0.10)",
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", flex: 1, minWidth: 0 }}>
              {apt && (
                <div style={{ display: "flex", fontSize: "26px", fontWeight: 700, color: "#1b4b91" }}>{apt}</div>
              )}
              <div
                style={{
                  fontSize: photoSrc ? "40px" : "44px",
                  fontWeight: 800,
                  color: "#111827",
                  lineHeight: 1.35,
                  maxWidth: photoSrc ? "560px" : "760px",
                  display: "flex",
                  wordBreak: "break-all",
                }}
              >
                {title}
              </div>
            </div>
            <div
              style={{
                width: "170px",
                height: "170px",
                borderRadius: "9999px",
                border: "10px solid rgba(27, 75, 145,0.14)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                background: "#ffffff",
                boxShadow: "0 12px 30px rgba(27, 75, 145,0.12)",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  fontSize: "58px",
                  fontWeight: 800,
                  color: "#1b4b91",
                  lineHeight: 1,
                  display: "flex",
                }}
              >
                {score}
              </div>
              <div
                style={{
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#7b8494",
                  display: "flex",
                  marginTop: "6px",
                }}
              >
                / 100
              </div>
            </div>
          </div>

          {/* 하단: 4축 평가 뱃지 + 캡션 */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "20px",
            }}
          >
            <div style={{ display: "flex", gap: "14px", flexWrap: "wrap" }}>
              {badges.map((b, i) => {
                const c = badgeColor(b);
                return (
                  <div
                    key={`${b}-${i}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      padding: "12px 24px",
                      borderRadius: "9999px",
                      background: c.bg,
                      color: c.fg,
                      fontSize: "24px",
                      fontWeight: 800,
                    }}
                  >
                    {b}
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "space-between",
                gap: "28px",
              }}
            >
              <div
                style={{
                  fontSize: "20px",
                  fontWeight: 600,
                  color: "#7b8494",
                  display: "flex",
                }}
              >
                시세는 누구나 봅니다, 현장은 가 본 사람만 압니다 · naezipnow.com
              </div>
              {mapDataUri && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mapDataUri}
                  alt=""
                  width={232}
                  height={146}
                  style={{
                    width: "232px",
                    height: "146px",
                    borderRadius: "16px",
                    border: "1px solid rgba(17,24,39,0.10)",
                    objectFit: "cover",
                    flexShrink: 0,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: OG_SIZE.width,
      height: OG_SIZE.height,
      ...ogFonts(),
      /* [1007] app/api/og/complex 와 같은 이유 — 쿼리가 곧 내용이라 하루 캐시 + 7일 SWR */
      headers: {
              /* [1010] 캐시 키는 **경로 + 쿼리스트링 전체**다(Vercel CDN 기본). 이 라우트의 그림은
         쿼리 값만으로 결정되므로 URL 이 곧 내용이고, 값이 바뀌면 메타데이터가 만드는 URL 도
         같이 바뀐다 → 같은 URL 이 다른 그림을 낼 일이 없다. 그래서 하루(86,400) 대신 7일 +
         `immutable`(브라우저가 신선한 동안 재검증조차 하지 않는다)로 올린다.
         `export const revalidate` 는 쓰지 않는다 — searchParams 를 읽는 동적 라우트 핸들러에서는
         효력이 없고(Next 15: GET 핸들러 기본 비캐시), CDN 이 실제로 보는 것은 이 헤더뿐이다
         (app/api/og/complex-trend/route.tsx [1007] 주석의 같은 실측). */
      "Cache-Control": photoMissing ? OG_DYNAMIC_CACHE_CONTROL : OG_STATIC_CACHE_CONTROL,
      },
    },
  );
}
