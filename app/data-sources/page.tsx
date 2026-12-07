import type { Metadata } from "next";
import Link from "@/app/components/IntentLink";
import { PageShell } from "@/app/components/PageShell";
import { seoAlternates } from "@/lib/seo/alternates";
import { pageOpenGraph } from "@/lib/seo/page-metadata";
import { formatCount, loadHomeCoverage } from "@/lib/newui/home-coverage";
import {
  freshnessLabel,
  isStale,
  loadDataFreshness,
} from "@/lib/newui/data-freshness";
import { FactTable } from "@/app/components/compact/FactTable";
import { FaqCompact } from "@/app/components/compact/FaqCompact";
import { Fineprint } from "@/app/components/Fineprint";
import { getPublicRecordDatasetStatsResult } from "@/lib/market/public-records";
import { CODEF_PRODUCTS } from "@/lib/codef/endpoints";
import { RecordsSearchClient } from "./RecordsSearchClient";
import { FreshnessAge } from "./FreshnessAge";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { GUIDE_TABS } from "@/lib/nav/section-tabs";

/* [945 · 실사용50 #33] 데이터 출처·갱신 주기·한계 — 한 장짜리 신뢰 문서.
   화면 곳곳의 각주("국토부 신고 기준" 등)를 한 페이지로 모은다.
   갱신 주기는 실제 파이프라인(etl.yml·크론) 기준으로 적는다 — 여기 적힌
   주기와 코드가 어긋나면 코드가 아니라 이 페이지를 고칠 일이 먼저인지 본다.
   계산 공식은 /methodology 가 원천이다(중복 서술 금지 — 링크로 넘긴다). */

/* [1062 · 글 줄이기] 소유자 지시 "글씨가 많이 나온 페이지들을 표·요약·키워드 형식으로 심플하게"(10-12).
   출처 11장이 각각 테두리 카드 + 네 문단(원천·주기·쓰이는 곳·한계)이었다 — 한 화면이 글로 덮였다.
   이제 한 판 안 행 11줄(이름 왼쪽 · 갱신 주기 오른쪽)이고, 원천·쓰이는 곳·한계는 접기 뒤 "항목 | 사실" 표다.
   AI 라벨 정책 5장도 접힌 행 + 낱말 칩. 문장은 한 줄도 지우지 않았다 — 접혀만 있다. */

/* [987 · 신뢰 근거] force-static → 실수치를 읽어야 해서 서버 렌더로 바꾼다.
   숫자 자체는 6시간 캐시(loadHomeCoverage·loadDataFreshness)라 매 요청마다
   DB 를 두드리지 않는다.
   [1253 · 20] force-dynamic → ISR 6시간. 위 두 캐시는 이미 6시간·적재 태그("market")로 돌고 있었는데, 화면이 매 요청 렌더라
   방문마다 오리진 함수 + 공공 자료 현황(public_property_records 최대 2만 행 · 캐시 없음)을 다시 읽고 no-store 로 나갔다
   (점검 첫 응답 1.6초). 이제 6시간에 한 번 그린다(실거래 적재가 "market" 태그로 비우면 그때도). 사람마다 다른 것은 없다 —
   단지 자료 조회(RecordsSearchClient)는 원래 클라이언트, "N시간 전"은 FreshnessAge 가 붙은 뒤 지금 시계로 다시 센다. */
export const revalidate = 21_600;

export const metadata: Metadata = {
  title: "데이터 출처와 한계 | 내집나우",
  description:
    "내집나우가 사용하는 데이터의 원천(국토교통부·한국부동산원·온비드·청약홈 등), 갱신 주기, 알려진 한계, AI 생성·추정 콘텐츠 라벨 정책을 공개합니다.",
  alternates: seoAlternates("/data-sources"),
  openGraph: pageOpenGraph("/data-sources") /* [1250] 그 쪽 제목·설명 + og:url — 루트(홈) 카드를 물려받지 않게 */,
};

type SourceRow = {
  name: string;
  origin: string;
  cadence: string;
  used: string;
  limits: string;
};

const SOURCES: SourceRow[] = [
  {
    name: "아파트 실거래 (매매·전월세)",
    origin: "국토교통부 실거래가 공개시스템 (공공데이터포털)",
    cadence: "매일 수집",
    used: "지도 실거래가, 단지 실거래 추이, 신고가 소식, 관심단지 알림", // [1028] "지도 시세" → 실거래 신고 자료라 "실거래가"
    limits:
      "신고는 계약 후 30일 이내라 최신 계약이 늦게 보일 수 있음. 해제(취소) 신고분은 집계에서 제외. 호가가 아니라 신고가만 실음.",
  },
  {
    name: "시세 지수",
    /* [1028 · 제안 11] "KB"를 뺐다 — 지역 통계는 전부 한국부동산원 자료다(2026-10-03 운영: market_region_price 109개 지역 source=reb, market_price_indices REB·BOK, KB 수집 기록 0건). KB 자료가 실제로 들어오면 되살린다. */
    origin: "한국부동산원 주간·월간 지수",
    cadence: "매일 확인 (발표는 기관 일정, 주간·월간)",
    used: "지역 페이지 지수 추이, 홈 시장 브리핑, 주간 시황 글",
    limits: "표본 기반 상대지수. 개별 단지 가격이 아님.",
  },
  {
    name: "공매 물건",
    origin: "온비드 (한국자산관리공사)",
    cadence: "매일 동기화 (수도권·5대 광역시)",
    used: "지도 공매 레이어, 공매 목록",
    limits: "진행 상태·최저가는 회차에 따라 변동. 입찰 전 온비드 원문 확인 필수. 권리분석은 제공하지 않음.",
  },
  {
    name: "분양·입주 예정",
    origin: "청약홈 분양공고",
    cadence: "매일 수집",
    used: "청약 캘린더, 지역 입주 예정 물량, 동네 브리핑",
    limits: "입주 시기는 공고 기준 예정. 실제 입주는 지연될 수 있음.",
  },
  {
    name: "정비사업 구역 (재개발·재건축)",
    origin: "공개 자료 정리본 (정비사업 정보몽땅·지자체 고시·언론 공개정보)",
    cadence: "수시 확인",
    used: "정비사업 지도·구역 상세·지역 화면의 구역 표시",
    limits: "서울 40곳. 좌표는 구역 대표점 근사값. 단계 표기는 고시 반영 시차가 있음.",
  },
  {
    name: "서울시 도시계획 결정 조서",
    origin: "서울 열린데이터광장 (도시계획정보체계 UPIS: 정비사업·도시개발사업·지구단위계획·결정고시)",
    cadence: "매일 수집",
    used: "정비사업 지도의 결정 조서 표, 구역 상세의 결정 이력, 서울 자치구 화면의 건수",
    limits: "서울만. 조서 원문 그대로(저작자표시·비영리·변경금지). 좌표·세대수·진행단계 없음. 법적 효력 없음.",
  },
  {
    name: "부동산 뉴스",
    origin: "언론사 공개 기사 (출처·원문 링크 명기)",
    cadence: "매일 08:00 수집",
    used: "동네 뉴스, 뉴스 요약(AI), 주간 다이제스트",
    limits: "요약은 AI 생성물. 원문이 항상 우선. 전문은 싣지 않고 링크로 안내.",
  },
  {
    name: "학교·지하철 위치",
    origin: "공공데이터포털 (활용신청 승인 대기 중)",
    cadence: "승인 후 주기 동기화 예정",
    used: "지도 학교·지하철 레이어",
    limits: "승인 전에는 레이어가 '준비 중'으로 표시됨. 없는 데이터를 그리지 않음.",
  },
  {
    name: "거시 지표 (금리 등)",
    origin: "한국은행 ECOS, KOSIS",
    cadence: "매일 확인 (발표는 기관 일정)",
    used: "AI 분석, 경제지표 알림",
    limits: "발표 지연·개정치 반영 시차 존재.",
  },
  {
    name: "시장 온도",
    origin: "내집나우 자체 산출 (실거래·지수·거래량 합성)",
    cadence: "주 1회 스냅샷",
    used: "지도 온도 레이어, 지역 카드",
    limits: "자체 지표. 공식 통계가 아니며 산출식은 방법론 페이지에 공개.",
  },
  {
    name: "임장노트·동네 글",
    origin: "사용자 작성 (사람)",
    cadence: "실시간",
    used: "임장노트, 동네이야기, 단지 Q&A",
    limits: "개인 경험·의견. 사실 검증 대상이 아님. 자동 발행 글은 아래 라벨 정책대로 구분 표시.",
  },
];

/* [1062] keys = 규칙 문장(rule)에 있는 사실 낱말만 — 접힌 상태에서 문장을 대신 보여 준다. 문장은 그대로 둔다. */
const AI_POLICY: Array<{ label: string; rule: string; keys: string[] }> = [
  {
    label: "“AI 생성” 배지",
    rule: "노트 요약·뉴스 요약 등 AI 모델이 만든 문장에는 AI 생성 표시를 붙입니다. 규칙 기반 요약은 별도로 구분합니다.",
    keys: ["AI 생성 표시", "규칙 기반 요약은 별도로 구분"],
  },
  {
    label: "“AI 추정 (현장 확인 전)” 라벨",
    rule: "AI가 제안한 체크 점수·만족도에는 추정 라벨과 산출 근거 한 줄이 반드시 함께 보입니다. 근거를 서술하지 못한 점수는 서버가 버립니다.",
    keys: ["추정 라벨", "산출 근거 한 줄", "서버가 버립니다"],
  },
  {
    label: "봇 명의 자동 글",
    rule: "주간 시황·동네 데이터 브리핑 등 자동 발행 글은 자동 집계 계정 명의로만 올라가며(is_automated), 사람 글로 위장하지 않습니다. 가짜 이웃 글·가짜 후기는 만들지 않습니다.",
    keys: ["자동 집계 계정 명의", "is_automated", "가짜 후기는 만들지 않습니다"],
  },
  {
    label: "숫자에는 출처·시점",
    rule: "AI가 언급하는 수치는 수집한 자료 안의 값만 허용하고, 출처와 기준 시점을 함께 표기합니다. 자료에 없는 수치를 지어내는 것은 차단 대상 결함으로 다룹니다.",
    keys: ["수집한 자료 안의 값만", "출처와 기준 시점", "차단 대상 결함"],
  },
  {
    label: "투자 권유 금지",
    rule: "모든 AI 출력에는 참고용 고지가 붙고, 매수·매도 권유 문장은 생성 단계에서 금지됩니다. 투자 판단의 책임은 이용자 본인에게 있습니다.",
    keys: ["참고용 고지", "매수·매도 권유 금지", "책임은 이용자 본인"],
  },
];

export default async function DataSourcesPage() {
  /* 실패하면 null 이고, 아래에서 그 줄을 통째로 뺀다 — 추정치로 채우지 않는다 */
  const [coverage, freshness, records] = await Promise.all([
    loadHomeCoverage(),
    loadDataFreshness(),
    /* [1097 · 통폐합] 옛 /data/records(공공 자료 현황)의 자료별 상태 — 못 읽으면 절을 뺀다(0건으로 치지 않는다) */
    getPublicRecordDatasetStatsResult().catch(() => ({ ok: false as const, stats: [] })),
  ]);
  const now = Date.now();
  const recordRows = records.ok ? records.stats.reduce((sum, d) => sum + d.rows, 0) : 0;

  return (
    <PageShell breadcrumb="데이터 출처" column={760}>
      <div className="mx-auto w-full max-w-[760px]">
        {/* [1015] 물음형 제목("이 숫자, 어디서 왔나요") → 명사, 머리말은 사실 한 줄(브리프 규칙 D) */}
        <h1 className="rise-in t-title text-ink">
          데이터 출처와 한계
        </h1>
        {/* [1121 · 기능 통폐합] 가이드 묶음 탭(전체 · 임장 · 계약 · 규제 · 데이터) */}
        <SectionTabs tabs={GUIDE_TABS} current="/methodology" label="가이드" className="mt-2" />
        <p className="rise-in-1 measure mt-2 t-body leading-[1.75] text-text-2">
          원천 · 갱신 주기 · 알려진 한계. 계산 공식은{" "}
          <Link href="/methodology" className="tap-line font-bold text-primary">
            데이터 방법론
          </Link>
          에 있습니다. 집계값을 직접 받아 쓰려면{" "}
          {/* [1202] 푸터에서 공개 API 를 뺀 뒤의 내부 링크 자리 */}
          <Link href="/developers" className="tap-line font-bold text-primary">
            공개 API
          </Link>
          .
        </p>

        {/* ── [987 · 신뢰 근거] 지금 실제로 가진 것 ──────────────────────────
            이 페이지는 출처와 주기를 **글로** 적어 두었지만, 실제로 얼마나 있고
            마지막에 언제 들어왔는지는 어디에도 없었다. 주기를 적어 두면 사람은
            그 주기가 지켜지고 있다고 읽는다 — 982에서 단지 대장 적재가 13일간
            실패하는 동안 화면에는 아무 표시도 없었다.

            후기가 아직 한 건도 없는 서비스가 "왜 믿어야 하나"에 답하는 방법은
            지어낸 추천사가 아니라 **가진 것을 그대로 보여 주는 것**이다.
            전부 실카운트이고, 못 읽은 줄은 뺀다. 밀린 것은 밀렸다고 적는다.

            [1062] 숫자 셋을 감싸던 색면 상자를 걷고 머리카락 선으로만 나눈다 — 숫자가 내용이고
            상자는 내용이 아니다. 설명 문장("직접 센 값" · "성공한 갱신만 셉니다")은 접기 뒤로. */}
        <div className="rise-in-1 card mt-5 flex flex-col gap-4 p-5">
          <div>
            <h2 className="t-section font-bold text-ink">보유 데이터</h2>
            {/* [1253 · G5] "이 페이지를 열 때 센 값"이 틀린 말이 됐다 — 화면이 ISR 6시간([1253 · 20] revalidate 21_600)이라
                여는 순간 세지 않는다. 다시 세는 주기를 그대로 적는다 */}
            <Fineprint inline className="mt-1" label="세는 방법">
              아래 수치는 데이터베이스에서 직접 센 값이며, 6시간마다 다시 셉니다.
              소개용으로 적어 둔 숫자가 아닙니다.
            </Fineprint>
          </div>

          {(coverage.txCount !== null ||
            coverage.complexCount !== null ||
            coverage.regionCount !== null) && (
            <div className="grid grid-cols-3 divide-x divide-line">
              {coverage.txCount !== null && (
                <div className="flex flex-col gap-0.5 px-3 first:pl-0 last:pr-0">
                  <span className="t-num t-section text-ink">
                    {formatCount(coverage.txCount)}
                  </span>
                  <span className="t-caption text-text-3">실거래 신고분(취소 제외)</span>
                </div>
              )}
              {coverage.complexCount !== null && (
                <div className="flex flex-col gap-0.5 px-3 first:pl-0 last:pr-0">
                  <span className="t-num t-section text-ink">
                    {formatCount(coverage.complexCount)}
                  </span>
                  <span className="t-caption text-text-3">실거래 있는 단지</span>
                </div>
              )}
              {coverage.regionCount !== null && (
                <div className="flex flex-col gap-0.5 px-3 first:pl-0 last:pr-0">
                  <span className="t-num t-section text-ink">
                    {formatCount(coverage.regionCount)}
                  </span>
                  <span className="t-caption text-text-3">실거래 있는 시군구</span>
                </div>
              )}
            </div>
          )}

          {freshness && freshness.some((f) => f.lastOkAt) && (
            <div className="flex flex-col gap-1.5">
              <span className="t-sub font-bold text-text-3">마지막으로 들어온 때</span>
              <ul data-tone="plain" className="m-0 flex list-none flex-col divide-y divide-line p-0">
                {freshness.map((f) => {
                  if (!f.lastOkAt) return null;
                  const label = freshnessLabel(f.lastOkAt, now);
                  if (!label) return null;
                  const stale = isStale(f.lastOkAt, now);
                  return (
                    <li key={f.source} className="flex items-baseline justify-between gap-3 py-1.5 t-sub">
                      <span className="min-w-0 text-text-2">{f.label}</span>
                      <span
                        className={`shrink-0 tabular-nums ${
                          stale ? "font-bold text-warning" : "text-text-3"
                        }`}
                      >
                        {/* [1253 · 20] 캐시된 화면이라 상대 시각은 붙은 뒤 다시 센다 */}
                        <FreshnessAge iso={f.lastOkAt} builtAt={now} />
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Fineprint inline label="세는 방법 · 밀림 기준">
                성공한 갱신만 셉니다. 실패한 시도를 &ldquo;갱신됨&rdquo;으로 적지 않습니다.
                48시간이 넘으면 밀렸다고 표시합니다.
              </Fineprint>
            </div>
          )}

          {/* 못 읽었을 때 — 조용히 비우지 않는다. 숫자가 없는 것과 못 읽은 것은 다르다 */}
          {coverage.txCount === null && !freshness && (
            <p className="t-sub text-text-3">
지금은 수치 불러오기 실패 · 아래 원천·한계 설명은 그대로 유효합니다.
            </p>
          )}
        </div>

        {/* [1062] 테두리 카드 11장(각 네 문단) → 한 판 안 행 11줄. 이름 왼쪽 · 갱신 주기 오른쪽,
            원천·쓰이는 곳·한계는 접기 뒤 "항목 | 사실" 표(문장 그대로). */}
        <section className="rise-in-2 card mt-6 p-5">
          <h2 className="t-section font-bold text-ink">원천 · 갱신 주기 · 한계</h2>
          {/* li 가 아니라 div 행 — 폰 배율의 한 줄 규칙(html[data-mscale] li p·div.t-sub/.t-caption)이
              접기 안의 "항목 | 사실" 표를 한 줄로 잘라 버린다(globals.css). */}
          <div data-tone="plain" className="mt-2 flex flex-col divide-y divide-line">
            {SOURCES.map((s) => (
              <div key={s.name} className="py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <h3 className="m-0 t-body font-bold text-ink">{s.name}</h3>
                  <span className="t-caption font-bold text-primary">{s.cadence}</span>
                </div>
                <Fineprint inline label="원천 · 쓰이는 곳 · 한계">
                  <FactTable
                    dense
                    rows={[
                      { label: "원천", value: s.origin },
                      { label: "쓰이는 곳", value: s.used },
                      { label: "한계", value: s.limits },
                    ]}
                  />
                </Fineprint>
              </div>
            ))}
          </div>
        </section>

        {/* [1097 · 통폐합] 옛 /data/records(공공 부동산 자료 현황 · 11개 자료 전부 "준비 중" 0행 · 내부 링크 0 · 사이트맵 밖)를
            이 화면의 한 절로 — 자료별 상태 + 단지 자료 조회(/api/public-records). /data/records 는 여기로 리다이렉트(lib/seo/redirect-map). */}
        {records.ok && (
          <section className="rise-in-3 card mt-6 p-5" aria-label="준비 중인 공공 자료">
            <h2 className="t-section font-bold text-ink">
              준비 중인 공공 자료
              {recordRows > 0 && <span className="t-sub font-medium text-text-3"> 총 {recordRows.toLocaleString("ko-KR")}건</span>}
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
              {CODEF_PRODUCTS.map((p) => {
                const rows = records.stats.find((x) => x.dataset === p.dataset)?.rows ?? 0;
                return (
                  <div key={p.key} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="t-body font-bold text-ink">{p.label}</div>
                      {/* [1253 · 36] 자료 설명 한 줄 말줄임 → 줄바꿈(무엇이 담긴 자료인지가 잘렸다) */}
                      <div className="mt-0.5 t-sub text-text-3">{p.description}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      {rows > 0 ? (
                        <span className="t-sub font-bold text-primary">{rows.toLocaleString("ko-KR")}건</span>
                      ) : (
                        <span className="rounded-full bg-bg chip-pad t-caption font-semibold text-text-3">준비 중</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <h3 className="mt-4 t-body font-bold text-ink">단지 자료 조회</h3>
            <RecordsSearchClient />
          </section>
        )}

        {/* [1062] 정책 카드 5장(제목+문단) → 접힌 행 + 낱말 칩. 질문·답이 아니므로 FAQPage JSON-LD 는 내지 않는다 */}
        <p className="mt-8 measure t-body leading-[1.7] text-text-2">
          내집나우는 AI가 만든 것과 사람이 쓴 것, 실측과 추정을 화면에서 구분합니다.
        </p>
        <Fineprint inline className="mt-1" label="강제 방법">
          이 정책은 코드 게이트로 강제됩니다. 라벨 없는 AI 수치는 배포 단계에서 막힙니다.
        </Fineprint>
        <FaqCompact
          className="mt-3"
          title="AI 콘텐츠 라벨 정책"
          jsonLd={false}
          items={AI_POLICY.map((p) => ({ q: p.label, a: p.rule, keys: p.keys }))}
        />

        <div className="mt-8">
          <Fineprint inline label="갱신 주기 기준">
            갱신 주기는 수집 파이프라인 기준이며, 원천 기관의 발표 일정에 따라 실제 최신
            시점은 다를 수 있습니다. 파이프라인이 멈추면 내부 신선도 감시가 경보를
            울리고, 각 화면은 마지막 갱신 시점을 함께 표기합니다.
          </Fineprint>
          <p className="mt-1.5 t-caption leading-[1.7] text-text-3">
            문의:{" "}
            <Link href="/support" className="tap-line font-bold text-primary">
              고객센터
            </Link>
          </p>
        </div>
      </div>
    </PageShell>
  );
}
