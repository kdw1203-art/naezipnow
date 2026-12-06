/* [1012] 규칙 8 — 굵기 800 이상 금지: 이 파일의 font-bold/black 6곳을 font-bold(700)로 바꿨다. */
import { resolveNoteCover } from "@/lib/notes/cover/resolve";
import Link from "@/app/components/IntentLink";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PageShell } from "../../components/PageShell";
import {
  listNotes,
  listPublicNotes,
  type InspectionNote,
} from "@/lib/inspection/store-db";
import { getServiceSupabase } from "@/lib/supabase/service";
import { followCounts } from "@/lib/follows/store-db";
import { logger } from "@/lib/log";
import { kstParts } from "@/lib/format/kst";
import { FollowButton } from "../../components/FollowButton";
import { loadExpertBadges } from "@/lib/experts/badges";
import { ExpertBadge } from "@/app/components/ExpertBadge";

/* 공개 프로필 · 팔로우 (/@닉네임 · ProfilePage 구조화 데이터 대상)
   실데이터(스키마 변경 없음, 읽기 전용):
   1) profiles.handle 일치(대소문자 무시 — lower unique)
   2) 없으면 profiles.full_name(닉네임) 일치 폴백
   프로필 매칭 시 해당 사용자의 공개 노트(inspection_notes · is_public)를 그리드에 표시.
   사실 우선: 등급·오차·배지·스토리·시리즈 등 산정 근거 없는 수치·라벨은 표시하지 않는다. */

/* 비용 실측(2026-08-10): force-dynamic 이라 익명·크롤러 요청마다 오리진 함수가
   돌았다(x-vercel-cache: MISS, cache-control: private,no-store 실측). 이 화면의
   서버 렌더에는 사용자별 상태가 없다(auth·cookies 0건 — check-cache-policy 가
   회귀를 막는다). ISR 로 전환: 공개 프로필 — 사용자별 상태 없음(check-cache-policy 가 감시). 팔로워 수는 최대 15분 지연. */
/* [1010] 900초 → 1일. 이 화면이 서버에서 그리는 값 셋이 전부 쓰기 지점으로 묶였다:
     · 공개 노트 그리드 — app/api/inspection/notes/**(생성·공개 전환·수정·삭제)
     · 팔로워 수 — POST·DELETE /api/me/follows
     · 프로필 사진 — PATCH /api/me/profile(app_users.avatar_url)
   셋 다 invalidateProfileForEmail(email) 로 `/u/{handle}`·`/u/{닉네임}` 을 비운다.
   남은 자리(profiles.handle·full_name·bio·region)는 이 저장소에 쓰기 경로가 없다 —
   생기면 같은 헬퍼를 붙일 자리다(보고서에 기록). */
export const revalidate = 86_400;
// 동적 세그먼트는 이게 없으면 "요청마다 서버 렌더"로 분류된다(2026-08 complex/[id] 실측)
export function generateStaticParams() {
  return [];
}

type PublicProfile = {
  email: string;
  name: string; // full_name = 서비스 닉네임
  handle: string | null;
  region: string | null;
  bio: string | null;
  /** [970 · C-41] app_users.avatar_url — 마이에서 올린 프로필 사진(없으면 null) */
  avatarUrl: string | null;
};

/** ilike 패턴 이스케이프 — %·_·\ 를 리터럴로 */
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/* 조회 실패를 null·[] 로 흘려보내면 아래 `!profile && authored.length === 0`
   가르마에서 notFound() 로 떨어진다 — 멀쩡히 존재하는 사람의 프로필에
   "그런 사용자는 없습니다"라고 답하는 화면이다. 못 읽은 것은 못 읽었다고
   구분해 두고, 404 대신 "지금은 불러올 수 없어요"를 그린다. */
type ProfileLookup =
  | { ok: true; profile: PublicProfile | null; ambiguous: null }
  /* [1058] 핸들은 없고 같은 full_name 이 여럿 — 아무나 고르지 않는다(예전엔 limit(1) 로 첫 사람을 보여 줬다) */
  | { ok: true; profile: null; ambiguous: { count: number } }
  | { ok: false; profile: null; ambiguous: null };

/** profiles 조회: handle 일치(대소문자 무시) → full_name(닉네임) 폴백. env 미설정 시 ok+null */
const findProfile = cache(async (input: string): Promise<ProfileLookup> => {
  const q = input.trim();
  if (!q) return { ok: true, profile: null, ambiguous: null };
  try {
    const sb = getServiceSupabase();
    if (!sb) return { ok: true, profile: null, ambiguous: null };
    const cols = "email, full_name, handle, region, bio";

    // 1) handle 일치 (lower unique — 대소문자 무시)
    const byHandle = await sb
      .from("profiles")
      .select(cols)
      .ilike("handle", escapeLike(q))
      .limit(1);
    if (byHandle.error) {
      logger.error(`[u/[handle]] profiles(handle) 조회 실패 (${q})`, byHandle.error);
      return { ok: false, profile: null, ambiguous: null };
    }
    let row = byHandle.data?.[0] ?? null;

    // 2) nickname(full_name) 일치 폴백 — 대소문자 무시
    if (!row) {
      /* [1058] 같은 이름이 몇 명인지 센다(count) — 둘 이상이면 첫 사람을 고르지 않고 "같은 이름 N명"으로 답한다 */
      const byName = await sb
        .from("profiles")
        .select(cols, { count: "exact" })
        .ilike("full_name", escapeLike(q))
        .limit(1);
      if (byName.error) {
        logger.error(`[u/[handle]] profiles(full_name) 조회 실패 (${q})`, byName.error);
        return { ok: false, profile: null, ambiguous: null };
      }
      if (typeof byName.count === "number" && byName.count > 1) {
        return { ok: true, profile: null, ambiguous: { count: byName.count } };
      }
      row = byName.data?.[0] ?? null;
    }
    if (!row) return { ok: true, profile: null, ambiguous: null };
    const email = String(row.email ?? "");
    /* [970 · C-41] 아바타 — 마이(/my)가 쓰는 app_users.avatar_url 을 같은 이메일로 읽는다.
       곁다리라 실패는 null(자리표시자)로 — 프로필 본문 렌더를 막지 않는다. */
    let avatarUrl: string | null = null;
    if (email) {
      const av = await sb.from("app_users").select("avatar_url").eq("email", email).maybeSingle();
      const url = (av.data?.avatar_url as string | null | undefined)?.trim();
      if (!av.error && url && /^https?:\/\//.test(url)) avatarUrl = url;
    }
    return {
      ok: true,
      profile: {
        email,
        name: (row.full_name as string | null)?.trim() || q,
        handle: (row.handle as string | null)?.trim() || null,
        region: (row.region as string | null)?.trim() || null,
        bio: (row.bio as string | null)?.trim() || null,
        avatarUrl,
      },
      ambiguous: null,
    };
  } catch (e) {
    logger.error(`[u/[handle]] profiles 조회 실패 (${q})`, e);
    return { ok: false, profile: null, ambiguous: null };
  }
});

/** 프로필 사용자의 공개 노트 (author_email 기준 · is_public만) */
async function listAuthorPublicNotes(
  email: string,
): Promise<{ ok: boolean; notes: InspectionNote[] }> {
  if (!email) return { ok: true, notes: [] };
  try {
    const rows = await listNotes(email);
    return { ok: true, notes: rows.filter((n) => n.isPublic) };
  } catch (e) {
    logger.error(`[u/[handle]] 공개 노트 조회 실패 (${email})`, e);
    return { ok: false, notes: [] };
  }
}

/** [1015 · 규칙 H] template — 템플릿 썸네일(제목이 그림 안에 있음)이면 타일에 제목을 겹쳐 적지 않는다 */
type GridNote = { id: string; title: string; photo: string | null; template: boolean };

/** [970 · C-41] 프로필 그리드에 싣는 노트 상한 — "전체 보기" 링크가 갈 곳(작성자별 목록)이
    /notes 에 없어 링크를 지우는 대신, 여기서 더 많이 보여 준다. 그 이상은 +N 배지. */
const GRID_CAP = 30;

function resolveDisplayName(rawInput: string): string {
  return rawInput;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle: rawHandle } = await params;
  const input = decodeURIComponent(rawHandle);
  const { profile, ambiguous } = await findProfile(input);
  const name = profile?.name ?? resolveDisplayName(input);
  if (ambiguous) {
    return {
      title: `${name} · 같은 이름 ${ambiguous.count}명 | 내집나우`,
      description: `${name} 이름의 프로필이 ${ambiguous.count}개 · 핸들 주소(/u/핸들)로 구분 · 내집나우`,
      robots: { index: false, follow: false },
    };
  }
  return {
    /* [970 · C-25] 제목 접미 통일 `| 내집나우` */
    title: `${name}님의 임장 프로필 | 내집나우`,
    description: `${name}님이 직접 다녀온 공개 임장노트 모음 · 내집나우`,
    // P2-10 색인 정책: 공개 프로필은 당분간 색인하지 않음
    robots: { index: false, follow: false },
  };
}

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle: rawHandle } = await params;
  const input = decodeURIComponent(rawHandle);

  // 1) profiles.handle → 2) profiles.full_name(닉네임) 매칭
  const lookup = await findProfile(input);
  const profile = lookup.profile;
  const displayName = profile?.name ?? resolveDisplayName(input);

  /* [1058] 같은 full_name 이 N명 — 예전엔 limit(1) 이 고른 첫 사람의 프로필(노트·팔로워)을 그 이름의 프로필로 보여 줬다.
     누구를 뜻하는지 알 수 없으므로 고르지 않고 사실을 적는다. 핸들(/u/핸들)이 있는 사람은 위 1) 에서 먼저 잡힌다. */
  if (lookup.ambiguous) {
    const n = lookup.ambiguous.count;
    return (
      <PageShell breadcrumb={`발견 › ${displayName}`} column={640}>
        <div className="mx-auto max-w-[640px]">
          <div className="rise-in card px-5 py-8 text-center">
            <h1 className="t-title text-ink">{displayName}</h1>
            <p className="mt-2 t-body text-text-2">
              같은 이름 {n}명 · 핸들 주소(/u/핸들)로 구분
            </p>
            <p className="mt-1 t-sub text-text-3">핸들은 마이 › 프로필 편집에서 정한다</p>
          </div>
        </div>
      </PageShell>
    );
  }
  /* [1047] 인증 전문가 마크 — 프로필 주인이 승인된 전문가면 이름 옆에 */
  const expertBadge = profile?.email
    ? ((await loadExpertBadges([profile.email])).get(profile.email.trim().toLowerCase()) ?? null)
    : null;
  let loadFailed = !lookup.ok;

  // 프로필 매칭 시 그 사용자의 공개 노트 · 미매칭 시 공개 노트 작성자 라벨 매칭 시도
  let authored: InspectionNote[] = [];
  if (profile) {
    const res = await listAuthorPublicNotes(profile.email);
    authored = res.notes;
    if (!res.ok) loadFailed = true;
  } else {
    try {
      const rows = await listPublicNotes(100);
      authored = rows.filter(
        (n) => (n.authorLabel ?? "").trim() === displayName,
      );
    } catch (e) {
      logger.error(`[u/[handle]] 공개 노트 목록 조회 실패 (${displayName})`, e);
      loadFailed = true;
    }
  }

  /* 조회가 실패해 아무것도 못 찾은 것을 404 로 답하면 "그런 사용자 없음"이 된다. 못 읽었을 뿐이라고 말한다.
     [1057] 이 화면은 ISR(하루)이라, 실패를 **그려서** 돌려주면 그 실패 화면이 하루 동안 캐시된다 — 프로필이 있는데
     공개 노트 조회만 실패한 경우는 "공개한 임장노트 없음" 으로 굳었다. 던져서 error.tsx(app/u/[handle]/error.tsx)가 받게 한다 —
     렌더가 던지면 Next 는 그 결과를 캐시하지 않고(기존 캐시가 있으면 그것을 계속 낸다) 다음 요청에 다시 시도한다. */
  if (loadFailed) {
    throw new Error(
      profile
        ? `[u/[handle]] 공개 노트 조회 실패 (${profile.email})`
        : `[u/[handle]] 프로필 조회 실패 (${displayName})`,
    );
  }

  // P2-6: 프로필도 공개 노트도 없는 미존재 핸들 — 목업 폴백 대신 404 (SEO 안전)
  if (!profile && authored.length === 0) {
    notFound();
  }

  /* 팔로워 수 실데이터 (user_follows).
     조회에 실패하면 `0` 이 아니라 null 이다 — "팔로워 0명"은 사실 주장이고,
     못 셌다는 말과 바꿔 쓸 수 없다. 아래에서 null 은 "—"로 그린다.
     [2026-08-09 정정] 예전 주석은 "followEmail 없음 = 진짜 0" 이라고 적었는데
     틀렸다 — 익명 열람 경로에서는 author_email 이 가려져(20260806163853)
     이메일을 **못 읽는 것**이지 대상이 없는 게 아니다. 그동안 익명에게는
     팔로워가 있어도 0 으로 보였다. 못 읽으면 0 이 아니라 null(—) 이다. */
  const followEmail = profile?.email || authored[0]?.authorEmail || "";
  const followHidden = !followEmail; // 이메일이 가려져 셀 수 없는 경우 (실패와 구분)
  let followerCount: number | null = null;
  /* [1057 · C1] followCounts 는 팔로잉 수도 같은 호출(head count 2개)로 돌려주는데 버리고 있었다 — 추가 조회 0 으로 같이 적는다.
     ※ POST·DELETE /api/me/follows 는 **팔로우당한** 사람의 프로필만 비운다 — 내가 누군가를 팔로우해도 내 프로필의 팔로잉 수는
       ISR(1일) 만료까지 그대로일 수 있다(팔로워 수와 달리). 그 라우트에 scheduleProfileInvalidation(팔로우한 사람) 한 줄이 필요하다. */
  let followingCount: number | null = null;
  if (followEmail) {
    const counts = await followCounts(followEmail).then(
      (c) => c,
      (err: unknown) => {
        logger.error(`[u/[handle]] 팔로워 수 조회 실패 (${followEmail})`, err);
        return null;
      },
    );
    followerCount = counts?.followers ?? null;
    followingCount = counts?.following ?? null;
  }

  const grid: GridNote[] = authored.slice(0, GRID_CAP).map((n) => {
    /* [970 · C-41] 노트 사진이 있으면 타일 배경으로 — 회색 그라디언트만 6칸이던 자리 */
    /* [1012 · 썸네일] 목록 커버 규칙 한 곳(lib/notes/cover/resolve) — 고른 썸네일이 있으면 그것 */
    const cover = resolveNoteCover(n);
    return { id: n.id, title: n.aptName?.trim() || n.title, photo: cover.url, template: cover.template };
  });
  const noteCount = authored.length;
  /* [1015 · 규칙 M 숨고] 고수 프로필 카드의 "활동 기간" 자리 — 첫 공개 노트의 작성 월(실데이터에서만). 0편이면 없음 */
  /* [1058] createdAt.slice(0,7) 은 UTC 월이었다 — 한국 시간으로 1일 0~9시에 쓴 첫 노트는 전달로 찍혔다. KST(kstParts) */
  const firstNoteYm = (() => {
    const first = authored
      .map((n) => n.createdAt)
      .filter((d) => typeof d === "string" && d.length >= 7)
      .sort()[0];
    if (!first) return null;
    const k = kstParts(first);
    return k ? `${k.year}.${k.month}` : null;
  })();
  // 사실 우선: 지역·소개는 실데이터가 있을 때만 (허위 기본값 금지)
  const region = profile?.region || authored[0]?.region?.trim() || null;
  const handleLabel = profile?.handle ?? displayName;
  const bio = profile?.bio ?? null;

  return (
    <PageShell breadcrumb={`발견 › @${displayName}`} column={640}>
      <div className="mx-auto max-w-[640px]">
        {/* 커버 — [1012] 규칙 3 — 파랑 그라데이션 + 격자 무늬(지적도 패턴) → 네이비 단색(어두운 면 = 네이비) */}
        <div className="rise-in relative h-[110px] overflow-hidden rounded-t-lg bg-brand-navy" />

        <div className="rise-in-2 card rounded-t-none border-t-0 px-5 pb-5 max-md:px-3.5 max-md:pb-3.5">
          {/* 아바타 + 이름 + 팔로우 */}
          <div className="-mt-6 flex items-end gap-3">
            {/* [970 · C-41] 아바타 — 올린 사진이 있으면 그것, 없으면 빈 회색 원 대신 이름 첫 글자
                (피드의 데이터 카드처럼 "사진 아님"을 드러낸다) */}
            {profile?.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatarUrl}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                decoding="async"
                className="h-[56px] w-[56px] shrink-0 rounded-full border-[3px] border-bg object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full border-[3px] border-bg bg-brand-navy t-title font-bold text-on-dark"
              >
                {Array.from(displayName.trim())[0] ?? "?"}
              </span>
            )}
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-[6px]">
                <h1 className="t-title text-ink">
                  {displayName}
                </h1>
                <ExpertBadge badge={expertBadge} />
              </div>
              {/* [970 · C-10] 표시 주소가 "naezipnow.com/@닉네임" 이었는데 /@… 라우트는 없어 404 —
                  실제 경로(/u/{handle})로 적는다. [1058] 핸들이 있으면 @핸들 로(주소 /u/핸들 과 같은 값) */}
              <div className="mt-[2px] t-sub text-text-3">
                {profile?.handle ? `@${profile.handle}` : `naezipnow.com/u/${handleLabel}`}
                {region ? ` · ${region}` : ""}
              </div>
            </div>
            {/* 팔로우 실배선 (user_follows).
                [1058] 프로필 행이 없고 공개 노트의 작성자 라벨로만 찾은 사람(아래 else 가지)에게도 로그인한 사람에게까지
                /login 링크를 그렸다 — FollowButton 이 세션·본인 여부를 스스로 가른다(핸들 해석은 서버 /api/me/follows). */}
            <FollowButton handle={profile ? (profile.handle ?? profile.name) : displayName} />
          </div>

          {/* 소개 — 실데이터가 있을 때만 (허위 소개·태그 금지) */}
          {bio && (
            <p className="mt-3 t-body leading-[1.6] text-text-1">{bio}</p>
          )}

          {/* 통계 — 실데이터(공개 노트 수·팔로워·첫 노트 월)만. [1015 · 규칙 M 숨고] 사진·수·활동 기간 순.
              [1015 · 규칙 I] 통계 묶음 = 리퀴드 판(blue)의 격자 → lq-panel 은 행 목록용이라 여기선 타일 그대로 */}
          <div className={`mt-3 grid gap-2 ${firstNoteYm ? "grid-cols-3" : "grid-cols-2"}`}>
            <div className="rounded-lg border border-line bg-bg px-2 py-[10px] text-center">
              <div className="t-section font-bold text-ink">
                {noteCount}
              </div>
              <div className="t-caption text-text-3">공개 노트</div>
            </div>
            <div className="rounded-lg border border-line bg-bg px-2 py-[10px] text-center">
              <div className="t-section font-bold text-ink">
                {followerCount === null ? "—" : followerCount.toLocaleString("ko-KR")}
              </div>
              <div className="t-caption text-text-3">
                {followerCount === null
                  ? followHidden
                    ? "팔로워 (비공개)"
                    : "팔로워 (못 불러옴)"
                  : followingCount === null
                    ? "팔로워"
                    : `팔로워 · 팔로잉 ${followingCount.toLocaleString("ko-KR")}`}
              </div>
            </div>
            {firstNoteYm && (
              <div className="rounded-lg border border-line bg-bg px-2 py-[10px] text-center">
                <div className="t-section font-bold tabular-nums text-ink">{firstNoteYm}</div>
                <div className="t-caption text-text-3">첫 공개 노트</div>
              </div>
            )}
          </div>
        </div>

        {/* 노트 그리드 — 프로필 매칭 시 해당 사용자의 공개 노트 실데이터 */}
        <div className="rise-in-5 mt-4 max-md:mt-3">
          {/* [970 · C-41] "전체 보기 ›" 는 이 사용자의 노트가 아니라 /notes 전체로 갔다 —
              작성자별 목록 화면이 없으므로 링크를 지우고 그리드에 더 많이(GRID_CAP) 싣는다. */}
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-[6px] t-body font-bold text-ink">
              공개 노트
            </h2>
            {noteCount > 0 && (
              <span className="t-sub font-bold text-text-3">{noteCount}편</span>
            )}
          </div>
          {grid.length === 0 && (
            /* [1012] 규칙 6 — 누가 */
            <div className="card px-5 py-8 text-center t-sub text-text-3">
{displayName}님이 공개한 임장노트 없음
            </div>
          )}
          <div className="grid grid-cols-3 gap-[6px]">
            {grid.map((g, i) => {
              const inner = (
                <>
                  {/* [970 · B-06] 네이비 스크림 위 글자 text-surface → text-on-dark(다크에서 안 보였다) — 아래 +N 배지도 같다.
                      [1015 · 규칙 H] 템플릿 썸네일(제목이 그림 안)이면 제목 띠를 겹치지 않는다 */}
                  {!g.template && (
                    <span className="absolute inset-x-0 bottom-0 truncate bg-brand-navy/70 px-2 py-1 t-caption font-bold text-on-dark">
                      {g.title}
                    </span>
                  )}
                  {i === grid.length - 1 && noteCount > grid.length && (
                    <span className="absolute right-[6px] top-[6px] rounded-sm bg-brand-navy/85 chip-pad-tight t-caption font-bold text-on-dark">
                      +{noteCount - grid.length}
                    </span>
                  )}
                </>
              );
              /* [1012] 규칙 3·10 — 사진 없는 타일의 그라데이션 → 회색 단면 */
              const cls = "relative block aspect-square overflow-hidden rounded-lg bg-divider";
              return (
                <Link key={g.id} href={`/notes/${g.id}`} aria-label={`${g.title} 노트 보기`} className={cls}>
                  {/* [970 · C-41] 노트 사진이 있으면 타일에 깐다(없으면 종전 그라디언트) */}
                  {g.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={g.photo}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>

        {/* 차단·숨기기 안내문을 지웠다. "이 사용자 차단·숨기기 — 피드에서 제외되며
            상대에게 알리지 않아요" 라고 적혀 있었는데, 두 가지가 사실이 아니었다:
            (1) 이 화면에는 차단할 수 있는 컨트롤이 없다(문구뿐이다),
            (2) 차단 기능 자체는 모임 채팅방 안에만 있고(/api/chat/blocks) 동네이야기
                피드는 차단 목록을 전혀 보지 않는다 — "피드에서 제외" 는 일어나지 않는다.
            사용자 단위 차단이 실제로 생기면 그때 버튼과 함께 다시 적는다. */}
      </div>
    </PageShell>
  );
}
