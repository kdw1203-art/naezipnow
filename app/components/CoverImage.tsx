"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { buildImageSrcSet, canOptimizeImage, srcSetWidthsFor } from "@/lib/images/srcset";
import { coverTint } from "@/lib/notes/cover-tint";

/* 이미지 폴백 (#18) — 커버/썸네일 이미지가 없거나(로드 실패 포함) 깨질 때
   브라우저 기본 "깨진 이미지" 아이콘 대신 지정한 폴백(그라디언트·아이콘)을 노출한다.
   SSR 시엔 <img loading="lazy" decoding="async">를 그대로 렌더하고, onError가 발생하면 클라이언트에서 폴백으로 교체.

   [#93, 2026-08-23] 표시단 srcset 도입 — 예전 주석(#25)은 "리사이즈 변환
   엔드포인트가 없어 srcSet 을 만들 소스가 없다"고 판단했는데, Vercel 이미지
   최적화(/_next/image)가 정확히 그 엔드포인트다(next.config images.remotePatterns
   에 이미 우리 Supabase 호스트·pstatic 이 잠겨 있다). next/image 컴포넌트로
   갈아타면 fill/width 계약 때문에 호출부 레이아웃(absolute/block 혼재)이 전부
   흔들리므로, <img> 는 그대로 두고 srcSet 만 /_next/image 변환 URL 로 손수 만든다
   — 렌더 결과 DOM 구조·클래스는 이전과 동일(시각 회귀 0), 전송만 AVIF/WebP
   반응형으로 줄어든다. 허용 호스트가 아니면 원본 단일 src 로 그대로 폴백.
   최적화 경로가 죽으면(onError 1회) 원본으로 재시도, 그것도 죽으면 폴백 노드. */

type CoverImageProps = {
  src?: string | null;
  alt?: string;
  /** <img loading="lazy" decoding="async">에 적용할 클래스 (absolute inset-0 / block w-full 등 레이아웃은 호출부가 결정) */
  imgClassName?: string;
  /** src가 없거나 로드 실패 시 렌더할 폴백 노드 */
  fallback?: ReactNode;
  /** 정상 로드된 이미지 위에 얹는 상단 스크림 그라디언트 */
  scrim?: boolean;
  /** srcset 선택 힌트 — 그리드 카드 기본값. 넓은 히어로는 호출부가 넓게 준다 */
  sizes?: string;
  /**
   * [968 · 17] 첫 화면의 LCP 후보(목록 첫 카드·히어로)에만 true.
   * lazy 를 풀고 fetchPriority="high" 로 선점 요청한다 — 기본 lazy 는 뷰포트 안 이미지도
   * 스크립트가 붙은 뒤에야 받기 시작해 첫 카드가 LCP 를 끌어내렸다(/notes 실측 근거,
   * 제안 17). 한 화면에 하나만 준다: 여러 장에 주면 우선순위가 의미를 잃는다.
   */
  priority?: boolean;
  /**
   * [1232 · F9] 첫 화면에 늘 들어오는 칸(홈 공개 임장노트 썸네일 줄 등)은 lazy 를 풀기만 한다(우선순위는 그대로).
   * lazy 이미지는 미리 읽기(preload scanner)가 집지 못하고 배치가 끝난 뒤에야 요청돼, 첫 화면 칸인데도 LCP 를 늦췄다.
   * priority 와 달리 여러 장에 줘도 된다.
   */
  eager?: boolean;
  /**
   * [970 · C-12] 원본까지 실패해 폴백으로 떨어진 순간 호출부에 알린다 — 감싼 상자·캡션을
   * 함께 치우려는 화면(뉴스 상세 NewsHero)이 쓴다. 생략하면 종전과 같다.
   */
  onFailed?: () => void;
  /**
   * [1219 · 1] fallback 을 따로 주지 않은 자리의 기본 폴백 — 이 시드(단지명·제목)로 브랜드 면 세 가지 중 하나를 깐다.
   * 같은 단지는 같은 색. fallback 을 주면 그것이 우선. 둘 다 없으면 종전처럼 아무것도 그리지 않는다.
   */
  tintSeed?: string | null;
};

/* 허용 호스트 판정·srcSet 조립은 lib/images/srcset 으로 옮겼다([968 · 17]) —
   노트 사진 캐러셀과 규칙을 한 곳에서 공유한다. */

export function CoverImage({
  src,
  alt = "",
  imgClassName = "",
  fallback = null,
  scrim = false,
  sizes = "(max-width: 768px) 50vw, 33vw",
  priority = false,
  eager = false,
  onFailed,
  tintSeed,
}: CoverImageProps) {
  /* ok → (최적화 실패 시) raw → (원본도 실패 시) fallback */
  const [state, setState] = useState<"ok" | "raw" | "failed">("ok");
  /* [1219 · 11] 받기 전엔 옅은 중립 면 + 은은한 반짝임(.cover-ph · 움직임 줄이기면 정지) — 다 받으면 클래스를 뗀다 */
  const [loaded, setLoaded] = useState(false);
  const canOptimize = canOptimizeImage(src);
  const show = Boolean(src) && state !== "failed";
  const imgRef = useRef<HTMLImageElement | null>(null);

  const handleError = () => {
    if (state === "ok" && canOptimize) {
      setState("raw");
      return;
    }
    /* [970 · C-12] 마지막 시도까지 죽었을 때만 알린다(최적화 → 원본 재시도 중엔 조용히).
       failed 상태에선 <img> 자체가 없으므로(위 early return) 여기 오면 늘 첫 실패다. */
    setState("failed");
    onFailed?.();
  };

  /* [1013] 하이드레이션 전에 이미 실패한 사진 — 서버가 그린 <img>(특히 priority=eager 인 첫 칸)는 스크립트가 붙기 전에
     깨질 수 있고, 그 error 이벤트는 React 가 받지 못해 브라우저 "깨진 그림" 아이콘이 그대로 남았다(뉴스 첫 행 실측).
     붙는 순간 한 번 확인해 같은 실패 경로로 보낸다. */
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0 && el.naturalHeight === 0) handleError();
    /* [1219 · 11] 하이드레이션 전에 이미 다 받은 사진 — load 이벤트를 놓쳤으니 여기서 자리표시 면을 뗀다 */
    else if (el && el.complete && el.naturalWidth > 0) setLoaded(true);
    // 마운트 때 한 번만 — 이후 실패는 onError 가 받는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!show) {
    if (fallback == null && tintSeed != null) {
      const t = coverTint(tintSeed);
      return <span aria-hidden="true" className="cover-tint block h-full w-full" style={{ background: t.bg, color: t.ink }} />;
    }
    return <>{fallback}</>;
  }

  const useOptimized = canOptimize && state === "ok";

  return (
    <>
      {/* [1096 · 성능] 고정 px sizes 는 그 칸의 1x·2x·3x 폭만(srcSetWidthsFor) — 62px 썸네일이 384w 를 받던 것 */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src as string}
        {...(useOptimized ? { srcSet: buildImageSrcSet(src as string, srcSetWidthsFor(sizes)), sizes } : {})}
        alt={alt}
        /* [968 · 17] priority 면 eager + high — 그 외는 종전대로 lazy */
        loading={priority || eager ? "eager" : "lazy"}
        {...(priority ? { fetchPriority: "high" as const } : {})}
        decoding="async"
        ref={imgRef}
        onError={handleError}
        onLoad={() => setLoaded(true)}
        className={`${imgClassName}${loaded ? "" : " cover-ph"}`}
      />
      {scrim && (
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-transparent" />
      )}
    </>
  );
}

export default CoverImage;
