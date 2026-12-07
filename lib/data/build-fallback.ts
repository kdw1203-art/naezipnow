import "server-only";

import { unstable_cache } from "next/cache";
import { logger } from "@/lib/log";

/* ============================================================================
   [1253 · 5] 빌드 중 DB 장애가 배포 실패로 번지지 않게 — 무거운 화면의 빌드 안전판.

   운영 사실: DB 장애 중 배포가 3번 실패했다. /dong(지역 214곳 RPC · tx_band_landing_source 시간 초과)과
   /town/[region](62곳 × 조회 5개 — 페이지 하나가 빌드 상한 120초를 넘김)을 **빌드 때 미리 만들다가** 죽었다.
   1248-A 가 /analysis/timing 에 건 방식(빌드 중 실패만 빈 초깃값)을 공용으로 뺐다:

     · 빌드 단계에서만 — 조회가 던지거나 BUILD_DEADLINE_MS 를 넘기면 대체값으로 굽는다.
     · 그 판의 ISR 수명은 BUILD_FALLBACK_REVALIDATE_S(2분)로 낮춘다 — unstable_cache 의 짧은 revalidate 를 읽으면
       정적 생성 중인 판의 수명이 그 값과의 최솟값으로 내려간다(lib/complex/degraded-page-life.ts 에 근거를 적어 뒀다).
       그래서 빈 판이 하루 · 7일 얼지 않고, 배포 2분 뒤 첫 방문이 뒤에서 완성본으로 다시 굽는다.
     · 런타임(ISR 재생성)에서는 아무것도 바꾸지 않는다 — 실패는 그대로 던져 직전 완성본이 계속 나간다.
   ============================================================================ */

export const IS_BUILD_PHASE = process.env.NEXT_PHASE === "phase-production-build";
/** 빌드 중 대체값으로 구운 판의 수명(초) */
export const BUILD_FALLBACK_REVALIDATE_S = 120;
/** 빌드 중 페이지 하나의 조회 상한 — next.config staticPageGenerationTimeout(120초) 안쪽 */
export const BUILD_DEADLINE_MS = 30_000;

const readBuildFallbackLife = unstable_cache(async () => 1, ["build-fallback-life-v1"], {
  revalidate: BUILD_FALLBACK_REVALIDATE_S,
});

/** 이번 판의 수명을 BUILD_FALLBACK_REVALIDATE_S 로 낮춘다(빌드·런타임 재생성 모두). 실패해도 던지지 않는다(화면이 먼저). */
export async function shortenFallbackPageLife(label: string): Promise<void> {
  try {
    await readBuildFallbackLife();
  } catch (e) {
    logger.warn(`[build-fallback] ${label} 수명 표식 실패(무시): ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`);
  }
}

/** 빌드 단계면 지금부터 deadlineMs 뒤의 시각, 아니면 null(런타임은 상한을 걸지 않는다) */
export function buildDeadlineAt(opts: { deadlineMs?: number; isBuildPhase?: boolean; now?: number } = {}): number | null {
  const isBuild = opts.isBuildPhase ?? IS_BUILD_PHASE;
  return isBuild ? (opts.now ?? Date.now()) + (opts.deadlineMs ?? BUILD_DEADLINE_MS) : null;
}

/**
 * deadlineAt(buildDeadlineAt 의 값)까지 p 가 안 끝나면 거부한다 — Promise.allSettled 와 함께 써서 **늦은 칸만** 접는다.
 * deadlineAt 이 null(런타임)이면 p 를 그대로 돌려준다.
 */
export function withBuildDeadline<T>(p: Promise<T>, deadlineAt: number | null): Promise<T> {
  if (deadlineAt === null) return p;
  p.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const left = Math.max(0, deadlineAt - Date.now());
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("빌드 상한 초과")), left);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * 빌드 단계에서만 load 를 감싼다 — 던지거나 상한을 넘기면 fallback() 으로 굽고(degraded: true) 판 수명을 2분으로.
 * 런타임에서는 load 를 그대로 기다린다(던지면 그대로 던진다).
 */
export async function buildPhaseSafe<T>(
  label: string,
  load: () => Promise<T>,
  fallback: () => T,
  opts: { deadlineMs?: number; isBuildPhase?: boolean } = {},
): Promise<{ value: T; degraded: boolean }> {
  const isBuild = opts.isBuildPhase ?? IS_BUILD_PHASE;
  if (!isBuild) return { value: await load(), degraded: false };
  const deadlineMs = opts.deadlineMs ?? BUILD_DEADLINE_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const running = load();
    /* 상한으로 끊겨도 안의 약속이 나중에 던지면 처리되지 않은 거부가 되지 않게 */
    running.catch(() => undefined);
    const value = await Promise.race([
      running,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`빌드 상한 ${deadlineMs}ms 초과`)), deadlineMs);
      }),
    ]);
    return { value, degraded: false };
  } catch (e) {
    logger.warn(
      `[build-fallback] ${label} — 빌드 중 조회 실패, 대체값으로 굽고 수명 ${BUILD_FALLBACK_REVALIDATE_S}초: ${
        e instanceof Error ? e.message.slice(0, 160) : String(e)
      }`,
    );
    await shortenFallbackPageLife(label);
    return { value: fallback(), degraded: true };
  } finally {
    clearTimeout(timer);
  }
}
