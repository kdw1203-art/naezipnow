/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import Link from "@/app/components/IntentLink";
import type { listProjects } from "@/lib/redevelopment/store";
import { loadRedevelopment, logSectionFailure, withSectionBudget } from "./section-loaders";
import { PROJECT_TYPES, stageLabel } from "@/lib/redevelopment/types";
import { FooterNote } from "@/app/components/FooterNote";

/* D3 — 인근 정비사업 섹션. 단지 소재 시군구의 정비사업을 보여준다.
   예전에는 listDbProjects(시드 폴백 없음)를 써서 DB가 비어 있는 동안 항상 숨겨졌다.
   listProjects 로 교체했다. 시드 폴백은 2026-07-27 부터 표 자체가 없을 때만
   쓰이지만(조회 실패는 던진다), 그 경우에도 시드(공개자료 취합본) 기반이면
   취합 시점 캡션을 함께 표기해 사실 라벨을 유지한다. */

function typeLabel(key: string): string {
  return PROJECT_TYPES.find((t) => t.key === key)?.label ?? key;
}

type Projects = Awaited<ReturnType<typeof listProjects>>;

/* [1213 간결] 카드마다 같은 단서("위치는 대표 지번 기준 · 구역 경계 아님")가 되풀이됐고 "공표 단계 …"는 단계 배지와 같은 말이었다.
   카드에는 남은 낱말만 한 줄 · 단서는 모아서 푸터 한 줄로(글은 지우지 않는다). */
const CAVEAT_PART = /위치|구역 경계|법정동 중심|기준점/;
export function splitRedevSummary(summary: string | null | undefined): { line: string; caveats: string[] } {
  const parts = (summary ?? "").split(" · ").map((x) => x.trim()).filter(Boolean);
  const caveats = parts.filter((x) => CAVEAT_PART.test(x));
  const line = parts.filter((x) => !CAVEAT_PART.test(x) && !/^공표 단계 /.test(x)).join(" · ");
  return { line, caveats };
}

/** [1213 간결 · 36] 데이터만 — "주변" 한 칸(ComplexAround)이 학교 · 역 · 입주 예정과 함께 기다린다. 없음 · 실패는 null */
export async function loadNearbyRedevelopment(
  sigungu: string,
  /** [970 · B-02] 시/도 — 같은 이름의 구가 여러 도시에 있어 함께 넘긴다(page.tsx v.city) */
  city: string | null = "",
): Promise<{ gu: string; projects: Projects } | null> {
  const gu = sigungu.trim();
  if (!gu) return null;
  const sido = (city ?? "").trim();

  /* 곁다리 섹션이라 실패해도 단지 페이지 전체를 죽이지는 않는다. 다만 조용히
     삼키지는 않는다 — 이 섹션이 계속 안 보이는데 로그가 없으면 "그 구에 정비사업이
     없다"와 "조회가 실패했다"를 아무도 구분할 수 없다. */
  /* [968 · 1] 공유 예산 3초 — 넘기면 이번 렌더만 접는다(아래 catch) */
  const projects = await withSectionBudget(loadRedevelopment(gu, sido)).catch(
    (e: unknown) => {
      logSectionFailure(`[NearbyRedevelopment] ${gu} 정비사업(섹션을 접습니다)`, e);
      return [] as Projects;
    },
  );
  if (projects.length === 0) return null;
  return { gu, projects };
}

/** [1213 간결 · 36] "주변" 칸의 "정비사업" 판 — 제목은 칸의 칩이 말한다 */
export function NearbyRedevelopment({ gu, projects }: { gu: string; projects: Projects }) {
  // 시드 취합 시점 — 전부 같은 시점일 때만 캡션에 노출(혼합 시 개별 표기 없이 일반 문구)
  const asOfSet = new Set(projects.map((p) => p.asOf).filter(Boolean));
  const seedAsOf = asOfSet.size === 1 ? [...asOfSet][0] : null;
  const hasSeed = projects.some((p) => p.asOf != null);
  const split = new Map(projects.map((p) => [p.id, splitRedevSummary(p.summary)]));
  const caveats = [...new Set([...split.values()].flatMap((x) => x.caveats))];

  return (
    <div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {projects.map((p) => (
          <div key={p.id} className="card flex flex-col gap-1.5 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-bg chip-pad t-sub font-bold text-text-2">
                {typeLabel(p.typeKey)}
              </span>
              <span className="rounded-md bg-primary-soft chip-pad t-sub font-bold text-primary">
                {stageLabel(p.stageKey)}
              </span>
            </div>
            <div className="t-section text-ink">{p.name}</div>
            <div className="t-sub text-text-3">
              {[
                p.address,
                p.households ? `${p.households.toLocaleString("ko-KR")}세대 예정` : null,
              ]
                .filter(Boolean)
                .join(" · ") || gu}
            </div>
            {split.get(p.id)?.line ? <p className="truncate t-sub text-text-2">{split.get(p.id)?.line}</p> : null}
          </div>
        ))}
      </div>
      {caveats.length > 0 && <FooterNote label="정비사업 위치">{caveats.join(" · ")}</FooterNote>}
      {hasSeed && (
        <FooterNote label="주변 정비사업">
          {seedAsOf ? `${seedAsOf} ` : ""}공개자료(정비사업 정보몽땅·지자체 고시 등) 취합 기준 · 최신 단계와 다를 수 있음
        </FooterNote>
      )}
      <Link
        href="/redevelopment"
        className="tap-line mt-2 inline-block px-1 t-body font-bold text-primary"
      >
        정비사업 지도에서 전체 보기 →
      </Link>
    </div>
  );
}
