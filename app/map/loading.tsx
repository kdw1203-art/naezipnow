import { Skeleton } from "@/components/Skeleton";
import { LoadingStage } from "@/app/components/ui/LoadingStage";

/* 고도화 1 — 지도 스켈레톤. MapClient 는 전체 화면 커스텀 레이아웃이라
   PageShell 없이 지도 캔버스 + 좌측 패널 자리를 그대로 잡는다. */
export default function MapLoading() {
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-bg">
      {/* [968 · 23] SDK·타일 호스트 preconnect — page.tsx 와 같은 두 호스트. 여기 한 번 더
          두는 이유: 이 스켈레톤은 page.tsx 의 DB await 이전에 스트리밍되는 셸이라,
          여기서 낸 힌트가 페이지 HTML 보다 수백 ms 먼저 브라우저에 닿는다. 중복은
          브라우저가 연결 단위로 합친다(같은 origin 두 번 열지 않는다). */}
      <link rel="preconnect" href="https://oapi.map.naver.com" />
      <link rel="preconnect" href="https://nrbe.pstatic.net" />
      {/* 지도 캔버스 자리 */}
      <Skeleton className="absolute inset-0 rounded-none" />
      {/* 상단 검색바 자리.
          [E73] 실물 툴바는 h-[58px] · w-[calc(100%-32px)] · max-w-[1180px] 다
          (map-client.tsx). 예전 스켈레톤은 h-11(44px) · 최대 560px 라 높이도
          14px 짧고 폭은 절반이 안 됐다 — 뜨는 순간 화면이 두 번 다시 그려진다. */}
      <div className="absolute left-1/2 top-4 w-[calc(100%-32px)] max-w-[1180px] -translate-x-1/2">
        <Skeleton className="h-[58px] w-full rounded-2xl" />
      </div>
      {/* 좌측 단지 패널 자리 (데스크톱) — 실물은 md:left-[356px] 부터 지도가
          시작하므로 패널 오른쪽 끝이 344px 이 되도록 left-4 + w-[340px] 를 유지한다. */}
      <div className="absolute bottom-6 left-4 top-20 hidden w-[340px] flex-col gap-3 md:flex">
        <div className="card flex-1 rounded-2xl p-4">
          <Skeleton className="h-5 w-28 rounded" />
          <div className="mt-3 flex flex-col gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
      {/* [1234] 소유자 "로딩 화면을 다양하게" — 한 줄 알약 → 핀이 떨어지는 장면 + 지도 사용 팁(LoadingStage) */}
      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
        <LoadingStage kind="map" />
      </div>
    </div>
  );
}
