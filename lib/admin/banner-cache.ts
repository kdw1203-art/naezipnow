/**
 * [1250 · 2] 배너 조회 5분 메모리 캐시 — 인스턴스 안에서 같은 위치(placement)의 활성 배너를 5분 동안 다시 읽지 않는다.
 *
 * ── 왜 ────────────────────────────────────────────────────────────────
 * 배너 조회(listBanners)는 화면을 그릴 때마다 DB 를 한 번씩 읽었다(React cache() 는 한 요청 안의 중복만 지운다).
 * 장애 때 실측 약 3.9만 회 — banners 는 3행 · 활성 0행인데도 매 렌더 왕복이었다.
 *
 * ── 왜 unstable_cache 가 아닌가 ─────────────────────────────────────────
 * 배너 카드(AdSlot)는 AdZone 을 통해 7일 ISR 화면(단지 · 뉴스 상세 · 동 · 실거래 …) 안에서 그려진다.
 * Next 는 렌더 중 읽은 unstable_cache 의 revalidate 가운데 **가장 작은 값**을 화면 수명으로 쓰고 tags 를 화면에 붙인다
 * (scripts/check-isr-ttl.mjs 머리말). revalidate 300 을 걸면 단지 2.4만 쪽의 수명이 7일 → 5분으로 내려가고,
 * "banners" 태그를 비우면 그 화면들이 통째로 다시 그려진다 — 빌드 게이트(check-isr-ttl)도 멈춘다.
 * 그래서 화면 수명과 무관한 **인스턴스 메모리**에 둔다:
 *  · 성공한 행만 5분 둔다(시각 거르기 startsAt/endsAt 는 꺼낼 때 한다 — 예약 배너가 제때 켜진다).
 *  · 같은 키를 동시에 놓치면 한 번만 읽는다(single-flight — 느린 DB 에 같은 질의가 겹쳐 쌓이지 않게).
 *  · 실패는 캐시하지 않되, 1분 동안은 다시 묻지 않는다(장애 중 매 렌더 재시도 = 그 3.9만 회). 그동안은 직전 정상본(최대 1시간) 또는 "없음".
 *  · 어드민이 배너를 바꾸면 그 인스턴스는 바로 비우고(clear), 다른 인스턴스는 늦어도 5분 뒤 따라온다.
 * 배너는 모두에게 같은 공개 값이라 인스턴스 재사용으로 새는 정보가 없다(사용자별 값은 여기 올리지 않는다).
 */

export type BannerRow = Record<string, unknown>;

export type BannerRowCacheOptions = {
  /** 성공한 행을 그대로 쓰는 시간 */
  ttlMs: number;
  /** 실패 뒤 다시 묻지 않는 시간 */
  failBackoffMs: number;
  /** 실패 때 대신 낼 수 있는 직전 정상본의 최대 나이 */
  staleMaxMs: number;
  /** 단위검증용 시계 */
  now?: () => number;
};

type Entry = { rows: BannerRow[]; at: number };

export function createBannerRowCache(opts: BannerRowCacheOptions) {
  const now = opts.now ?? (() => Date.now());
  const ok = new Map<string, Entry>();
  const failedAt = new Map<string, number>();
  const inflight = new Map<string, Promise<BannerRow[] | null>>();

  const stale = (key: string, t: number): BannerRow[] | null => {
    const hit = ok.get(key);
    return hit && t - hit.at <= opts.staleMaxMs ? hit.rows : null;
  };

  /** 행 목록 · 못 읽었고 직전 정상본도 없으면 null. fetcher 는 실패 때 던진다(실패를 빈 목록으로 캐시하지 않게). */
  async function get(key: string, fetcher: () => Promise<BannerRow[]>): Promise<BannerRow[] | null> {
    const t = now();
    const hit = ok.get(key);
    if (hit && t - hit.at < opts.ttlMs) return hit.rows;
    const failed = failedAt.get(key);
    if (failed !== undefined && t - failed < opts.failBackoffMs) return stale(key, t);
    const running = inflight.get(key);
    if (running) return running;
    const p = (async () => {
      try {
        const rows = await fetcher();
        ok.set(key, { rows, at: now() });
        failedAt.delete(key);
        return rows;
      } catch {
        failedAt.set(key, now());
        return stale(key, now());
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, p);
    return p;
  }

  function clear(): void {
    ok.clear();
    failedAt.clear();
  }

  return { get, clear };
}
