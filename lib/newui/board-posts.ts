/**
 * 운영 DB `board_posts` 테이블(자동 수집 뉴스·커뮤니티 글) 읽기 전용 로더.
 *
 * 신규 UI의 posts 스토어(`posts` 테이블, lib/posts-store)와 별개로 구 운영
 * 파이프라인이 적재해 온 테이블이라, town 화면에서는 두 소스를 모두 읽어
 * 병합(최신순)해 쓴다. 실패·빈 데이터 시 빈 배열 → 페이지 쪽 목업 폴백 유지.
 *
 * board_posts 컬럼: id(uuid)·author_id·board_type("community"|"report")·
 * category·region("서울"/"경기"/…)·title·content·tags(jsonb)·ai_summary·
 * source_url·source_name·source_published_at·external_key·is_automated·
 * automation_meta(jsonb)·is_published·created_at·updated_at
 */
import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { TOWN_POSTS_TAG } from "@/lib/town/cache-tags";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getAnonReadOnlySupabase,
  getReadOnlySupabase,
} from "@/lib/newui/supabase-read";
import { getPost, readPosts } from "@/lib/posts-store";
import type { Post, PostAutomationMeta } from "@/lib/types/post";
import { logger } from "@/lib/log";

const BOARD_POSTS_LIMIT = 300;

function boardRowToPost(row: Record<string, unknown>): Post {
  const isAutomated = row.is_automated === true;
  const sourceName = row.source_name ? String(row.source_name) : undefined;
  const createdAt = String(row.created_at ?? new Date().toISOString());
  const tags = Array.isArray(row.tags) ? (row.tags as unknown[]).map(String) : [];
  return {
    id: String(row.id),
    authorLabel: isAutomated ? sourceName || "뉴스 자동수집" : "이웃",
    category: String(row.category ?? (isAutomated ? "뉴스" : "자유")),
    city: row.region ? String(row.region) : "",
    district: "",
    title: String(row.title ?? ""),
    body: String(row.content ?? ""),
    tags,
    createdAt,
    updatedAt: String(row.updated_at ?? createdAt),
    likeCount: 0,
    /* [1007] 댓글 수는 행에 실리지 않는다 — attachCommentCounts / getBoardPost 가 이웃 글에만 붙인다 */
    commentCount: 0,
    viewCount: 0,
    comments: [],
    sourceUrl: row.source_url ? String(row.source_url) : undefined,
    sourceName,
    sourcePublishedAt: row.source_published_at
      ? String(row.source_published_at)
      : undefined,
    externalKey: row.external_key ? String(row.external_key) : undefined,
    isAutomated: isAutomated || undefined,
    automationMeta:
      row.automation_meta &&
      typeof row.automation_meta === "object" &&
      !Array.isArray(row.automation_meta)
        ? (row.automation_meta as PostAutomationMeta)
        : undefined,
  };
}

/* [1007] 예전 `"*, board_comments(count)"` 는 쓰지 않는다.
 * 실측(2026-09-20, pg_stat_statements 누적): 이 중첩 count 가 붙은 board_posts 조회가
 * 평균 229ms × 21k 회였다 — board_comments 는 **0행**인데도. PostgREST 는 중첩 집계를
 * 행마다 LATERAL 서브쿼리로 풀어 300행 × 집계가 되고, anon 3초 statement_timeout 을
 * 때리던 원인이기도 했다(BOARD_SELECT_LIGHT 주석). 댓글 수는 아래 attachCommentCounts 가
 * 별도 경량 질의로 붙인다 — 그것도 댓글 수를 실제로 그리는 **이웃 글(비자동수집)** 에만. */
const BOARD_SELECT_PLAIN = "*";

/* [1251 · 4] 목록("full") 조회는 `*` 대신 boardRowToPost 가 실제로 읽는 열만 — 열 목록이 그 함수의 입력과 같다.
 * 운영 실측(2026-12-07): `*` 300행이 평균 176ms · 최대 1.1초(14시간 1,517회 · 최대 7.1초 — 제안 1251-4). 빠지는 열은
 * ai_summary(행당 666B) · ai_keywords · image_url · 작성자 열 등 목록이 그리지 않는 것뿐이다. 본문(content)은 남긴다 —
 * 뉴스 목록 한 줄 요약(lib/town/news-list) · RSS 설명(feed.xml) · 정비사업 뉴스 고르기가 읽는다.
 * 단건 상세(getBoardPost)는 여전히 `*`(상세 화면이 무엇을 더 읽을지 이 파일이 다 모른다).
 * 정렬 인덱스: supabase/migrations/20261207100200_1251_board_posts_community_created_idx.sql */
export const BOARD_SELECT_LIST =
  "id,board_type,category,region,title,content,tags,source_url,source_name," +
  "source_published_at,external_key,is_automated,automation_meta,created_at,updated_at";

/** 댓글 수 조회를 한 번에 묶는 post_id 개수 — URL 길이(uuid 36자 × n) 상한 안쪽 */
const COMMENT_COUNT_CHUNK = 100;

/**
 * [1007] 댓글 수 — 뉴스룸 행·관련글·다이제스트는 댓글 수를 그리지 않고, 그리는 곳은
 * 이웃 글 카드(/town·/town/[region]·/town/story)뿐이다. 그래서 자동수집 글은 0 으로 두고
 * (조회 없음), 이웃 글 id 만 모아 `board_comments.post_id` 를 읽어 센다. 실측 board_posts
 * 1,019행 전부 자동수집이라 오늘은 이 질의가 **한 번도 나가지 않는다**; 이웃 글이 생기면
 * 그 글 수만큼만 나간다. 실패는 삼키고 0 으로 둔다 — 목록 자체를 볼모로 잡지 않는다
 * (댓글 수는 장식이지 목록의 존재 조건이 아니다).
 */
async function attachCommentCounts(
  sb: SupabaseClient,
  posts: Post[],
  budget: AbortSignal,
): Promise<void> {
  const storyIds = posts.filter((p) => !p.isAutomated).map((p) => p.id);
  if (storyIds.length === 0 || budget.aborted) return;
  const counts = new Map<string, number>();
  for (let i = 0; i < storyIds.length; i += COMMENT_COUNT_CHUNK) {
    if (budget.aborted) return;
    const ids = storyIds.slice(i, i + COMMENT_COUNT_CHUNK);
    const { data, error } = await sb
      .from("board_comments")
      .select("post_id")
      .in("post_id", ids)
      .abortSignal(budget);
    if (error) {
      logger.warn("[readBoardPosts] 댓글 수 조회 실패 — 0 으로 표시", error.message);
      return;
    }
    for (const row of (data ?? []) as Array<{ post_id: unknown }>) {
      const id = String(row.post_id ?? "");
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  for (const p of posts) {
    const n = counts.get(p.id);
    if (n !== undefined) p.commentCount = n;
  }
}

/* ---------- 뉴스 품질 게이트 (#24) ----------
 * 자동 수집 뉴스의 저품질 항목을 노출 전에 걸러낸다:
 *  1) 광고 표기 제목 — "[부동산 AD]", "[AD]", "[광고]", "(광고)", "AD)" 접두 등
 *  2) 제목 8자 미만 — 잘린/무의미 제목 (자동 수집 글에만 적용, 이웃 글은 유지)
 *  3) external_key 중복 — 같은 원문이 두 번 적재된 경우 최신 1건만 유지
 *     (readTownPosts 병합 단계의 id·external_key dedup 은 그대로 유지됨)
 * 제외 건수는 logger 로 남긴다.
 */

/** 광고 표기 제목 패턴 — 본문 중 "광고" 단어 언급(예: 허위 광고 단속)은 제외하지 않도록 표기형만 매칭 */
const AD_TITLE_RE =
  /\[\s*(?:부동산\s*)?AD\s*\]|\[\s*광고\s*\]|\(\s*광고\s*\)|^\s*(?:AD|광고)\s*[)\]:·-]/i;

function isAdTitle(title: string): boolean {
  return AD_TITLE_RE.test(title);
}

/** 품질 게이트 적용 — 제외 사유별 건수를 로그로 남기고 통과분만 반환 */
function applyNewsQualityGate(posts: Post[]): Post[] {
  let excludedShortTitle = 0;
  let excludedAdTitle = 0;
  let excludedDupKey = 0;
  const seenExternalKeys = new Set<string>();
  const passed: Post[] = [];
  for (const p of posts) {
    const title = p.title.trim();
    if (isAdTitle(title)) {
      excludedAdTitle += 1;
      continue;
    }
    // 제목 8자 미만: 자동 수집(뉴스) 글에만 적용 — 이웃이 쓴 짧은 제목 글은 유지
    if (p.isAutomated && title.length < 8) {
      excludedShortTitle += 1;
      continue;
    }
    if (p.externalKey) {
      if (seenExternalKeys.has(p.externalKey)) {
        excludedDupKey += 1;
        continue;
      }
      seenExternalKeys.add(p.externalKey);
    }
    passed.push(p);
  }
  const excludedTotal = excludedShortTitle + excludedAdTitle + excludedDupKey;
  if (excludedTotal > 0) {
    logger.info(
      `[readBoardPosts] 품질 게이트 제외 ${excludedTotal}건 (짧은 제목 ${excludedShortTitle} · 광고 표기 ${excludedAdTitle} · external_key 중복 ${excludedDupKey})`,
    );
  }
  return passed;
}

/**
 * 관련글 카드에 실제로 그려지는 컬럼만 — 본문(content)과 automation_meta 를 뺀다.
 *
 * 행 평균 2,495B 중 content 795B · automation_meta 868B 로 둘이 3분의 2다.
 * 관련글은 제목·분류·출처·시각만 쓰므로 그 둘을 안 읽으면 전송량이 1/5 이 된다.
 * 품질 게이트(제목·is_automated·external_key)와 정렬·중복 제거(id·external_key·
 * created_at·source_published_at)에 필요한 컬럼은 전부 남겨 뒀다 — 그래서
 * 고르는 글 자체는 전체 컬럼을 읽을 때와 **같다**.
 *
 * board_comments 카운트도 뺐다. 관련글 카드는 댓글 수를 그리지 않고,
 * 그 중첩 집계가 anon 3초 statement_timeout 을 때리는 원인이기도 하다.
 */
const BOARD_SELECT_LIGHT =
  "id,board_type,category,region,title,source_url,source_name," +
  "source_published_at,external_key,is_automated,created_at,updated_at";

/* [1103] 뉴스 주제 허브(/town/news/tag/[tag]) 20장 전용 — 본문(content · 행당 795B)만 뺀 열.
 * 허브가 쓰는 것: 제목·분류·tags(주제 매칭 postMatchesTag)·출처·시각·is_automated·automation_meta(썸네일 유무 newsImageUrl).
 * 품질 게이트·정렬·중복 제거 열(external_key·created_at·source_published_at)도 그대로라 고르는 글은 "*" 와 같다.
 * 운영 사실(2026-10-31T23:05): 20장이 같은 순간 다시 그려지며 "*" 300행(≈750KB)을 20번 읽다가 12초 예산(TimeoutError)에 걸렸다. */
const BOARD_SELECT_TAGHUB =
  "id,board_type,category,region,title,tags,source_url,source_name," +
  "source_published_at,external_key,is_automated,automation_meta,created_at,updated_at";

type BoardQueryKind = "full" | "light" | "taghub";

/**
 * 실제 조회 — 요청당 한 번만 나가도록 아래 read* 래퍼가 감싼다.
 *
 * **0건이면 빈 배열, 못 읽으면 던진다.**
 *
 * 2026-07-27: 예전에는 세 단계 재시도가 전부 실패해도 `return []` 이었다.
 * 그래서 DB 가 흔들리면 /town 이 "아직 올라온 글이 없어요", /digest 가
 * "이번 주 새로 모인 소식이 아직 없어요", 주간 다이제스트 크론이 skipped:"empty"
 * 라고 **단언**했다 — 글도 뉴스도 있는데. 조회 실패를 데이터 없음으로 위장한
 * 것이고, 그 위장은 화면·API·로그 세 군데에 동시에 남는다.
 *
 * 실패를 던지면 호출부가 "없음"과 "못 읽음"을 갈라서 말할 수 있다. 다만 던지는
 * 쪽은 프리렌더 중인 페이지를 통째로 깨뜨릴 수 있으므로, 호출부는 각자
 * `loadError` 같은 플래그로 받아서 **화면에** 실패를 적는다(던져서 배포를
 * 깨뜨리지 않는다). 예: app/redevelopment/page.tsx 의 ProjectsData 패턴.
 */
/**
 * [976] 재시도 **전체**의 벽시계 예산(ms).
 *
 * ── 이 숫자가 없어서 /town 이 120초를 태웠다 (2026-09-08 실측) ───────────────
 * 아래 조회는 실패하면 여러 번 간다(당시: 댓글 카운트 포함 → 카운트 없이 → anon.
 * [1007] 이후: count 없는 조회 → anon, 그리고 이웃 글 댓글 수 질의).
 * 그런데 상한은 **한 건마다** 걸려 있었다(런타임 총 예산 45초). 그래서
 *     45s × 3 = 135s > Vercel 함수 상한 120s
 * 다시 말해, DB 가 밀리는 순간 이 함수 하나가 페이지 예산을 통째로 넘겼다.
 * 실제 로그: `Vercel Runtime Timeout Error: Task timed out after 120 seconds`
 * 295건 · 79명, 경로의 대부분이 /town/* 였다.
 * (같은 부류의 실수를 2026-08-01 감사가 한 층 위에서 이미 고쳤다 — "시도별
 *  상한만 있고 총 상한이 없다". 여기서는 층이 하나 더 있었던 것뿐이다.)
 *
 * ── 왜 12초인가 ────────────────────────────────────────────────────────────
 * 이 질의 자체는 한가할 때 **2ms** 다(EXPLAIN ANALYZE 실측, board_posts 897행 ·
 * board_comments 0행, 인덱스 board_posts_board_type_idx 사용). 12초가 걸린다는
 * 건 질의가 무거워서가 아니라 DB 연결을 못 잡고 있다는 뜻이고, 그때는 빨리
 * 물러나는 편이 전체 회복에 낫다. 호출부(/town/[region])는 이미 실패를
 * `postsFailed` 로 받아 화면에 정직하게 적는다 — 흰 화면 120초보다 낫다.
 *
 * BOARD_POSTS_READ_BUDGET_MS 로 조정할 수 있다(1s~60s).
 */
function boardReadBudgetMs(): number {
  const raw = Number(process.env.BOARD_POSTS_READ_BUDGET_MS);
  if (Number.isFinite(raw) && raw >= 1_000 && raw <= 60_000) return raw;
  return 12_000;
}

async function fetchBoardPosts(limit: number, kind: BoardQueryKind): Promise<Post[]> {
  const sb = getReadOnlySupabase();
  /* 미구성은 "고장"이 아니라 "이 환경엔 DB 가 없음"이다 — 던지지 않는다.
     (getBoardPost 도 같은 자리에서 null 을 준다.) */
  if (!sb) return [];
  const select = kind === "light" ? BOARD_SELECT_LIGHT : kind === "taghub" ? BOARD_SELECT_TAGHUB : BOARD_SELECT_LIST;
  /* 모든 시도가 **함께** 쓰는 예산(12초, 위 boardReadBudgetMs). resilient-fetch 는 넘겨받은
     signal 이 이미 끊겼으면 자기 재시도(503 백오프)도 멈추므로, 이 하나로 전 구간이 잘린다.
     [1007] 시도는 ① 서비스 롤 → ② anon 두 단계다. 예전의 "중첩 count → count 없이 → anon"
     세 단계에서 첫 단계(중첩 count)가 통째로 사라진 것이라, 예산·물러나는 조건은 그대로고
     첫 시도부터 count 없는 질의가 나간다. 같은 예산 안에 댓글 수 질의까지 들어간다. */
  const budget = AbortSignal.timeout(boardReadBudgetMs());
  const query = (client: typeof sb) =>
    client!
      .from("board_posts")
      .select(select)
      .eq("board_type", "community")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(limit)
      .abortSignal(budget);

  let client = sb;
  let { data, error } = await query(sb);
  if (error && !budget.aborted) {
    logger.error("[readBoardPosts] plain query failed", error);
    // Service Role 키 무효 등 클라이언트 자체 문제 대비 — anon으로 마지막 재시도
    const anon = getAnonReadOnlySupabase();
    if (anon && anon !== sb) {
      client = anon;
      ({ data, error } = await query(anon));
      if (error) logger.error("[readBoardPosts] anon query failed", error);
    }
  }
  if (error) {
    throw new Error(`board_posts 조회 실패: ${error.message ?? "알 수 없는 오류"}`);
  }
  /* error 가 없는데 배열이 아니면 응답 모양 자체가 이상한 것이다. 이것도 실패다 —
     빈 배열로 바꾸면 다시 "글 없음"으로 둔갑한다. */
  if (!Array.isArray(data)) {
    throw new Error("board_posts 조회 실패: 응답이 배열이 아닙니다.");
  }
  /* select() 인자가 리터럴이 아니라 변수라서 supabase-js 의 타입 수준 파서가
     행 모양을 못 풀고 GenericStringError 로 떨어진다. 런타임 모양은 그대로
     행 객체이므로 unknown 을 한 번 거쳐 넘긴다. */
  const posts = applyNewsQualityGate(
    data.map((r) => boardRowToPost(r as unknown as Record<string, unknown>)),
  );
  /* 댓글 수는 full 조회에서만(light 는 관련글·홈 스트립 — 댓글 수를 그리지 않는다) */
  if (kind === "full") await attachCommentCounts(client, posts, budget);
  return posts;
}

/**
 * 요청 단위 dedup — 같은 렌더 안에서 board_posts 를 한 번만 읽는다.
 *
 * 실측: /town/news 한 번 그릴 때 이 조회가 **세 번** 나갔다 — 본문의
 * readTownPosts(), getWeeklyDigest→computeNews, getWeeklyDigest→readTownPosts.
 * 홈(app/page.tsx)도 digest 경유로 두 번. 한 번에 300행(행당 ~2.5KB, 약 750KB)
 * 이라 이게 pg_stat_statements 상 DB 시간 1위였다.
 *
 * 배열 인스턴스를 공유해도 안전하다 — 모든 소비처가 정렬·가공 전에 .filter()
 * (새 배열 할당)를 먼저 거친다. 공유 배열을 그 자리에서 뒤집는 곳은 없다.
 *
 * 기본값은 cache() **바깥**에서 채운다. React cache() 는 실제로 넘어온 인자로
 * 키를 잡아서, readBoardPosts() 와 readBoardPosts(300)(app/support/page.tsx:34)
 * 이 서로 다른 항목이 되어 버리기 때문이다.
 */
const loadBoardPosts = cache(fetchBoardPosts);

/** board_posts 공개(community) 글 최신순 — **0건이면 빈 배열, 실패하면 던진다.** 요청당 1회. */
export function readBoardPosts(limit: number = BOARD_POSTS_LIMIT): Promise<Post[]> {
  return loadBoardPosts(limit, "full");
}

/** 관련글용 경량 조회 — 본문·automation_meta 없이. 요청당 1회로 접힌다. */
function readLightBoardPosts(): Promise<Post[]> {
  return loadBoardPosts(BOARD_POSTS_LIMIT, "light");
}

/**
 * [1103] 뉴스 주제 허브용 병합 피드 — readTownPosts 와 **고르는 글이 같다**(같은 300행 창 · 같은 게이트 · 같은 병합).
 * 다른 점은 본문(content)을 안 읽는다는 것뿐이다(BOARD_SELECT_TAGHUB 주석). 0건이면 빈 배열, 못 읽으면 던진다.
 * 데이터 캐시(태그 town-posts)는 허브 라우트 쪽(app/town/news/tag/[tag]/tag-posts.ts)에 둔다 — 이 모듈은 단지 화면·뉴스 상세
 * 번들에도 들어가서, 여기 태그 캐시를 두면 scripts/check-isr-ttl.mjs 의 전역 태그 규칙에 걸린다.
 */
export function readNewsTagBoardPosts(): Promise<Post[]> {
  return mergeTownPosts(loadBoardPosts(BOARD_POSTS_LIMIT, "taghub"));
}

/**
 * board_posts 단건 조회 — **없으면 null, 못 읽으면 던진다.**
 *
 * 2026-07-27: 여기가 /town/news/[id] 453장을 통째로 거짓말하게 만들던 자리다.
 * 예전 코드는 `if (error || !data) return null` 에 바깥 `catch → null` 까지
 * 겹쳐서, 조회 실패를 전부 null 로 뭉갰다. 호출부(app/town/news/[id]/page.tsx)
 * 는 그 null 을 notFound() 로 바꾸므로 최종 결과는 **404** 였다 — DB 가 잠깐
 * 느려지면 실재하는 기사 페이지가 "이 글은 없습니다"로 나가고, 그 순간 크롤링한
 * 검색엔진은 그걸 삭제된 URL 로 기록한다. 못 읽은 것과 없는 것은 다르다.
 *
 * maybeSingle() 은 행이 0개면 { data: null, error: null } 을 돌려주므로
 * error = 실패, !data = 없음 으로 정확히 갈린다. 실패는 던져서 페이지가
 * 5xx 로 나가게 둔다 — 크롤러에게는 "나중에 다시 오라"는 뜻이라 정직하다.
 * (같은 판단을 이미 app/complex/[id]/page.tsx 에서 했다.)
 *
 * 첫 질의의 board_comments(count) 중첩은 권한 때문에 막힐 수 있어 재시도가
 * 남아 있다. 재시도까지 실패했을 때만 던진다.
 */
export async function getBoardPost(id: string): Promise<Post | null> {
  // board_posts id 는 uuid — 형식이 다르면 쿼리 자체를 생략
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }
  const sb = getReadOnlySupabase();
  if (!sb) return null;
  /* [1007] 여기도 첫 시도부터 중첩 count 없이 읽는다(위 BOARD_SELECT_PLAIN 주석). 예전의
     "count 포함 → 실패하면 count 없이" 재시도는 첫 단계가 사라져 한 번의 조회가 됐다. */
  const { data, error } = await sb
    .from("board_posts")
    .select(BOARD_SELECT_PLAIN)
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle();
  if (error) {
    logger.error("[getBoardPost] plain query failed", error);
    throw new Error(
      `board_posts (${id}) 조회 실패: ${error.message ?? "알 수 없는 오류"}`,
    );
  }
  if (!data) return null;
  const post = boardRowToPost(data as Record<string, unknown>);
  /* 댓글 수를 그리는 상세는 이웃 글(/town/story/[id])뿐 — 뉴스 상세는 세지 않는다.
     head:true 라 행은 안 받고 count 만 온다. 실패는 0 으로(장식이지 존재 조건이 아니다). */
  if (!post.isAutomated) {
    const { count, error: countError } = await sb
      .from("board_comments")
      .select("id", { count: "exact", head: true })
      .eq("post_id", post.id);
    if (countError) logger.warn("[getBoardPost] 댓글 수 조회 실패 — 0 으로 표시", countError.message);
    else if (typeof count === "number") post.commentCount = count;
  }
  return post;
}

function displayTime(p: Post): number {
  const t = Date.parse(p.sourcePublishedAt || p.createdAt);
  return Number.isFinite(t) ? t : 0;
}

/**
 * town 화면용 병합 피드 — posts 스토어 + board_posts 둘 다 시도해 합치고
 * (id·external_key 로 중복 제거) 최신순 정렬.
 *
 * **board_posts 조회가 실패하면 던진다.** posts 스토어 쪽 실패만 삼키는데,
 * 그건 board_posts 가 이 피드의 주 소스라 한쪽만 빠져도 목록이 성립하기
 * 때문이다(그리고 그 삼킴은 로그에 남는다). 양쪽이 다 실패인 상황을 빈
 * 배열로 돌려주면 화면이 "글이 없다"고 단언하게 된다 — 그건 사실이 아니다.
 *
 * readBoardPosts 와 같은 이유로 요청당 1회로 접는다 — /town/news 는 본문과
 * getWeeklyDigest 양쪽에서 이걸 부른다. 인자가 없어 캐시 키 문제도 없다.
 */
export const readTownPosts = cache((): Promise<Post[]> => mergeTownPosts(readBoardPosts()));

/**
 * 관련글 전용 병합 피드 — readTownPosts 와 **고르는 글이 같다**.
 *
 * 다른 점은 board_posts 쪽에서 본문·automation_meta 를 안 읽는다는 것뿐이다.
 * 정렬·중복 제거·품질 게이트가 쓰는 컬럼은 그대로 읽으므로 순서도 결과도
 * 같고, 관련글 카드가 그리는 건 제목·출처·시각뿐이라 빠진 컬럼은 화면에
 * 닿지 않는다. /town/news/[id] 는 뉴스 453건마다 한 장씩 있어서, 한 장을
 * 그리려고 300행 × 2.5KB 를 읽던 게 이 경로에서 제일 큰 낭비였다.
 */
/* [948 · 최적화 2차] 이 목록은 인자가 없어 **모든 단지·모든 뉴스 페이지에 같은
   값**인데, 실측(2026-09-02, 12시간)에서 board_posts 300행 조회가 3,802회(평균
   10.5ms)로 렌더마다 다시 읽히고 있었다 — 단지 허브 관련기사 카드가 크롤러
   렌더 3,500회마다 한 번씩 부른 것이다. 5분 데이터 캐시로 묶는다. 원천은
   하루 1회 뉴스 적재라 5분 지연은 화면에서 구분되지 않는다(관련글 카드는
   제목·출처·시각만 그린다). 실패는 던져서 캐시에 남지 않는다.
   [1007] 5분 → 15분. 단지 페이지 크롤 8,907회/일(24h 실측)이 이 캐시를 하루 288회
   재생성하게 했다 — 원천이 하루 1회 적재라 15분이면 96회로 줄고 화면은 같다.
   ※ 뉴스 적재 무효화(lib/cache/invalidate.ts "news")는 경로만 비우고 태그 "news" 는 일부러 안 비운다
   (그 태그가 지역 축 캐시에도 붙어 있어 적재마다 통째로 다시 채우게 된다) — 이 목록은 15분 TTL 로만 돈다. */
/* [1010] 15분 → 7일 + 제 이름의 태그(town-posts).
   왜: unstable_cache 의 revalidate 는 그 캐시를 읽는 **라우트의 revalidate 를 끌어내린다**
   (Next 는 둘 중 작은 값을 쓴다). 이 목록을 읽는 자리는 /town/news/[id](하루 985 렌더)와
   단지 허브 /complex/[id](하루 11,523 렌더)인데, 그 둘의 라우트 TTL 을 6시간·7일로 늘려 놓고도
   이 캐시가 15분이면 실제 TTL 은 15분이 된다 — 늘린 값이 아무 일도 하지 않는다.
   빌드 산출물로 같은 현상을 확인했다: app/town/news/page.tsx 는 revalidate 21_600 인데
   .next/prerender-manifest.json 의 /town/news 는 3600(= 그 페이지가 읽는 주간 다이제스트 캐시 값)이었다.
   그래서 값을 **7일**로 맞춘다 — 두 라우트의 revalidate(각각 7일)와 같은 눈금이라 이 캐시가
   더 이상 라우트 TTL 을 대신 정하지 않는다. 신선도는 시간이 아니라 태그가 맡는다:
   뉴스 적재 재검증 크론(vercel.json 하루 3슬롯)·뉴스 성격의 글 크론 3곳·이웃 글
   작성/수정/삭제가 invalidateTownDataCaches() 로 town-posts 를 비운다 — 즉 실제 갱신 주기는
   7일이 아니라 "적재·글쓰기가 일어난 순간"이고, 7일은 그 비움을 전부 놓쳤을 때의 안전망이다.
   태그 "news" 는 그대로 둔다(아무도 비우지 않지만, 지역 축 캐시와 함께 비우고 싶은 날을 위한 표식).
   이 목록이 그리는 것은 제목·출처·시각뿐이라, 안전망까지 내려가도 화면이 틀린 말을 하지 않는다. */
const readRelatedTownPostsCached = unstable_cache(
  (): Promise<Post[]> => mergeTownPosts(readLightBoardPosts()),
  ["related-town-posts-v1"],
  { revalidate: 604_800, tags: ["news", TOWN_POSTS_TAG] },
);

export const readRelatedTownPosts = cache((): Promise<Post[]> => readRelatedTownPostsCached());

/* [1090 · 비용] 같은 목록의 **태그 없는** 판 — 롱테일 ISR 화면(단지 2.4만 쪽 · 뉴스 상세 1,400여 쪽)이 읽는다.
   위 캐시의 태그(news · town-posts)는 그 캐시를 읽은 화면에 그대로 붙어서, 뉴스 재검증 크론(하루 3슬롯)이
   invalidateTownDataCaches() 로 town-posts 를 비울 때마다 단지 화면 전부가 통째로 비워졌다(1089 실측 · 태그 목록) —
   1089 에서 단지 화면 수명을 7일로 돌려놓은 것이 하루 세 번 무효가 되는 셈이다. 이 화면들의 "관련 기사"는 제목 · 출처 ·
   시각뿐이라 7일 지연(화면 자체의 수명과 같다)이 틀린 말을 만들지 않는다. 동네 홈 · 이야기 · 홈 · 피드는 위 태그 판 그대로
   (뉴스 적재 때 경로로 비워지며 이 목록도 새로 읽어야 한다). 두 판은 같은 조회 · 같은 모양이고 캐시 항목만 둘이다. */
const readRelatedTownPostsUntagged = unstable_cache(
  (): Promise<Post[]> => mergeTownPosts(readLightBoardPosts()),
  ["related-town-posts-stale-v1"],
  { revalidate: 604_800 },
);

export const readRelatedTownPostsStale = cache((): Promise<Post[]> => readRelatedTownPostsUntagged());

/* [1258 · 비용] 단지 화면(수명 30일)용 판 — 같은 조회 · 같은 모양, 수명만 30일. 7일 판을 단지 화면이 읽으면 화면 수명이 7일로
   끌려 내려간다(scripts/check-isr-ttl). 뉴스 상세(7일)는 위 7일 판 그대로라 관련 기사가 더 늦어지지 않는다. */
const readRelatedTownPostsLongLived = unstable_cache(
  (): Promise<Post[]> => mergeTownPosts(readLightBoardPosts()),
  ["related-town-posts-30d-v1"],
  { revalidate: 2_592_000 },
);

export const readRelatedTownPostsForComplex = cache((): Promise<Post[]> => readRelatedTownPostsLongLived());

async function mergeTownPosts(boardPromise: Promise<Post[]>): Promise<Post[]> {
  const [storePosts, boardPosts] = await Promise.all([
    readPosts().catch((e): Post[] => {
      logger.error("[readTownPosts:store]", e);
      return [];
    }),
    boardPromise,
  ]);
  const seen = new Set<string>();
  const merged: Post[] = [];
  for (const p of [...storePosts, ...boardPosts]) {
    const keys = [p.id, p.externalKey].filter((k): k is string => Boolean(k));
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    merged.push(p);
  }
  return merged.sort((a, b) => displayTime(b) - displayTime(a));
}

/**
 * town 상세용 단건 — posts 스토어 우선, 없으면 board_posts.
 *
 * `.catch(() => null)` 을 걷어냈다. 그 catch 가 있으면 posts 조회가 실패했을 때
 * 조용히 board_posts 로 넘어가고, 거기서도 못 찾으면 null → 404 가 된다. 즉
 * **한쪽 장애가 "그런 글 없음"으로 둔갑**한다. 두 스토어 모두 이제 없을 때만
 * null 을 주고 실패는 던지므로, 여기서는 그대로 흘려보낸다.
 *
 * 요청당 1회로 접는다 — 같은 요청에서 generateMetadata 와 본문이 각각 부른다.
 */
export const getTownPost = cache(async (id: string): Promise<Post | null> => {
  /* [1043 · 성능] 두 조회를 함께 띄운다 — 뉴스(자동수집)는 늘 posts 에 없고 board_posts 에 있어, 예전엔 헛 조회가 끝난 뒤에야
     진짜 조회가 시작됐다(기사 상세의 직렬 왕복 하나). 뜻은 그대로다: posts 에 있으면 그것(board 쪽 결과·실패는 보지 않는다),
     없으면 board 결과 — board 실패는 그때 던져진다. */
  const boardP = getBoardPost(id);
  boardP.catch(() => {}); // posts 에서 찾으면 이 결과를 쓰지 않는다 — 처리되지 않은 거절로 남기지 않는다
  const fromStore = await getPost(id);
  if (fromStore) return fromStore;
  return boardP;
});
