import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { authorizeCron } from "@/lib/cron/authorize";
import { locateSeoulZones } from "@/lib/redevelopment/zone-locate-run";
import { ingestErrorMessage, logIngest } from "@/lib/market/store";
import { logger } from "@/lib/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DATASET = "정비구역 지도 위치(대표 지번 · 같은 이름 단지)";

/** [1152] 서울 정비구역에 대표 지번 좌표를 붙여 지도에 싣는다 — 주 1회(전국 목록 적재 뒤). 보호: CRON_SECRET 또는 관리자 세션. */
export async function GET(req: Request) {
  if (!(await authorizeCron(req))) return NextResponse.json({ error: "권한이 필요합니다." }, { status: 403 });
  try {
    const r = await locateSeoulZones({ budgetMs: 240_000 });
    await logIngest({
      source: "redevelopment",
      dataset: DATASET,
      origin: "cron-fetch",
      rows: r.located + r.kept,
      status: r.ok ? "ok" : r.skipped ? "skipped" : "error",
      message: r.reason ?? `구역 ${r.zones} · 새로 찍음 ${r.located} · 유지 ${r.kept} · 못 찾음 ${r.notFound} · 단지 기준 ${r.byComplex} · 경계 중심 ${r.byShape} · 위치 없음 ${r.noAddress} · 정리본과 겹침 ${r.duplicate} · 부산 자료 ${r.busanRows}${r.busanNote ? `(${r.busanNote})` : ""} · 같은 이름 장소 ${r.byPlace ?? 0}${r.placeNote ? `(${r.placeNote})` : ""} · 동 중심 근사 ${r.byDong ?? 0} · 서울 소규모 ${r.smallLocated ?? 0}/${r.smallRows ?? 0} · 신속통합기획 ${r.sintongLocated ?? 0}/${r.sintongRows ?? 0}(겹침 ${r.sintongDup ?? 0})${r.sintongNote ? `(${r.sintongNote})` : ""}${r.smallNote ? `(${r.smallNote})` : ""} · 신도시·도심복합 ${r.special ?? 0}${r.specialMissed?.length ? `(위치 없음 ${r.specialMissed.length})` : ""}${r.specialNote ? ` · ${r.specialNote}` : ""}${r.budgetExhausted ? " · 예산 소진(다음 실행이 이어서)" : ""}`,
    });
    if (r.ok) {
      revalidatePath("/redevelopment");
      revalidatePath("/redevelopment/seoul");
      /* [1253 · G6] 전국 목록(/redev-list · ISR 6시간)은 redevelopment_projects 에 실린 구역에만 이름 → 지도 링크를 단다(lib/redevelopment/national-list) —
         위치를 새로 찍으면 목록도 다시 그린다. 실패해도 위치 붙이기는 성공이다 — 바깥 catch(500 · "error" 적재 기록)로 떨어지지 않게 감싼다 */
      try {
        revalidatePath("/redev-list");
      } catch (e) {
        logger.warn("[redev-zone-locate] /redev-list 다시 그리기 실패", e);
      }
    }
    return NextResponse.json(r);
  } catch (err) {
    const message = ingestErrorMessage(err, "정비구역 위치 붙이기 실패");
    await logIngest({ source: "redevelopment", dataset: DATASET, origin: "cron-fetch", rows: 0, status: "error", message });
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
