import Link from "next/link";
import { Fineprint } from "./Fineprint";
import { PageNotesDedupe } from "./PageNotesDedupe";
import { Logo } from "@/app/components/Logo";
import { getBusinessInfo } from "@/lib/brand/business-info";
import { CookieSettingsLink } from "@/components/consent/cookie-settings-link";
import { FooterMoreToggle } from "./FooterMoreToggle";
import { NO_PROFIT_GUARANTEE_TEXT } from "@/app/components/ComplianceNotice";

/* P0-3 공통 푸터 — 사업자·통신판매업 고지(전자상거래법) + 약관 링크를 모든 페이지·모바일에 노출.
   모바일에서는 하단 탭바와 겹치지 않게 여백 확보.
   [972] pb-28(112px) → pb-[76px]. 실측(Pixel 5): 마지막 줄이 615px 에서 끝나고
   탭바 윗단이 675px 이라, 112px 중 실제로 필요한 건 탭바가 덮는 52px + 여유뿐인데
   60px 짜리 흰 띠가 페이지 끝마다 남았다(소유자 캡처 하단 표시).
   76px = 탭바 오프셋(68px) + 8px — 덮이지도 않고 남지도 않는 최소값이다.
   [970 · A-29] 탭바 여유는 **여기 한 곳**만 — PageShell·홈 <main> 은 pb-6 로 내렸다. */

const LEGAL_LINKS = [
  { label: "이용약관", href: "/legal/terms", bold: false, group: "policy" },
  { label: "개인정보처리방침", href: "/legal/privacy", bold: true, group: "policy" },
  { label: "위치기반서비스 약관", href: "/legal/location", bold: false, group: "policy" },
  { label: "청소년보호", href: "/legal/youth", bold: false, group: "policy" },
  { label: "법적 고지", href: "/legal", bold: false, group: "policy" },
  { label: "고객센터", href: "/support", bold: false, group: "help" },
  /* [1003] "구독 안내" → "요금제·결제 수단". 심사 세션(2026-09-16)은 푸터의 이
     한 줄로만 요금제에 닿을 수 있었는데, "구독 안내"는 결제가 가능한 화면이라는
     신호가 아니다. 목적지(요금제 + 카드 결제)를 라벨에 적는다. */
  { label: "요금제·결제 수단", href: "/subscription", bold: false, group: "help" },
  /* [990] 취급 결제수단(신용/체크카드) 고지 — 전자상거래법 고지이자 카드사·PG
     심사가 판매 페이지에서 확인하는 항목이다. 푸터에 두어 모든 페이지에서
     한 번에 닿는다(2026-09 토스 도메인 심사 반려 사유: 결제수단 미확인).
     [1003] 위 줄과 라벨이 겹치지 않게 "결제 수단" → "카드 결제 수단 안내" —
     둘은 목적지가 다르다(판매 화면 / 고지 한 장). */
  { label: "카드 결제 수단 안내", href: "/subscription/payment-methods", bold: false, group: "help" },
  /* S20 — 신뢰·데이터 페이지 내부 링크 (전 페이지 크롤 경로 확보) */
  { label: "소개", href: "/about", bold: false, group: "help" },
  /* [1108 · 통폐합] 24 → 18. 푸터에서 뺀 여섯(내 집 마련 여정 · 계약·잔금 일정표 · 월간 리포트 · 실거래 구간 · 동별 실거래 · 시장 온도)은
     전부 상단 메뉴 하위(nav-data — 임장노트 · 실거래)로 올라가 모든 화면 HTML 에 그대로 있다. 1069 · 1094 가 푸터에 둔 이유는
     "어디서도 링크되지 않던 묶음의 크롤 경로"였는데, 메뉴 드롭다운이 그 일을 더 앞자리에서 한다(tests/unit/ia-1108 이 두 표의
     합집합이 예전 24 목적지를 전부 덮는지 잠근다). 묶음은 넷 그대로 — 서비스 5 · 데이터 4 · 회사·고객 4 · 약관·정책 5. */
  /* [1069 · 끊긴 묶음] "임장"은 이 사이트의 핵심 낱말 — 푸터가 스스로 가리킨다(임장 가이드 200쪽) */
  { label: "임장 가이드", href: "/imjang", bold: false, group: "service" },
  /* [945 #25] 가이드 허브 — 검색 유입 콘텐츠의 내부 크롤 경로 */
  { label: "실전 가이드", href: "/guides", bold: false, group: "service" },
  /* [1202 · 통폐합] 22 → 17. 30일 방문 3 이하였던 결정 카드 · 살까 빌릴까 · 중개사·임대인 · 공개 API 와,
     데이터 출처 화면이 이미 잇는 데이터 방법론을 뺐다. 주소는 그대로 — 결정 카드 · 살까 빌릴까는 계산기(CalculatorNav),
     방법론은 데이터 출처, 공개 API 는 사이트맵이 잇는다. 묶음은 넷 그대로(서비스 2 · 데이터 6 · 회사·고객 4 · 약관·정책 5). */
  /* [945 #33] 출처·한계 한 장 — 신뢰 문서의 크롤·도달 경로 */
  { label: "데이터 출처", href: "/data-sources", bold: false, group: "data" },
  { label: "용어사전", href: "/glossary", bold: false, group: "data" },
  /* [1110] 상단 메뉴의 "실거래" 대분류를 뺐다(소유자 2026-11-08 "실거래 현황은 지도에서 · 메인 카테고리에서는 제외") — 그 하위에 있던
     실거래 구간 · 동별 실거래 · 월간 리포트 · 시장 온도 허브 넷은 여기 데이터 묶음으로 돌아온다(1069 · 1094 "끊긴 묶음" 크롤 경로 보존).
     단지 찾기(/complex/browse) · 단지 비교는 지도 · 홈 · 지역 화면이 잇는다. 푸터 18 → 22. */
  { label: "실거래 구간", href: "/tx", bold: false, group: "data" },
  { label: "동별 실거래", href: "/dong", bold: false, group: "data" },
  { label: "월간 리포트", href: "/reports", bold: false, group: "data" },
  { label: "시장 온도", href: "/analysis/temperature", bold: false, group: "data" },
] as const;

/* [1248 · 간결화] 폰에서 접힌 동안에도 보이는 핵심 링크 — 약관 · 개인정보(법정 · 쉽게 닿아야 한다) · 고객센터 · 요금제(심사 경로 1003) */
const PHONE_LINKS: ReadonlySet<string> = new Set(["/support", "/subscription", "/legal/terms", "/legal/privacy"]);

/* [1073 · 전 페이지 공통 틀] 링크 23개가 한 덩어리로 흘러 7줄(폰)·2줄(PC)이었다 — 어디에 무엇이 있는지 훑을 수 없었다.
   국내 서비스 푸터의 흔한 꼴(묶음 제목 + 세로 목록, PC 4열 · 폰 2열)로 나눈다. 링크·라벨·목적지·순서(묶음 안)는 그대로.
   사업자 고지·수익 보장 미기재 문구는 그 아래 한 칸에 그대로 보인다(전자상거래법 · 심사 요건 — 접지 않는다). */
const LINK_GROUPS = [
  { id: "service", title: "서비스" },
  { id: "data", title: "데이터" },
  { id: "help", title: "회사 · 고객" },
  { id: "policy", title: "약관 · 정책" },
] as const;

export function Footer() {
  const biz = getBusinessInfo();

  /* [1085 · 속도] footer-cv(content-visibility: auto · globals.css) — 푸터는 모든 화면 맨 아래인데 첫 로드에 레이아웃까지 했고,
     슬로건 한 줄이 세리프 글꼴(51KB)을 모든 화면 첫 방문에 받게 했다(운영 Lighthouse: 쪽마다 무거운 자원 3위).
     화면에 가까워질 때 그린다 — DOM·크롤러·찾기(Ctrl+F)에는 그대로 있다. */
  return (
    /* [1252 · 4] 좌우 여백을 바깥(footer px-5)에서 안쪽 판으로 — 본문(<main> max-w 1240 · px-3.5 / md:px-5)과 같은 판 · 같은 여백이라
       글자 왼쪽 선이 본문과 한 줄이다. 예전엔 바깥 여백 20px + 안쪽 판 1240 이라 넓은 창(1440)에서 푸터 글자가 본문보다 20px 왼쪽(100 vs 120)에서 시작했다 */
    <footer className="footer-cv mt-auto border-t border-line bg-surface pb-[76px] pt-4 max-md:pt-3 md:pb-6 md:pt-6">
      {/* [1209 · 폰 푸터 60%] 소유자 2026-11-22 "세로 길이 줄이고 자간 줄여서 지금의 60% 수준으로" — 폰만: 글자 한 단계 작게(t-caption) · 줄 간격 1.45 ·
          자간 -0.02em · 묶음 제목을 링크와 같은 줄에(제목 줄 4개 절약) · 묶음/줄 사이 여백 절반 · 브랜드 줄은 숨김(헤더에 같은 로고) ·
          "사업자 정보 ▾" 의 터치 최소 높이(빈 줄처럼 보였다)를 푼다. 법정 고지 문장은 그대로 보인다. PC 그대로 */}
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-2 px-3.5 t-sub text-text-3 md:px-5 max-md:gap-1 max-md:text-[length:var(--fs-caption)] max-md:leading-[1.35] max-md:tracking-[-0.02em]">
        {/* [962] 0행: 브랜드 잠금 + 슬로건 — 모든 페이지의 마지막 줄이 브랜드로 끝난다 */}
        {/* [1210 · 정리정돈] 소유자 "빈공간 여백 메워주고 정리정돈" — PC 는 브랜드(왼쪽 한 칸) + 링크 4묶음을 **한 줄 격자**로.
            예전엔 브랜드 줄 · 슬로건이 위아래로 따로 서고, 링크 2개뿐인 묶음 아래가 크게 비었다(위아래 여백 40px · 묶음 간격 28px) */}
        {/* [1213 · 설명은 푸터로] 화면 곳곳의 기준 · 출처 · 반영일(FooterNote · Fineprint)이 여기 한 칸으로 모인다. 비면 숨김(.page-notes CSS) */}
        <details className="page-notes fineprint border-b border-divider pb-2">
          <summary className="t-caption font-bold text-text-2">이 화면의 기준 · 출처</summary>
          <div id="page-notes-body" className="fineprint-body flex flex-col gap-1.5 t-caption text-text-3" />
          <PageNotesDedupe />
        </details>
        <div className="md:grid md:grid-cols-[200px_minmax(0,1fr)] md:gap-x-10 md:border-b md:border-divider md:pb-5">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-3 border-b border-divider pb-3 max-md:hidden md:mb-0 md:flex-col md:items-start md:justify-start md:gap-2 md:border-b-0 md:pb-0">
          {/* [970 · A-19] 푸터 18개 링크는 뷰포트 프리페치를 끈다 — 페이지마다 RSC 프리페치
              24건의 대부분이 푸터였다(사유·예외는 Header.tsx / TabBar.tsx). */}
          {/* [989] 실측 86×23 — 세로가 손가락 기준의 절반이었다. 위아래 패딩으로 45px 을
              만들고 같은 크기의 음수 마진으로 되돌린다(줄 높이는 그대로). 로고 폭
              안쪽에서만 커지므로 오른쪽 슬로건 영역을 침범하지 않는다. */}
          <Link
            href="/"
            prefetch={false}
            aria-label="내집나우 홈"
            className="press njn-logo -my-[11px] py-[11px] no-underline"
          >
            <Logo size={19} />
          </Link>
          <span className="brand-slogan-band bg-transparent p-0">
            <span className="slg" style={{ fontSize: 12 }}>
              오래 머물 집을, 지금<i>.</i>
            </span>
          </span>
        </div>
        {/* [1073] 2행(링크)을 위로 — 묶음 제목 + 세로 목록. 폰은 2열(세로 피치 34px — [989] 링크 18px + 간격 16px 규칙 그대로),
            PC 는 4열. 각 열은 items-start 라 링크가 글자 폭만큼만 눌린다(줄 전체가 눌리지 않게). */}
        {/* [1204 · 폰 컴팩트] 소유자 2026-11-21 "이 부분은 더 작고 컴팩트하게" — 폰은 묶음마다 제목 한 줄 + 링크를 옆으로 흘려 접는다
            (예전 2열 세로 목록은 폰 한 화면을 다 썼다). 줄 간격 8px — tap-line 히트(약 27px)가 겹치지 않는 최소. PC 4열 세로 목록 그대로. */}
        {/* [1248 · 간결화] 폰은 **두 줄 + 더보기** — 접힌 동안 묶음 제목을 숨기고 묶음 칸을 풀어(contents) 핵심 링크(phone)만 한 흐름으로
            (고객센터 · 요금제·결제 수단 · 이용약관 · 개인정보처리방침 · 쿠키 설정). "더보기" 를 누르면 nav[data-more] 로 예전 묶음 꼴 그대로 펼친다.
            나머지 링크도 HTML 에 그대로 있다(크롤 경로 · 1069 · 1108). PC 는 늘 4열 그대로. 사업자 고지는 아래 칸에 그대로 보인다(접지 않는다) */}
        <nav
          aria-label="사이트 안내"
          className="group/ft grid grid-cols-1 gap-y-3 pb-4 pt-1 max-md:flex max-md:flex-wrap max-md:items-baseline max-md:gap-x-2.5 max-md:gap-y-1 max-md:pb-2 max-md:pt-0 max-md:data-[more]:grid max-md:data-[more]:gap-y-1 md:grid-cols-4 md:gap-x-6 md:pb-0 md:pt-0"
        >
          {LINK_GROUPS.map((g) => (
            <div key={g.id} className="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-2 max-md:contents max-md:gap-x-2.5 max-md:gap-y-0.5 max-md:group-data-[more]/ft:flex md:flex-col md:items-start md:gap-y-1.5">
              <h2 className="t-caption font-bold text-text-2 max-md:mr-0.5 max-md:hidden max-md:group-data-[more]/ft:block md:basis-auto">{g.title}</h2>
              {LEGAL_LINKS.filter((l) => l.group === g.id).map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  prefetch={false}
                  className={`${
                    l.bold
                      ? "tap-line font-semibold text-text-2 underline-offset-2 hover:underline"
                      : "tap-line text-text-3 underline-offset-2 hover:underline"
                  }${PHONE_LINKS.has(l.href) ? "" : " max-md:hidden max-md:group-data-[more]/ft:inline"}`}
                >
                  {l.label}
                </Link>
              ))}
              {/* S22 — 동의 철회·변경 경로: 저장된 결정을 지우고 배너를 다시 띄운다 */}
              {g.id === "policy" && <CookieSettingsLink />}
            </div>
          ))}
          <FooterMoreToggle />
        </nav>
        </div>

        {/* 1행: 사업자 고지 — [1073] 링크 묶음 아래 한 칸(가는 선 위) · 보조 글자. 문장·값은 그대로 */}
        <div className="flex flex-col gap-1 border-t border-divider pt-4 t-caption max-md:block max-md:pt-2 md:border-t-0 md:pt-3">
          {/* [1191] 소유자(2026-11-16): "대표자 이름을 숨기고 싶어" — 한 줄에서는 빼고 "사업자 정보 ▾" 접기 안에 둔다(DOM 에는 그대로) */}
          <div className="flex flex-wrap items-baseline gap-x-1 max-md:inline">
            <span>
              내집나우 · 상호: {biz.legalName}({biz.domain}) · 사업자등록번호:{" "}
              {biz.registrationNumber || "—"} ·
            </span>
            <details className="inline-block">
              {/* [1253 · G3] 폰 누름 면 18px → 40px — 위아래 11px 패딩을 같은 크기의 음수 마진으로 되돌려(.tap-line 과 같은 방법) 글자 · 줄 간격은 그대로다
                  ([1209] "빈 줄처럼 보였다"는 줄 높이가 늘어서였다). 위치 지정(relative)은 하지 않는다 — 넓은 폰에서는 문의 링크가 바로 아랫줄이라
                  넓힌 면이 겹치는 곳은 문서 순서상 뒤인 링크가 먼저 눌려야 한다 */}
              {/* dead-control-ok: summary 가 눌리는 자리 — 꺾쇠는 열림 표시 */}
              <summary className="inline-block cursor-pointer list-none py-[5px] text-text-3 underline-offset-2 hover:underline max-md:min-h-[40px] max-md:py-[11px] max-md:-my-[11px]">사업자 정보 ▾</summary>
              <span>대표: {biz.representative || "—"}</span>
            </details>
          </div>
          {/* [1209] 폰은 상호 · 등록번호 · 사업자 정보 · 주소 · 연락처를 한 문단으로 이어 쓴다(줄 끝 빈칸 절약) */}
          <div className="max-md:inline">
            {" "}주소: {biz.address || "—"}
            {/* 신고번호가 아직 없으면 "—" 대신 진행 상태를 적는다(소유자 확인:
                정부24 신고 진행 중). 번호가 env 로 들어오면 자동으로 번호 표기로
                바뀐다 — 문구가 낡은 채 남을 수 없는 구조다. */}
            {biz.mailOrderSalesNumber
              ? ` · 통신판매업 신고번호: ${biz.mailOrderSalesNumber}`
              : " · 통신판매업 신고번호: 신고 진행 중"}
            {" · 대표전화: "}
            {/* 유선번호는 토스페이먼츠 상점 심사 필수 항목이다. 번호가 있으면
                바로 걸 수 있게 tel: 로 건다 — 적어만 두면 모바일에서 쓸모가 적다. */}
            {biz.phone ? (
              <a
                href={`tel:${biz.phone.replace(/[^0-9+]/g, "")}`}
                /* [989] 문장 속 링크에는 tap-line(44px)을 쓰지 않는다 — 위아래 줄과 겹쳐
                   서로의 탭을 훔친다. 이런 자리의 기준은 WCAG 2.5.8 의 24px 이다:
                   inline-block + 세로 패딩으로 글자줄(14px)만 24px 로 키운다.
                   같은 줄에 나란히 선 링크라 좌우로는 서로를 침범하지 않는다.
                   [1253 · G3] 폰은 패딩을 0 으로 풀어 18px 이었다 — 3px 패딩 + 같은 크기 음수 마진으로 24px(줄 간격은 그대로) */
                className="inline-block py-[5px] text-text-3 underline-offset-2 hover:underline max-md:min-h-[24px] max-md:py-[3px] max-md:-my-[3px]"
              >
                {biz.phone}
              </a>
            ) : (
              "—"
            )}{" "}
            ·{" "}
            <a
              href={`mailto:${biz.supportEmail}`}
              /* [1253 · G3] 문의 링크도 위 전화 링크와 같이 — 폰 18px → 24px(줄 간격 그대로) */
              className="inline-block py-[5px] text-text-3 underline-offset-2 hover:underline max-md:min-h-[24px] max-md:py-[3px] max-md:-my-[3px]"
            >
              문의 {biz.supportEmail}
            </a>
          </div>
          {/* 예전에는 여기에 "고지 미완 — 유료 결제가 열리지 않습니다" 경고를
              빨간 글씨로 띄웠다. 주소·전화가 채워지고 신고번호만 처리 대기인
              지금은 방문자에게 불안만 주는 문구라 소유자 요청으로 내렸다.
              결제 게이트(isBusinessDisclosureComplete) 자체는 그대로다 — 화면
              문구만 내려갔지 신고번호 없이 결제가 열리지는 않는다. */}

          {/* 수익 보장 문구 영구 미기재 방침 — 전 페이지 고지(소유자 방침 2026-08-11).
              문구 단일 출처는 app/components/ComplianceNotice.tsx */}
          <div className="max-md:mt-1">{NO_PROFIT_GUARANTEE_TEXT}</div>
        </div>

        {/* 3행: 출처 + 브랜드·상호 관계.
            [950] "참고용이며 투자 판단의 책임은 이용자 본인" 문장은 바로 위
            NO_PROFIT_GUARANTEE_TEXT 에 이미 있다 — 같은 화면에서 두 번 읽히던 중복을
            지운다(홈 비판 ⑩). 대신 화면에 세 이름(내집나우·우리동네이야기·naezipnow.com)이
            나란히 노출돼 생기던 혼란을 한 줄로 푼다(투자자 ⑧, 운영 필수 20). */}
        {/* [972] 오른쪽 여백 — "맨 위로" FAB(44px, right:14px)이 뷰포트 우하단에 떠 있어
            페이지 끝에서 이 마지막 줄의 오른쪽 글자를 덮었다(소유자 캡처 하단 표시).
            FAB 는 fixed 라 스크롤로 피할 수 없으므로, 마지막 문단만 그 폭을 비워 둔다.
            md+ 는 FAB 가 본문 밖에 있어 원래 폭. */}
        {/* [1036 · 밀도] 설명 문단은 접는다(글은 그대로) — 사업자 고지·수익 보장 미기재 문구는 법·심사 요건이라 그대로 보인다 */}
        <Fineprint inline className="pe-[68px] md:pe-0" label="출처 · 운영 주체">
          실거래가는 국토교통부 공개 데이터 기준입니다. 내집나우는 {biz.legalName}(사업자)가
          운영하는 서비스 이름이고, {biz.domain} 은 현재 주소입니다.
        </Fineprint>
      </div>
    </footer>
  );
}
