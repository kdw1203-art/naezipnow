import Link from "@/app/components/IntentLink";
import { Header } from "./components/Header";
import { DesktopSideNav } from "./components/DesktopSideNav";
import { TabBar } from "./components/TabBar";
import { ResumeDraftPopupLazy as ResumeDraftPopup } from "./components/home/ResumeDraftPopupLazy";
import { EmptyState } from "./components/ui/EmptyState";
import { AdZone } from "./components/ads/AdZone";
import { AdSenseUnit } from "./components/ads/AdSenseUnit";
import { Footer } from "./components/Footer";
import { FooterNote } from "./components/FooterNote";
import { THUMB_SCORE_CLASS } from "@/lib/format/score-band";
import { CoverImage } from "./components/CoverImage";
import { NoteStartSearch } from "./components/home/NoteStartSearch";
import { HomeMine } from "./components/home/HomeMine";
import { HomeNoteHeadLink } from "./components/home/HomeNoteHeadLink";
import { HomeInstall } from "./components/home/HomeInstall";
import { loadHomeNotes } from "@/lib/newui/home-data";
import { formatCount } from "@/lib/newui/home-coverage";
import type { Metadata } from "next";
import { HOME_PAGE_H1 } from "@/lib/brand/home-copy";
import { seoAlternates } from "@/lib/seo/alternates";
import { pageOpenGraph } from "@/lib/seo/page-metadata";
import { DealCard } from "./components/deals/DealCard";
import { AutoSlide } from "./components/motion/AutoSlide";
import { HOME_HEAD, HOME_MORE, HOME_SECTION, HOME_THUMB, HOME_THUMB_NAME, HOME_THUMB_SIZES, HOME_TITLE, homeThumbFit } from "./components/home/home-rhythm";
import { loadDealCards, toDealCardView } from "@/lib/market/deal-cards";

/* ============================================================
   [991] 홈 — 트리 하나, 블록 다섯.

   왜 다시 짰나(30일 실측, 2026-09-12):
   · 홈은 165회 조회·평균 279초로 서비스의 절반이다. 그런데 아이폰 INP p75 가
     1,296ms — "탭하면 1.3초 뒤에 반응"이었다.
   · 원인은 구조였다. 모바일 트리(290줄)와 데스크톱 트리(412줄)를 **둘 다** 서버
     HTML 에 그리고, 같은 클라이언트 섬 13개를 두 번 마운트했다. 안 보이는 벌의
     타이머·조회는 [968 · 8]의 shell 프롭으로 막았지만 하이드레이션·옵저버·
     애니메이션(rise-in 780곳·data-reveal)은 그대로 두 배였다.
   · 티커·슬로건 띠·미니지도·도구 추천·"더 알아보기" 8링크·동네이야기 입구는
     체류에 기여한 흔적이 없다(동네이야기 7초 이탈, 뷰포트 추적 5,198건/6명은
     측정이 아니라 잡음).

   지금: 서버 트리 하나. 모바일은 1열, lg 부터 본문 | 340px 사이드바.
   비로그인 첫 화면 = ① 검색(+ [1008] "어디서부터 시작할까요?" 문 넷) ② 오늘의 시장 한 문장 ③ 공개 임장노트
   ④ AI 입구 ⑤ 지역 시세 ⑦ 동네이야기·뉴스룸(1007 — 1006 재질 규칙으로, 서버 조각). 로그인이면
   ⑥ 내 관심(클라이언트 섬)이 끼어든다. 출석·미션·레벨은 /my 가 맡는다(같은 카드가 거기 이미 있다).
   첫 화면에는 rise-in·data-reveal 을 쓰지 않는다 — 첫 화면은 정적이어야 한다.

   [1008 · J] 문 넷을 ① 블록 **안**에 넣고(최상위 블록 수 그대로), 넣은 높이만큼 덜었다 — AI 입구의 예시 두 칸을
   한 줄로, 링크 세 줄을 한 줄로("로그인 없이 단지 진단"은 문 ②가 같은 곳으로 간다), 본문 끝의 중복 CTA
   "임장노트 쓰기"(헤더 "노트 쓰기"·모바일 탭바 "기록"과 같은 목적지)를 뺐다. 실측(개발 서버·비로그인·베타 안내 닫음):
   390px — 검색 묶음 327 → 473px(+146) · AI 입구 483 → 340px(−143) · 끝 CTA(−59) → <main> 2,185 → 2,128px(−57).
   1280px — 검색 묶음 266 → 360px(+94) · AI 입구 477 → 334px(−143, 사이드바) · 끝 CTA(−63) → 본문 열이 더 긴 열이
   되어 <main> 1,143 → 1,171px(+28). 최상위 블록 수 3 그대로, 본문 열 조각 5 → 4.
   ============================================================ */

// 스케일 지침 #21: 비로그인 홈은 정적 캐시 (5분 재검증) — 접속마다 재계산 금지
export const revalidate = 300;

/* 항목 43 — 홈 canonical. ReferralRedeem 이 ?ref_code= 트래픽을 홈으로
   보내므로, canonical 이 없으면 가장 권위 높은 URL 이 파라미터 변형으로
   쪼개진다. 제목·설명은 루트 레이아웃 것을 그대로 상속한다.
   [1250] 공유 카드(openGraph)는 브랜드 문장 그대로 — 루트에 두면 openGraph 를 안 적은 20여 쪽이 이 문장(홈 제목)으로
   공유·수집돼서 홈 것만 여기로 옮겼다(lib/seo/page-metadata BASE_OPEN_GRAPH). og:url 도 같이. */
export const metadata: Metadata = {
  alternates: seoAlternates("/"),
  openGraph: pageOpenGraph("/", {
    title: "내집나우 — 시세는 누구나 봅니다, 현장은 가 본 사람만 압니다",
    description: "내집나우 · 임장노트 3분 기록 → AI 정리 → 실거래가 지도 비교",
  }),
};

/* G10 / 사실 우선: 예시 폴백(가짜 시세·노트·글·모임·리포트)은 쓰지 않는다.
   데이터가 없으면 없다고 말하고, 채우는 행동(CTA)으로 안내한다. */

/* [1218 · 1] 노트 카드의 "쓰는 순서"(단지 고르기 · 사진 · 체크 · 점수 · 한 줄) 장식 목록은 걷었다 — 누를 수 없는 줄이라 카드만 길었다.
   쓰는 순서는 노트 쓰기 화면이 단계로 보여 준다. */

/* [1029 · 2] 낱말 꼴 — 문장 둘을 "무엇 = 누가·어떻게"로 접었다 */
const LAB_NOTES_CAPTION = "Lab 노트 = 편집부 정리(실거래·통계) · 이웃 노트 = 올라온 순";

/* [1108 · 홈 A안] 사이드바 "AI 입구" 판(HomeAiGateway · 임장노트 AI 정리 + 오늘의 시장 브리핑)은 걷었다 — AI 진입 12 → 3.
   브리핑 한 문장은 네이비 띠의 "오늘의 시장" 슬라이드로(HomeTodayLine briefing), 임장노트 AI 정리는 노트 쓰기 화면과 분석 허브
   (내 임장노트 계열)가 맡는다. 헤더 "AI 분석" 메뉴가 모든 화면에 있다. */

export default async function Home() {
  /* [1216 · 노트 중심 홈] 소유자 2026-11-29 "지도 · 매매지수 · 지역 동향 · 6개월 거래 단지 등 다 없애고 임장노트 작성 위주의 홈".
     시세 조각(지도 · 숫자 카드 · 오늘의 시장 · 지역 동향 · 금액 순위 · 거래 많은 단지 · 동네 · 뉴스 · 토론)은 걷었다 —
     시세는 지도 · 지역 화면이, 동네 · 뉴스는 머리 메뉴가 맡는다. 홈은 ① 다녀온 단지 찾기 → 노트 쓰기 ② 공개 임장노트 둘뿐. */
  /* [1216] 노트 · 총 편수만 받는다(시세 · 뉴스 · 브리핑 조회 없음) */
  /* [1224] 오늘의 실거래 미리보기(신고가 카드)를 노트와 함께 받는다 — 캐시 표 한 번 읽기(1시간 캐시) */
  const [data, deals] = await Promise.all([loadHomeNotes(), loadDealCards()]);
  /* [1225] 서울 신고가 먼저, 모자라면 경기·인천으로 채운다(전국 순위만 두면 지방 단지로 채워졌다) */
  /* [1231] 소유자 "임장노트 · 실거래 · 신고가 자동 슬라이드" — 실거래(최근 신고)와 신고가를 따로 한 줄씩 · 각 10장(서울 먼저 · 경기·인천으로 채움) */
  const seoulFirst = (kind: "latest" | "new_high") =>
    [...deals.rows.filter((r) => r.kind === kind && r.area === "seoul" && r.rank <= 20), ...deals.rows.filter((r) => r.kind === kind && r.area === "metro")]
      .slice(0, 10)
      .map((r) => toDealCardView(r));
  const dealPreview = seoulFirst("new_high");
  const latestPreview = seoulFirst("latest");
  const notes = data.notes;
  const failed = { notes: data.failed };

  return (
    <>
      <Header />
      <DesktopSideNav />
      {/* [1249 · 디자인 1] 소유자 승인 — PC 홈 본문이 920px 라 헤더(1240px) 안쪽에 양옆 160px 씩 빈 띠가 섰다. 다른 데이터 화면과 같은 1240(본문 1200) */}
      <main id="main-content" className="mx-auto w-full max-w-[1240px] flex-1 px-3.5 pb-6 pt-3.5 md:px-5 md:pb-16 md:pt-5">
        <h1 className="sr-only">{HOME_PAGE_H1}</h1>
        {/* 작성 중 노트 복귀 — 우하단 팝업 */}
        <ResumeDraftPopup />

        {/* ① 노트 쓰기 — [1217 · 테마 통일] 소유자 2026-11-29 "홈에서부터 내정보까지 화면 테마가 맞도록" → 흰 바탕으로 통일(소유자 선택).
            남색 판(1216)을 걷고 다른 탭 화면과 같은 꼴: 머리 = 제목(t-title) + 오른쪽 사실 한 줄(PageHead 와 같은 줄) · 본문 = 흰 카드.
            채움 파랑은 "임장노트 쓰기" 하나. [1218 · 1] 세 걸음은 걷었다 — 폰 · PC 모두 검색 · 단추 한 덩이 */}
        <section aria-labelledby="home-note-h" className="flex flex-col gap-2">
          {/* [1255 · F] 소유자 2026-12-09 "임장노트는 지우고 홈에 추가 버튼" — 보이는 제목을 걷고 그 자리에 홈 화면에 추가 단추.
              제목은 낭독기용으로 남긴다(칸 이름 · aria-labelledby). 단추는 설치할 수 있는 환경에서만 그려져 줄 높이를 h-9 로 미리 잡는다 */}
          <div className="page-head flex min-h-9 items-center justify-between gap-2 px-1">
            <h2 id="home-note-h" className="sr-only">임장노트</h2>
            <HomeInstall />
            {/* [1227] 내 노트 · 임장 가이드 링크를 제목 줄 오른쪽으로(다른 칸의 "전체 ›" 자리) */}
            <span className="ml-auto flex items-baseline gap-3">
              {data.publicNotesTotal ? (
                <span className="t-sub font-bold tabular-nums text-text-3">공개 {formatCount(data.publicNotesTotal)}편</span>
              ) : null}
              <HomeNoteHeadLink />
            </span>
          </div>
          {/* [1218 · 1] 세 걸음 열(md 오른쪽 240px)을 걷어 카드는 검색 · 단추 한 덩이 — PC 에서도 가운데 폭을 좁혀 늘어지지 않게 */}
          {/* [1226] 가운데 560px 상자를 걷었다 — PC 는 카드 폭 전체에 한 줄(NoteStartSearch) */}
          <div className="card rounded-2xl p-[var(--pad-card)] md:p-5">
            <NoteStartSearch />
          </div>
        </section>

        {/* ①-2 [1216] 다시 온 사람 — 최근 본 단지로 쓰기 · 내 최근 노트(처음 온 사람에게는 비어 안 보인다) */}
        <HomeMine />

        {/* ①-3 [1216] 홈 화면에 추가 띠 — [1255 · F] 첫 칸 제목 자리 단추로 옮겼다(위) */}

        {/* ② 공개 임장노트 — 사진 · 제목 · 점수.
            [1249 · 4 고침] PC 격자는 다섯 칸 한 줄 — 여섯째부터 둘째 줄로 넘어가 한 장만 덩그러니 남던 것(폰은 넘김이라 전부) */}
        <section aria-labelledby="home-notes-h" className={HOME_SECTION}>
          <div className={HOME_HEAD}>
            <h2 id="home-notes-h" className={HOME_TITLE}>공개 임장노트</h2>
            <Link href="/notes" className={HOME_MORE}>
              전체 ›
            </Link>
          </div>
          {notes.length === 0 ? (
            failed.notes ? (
              <p className="m-0 px-1 t-sub text-text-3">공개 임장노트 불러오기 실패 · 잠시 후 다시</p>
            ) : (
              <EmptyState icon="notebook-pen" title="공개된 임장노트 없음" action={{ label: "첫 노트 쓰기", href: "/notes/new" }} />
            )
          ) : (
            /* [1216] 소유자 "메인 임장노트는 썸네일로" — 노트가 고른 썸네일(resolveNoteCover)을 자르지 않고 그대로. [1252 · 1] 틀은 4:5(Lab 지도 카드 꼴) — HOME_THUMB 주석.
               폰 3열 × 2줄 · PC 6칸 한 줄. 썸네일 안에 제목이 그려져 있어(템플릿) 아래는 단지 이름 한 줄만.
               [1218 · 3] 썸네일 아래 지역 → 단지 이름(n.aptName · 한 줄 말줄임) — 어느 단지 노트인지가 먼저. 지역은 aria-label 에 남긴다 */
            /* [1231] 격자(폰 3열 · PC 6칸) → 자동 슬라이드 한 줄(폰 3장 남짓 · PC 150px 칸) · 최대 10편 */
            /* [1249 · 디자인 4] PC 는 격자 5열 한 줄(홈 노트는 최대 6편 — 여섯째는 PC 에서 숨김) — 가로 슬라이드는 폰만 */
            <AutoSlide label="공개 임장노트" desktopGrid className="[&>li]:w-[31%] md:grid-cols-5 md:[&>li:nth-child(n+6)]:hidden">
              {notes.slice(0, 10).map((n, i) => (
                <li key={n.id} className="min-w-0">
                  {/* [1253 · 43] aria-label(제목 · 지역 · 점수)을 뺐다 — 보이는 글(단지 이름)이 낭독 이름에 없었다(label-content-name-mismatch 11곳).
                      이름 = 보이는 단지 이름 + 화면에 없는 사실(sr-only). relative — sr-only(absolute)의 기준 상자를 카드로 묶는다
                      (가로 넘김 줄 밖 조상이 기준이면 화면 밖 카드의 sr-only 가 문서 폭을 늘린다 · 1009 .delta 와 같은 까닭) */}
                  <Link href={`/notes/${n.id}`} className="press relative flex flex-col gap-1 no-underline">
                    <span className={HOME_THUMB} aria-hidden="true">
                      {n.cover ? (
                        /* [1232 · F9] 이 줄(폰 3열 × 2 · PC 6칸 한 줄)은 첫 화면 안 — 운영 실측(390px): 홈 LCP 가 이 줄의 썸네일인데 loading=lazy 라
                           배치 뒤에야 요청됐다(LCP 1,144~1,916ms). 여섯 장 모두 lazy 를 풀고, 첫 장만 높은 우선순위 */
                        <CoverImage src={n.cover} alt={`${n.title} 노트 커버`} sizes={HOME_THUMB_SIZES} imgClassName={homeThumbFit(n.cover)} priority={i === 0} eager={i < 6} />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center p-2 text-center t-caption font-bold text-text-2">{n.title}</span>
                      )}
                      <span className={`absolute bottom-1 right-1 rounded-md px-1.5 py-0.5 t-caption font-bold tabular-nums ${THUMB_SCORE_CLASS}`}>
                        {n.score}
                      </span>
                    </span>
                    <span className={HOME_THUMB_NAME}>{n.aptName}</span>
                    <span className="sr-only">
                      {` · ${n.title} · ${n.region} · 기록 점수 ${n.score}`}
                    </span>
                  </Link>
                </li>
              ))}
            </AutoSlide>
          )}
          {notes.length > 0 && notes.every((n) => n.kind === "lab") && <FooterNote label="공개 임장노트">{LAB_NOTES_CAPTION}</FooterNote>}
        </section>

        {/* ③ [1224] 오늘의 실거래 — 소유자 2026-11-30 참고 화면("탭 + 2열 카드") · 소유자 선택 "새 화면 + 홈 입구".
            홈은 노트 중심(1216) 그대로 두고, 신고가 카드 미리보기(폰 2장 · PC 4장)와 "전체 ›"(/today)만. 0건이면 칸째 그리지 않는다 */}
        {/* [1231] 실거래 · 신고가 두 줄 — 같은 카드 · 자동 슬라이드(폰 2장 남짓 · PC 220px 칸). 0건인 줄은 칸째 그리지 않는다 */}
        {([
          { id: "home-latest-h", title: "오늘의 실거래", href: "/today?tab=latest", cards: latestPreview, ms: 3400 },
          { id: "home-deals-h", title: "신고가", href: "/today?tab=new_high", cards: dealPreview, ms: 4100 },
        ] as const).map((row) =>
          row.cards.length > 0 ? (
            <section key={row.id} aria-labelledby={row.id} className={HOME_SECTION}>
              <div className={HOME_HEAD}>
                <h2 id={row.id} className={HOME_TITLE}>{row.title}</h2>
                <Link href={row.href} className={HOME_MORE}>
                  전체 ›
                </Link>
              </div>
              {/* 두 줄이 같은 박자로 움직이면 기계적으로 보여 간격을 엇갈린다(3.4초 · 4.1초) */}
              {/* [1249 · 디자인 4] PC 는 격자 한 줄(md 3칸 · lg 5칸) — 나머지 칸은 "전체 ›" 에서.
                  [고침] "md 에서 넷째부터 숨김 → lg 에서 1~5 다시 보임" 덮어쓰기가 캐스케이드에서 져 lg 에서도 3장만(오른쪽 두 칸 빔).
                  겹치지 않는 두 구간(md~lg 넷째부터 · lg 이상 여섯째부터)으로 */}
              <AutoSlide
                label={row.title}
                intervalMs={row.ms}
                desktopGrid
                className="[&>li]:w-[42%] md:grid-cols-3 md:max-lg:[&>li:nth-child(n+4)]:hidden lg:grid-cols-5 lg:[&>li:nth-child(n+6)]:hidden"
              >
                {row.cards.map((v) => (
                  <DealCard key={v.key} v={v} compact />
                ))}
              </AutoSlide>
            </section>
          ) : null,
        )}

        {/* 광고 — 안 채워지면 칸째 접힌다 */}
        <div className="mt-6 md:mt-8">
          <AdZone placement="home_feed" seed={1} plan={null} />
          <AdSenseUnit />
        </div>
      </main>

      <Footer />
      <TabBar />
    </>
  );
}
