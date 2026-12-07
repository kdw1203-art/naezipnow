import { FooterNote } from "@/app/components/FooterNote";
import type { Metadata } from "next";
import { AdZone } from "@/app/components/ads/AdZone";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { PageShell } from "@/app/components/PageShell";
import { GUIDES, GUIDE_BY_SLUG } from "@/lib/guides/catalog";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/jsonld";
import { seoAlternates } from "@/lib/seo/alternates";
import { GuideRelatedLinks } from "../RelatedLinks";
import { ogUrl } from "@/lib/seo/page-metadata";
import { typeOgImages } from "@/lib/og/type-cards";
import { Fineprint } from "@/app/components/Fineprint";
import { FaqCompact } from "@/app/components/compact/FaqCompact";
import { KeyPoints } from "@/app/components/compact/KeyPoints";
import { KeywordChips } from "@/app/components/compact/KeywordChips";

/* [945 · 실사용50 #25] 검색 유입용 가이드 — 카탈로그(lib/guides/catalog.ts) 렌더러.
   전 편이 정적(순수 상수)이라 dynamicParams=false 로 빌드에 굳힌다.
   각 편의 도구 링크가 이 글의 존재 이유다 — 글에서 끝나면 유입이 이탈이다.
   [1015] 데스크톱은 본문 + 340px 레일(목차 · 도구 · 관련 가이드 · 광고 1). 도구·관련 가이드는 리퀴드 행 목록
   (도구 = blue · 가이드 = hanji). 폰은 한 열(목차는 본문 위), 광고는 글 끝 1.
   [1062 · 글 줄이기] 소유자 지시 "글씨가 많은 페이지를 표·요약·키워드로". 머리글 아래 글 전체 핵심(keyPoints) 요약,
   절마다 제목 + 핵심 낱말 칩(keys) 먼저, 문단은 "자세히" 접기(글은 그대로 DOM 에 — 검색·발췌 유지). FAQ 는 접힌
   FAQ(FaqCompact)로 — FAQPage JSON-LD 는 그 컴포넌트가 같은 배열에서 낸다(여기서 따로 내지 않는다 · 단일 출처).
   카탈로그에 keys 가 없는 절은 예전처럼 문단이 펼쳐진다(요약 없는 접기는 만들지 않는다). */

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = GUIDE_BY_SLUG.get(slug);
  if (!guide) return { title: "가이드 | 내집나우" };
  return {
    title: `${guide.title} | 내집나우`,
    description: guide.metaDescription,
    alternates: seoAlternates(`/guides/${guide.slug}`),
    openGraph: {
      url: ogUrl(`/guides/${guide.slug}`) /* [1250] og:url = canonical */,
      title: guide.title,
      description: guide.metaDescription,
      siteName: "내집나우",
      locale: "ko_KR",
      type: "article",
      images: typeOgImages("guide") /* [1250 · 10] 유형별 공유 그림 — 기본 카드와 구분 */,
    },
  };
}

const rowCls = "flex min-h-[44px] items-center justify-between gap-3 py-2 no-underline";

export default async function GuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = GUIDE_BY_SLUG.get(slug);
  if (!guide) notFound();

  const related = guide.related
    .map((s) => GUIDE_BY_SLUG.get(s))
    .filter((g): g is NonNullable<typeof g> => Boolean(g));

  const breadcrumb = breadcrumbJsonLd([
    { name: "홈", url: "/" },
    { name: "가이드", url: "/guides" },
    /* [952] 마지막 항목에도 URL 을 준다 — check-jsonld 가 모든 ListItem 의 item 을 요구하고,
       Google 도 마지막 항목의 item 을 권장한다(없으면 "선택 항목 누락" 경고). 945 에서
       비워 둔 이 한 줄이 CI 배포를 막고 있었다. */
    { name: guide.title, url: `/guides/${guide.slug}` },
  ]);

  const toc = guide.sections.length >= 3 && (
    <ol className="m-0 flex list-none flex-col gap-1 p-0">
      {guide.sections.map((s, i) => (
        <li key={s.heading} className="t-sub text-text-1">
          <a href={`#g-${i + 1}`} className="inline-flex min-h-[24px] items-center gap-1 text-text-1 no-underline">
            <span className="font-bold text-primary">{i + 1}.</span> {s.heading}
          </a>
        </li>
      ))}
    </ol>
  );

  const tools = (
    <nav aria-label="바로 쓰는 도구" data-tone="blue" className="lq-panel flex flex-col divide-y">
      {guide.tools.map((t) => (
        <Link key={t.href} href={t.href} className={rowCls}>
          <span className="min-w-0">
            <span className="block t-body font-bold text-ink">{t.label}</span>
            <span className="mt-0.5 block t-caption text-text-2">{t.why}</span>
          </span>
          <span aria-hidden="true" className="shrink-0 t-body font-bold text-primary">
            ›
          </span>
        </Link>
      ))}
    </nav>
  );

  const relatedRows = related.length > 0 && (
    <nav aria-label="관련 가이드" data-tone="hanji" className="lq-panel flex flex-col divide-y">
      {related.map((r) => (
        <Link key={r.slug} href={`/guides/${r.slug}`} className={rowCls}>
          <span className="min-w-0">
            <span className="block t-body font-bold text-ink">{r.title}</span>
            <span className="mt-0.5 block t-caption text-text-3">{r.description}</span>
          </span>
          <span aria-hidden="true" className="shrink-0 t-body font-bold text-text-3">
            ›
          </span>
        </Link>
      ))}
    </nav>
  );

  return (
    <PageShell breadcrumb="가이드" column={1100}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumb) }}
      />
      {/* [1082] Article — 가이드 17편에 글 스키마가 없었다(브레드크럼·FAQ 만). 날짜는 catalog updatedAt 이 있을 때만(지어내지 않는다).
          꼴은 월간 리포트의 Article 과 같다(author Organization · publisher @id). */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdScript({
            "@context": "https://schema.org",
            "@type": "Article",
            headline: guide.title,
            description: guide.metaDescription,
            inLanguage: "ko-KR",
            author: { "@type": "Organization", name: "내집나우", url: "https://naezipnow.com" },
            publisher: { "@id": "https://naezipnow.com/#organization" },
            /* [1232 · G5] image 가 없었다(운영 JSON-LD 실측: 가이드 25편 전부) — 공유 카드와 같은 기본 그림 */
            image: "https://naezipnow.com/og-image",
            ...(guide.updatedAt ? { dateModified: guide.updatedAt } : {}),
            mainEntityOfPage: `https://naezipnow.com/guides/${guide.slug}`,
          }),
        }}
      />
      {/* FAQPage JSON-LD 는 아래 FaqCompact 가 같은 guide.faq 배열에서 낸다 — 여기서 겹쳐 내지 않는다 */}

      <div className="mx-auto grid w-full max-w-[1100px] grid-cols-1 gap-4 max-md:gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
        <article className="min-w-0 lg:max-w-[720px]">
          <p className="rise-in t-caption font-bold text-primary">
            {guide.category} 가이드
            {/* [1082] 고친 날(catalog updatedAt · 사이트맵 lastmod 와 같은 값) — 있을 때만 */}
            {guide.updatedAt && <span className="font-normal text-text-3"> · 갱신 {guide.updatedAt.replace(/-/g, ".")}</span>}
          </p>
          <h1 className="rise-in mt-1 t-title leading-[1.3] text-ink">{guide.title}</h1>
          <p className="rise-in-1 mt-3 t-body leading-[1.75] text-text-2 max-md:mt-2">{guide.intro}</p>

          {/* [1062] 글 전체 핵심 — 절 제목과 같은 라벨, 한 줄씩(본문 낱말만 · 카탈로그 keyPoints) */}
          {guide.keyPoints && guide.keyPoints.length > 0 && (
            <KeyPoints className="rise-in-1 mt-3 max-md:mt-2" points={guide.keyPoints} />
          )}

          {/* 목차 — 섹션 3개 이상일 때만. 폰은 본문 위, 데스크톱은 레일 */}
          {toc && (
            <nav aria-label="목차" className="rise-in-2 mt-4 rounded-2xl border border-line bg-surface px-4 py-3 lg:hidden">
              <div className="t-caption font-bold text-text-3">목차</div>
              <div className="mt-1.5">{toc}</div>
            </nav>
          )}

          {guide.sections.map((section, i) => {
            const body = (
              <div className="mt-2.5 flex flex-col gap-3 max-md:gap-2">
                {section.body.map((p) => (
                  <p key={p.slice(0, 24)} className="m-0 t-body leading-[1.8] text-text-1">
                    {p}
                  </p>
                ))}
              </div>
            );
            return (
              <section key={section.heading} id={`g-${i + 1}`} className="mt-7 scroll-mt-24 max-md:mt-5">
                <h2 className="t-section text-ink md:text-[19px]">{section.heading}</h2>
                {/* [1062] keys 가 있으면 칩 + "자세히" 접기(문단 그대로), 없으면 예전처럼 펼친 문단 */}
                {section.keys && section.keys.length > 0 ? (
                  <>
                    <KeywordChips className="mt-2" items={section.keys} />
                    {/* [1084 · D-063] 첫 절은 펼친 채로 — 세 절이 다 접혀 가이드가 칩 몇 개뿐인 빈 화면으로 읽혔다. 라벨 "자세히" → "본문"(접힌 것이 본문이다) */}
                    <Fineprint inline className="mt-1.5" label="본문" open={i === 0}>
                      {body}
                    </Fineprint>
                  </>
                ) : (
                  body
                )}
              </section>
            );
          })}

          {/* 도구 연결 — 이 가이드의 다음 행동. 폰은 본문 끝, 데스크톱은 레일 */}
          <section className="mt-8 max-md:mt-5 lg:hidden">
            {/* [1015 · 규칙 D] "읽었다면, 바로 해보기" → 명사 제목 */}
            <h2 className="mb-2 t-section text-ink">바로 쓰는 도구</h2>
            {tools}
          </section>

          {/* [1062] 질문·답 카드가 늘 펼쳐져 있던 것 → 접힌 FAQ(질문 + 핵심 낱말 칩). JSON-LD 도 여기서(같은 배열). */}
          {guide.faq.length > 0 && (
            <FaqCompact
              className="mt-8 rounded-2xl max-md:mt-5"
              items={guide.faq.map((f) => ({ q: f.q, a: f.a, keys: f.keys }))}
            />
          )}

          {relatedRows && (
            <section className="mt-8 max-md:mt-5 lg:hidden">
              <h2 className="mb-2 t-section text-ink">관련 가이드</h2>
              {relatedRows}
            </section>
          )}

          {/* [1081 · #16] 관련 용어 · 도구 · 지역 — 글 끝에서 바로 가는 길(나가는 링크 2개 → 15개 안팎) */}
          <GuideRelatedLinks category={guide.category} />

          {/* [961] 광고 공간 — 가이드 본문 끝 */}
          <AdZone placement="article_end" seed={1} plan={null} className="mt-8 max-md:mt-5" />
          {/* [1218 · 문구] 면책 한 줄은 푸터 각주로 */}
          <FooterNote label="가이드" as="p" className="mt-6 t-caption leading-[1.7] text-text-3 max-md:mt-4">
            일반 안내 · 매물·투자 권유 아님 · 개별 사안은 전문가·기관 확인
          </FooterNote>
        </article>

        {/* [1015 · 규칙 F] 데스크톱 레일 — 목차 · 도구 · 관련 가이드 · 광고 1 */}
        <aside className="hidden flex-col gap-3 lg:sticky lg:top-[76px] lg:flex lg:self-start">
          {toc && (
            <nav aria-label="목차" className="card rounded-2xl px-4 py-3">
              <div className="t-caption font-bold text-text-3">목차</div>
              <div className="mt-1.5">{toc}</div>
            </nav>
          )}
          <section>
            <h2 className="mb-2 t-sub font-bold text-ink">바로 쓰는 도구</h2>
            {tools}
          </section>
          {relatedRows && (
            <section>
              <h2 className="mb-2 t-sub font-bold text-ink">관련 가이드</h2>
              {relatedRows}
            </section>
          )}
          <AdZone placement="sidebar" seed={2} plan={null} />
        </aside>
      </div>
    </PageShell>
  );
}
