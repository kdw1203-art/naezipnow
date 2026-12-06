import { Header } from "./Header";
import { TabBar } from "./TabBar";
import { Footer } from "./Footer";
import { DesktopSideNav } from "./DesktopSideNav";

/** 공통 페이지 셸 — 글래스 헤더 + 본문 컨테이너 + 공통 푸터 + 모바일 탭바 */
export function PageShell({
  children,
  title,
  titleAs: TitleTag = "h1",
  breadcrumb,
  wide = false,
  toolScope,
  column,
}: {
  children: React.ReactNode;
  title?: string;
  /* [1066 · h1 하나] 로딩 스켈레톤(loading.tsx)은 "h2" 로 받는다 — 스켈레톤 셸과 실제 화면이
     한 문서에 함께 담겨 나가므로 둘 다 h1 이면 한 주소에 h1 이 두 개다(2026-10-13 운영 실측:
     /imjang /dev-deals /my /search). 글자 모양은 t-title 이 정한다. */
  titleAs?: "h1" | "h2";
  breadcrumb?: string;
  wide?: boolean;
  /**
   * [981] 이 화면 전체가 한 도구의 것일 때 — 도구 색 변수를 <main> 에 한 번 꽂는다.
   * 안쪽은 전부 그 변수를 읽으므로(globals.css `.tool-scope`), 페이지마다 색을
   * 적을 필요가 없다. 값은 lib/ai/tool-persona.ts personaVars() 가 만든다.
   */
  toolScope?: React.CSSProperties;
  /**
   * [1252 · 8] 본문을 가운데 좁은 칸(예: 760px)에 담는 화면 — 경로 줄 · 제목도 같은 칸에 세운다.
   * 운영 실측(PC 1440): /about · /guides 등 28쪽은 본문이 가운데 760px(왼쪽 선 x=340)인데 경로 줄만 판 왼쪽(x=120)에 떨어져 있었다.
   * 값은 그 화면 본문 칸의 max-width(px) — 본문 래퍼와 같은 값을 준다. 폰(칸보다 좁은 창)에서는 아무 차이 없다.
   */
  column?: number;
}) {
  return (
    <>
      <Header />
      {/* 모바일 화면 패딩 14px — 2026-08-03 2차 축소(요소 ~90%·글자 유지) */}
      {/* data-autotrim — 내용이 없어진 블록이 자리를 차지하지 않게 한다.
          규칙은 globals.css 3.5 절. */}
      {/* [970 · A-29] 모바일 pb-32 → pb-6. 탭바 여유는 바로 아래 Footer(pb-28) 한 곳이 이미
          갖고 있어, 본문 끝과 푸터 사이에 ~130px 빈 띠가 모든 페이지에 생겼다. 고정 바
          (액션 바·저장 바·맨 위로)는 푸터 높이(≥200px)와 body.nz-has-actionbar 여백이
          받는다 — 본문 마지막 요소가 바에 가려지는 경우는 없다. 홈(app/page.tsx)의 직접
          그린 <main> 도 같은 값. */}
      {/* [999] 좌측 내비는 왼쪽 가장자리 hover 로 나오는 오버레이(DesktopSideNav) — 본문 폭을 차지하지
          않으므로 <main> 은 1열이다(998 의 2열 그리드 제거, 소유자 지시). */}
      <DesktopSideNav />
      <main
        id="main-content"
        style={toolScope}
        className={`mx-auto w-full flex-1 px-3.5 pb-6 pt-3.5 md:px-5 md:pb-16 md:pt-5 ${
          /* [1208] 소유자 "사이즈 일관성 · 심플하게" — 넓은 판(1400)과 보통 판(1240)이 화면마다 달라 옮길 때 본문 폭이 뛰었다.
             한 폭(1240)으로. wide 는 호출부 호환으로만 남긴다 */
          wide ? "max-w-[1240px]" : "max-w-[1240px]"
        }${toolScope ? " tool-scope" : ""}`}
      >
        <div data-autotrim="" className="min-w-0">
          {/* [970 · A-40] 브레드크럼은 랜드마크로 — 문자열 prop 렌더링은 그대로(API 변경 없음).
              @media print 의 `nav{display:none}` 에 같이 걸려 인쇄에서는 빠진다(크롬이니 맞다). */}
          {column ? (
            (breadcrumb || title) && (
              <div className="mx-auto w-full" style={{ maxWidth: column }}>
                {breadcrumb && <ShellBreadcrumb>{breadcrumb}</ShellBreadcrumb>}
                {title && <ShellTitle as={TitleTag}>{title}</ShellTitle>}
              </div>
            )
          ) : (
            <>
              {breadcrumb && <ShellBreadcrumb>{breadcrumb}</ShellBreadcrumb>}
              {title && <ShellTitle as={TitleTag}>{title}</ShellTitle>}
            </>
          )}
          {children}
        </div>
      </main>
      <Footer />
      <TabBar />
    </>
  );
}

/**
 * [1087 · 비용] 셸의 경로 줄 · 제목 — 셸을 레이아웃(layout.tsx)으로 올린 라우트(로딩 스켈레톤과 셸을 한 벌만 저장하려고)의
 * 페이지가 본문 첫 줄에 그대로 그린다. PageShell 의 breadcrumb·title prop 과 같은 마크업이다(DOM 동일).
 */
export function ShellBreadcrumb({ children }: { children: React.ReactNode }) {
  return (
    <nav aria-label="브레드크럼" className="mb-2 t-sub text-text-3">
      {children}
    </nav>
  );
}

export function ShellTitle({ children, as: TitleTag = "h1" }: { children: React.ReactNode; as?: "h1" | "h2" }) {
  return <TitleTag className="rise-in mb-3.5 t-title text-ink md:mb-4">{children}</TitleTag>;
}

/**
 * [1090 · 비용] 넓은(wide) 셸 레이아웃 아래의 보통 폭 화면 — 본문을 PageShell(wide 아님)과 같은 폭으로 가둔다.
 * PageShell 의 <main> 은 max-w 1240px 에 좌우 패딩 20px(md+)이라 본문 폭은 1200px 이다. 셸을 레이아웃으로 올린 라우트
 * (app/town/layout.tsx 는 wide 한 벌)에서 좁은 화면은 이 판에 담는다 — 1240 보다 넓은 창에서 본문 1200px · 그보다 좁은 창에서는
 * 창 폭 − 패딩으로, 예전 PageShell 과 모든 폭에서 같다. */
export function ShellNarrow({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1200px]">{children}</div>;
}
