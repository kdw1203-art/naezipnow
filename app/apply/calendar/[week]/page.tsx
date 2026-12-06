import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { notFound } from "next/navigation";
import { PageShell } from "@/app/components/PageShell";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { APPLY_TABS } from "@/app/town/hub-tabs";
import { FooterNote } from "@/app/components/FooterNote";
import { AdZone } from "@/app/components/ads/AdZone";
import { ApplyHouseName } from "@/app/apply/ApplyHouseName";
import { ErrorState, EmptyState } from "@/app/components/ui/EmptyState";
import {
  buildApplyWeek,
  parseWeekSlug,
  weekSlugFor,
} from "@/lib/applyhome/calendar";
import { seoAlternates } from "@/lib/seo/alternates";

import { pageOpenGraph } from "@/lib/seo/page-metadata";
/* [#53] 주간 청약 아카이브 — /apply/calendar/2026-w35 형태의 고정 URL.
 * "이번주 청약"(캘린더)과 달리 이 페이지는 특정 주의 일정으로 고정돼,
 * 매주 새 URL 이 쌓이는 프로그래매틱 축이 된다. 데이터 커버리지는 최신 공고
 * 400건 — 오래된 주는 공고가 그 창을 벗어나 비어 보일 수 있어, 그 사실을
 * 화면에 명기한다(없는 데이터를 있는 척하지 않는다). */

/* [1010] 크롤러 재방문(≈2.2일)보다 짧은 TTL 은 크롤 1회 = 재렌더 1회다. 이 화면을 바꾸는
   적재(SOURCE_MAP)가 이제 경로를 직접 비우므로 시간 TTL 은 안전망으로만 둔다. */
export const revalidate = 86_400;

const DOW = ["일", "월", "화", "수", "목", "금", "토"];

/* [1054] 날짜 글자를 그대로 읽는다 — 예전엔 `+09:00` Date 의 getDate()(서버 UTC)라 하루 앞으로 찍혔다 */
function dateLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}월 ${d}일 (${DOW[dow]})`;
}

/* [1054] 슬러그의 주차는 ISO 연간 주차(lib/applyhome/calendar)다 — 예전엔 달 이름과 붙여 "8월 35주차"가 됐다.
   "2026년 35주차 (8.24~8.30)" 로 적는다(제목에도 같은 글자가 들어간다). */
function weekLabel(slug: string, range: { start: string; end: string }): string {
  const weekNo = slug.split("-w")[1];
  const md = (iso: string) => {
    const [, m, d] = iso.split("-").map(Number);
    return m && d ? `${m}.${d}` : iso;
  };
  return `${range.start.slice(0, 4)}년 ${Number(weekNo)}주차 (${md(range.start)}~${md(range.end)})`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ week: string }>;
}): Promise<Metadata> {
  const { week } = await params;
  const range = parseWeekSlug(week);
  /* 메타데이터 단계에서 404 를 확정해야 상태코드가 200 으로 굳지 않는다
     (ISR 스트리밍은 본문 notFound() 시점엔 이미 헤더를 보낸 뒤다 — 로컬 실측). */
  if (!range) notFound();
  const label = weekLabel(week, range);
  return {
    title: `${label} 청약 일정 — 접수 시작·마감 | 내집나우`,
    description: `${range.start}~${range.end} 아파트 청약 접수 시작·마감 일정. 청약홈(한국부동산원) 공공데이터 기준.`,
    alternates: seoAlternates(`/apply/calendar/${week.toLowerCase()}`),
    openGraph: pageOpenGraph(`/apply/calendar/${week.toLowerCase()}`) /* [1250] 그 쪽 제목·설명 + og:url — 루트(홈) 카드를 물려받지 않게 */,
    robots: { index: true, follow: true },
  };
}

export default async function ApplyWeekPage({
  params,
}: {
  params: Promise<{ week: string }>;
}) {
  const { week } = await params;
  const slug = week.toLowerCase();
  /* 슬러그 검증은 데이터 조회 **전에** 동기로 — await 뒤의 notFound() 는 스트리밍이
     시작된 뒤라 상태코드가 200 으로 굳는 soft-404 가 된다(로컬 실측). */
  const range = parseWeekSlug(slug);
  if (range === null) notFound();
  const result = await buildApplyWeek(range);
  if (result === null) notFound();
  const label = range ? weekLabel(slug, range) : slug;
  const thisWeek = weekSlugFor(0);

  return (
    <PageShell breadcrumb="동네이야기 › 청약 센터 › 청약 캘린더" title={`${label} 청약 일정`}>
      {/* [1215 · 25] 청약 묶음 탭(목록 | 캘린더) — 캘린더 화면과 같은 줄 */}
      <SectionTabs tabs={APPLY_TABS} current="/apply/calendar" label="청약" className="mb-3" />
      {/* [1015] 데스크톱 2단(이번 주 캘린더와 같은 레일 — 관련 링크 · 출처 · 광고 1, 브리프 규칙 F·G) */}
      {/* [1084 · D-053] 가운데 정렬(mx-auto) → 왼쪽 정렬 — 크럼·제목(PageShell 왼쪽)과 본문의 왼쪽 선을 맞춘다 */}
      <div className="grid w-full max-w-[1080px] grid-cols-1 gap-4 max-md:gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <div className="rise-in mb-4 flex flex-wrap items-center gap-2 max-md:mb-3">
          <p className="min-w-0 flex-1 t-body text-text-2">
            {range ? (
              <>
                <b className="text-ink">{range.start} ~ {range.end}</b> 접수 시작·마감
              </>
            ) : (
              "주간 청약 일정"
            )}
          </p>
          <Link
            href="/apply/calendar"
            className="chip press shrink-0 border border-line bg-surface px-3.5 py-2 t-sub font-bold text-primary no-underline"
          >
            이번 주 캘린더 ›
          </Link>
        </div>

        {result.state === "unconfigured" ? (
          /* [1011] "공공데이터 연동이 설정되지 않았어요 / 연동이 켜지면 … 자동으로 채워집니다" 를
             걷었다(소유자 지시) — 연동 상태는 운영 쪽 말이다. 아직 못 보여 준다는 사실과 지금 어디서
             보면 되는지(아래 청약홈 링크)만 남긴다. */
          <EmptyState
            icon="lock"
            title="접수 일정 아직 없음"
            desc="준비되면 이 자리에 접수 일정 표시"
            action={{ href: "https://www.applyhome.co.kr", label: "청약홈에서 직접 보기 ↗" }}
          />
        ) : result.state === "error" ? (
          <ErrorState
            title="청약 일정 불러오기 실패"
            desc="잠시 후 다시 시도해 주세요."
            cause={result.cause}
            action={{ label: "청약 센터로 이동", href: "/apply" }}
          />
        ) : result.days.length === 0 ? (
          <EmptyState
            icon="calendar"
            title={`${label}에 잡힌 접수 일정이 확인되지 않아요`}
            desc="접수 없음 또는 최근 공고 400건 밖 · 과거 일정은 청약홈"
            action={{ href: "/apply/calendar", label: "이번 주 일정 보기" }}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {result.days.map((day, di) => (
              <section
                key={day.date}
                className={`rise-in-${Math.min(di + 1, 6)} card p-[18px]`}
              >
                <h2 className="mb-2 t-section text-ink">{dateLabel(day.date)}</h2>
                <div className="flex flex-col gap-1.5">
                  {day.starts.map((it, i) => (
                    <WeekRow key={`s${i}`} kind="start" it={it} />
                  ))}
                  {day.ends.map((it, i) => (
                    <WeekRow key={`e${i}`} kind="end" it={it} />
                  ))}
                </div>
              </section>
            ))}
            {/* [1213 간결] 기준 줄은 푸터로 · "확인하세요" 권유문 → 명사 */}
            <FooterNote label="청약 일정" as="p" className="text-center t-sub text-text-3">
              최근 공고 400건 기준 · 정확한 일정·자격 = 청약홈 공고 원문
            </FooterNote>
          </div>
        )}

        {/* 주간 네비 — 지난주·이번주만 (미래 주는 캘린더가 담당) */}
        <div className="mt-5 flex flex-wrap justify-center gap-2 max-md:mt-3">
          {[weekSlugFor(-2), weekSlugFor(-1), thisWeek].map((s) =>
            s === slug ? null : (
              <Link
                key={s}
                href={`/apply/calendar/${s}`}
                className="chip border border-line bg-surface px-3 py-1.5 t-sub font-bold text-text-2 no-underline"
              >
                {s === thisWeek ? "이번 주" : s}
              </Link>
            ),
          )}
        </div>
      </div>

      <aside className="flex min-w-0 flex-col gap-3">
        <div className="card flex flex-col gap-1.5 p-[18px] max-md:p-3.5">
          <div className="t-body font-bold text-ink">관련 데이터</div>
          {[
            { href: "/apply", label: "청약 경쟁률 · 특별공급" },
            { href: "/supply", label: "입주 물량" },
            { href: "/auctions", label: "공매 물건" },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="inline-flex min-h-[24px] items-center t-sub font-bold text-primary no-underline">
              {l.label} ›
            </Link>
          ))}
          <a
            href="https://www.applyhome.co.kr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[24px] items-center t-sub font-bold text-primary no-underline"
          >
            청약홈 공고 원문 ↗
          </a>
        </div>
        <FooterNote label="출처" as="p" className="px-1 t-caption text-text-3">
          청약홈(한국부동산원) 공공데이터 ·{" "}
          <Link href="/data-sources" className="tap-line font-bold text-primary no-underline">
            데이터 출처와 한계
          </Link>
        </FooterNote>
      </aside>
      </div>
      {/* [1015] 광고 — 페이지 끝 1곳(브리프 규칙 G: 첫 화면 밖) */}
      <AdZone placement="page_bottom" seed={1} plan={null} className="mt-6 w-full max-w-[1080px] max-md:mt-4" />
    </PageShell>
  );
}

function WeekRow({
  kind,
  it,
}: {
  kind: "start" | "end";
  it: {
    houseName: string;
    region: string;
    houseKind: string | null;
    portalUrl: string | null;
    /** [#109] 당첨자 발표일 — 지난 주에는 "결과 발표됨/발표 예정"으로 표기 */
    winnerDate?: string | null;
  };
}) {
  /* [1054] 한국 날짜 — UTC 로 자르면 00~09시(KST)에 어제가 "오늘"이 된다 */
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  const winner = it.winnerDate ?? null;
  const winnerLabel =
    winner === null
      ? null
      : winner <= today
        ? `결과 발표됨 (${winner.slice(5).replace("-", ".")})`
        : `발표 ${winner.slice(5).replace("-", ".")}`;
  const body = (
    <>
      <span
        className={`shrink-0 rounded-md px-1.5 py-0.5 t-caption font-bold ${
          kind === "start" ? "bg-success-soft text-success" : "bg-warning-soft text-warning"
        }`}
      >
        {/* [1252 · 3] 폰은 "시작 · 마감"만 — 캘린더(/apply/calendar)와 같은 꼴 */}
        <span className="max-md:sr-only">접수 </span>
        {kind === "start" ? "시작" : "마감"}
      </span>
      <ApplyHouseName name={it.houseName} meta={[it.region, it.houseKind].filter(Boolean).join(" · ")} className="flex-1 t-body" />
      {winnerLabel && (
        <span
          className={`shrink-0 rounded-md px-1.5 py-0.5 t-caption font-bold ${
            winner && winner <= today ? "bg-primary-soft text-primary" : "bg-bg text-text-3"
          }`}
        >
          {winnerLabel}
        </span>
      )}
      {it.portalUrl && <span className="shrink-0 t-sub font-bold text-primary">공고 ↗</span>}
    </>
  );
  return it.portalUrl ? (
    <a
      href={it.portalUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-10 items-center gap-2 rounded-xl bg-bg px-3 py-2 no-underline"
    >
      {body}
    </a>
  ) : (
    <div className="flex min-h-10 items-center gap-2 rounded-xl bg-bg px-3 py-2">{body}</div>
  );
}
