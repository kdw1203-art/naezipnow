import type { Metadata } from "next";
import { seoAlternates } from "@/lib/seo/alternates";

/**
 * 검색·SNS 에 노출되는 **브랜드명**. 법인/서비스 등록명과 다르다.
 *
 * 원래 여기가 "우리동네이야기" 였는데, 같은 사이트의 og:siteName 이 두 값으로
 * 갈려 있었다 — app/layout.tsx 는 "내집나우", 이 헬퍼를 쓰는 페이지는
 * "우리동네이야기". 같은 속성에 두 값이 나가면 검색엔진 입장에서 브랜드 신호가
 * 쪼개진다. 도메인(naezipnow.com) · manifest(short_name "내집나우") ·
 * apple-mobile-web-app-title · 루트 레이아웃이 모두 "내집나우" 이므로 이쪽으로 맞췄다.
 *
 * 약관·개인정보처리방침 본문과 결제 항목명에 쓰이는 **등록 서비스명**은 그대로
 * "우리동네이야기" 이고, 그 값의 단일 출처는 lib/brand/business-info.ts 의
 * getBusinessInfo().serviceName 이다. 여기에 상수로 한 벌 더 두지 않는다 —
 * 애초에 이 버그가 같은 문자열을 두 곳에 적어서 난 것이라, 법적 표기까지
 * 두 벌로 만들면 같은 실수를 반복하게 된다.
 */
export const SITE_NAME = "내집나우";

export const SITE_DEFAULT = {
  /* 브랜드 포지션(전략 정본 §6) — 루트 레이아웃 타이틀과 **같은 문장**을 쓴다(app/layout.tsx).
     [1066 · 검색어] 검색되는 말을 앞에, 브랜드 문장을 뒤에. */
  title: "아파트 실거래가 조회·임장노트 — 내집나우 | 시세는 누구나 봅니다, 현장은 가 본 사람만 압니다",
  description:
    "지도·시세·임장노트·동네 커뮤니티를 한 곳에서. 살고 싶은 곳을 기록하고 비교하세요.",
} as const;

/**
 * [1027] 기본 공유 카드(/og-image · 1200×630). 페이지가 `openGraph` 를 직접 적으면 Next 는 루트 레이아웃의
 * openGraph 를 **통째로** 바꾼다 — images 를 빠뜨리면 기본 카드까지 사라져 og:image 가 없는 쪽이 된다
 * (운영 2026-10-01: 실거래 구간·단지 비교·임장 가이드·시장 온도·월간 리포트 등 사이트맵 3,300여 쪽).
 * 그런 페이지는 이 상수를 `images` 에 넣는다. 제목이 박힌 카드(/api/og)는 주소마다 그림을 새로 만들어
 * 함수 호출이 쪽 수만큼 늘기 때문에(lib/og/cache.ts 실측) 쪽 수가 많은 표면에는 쓰지 않는다.
 */
export const DEFAULT_OG_IMAGES = [{ url: "/og-image", width: 1200, height: 630, alt: SITE_NAME }];

/**
 * [1250] 공유 카드의 사이트 이름·언어 — openGraph 를 직접 적는 쪽이 같이 펼친다.
 * 페이지가 openGraph 를 적으면 루트 값이 통째로 바뀌어 og:site_name·og:locale 이 빠졌다.
 */
export const OG_SITE = { siteName: SITE_NAME, locale: "ko_KR" } as const;

/**
 * [1250] 루트 레이아웃의 공유 카드 기본값 — **제목·설명은 일부러 넣지 않는다.**
 * Next 15 는 openGraph 에 제목·설명이 없으면 그 쪽의 title·description 으로 채운다
 * (next/dist/lib/metadata/resolve-metadata.js 의 inheritFromMetadata). 예전엔 여기에 홈 문장을 박아 두어
 * openGraph 를 따로 적지 않은 20여 쪽(가이드·공매·입주 물량·청약·지도·재개발 등)이 전부 **홈 제목**으로
 * 카톡 공유·네이버 수집됐다(운영 2026-12-06 실측). 홈의 브랜드 문장은 app/page.tsx 가 따로 적는다.
 */
export const BASE_OPEN_GRAPH = {
  ...OG_SITE,
  type: "website",
  images: DEFAULT_OG_IMAGES,
} as const;

/** [1250] og:url — canonical(seoAlternates)과 **같은 값**. 주소 만드는 규칙을 두 벌 두지 않는다 */
export function ogUrl(path: string): string {
  return seoAlternates(path).canonical as string;
}

/**
 * [1250] 공유 카드 + 그 쪽 주소(og:url). 제목·설명은 비워 두면 그 쪽의 title·description 이 들어간다
 * (위 BASE_OPEN_GRAPH 설명). 다른 문장을 쓰고 싶은 쪽(홈)만 extra 로 넘긴다.
 */
export function pageOpenGraph(
  path: string,
  extra?: { title?: string; description?: string },
): NonNullable<Metadata["openGraph"]> {
  return { ...BASE_OPEN_GRAPH, images: [...DEFAULT_OG_IMAGES], url: ogUrl(path), ...extra };
}

type PageMetaInput = {
  /** 페이지 고유 제목. `| 내집나우`(SITE_NAME)은 자동 부착 — 이미 포함 시 생략. */
  title: string;
  description: string;
  path?: string;
  noIndex?: boolean;
  /** [1040] 보관 화면(lib/seo/archived-routes) — noindex, follow. 미들웨어의 X-Robots-Tag 와 같은 신호를 메타에도 낸다 */
  archived?: boolean;
  /** [개선 #4] 동적 공유 카드(/api/og) — 지정하면 기본 정적 카드 대신 제목이
      박힌 카드를 만든다. badge 는 카드 우상단 칩(예: "계산기"). */
  og?: { badge?: string; sub?: string };
};

/** 공개 페이지 title/description/OG/Twitter 일관 생성 */
export function buildPageMetadata(input: PageMetaInput): Metadata {
  const title = input.title.includes(SITE_NAME)
    ? input.title
    : `${input.title} | ${SITE_NAME}`;

  // G6: canonical 뿐 아니라 hreflang(ko-KR·x-default)까지 한 곳에서 만든다.
  const alternates = input.path ? seoAlternates(input.path) : undefined;
  const canonical = alternates?.canonical as string | undefined;

  /* [개선 #4] og 옵션이 있으면 제목이 박힌 동적 카드(/api/og), 없으면 기본 정적 카드 */
  const ogImage = input.og
    ? `/api/og?${new URLSearchParams({
        title: input.title,
        ...(input.og.sub ? { sub: input.og.sub } : {}),
        ...(input.og.badge ? { badge: input.og.badge } : {}),
      }).toString()}`
    : "/og-image";

  return {
    title,
    description: input.description,
    ...(alternates ? { alternates } : {}),
    openGraph: {
      siteName: SITE_NAME,
      title,
      description: input.description,
      type: "website",
      locale: "ko_KR",
      ...(canonical ? { url: canonical } : {}),
      // S4 — 기본 공유 카드. 단지·노트 등 전용 카드가 있는 페이지는 개별 metadata 로 덮어쓴다.
      images: [{ url: ogImage, width: 1200, height: 630, alt: SITE_NAME }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: input.description,
      images: [ogImage],
    },
    ...(input.noIndex
      ? { robots: { index: false, follow: false } }
      : input.archived
        ? { robots: { index: false, follow: true } }
        : {}),
  };
}
