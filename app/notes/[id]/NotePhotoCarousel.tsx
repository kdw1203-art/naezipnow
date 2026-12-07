"use client";
/* [1012] 규칙 8 — 굵기 800 이상 금지: 이 파일의 font-bold/black 3곳을 font-bold(700)로 바꿨다. */

/* 현장 사진 캐러셀 — 이전에는 110×78 썸네일을 가로로 늘어놓기만 해서
   차트가 섞인 사진은 사실상 읽을 수 없었다. 큰 무대 + 좌우 클릭 전환 +
   전체화면으로 바꾼다.

   설계 근거 (실측):
   · 썸네일 10장을 가로로 붙이면 min-content 가 1172px 이 된다. 부모 그리드의
     `1fr` 은 `minmax(auto, 1fr)` 이라 그 폭 아래로 안 줄고, 400px 사이드바가
     통째로 컨테이너 밖(문서 scrollWidth 1690 vs 뷰포트 1296)으로 밀려났다.
     그래서 이 컴포넌트의 뿌리에 min-w-0 / w-full 을 박아 두고, 부모 그리드는
     minmax(0,1fr) 로 고친다. 둘 중 하나만 고치면 다시 밀린다.
   · 사진 대부분이 차트라 object-cover 로 자르면 숫자가 잘린다 → object-contain.
   · 로드 실패와 "사진 없음" 을 같은 회색 박스로 보여 주지 않는다. 실패는
     실패라고 적는다.
*/

import { useCallback, useEffect, useRef, useState } from "react";
import nextDynamic from "next/dynamic";
import { useScrollLock } from "@/lib/client/use-scroll-lock";
import { horizontalSwipeDelta } from "@/lib/client/swipe-gesture";
import { buildImageSrcSet, canOptimizeImage } from "@/lib/images/srcset";

type Props = {
  /** [1033] 사진 역할 — url → "floorplan"(평면도). 있으면 그 장에 "평면도" 표식 */
  roles?: Record<string, "floorplan">;
  /** [1180] 사진 메모(url → 한 줄) — 그 장을 볼 때 사진 아래 한 줄 */
  captions?: Record<string, string>;
  photos: string[];
  /** 스크린리더용 이름 (예: "현장 사진") */
  label?: string;
};

/* [968 · 17] srcset 선택 힌트 — 무대는 본문 칼럼(모바일 전폭, lg 는 1240 − 400 사이드바
   − 여백 ≈ 760px), 썸네일은 74px 고정이라 가장 작은 변환(384w)만 받는다([1219 · 20] 썸네일은 이제 전체화면 보기 안에만). 예전엔 무대·
   썸네일·팝업 전부 1600px 원본을 그대로 받았다 — 10장 노트면 썸네일만으로 원본 10장. */
const STAGE_SIZES = "(max-width: 1023px) 100vw, 760px";
const THUMB_SIZES = "74px";
const ZOOM_SIZES = "(max-width: 1100px) 100vw, 1100px";

/* [1006] 크게 보기 팝업은 별도 파일(NotePhotoLightbox) — 누르기 전엔 내려오지 않는다.
   포커스 트랩·Esc·←→·포커스 복귀는 그쪽이 맡는다. */
const NotePhotoLightbox = nextDynamic(
  () => import("./NotePhotoLightbox").then((m) => m.NotePhotoLightbox),
  { ssr: false },
);

export function NotePhotoCarousel({ photos, label = "현장 사진", roles, captions }: Props) {
  const total = photos.length;
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  /* [968 · 17] 변환(/_next/image)이 죽은 장은 원본으로 한 번 더 — CoverImage 와 같은 3단
     (변환 → 원본 → 실패). 변환 실패를 곧장 "실패" 로 적으면 멀쩡한 원본까지 숨긴다. */
  const [rawOnly, setRawOnly] = useState<Record<number, boolean>>({});
  const stageRef = useRef<HTMLDivElement | null>(null);
  /* [1232 · F8] 무대를 만지기(터치 · 마우스 올림 · 포커스) 전엔 이웃 장을 미리 받지 않는다 */
  const [warm, setWarm] = useState(false);
  const warmUp = useCallback(() => setWarm(true), []);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  /* [968 · 35] 팝업이 떠 있는 동안 배경 스크롤 잠금 — body.style.overflow 는 iOS Safari 가
     무시한다. 공용 훅이 body 를 fixed 로 못 박고 닫힐 때 위치를 되돌린다. */
  useScrollLock(zoom);

  const go = useCallback(
    (delta: number) => {
      if (total < 1) return;
      setIdx((i) => (i + delta + total) % total);
    },
    [total],
  );

  /* [1219 · 20] 썸네일 레일이 점 표시로 바뀌어 "활성 썸네일 따라 스크롤"(scrollIntoView)은 걷었다 — 점은 한 줄에 다 보인다 */

  /* [1006] 전체화면의 문서 전역 키(Esc·←→)는 NotePhotoLightbox 가 떠 있는 동안 그쪽이 잡는다.
     평소엔 무대에 포커스가 있을 때만(stageKey). */

  /* 변환 srcset 을 쓰는 장인지 — 허용 호스트이고 아직 변환이 실패하지 않았을 때 */
  const isOptimized = useCallback(
    (i: number) => canOptimizeImage(photos[i]) && !rawOnly[i],
    [photos, rawOnly],
  );

  // 인접 사진 프리로드 — 넘길 때마다 원본을 그때 받기 시작하면 큰 차트
  // 이미지에서 빈 무대가 눈에 띈다. 다음·이전 한 장씩만 미리 받는다.
  // [968 · 17] 무대와 같은 srcset·sizes 로 받아야 캐시가 맞는다 — 원본 src 만 주면
  // 원본을 미리 받아 놓고 무대는 변환본을 또 받는 이중 다운로드가 된다.
  /* [1232 · F8] 예전엔 하이드레이션 직후 다음 장 · 마지막 장(이전)을 곧장 받았다 — 운영 실측(390px): 넘겨 보지 않을 수도 있는
     사진 두 장(22KB · 24KB)이 첫 장 · 스크립트와 같은 때 내려왔다(첫 로드 사진 72KB 중 46KB). 무대를 만지는 순간(넘기기 전 · 손가락이
     닿을 때)부터 받는다 — 넘김은 손을 뗄 때라 그 사이에 받기 시작한다. 한 번 넘긴 뒤(첫 장이 아니면)는 종전대로 늘 받는다. */
  useEffect(() => {
    if (total < 2 || (!warm && idx === 0)) return;
    for (const i of [(idx + 1) % total, (idx - 1 + total) % total]) {
      const img = new Image();
      if (isOptimized(i)) {
        img.sizes = STAGE_SIZES;
        img.srcset = buildImageSrcSet(photos[i]);
      }
      img.src = photos[i];
    }
  }, [idx, total, photos, isOptimized, warm]);

  if (total === 0) return null;

  const src = photos[idx];
  const isFailed = failed[idx];

  const markFailed = (i: number) =>
    setFailed((f) => (f[i] ? f : { ...f, [i]: true }));

  /* [968 · 17] 로드 실패 3단 — 변환본이 죽으면 원본으로, 원본도 죽으면 실패로 */
  const onImgError = (i: number) => {
    if (isOptimized(i)) setRawOnly((r) => (r[i] ? r : { ...r, [i]: true }));
    else markFailed(i);
  };

  /* [968 · 17] src + (허용 호스트면) srcSet·sizes — 무대·썸네일·팝업이 같은 규칙을 쓴다 */
  const imgSrcProps = (i: number, sizes: string) =>
    isOptimized(i)
      ? { src: photos[i], srcSet: buildImageSrcSet(photos[i]), sizes }
      : { src: photos[i] };

  const stageKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(1);
    } else if (e.key === "Enter" && !isFailed) {
      /* [968 · 37] 가운데 탭이 크게 보기가 됐으니 키보드도 같은 길을 준다 */
      e.preventDefault();
      setZoom(true);
    }
  };

  /* [968 · 37] 터치 스와이프 — 시작점(x,y)을 잡고 끝점에서 축을 판정한다.
     예전엔 |dx|>40 만 봐서 세로 스크롤 중 손가락이 조금만 비껴도 사진이 넘어갔다.
     이제 |dx|>40 이면서 |dx|>1.5·|dy| 일 때만 넘긴다(lib/client/swipe-gesture). */
  const onStageTouchStart = (e: React.TouchEvent) => {
    warmUp();
    const t = e.touches[0];
    touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onStageTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    const end = e.changedTouches[0];
    if (!start || !end) return;
    const delta = horizontalSwipeDelta(end.clientX - start.x, end.clientY - start.y);
    if (delta !== 0) go(delta);
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      {/* ── 무대 ─────────────────────────────────────────────── */}
      <div
        ref={stageRef}
        role="group"
        aria-roledescription="캐러셀"
        aria-label={`${label} ${total}장`}
        tabIndex={0}
        onKeyDown={stageKey}
        onTouchStart={onStageTouchStart}
        onPointerEnter={warmUp}
        onFocus={warmUp}
        onTouchEnd={onStageTouchEnd}
        /* [968 · 37] touch-pan-y — 세로 스크롤은 브라우저에 맡기고 가로만 우리가 본다.
           [968 · 27] data-ptr-ignore — 설치 앱의 당겨서 새로고침이 무대 위 끌기에 끼어들지 않게. */
        data-ptr-ignore=""
        className="brand-photo-frame relative w-full min-w-0 touch-pan-y overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {/* [968 · 37] 가운데(양쪽 22% 를 뺀 56%)를 탭하면 크게 보기 — 예전엔 좌우 38% 투명
            버튼이 무대 대부분을 덮어 사진을 눌러도 넘어가기만 했다. 접근 가능한 진입로는
            아래 "크게 보기" 버튼과 무대 Enter 키가 이미 있다. */}
        <div
          onClick={() => {
            if (!isFailed) setZoom(true);
          }}
          className={`flex h-[min(125vw,560px)] w-full items-center justify-center sm:h-[560px] lg:h-[640px] ${
            isFailed ? "" : "cursor-zoom-in"
          }`}
        >
          {isFailed ? (
            <div className="flex flex-col items-center gap-1 px-6 text-center">
              <span className="t-body font-bold text-[var(--brand-hanji)]">
사진 불러오기 실패
              </span>
              <span className="t-sub text-[rgba(246,241,231,.6)]">
                {idx + 1}번째 사진 · 원본 주소에 접근하지 못했습니다
              </span>
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${src}-${rawOnly[idx] ? "raw" : "opt"}`}
              {...imgSrcProps(idx, STAGE_SIZES)}
              alt={`${label} ${idx + 1} / ${total}`}
              // 첫 장은 바로 보여야 하므로 lazy 를 걸지 않는다.
              // [968 · 17] 첫 장은 이 화면의 LCP 후보 — fetchPriority="high" 로 선점한다.
              // ([1232 · F4] 머리 단추 줄을 제목 카드로 올려 폰 첫 화면에 사진 윗부분이 들어온다 — 그대로 둔다)
              loading={idx === 0 ? "eager" : "lazy"}
              {...(idx === 0 ? { fetchPriority: "high" as const } : {})}
              decoding="async"
              onError={() => onImgError(idx)}
              className="max-h-full max-w-full object-contain"
            />
          )}
        </div>

        {total > 1 && (
          <>
            {/* 좌·우 가장자리 클릭으로 넘긴다 — 화살표를 정확히 누르지 않아도 된다.
                버튼 위에 겹치지 않도록 화살표를 뒤에 더 높은 z 로 올린다.
                [968 · 37] 38% → 22%: 가운데 56% 는 탭 확대에 준다. */}
            <button
              type="button"
              aria-label="이전 사진"
              onClick={() => go(-1)}
              className="absolute inset-y-0 left-0 w-[22%] cursor-pointer bg-transparent"
            />
            <button
              type="button"
              aria-label="다음 사진"
              onClick={() => go(1)}
              className="absolute inset-y-0 right-0 w-[22%] cursor-pointer bg-transparent"
            />

            <span
              aria-hidden
              onClick={() => go(-1)}
              className="brand-photo-chip absolute left-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full t-section leading-none backdrop-blur-sm transition"
            >
              ‹
            </span>
            <span
              aria-hidden
              onClick={() => go(1)}
              className="brand-photo-chip absolute right-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full t-section leading-none backdrop-blur-sm transition"
            >
              ›
            </span>
          </>
        )}

        {/* 매수 표시 — 몇 장 중 몇 번째인지 숨기지 않는다.
            aria-live: 스크린리더도 장 전환을 들을 수 있게 (조용한 상태 변경 금지) */}
        <span
          aria-live="polite"
          className="brand-photo-chip pointer-events-none absolute bottom-2 right-2 z-10 rounded-full px-2.5 py-1 t-sub font-bold"
        >
          {idx + 1} / {total}
        </span>
        {/* [1033] 평면도 표식 — 작성자가 "평면도"로 표시한 장(사진 역할) */}
        {roles?.[photos[idx]] === "floorplan" && (
          <span className="brand-photo-chip pointer-events-none absolute bottom-2 left-2 z-10 rounded-full px-2.5 py-1 t-sub font-bold">
            평면도
          </span>
        )}

        {!isFailed && (
          <button
            type="button"
            onClick={() => setZoom(true)}
            /* [1232 · F5] 누를 자리 28px → 40px(min-h-10 은 폰 간격 눈금과 무관하게 40px 고정)
               [1253 · 43] aria-label("사진 전체화면으로 보기")을 뺐다 — 보이는 "크게 보기"가 낭독 이름에 없었다.
               이름 = 보이는 글 + sr-only "— 사진 전체화면" */
            className="brand-photo-chip absolute right-2 top-2 z-10 inline-flex min-h-10 items-center rounded-full px-3 t-sub font-bold backdrop-blur-sm transition"
          >
            <span className="njn-dot mr-1.5 inline-block h-[7px] w-[7px] align-middle" aria-hidden="true" />크게 보기
            <span className="sr-only"> — 사진 전체화면</span>
          </button>
        )}
      </div>

      {/* [1180] 사진 메모 — 작성자가 그 장에 적은 한 줄 */}
      {captions?.[photos[idx]] && (
        <p className="m-0 px-1 t-sub text-text-2" aria-live="polite">
          {captions[photos[idx]]}
        </p>
      )}

      {/* ── 장 표시 점 ──────────────────────────────────────── */}
      {/* [1219 · 20] 무대 아래 74px 썸네일 줄(5칸씩 보이던 레일) → 점 표시. 몇 번째인지는 무대의 "n / total" 이 그대로 말한다.
          점 하나 = 그 장으로 가는 단추(누를 자리 24px · 보이는 점 6px, 지금 장은 길게). 썸네일은 전체화면 보기 안에만 남는다. */}
      {total > 1 && (
        <div className="flex w-full min-w-0 flex-wrap items-center justify-center gap-0.5" aria-label={`${label} 장 고르기`} role="group">
          {photos.map((p, i) => (
            <button
              key={`${p}-${i}`}
              type="button"
              data-dot={i}
              onClick={() => setIdx(i)}
              aria-label={`${i + 1}번째 사진 보기`}
              aria-current={i === idx ? "true" : undefined}
              /* [1232 · F5] 점 단추 높이 24 → 40px(보이는 점은 그대로 6px) — 폰 간격 눈금(3.5px)에선 h-6 이 21px 였다
                 [1252 · 7] 폭도 같은 까닭 — min-w-6 은 폰 눈금(3px)에서 18px 라 12장 노트의 점 단추가 18×40(누름 하한 24px 미달 · 운영 실측).
                 폭은 눈금과 무관한 24px 로(12장이면 한 줄 약 300px · 넘치면 줄바꿈) */
              className="inline-flex h-10 min-w-[24px] items-center justify-center"
            >
              <span
                aria-hidden="true"
                className={`block h-1.5 rounded-full transition-all ${
                  i === idx ? "w-4 bg-[var(--brand-red)]" : failed[i] ? "w-1.5 bg-danger/50" : "w-1.5 bg-line-strong"
                }`}
              />
            </button>
          ))}
        </div>
      )}

      {/* ── 크게 보기 팝업 ─────────────────────────────────────────
          [951] 가운데 팝업 카드 + 이미지 최대 높이를 뷰포트(dvh)로 못 박아 한 화면에 전부.
          [1006] 본체는 NotePhotoLightbox(지연 로드) — 포커스 트랩·Esc·←→·포커스 복귀 포함. */}
      {zoom && (
        <NotePhotoLightbox
          label={label}
          idx={idx}
          total={total}
          failed={Boolean(isFailed)}
          thumbFailed={(i) => Boolean(failed[i])}
          imgProps={imgSrcProps(idx, ZOOM_SIZES)}
          thumbProps={(i) => imgSrcProps(i, THUMB_SIZES)}
          onImgError={onImgError}
          onPrev={() => go(-1)}
          onNext={() => go(1)}
          onSelect={setIdx}
          onClose={() => setZoom(false)}
        />
      )}
    </div>
  );
}

export default NotePhotoCarousel;
