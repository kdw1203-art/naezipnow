/**
 * GET/POST /api/cron/warm-pages — [1253 · 19] 무효화·배포 뒤 비어 있는 공개 화면을 사람보다 먼저 한 번 연다.
 *
 * 왜 · 무엇을 · DB 부담은 lib/cache/warm-pages.ts 머리 주석. 요약: 수집 크론의 revalidateTag/revalidatePath 는
 * Next 15 에서 항목을 즉시 만료시켜 다음 방문자가 렌더를 기다린다(/dong 첫 응답 11.5초). 수집 · 배포 직후 이
 * 라우트를 부르면 그 기다림을 크론이 대신 진다. 30곳을 하나씩 · 1초 간격 · 한 화면 25초 상한 · 전체 240초 상한.
 *
 * 응답: JSON 요약(화면별 상태 · 걸린 시간 · x-vercel-cache · 바이트). 모두 실패하면 502 — 크론 실패로 보이게.
 * 보호: lib/cron/authorize.ts (CRON_SECRET Bearer/헤더 · 관리자 세션) — 다른 크론과 같다. 없으면 403.
 * 일정: 여기서 걸지 않는다(vercel.json · 워크플로 연결은 별도 — 수집 크론 끝 · 배포 뒤 호출 권장).
 * 같은 오리진(DEFAULT_DESKTOP_ORIGIN)의 고정 목록만 연다 — 요청으로 주소를 받지 않는다(SSRF 없음).
 */
import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/cron/authorize";
import { logger } from "@/lib/log";
import { DEFAULT_DESKTOP_ORIGIN } from "@/lib/platform-shell";
import { WARM_PAGE_PATHS, warmPages } from "@/lib/cache/warm-pages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(req: Request) {
  if (!(await authorizeCron(req))) {
    return NextResponse.json({ error: "권한이 필요합니다." }, { status: 403 });
  }

  const summary = await warmPages({ origin: DEFAULT_DESKTOP_ORIGIN, paths: WARM_PAGE_PATHS });
  const status = summary.attempted > 0 && summary.ok === 0 ? 502 : 200;
  /* 다 열렸으면 응답 JSON 으로 충분하다 — 못 연 화면이 있을 때만 운영 로그에 남긴다 */
  if (summary.failed > 0 || summary.skipped.length > 0) {
    const failedPaths = summary.results.filter((r) => r.error || (r.status ?? 0) >= 400).map((r) => `${r.path}:${r.error ?? r.status}`);
    logger.warn(
      `[warm-pages] ok=${summary.ok}/${summary.attempted} skipped=${summary.skipped.length} total=${summary.totalMs}ms`,
      failedPaths.slice(0, 10).join(" "),
    );
  }
  return NextResponse.json(summary, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
