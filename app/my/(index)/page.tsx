/* [1025 · 결정·비서] 마이 화면에 /decide · /my/assistant 진입 링크(게스트 메뉴 1줄 + 로그인 허브 아래 카드 2줄).
   [1218 · 41] 결정 카드(/decide · 30일 방문 약 3회)는 마이 메뉴(게스트 목록 · 「내 분석」)에서 뺐다 — 화면(/decide)은 그대로. */
import { MyHomeBrief } from "../MyHomeBrief";
import Link from "@/app/components/IntentLink";
import { isPaidPlan } from "@/lib/subscriptions/labels";
import { ShellTitle } from "@/app/components/PageShell";
import { safeAuth } from "@/lib/safe-auth";
import { claimGuestPayments } from "@/lib/payments/guest-claim";
import { loadMeProfile } from "@/lib/me/profile";
import { getExpertStatus } from "@/lib/experts/is-verified";
import { expertBadgeText } from "@/lib/experts/taxonomy";
import { getBalance } from "@/lib/points/ledger";
import {
  getNote,
  listNotes,
  inspectionAverageScore,
  type InspectionNote,
} from "@/lib/inspection/store-db";
import { listBookmarks } from "@/lib/bookmarks/store";
import { getPost } from "@/lib/posts-store";
import { postHref } from "@/lib/town/post-href";
import { listMyPurchases } from "@/lib/report-purchases/store-db";
import { getReport } from "@/lib/reports/store-db";
import { listAlertSubscriptions } from "@/lib/alerts/subscriptions";
import { listSavedSearches } from "@/lib/saved-search/store";
import { countWatchlist } from "@/lib/watchlist/store-db";
import { countRunsTotal } from "@/lib/ai/presets-store";
import { listRecentComplexes } from "@/lib/recent-complexes/store";
import { complexHrefFromId } from "@/lib/seo/complex-slug";
import { getVerifiedOnboarding } from "@/app/api/me/onboarding/verify";
import { getServiceSupabase } from "@/lib/supabase/service";
import { logger } from "@/lib/log";
import { getUsageSummary } from "@/lib/subscriptions/usage-summary";
import { loadBillingHistory } from "@/lib/subscriptions/billing-history";
import { getLiveSubscriptionByEmail, toPublic } from "@/lib/payments/billing-store";
import type { ProfilePlanTier } from "@/lib/subscriptions/labels";
import { GuestGate } from "@/app/components/GuestGate";
import { formatKstDate } from "@/lib/format/kst";
import {
  buildActivitySummary,
  loaded,
  nextOnboardingStep,
  recentComplexCards,
  sectionState,
  toLoaded,
  type Loaded,
} from "@/lib/me/my-hub";
import { noteCoverUrl } from "@/lib/notes/cover/resolve";
import { buildMyActivity } from "@/lib/me/my-activity";
import { MyHubView, type MyHubData, type MyHubNote } from "../MyHubView";
import { MilestonePopup } from "../MilestonePopup";
import { loadMyGroupLine } from "@/lib/groups/club-store";
import { scheduleLine } from "@/lib/groups/club";
import { milestoneMessage, tenureMarkRecent } from "@/lib/me/milestones";
import { loadActivityStats } from "@/lib/me/milestone-stats";
import { FollowedAuthorsNotes } from "../FollowedAuthorsNotes";
import { DeviceNotesCard } from "../DeviceNotesCard";
import { signupHref } from "@/lib/nav/start-steps";
import { isWebPushConfigured } from "@/lib/push/vapid";
import { PushOffLine } from "../PushOffLine";

/* 마이 허브 — 프로필·활동 요약·임장노트·관심·구독·포인트를 한 화면에.
   [1006] 이 파일은 **로더**만이다: 실데이터(서버)를 읽어 MyHubData(평범한 JSON)로 만들고
   MyHubView 가 그린다. 로더마다 실패(ok:false)·0건·n건을 구분해 넘긴다 — 실패를 빈
   배열로 누르면 "없어요" 가 되고, 그건 거짓이다.
   포인트 내역 전체는 /my/points, 구독 관리는 /my/subscription, 설정은 /my/settings. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = {
  title: "마이 | 내집나우",
  description:
    "내집나우 마이페이지 · 내 활동 요약 · 임장노트 · 관심 단지 · 저장한 노트 · 알림 구독 · 구독 상태 · 포인트",
  /* [1055] 개인 화면 — 다른 /my/* 와 같이 noindex(robots.txt disallow 만으로는 링크된 주소가 "제목 없는 결과"로 색인될 수 있다) */
  robots: { index: false, follow: false },
};

/* ── 표시 헬퍼 ── */
function noteScore(n: InspectionNote): number {
  return Math.round(inspectionAverageScore(n.scores) * 20);
}
function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[2]}.${m[3]}` : iso || "-";
}
function toHubNote(n: InspectionNote, mine: boolean): MyHubNote {
  return {
    id: n.id,
    title: n.aptName?.trim() || n.title,
    meta: mine
      ? `방문 ${shortDate(n.visitDate)} · ${n.isPublic ? "공개" : "비공개"}`
      : `${n.authorLabel?.trim() || "임장러"} · ${shortDate(n.visitDate)}`,
    score: noteScore(n),
    region: n.region,
    /* [1015 · 규칙 H] 목록 썸네일 — 커버 규칙 한 곳(lib/notes/cover/resolve). 정사각 44px 자리. */
    cover: noteCoverUrl(n),
  };
}

/** [1168] 함께한 기록 팝업 — 가입 뒤 일주일 · 한 달 · 6개월 · 1년이 된 주에만. 곁다리라 실패하면 띄우지 않는다. */
async function loadMilestone(email: string, name: string) {
  const sb = getServiceSupabase();
  if (!sb) return null;
  try {
    const { data } = await sb.from("app_users").select("created_at").eq("email", email.trim().toLowerCase()).maybeSingle();
    const mark = tenureMarkRecent(data?.created_at ? String(data.created_at) : null, Date.now());
    if (!mark) return null;
    const stats = await loadActivityStats(email);
    const m = milestoneMessage(mark.id, name, stats);
    return {
      markId: mark.id,
      title: m.title,
      href: m.href,
      cta: m.cta,
      cells: [
        { label: "임장노트", value: `${stats.notes}개` },
        { label: "AI 분석", value: `${stats.analyses}회` },
        { label: "관심 단지", value: `${stats.watchlist}곳` },
        { label: "모임", value: `${stats.groups}곳` },
      ],
    };
  } catch {
    return null;
  }
}

/** 일회성 결제·포인트 교환 플랜의 만료 시각 — 구독 카드 표기용 (자동결제 구독은 null) */
async function loadPlanExpiresAt(email: string): Promise<string | null> {
  const sb = getServiceSupabase();
  if (!sb) return null;
  try {
    const { data } = await sb
      .from("app_users")
      .select("plan_expires_at")
      .eq("email", email.trim().toLowerCase())
      .maybeSingle();
    return data?.plan_expires_at ? String(data.plan_expires_at) : null;
  } catch {
    return null;
  }
}

/** [1056 · C1 → 1059] 저장한 노트 — 1056 은 저장 기능 자체가 없어 0건으로 말했다. [1059] 노트 저장(프로필 설정 jsonb)이 생겨
    listBookmarks(email, "note") 로 읽는다(최신 10건). 공개가 풀렸거나 지워진 노트는 자연 제외(getNote null · 비공개).
    조회 실패는 ok:false — 빈 배열로 누르면 "없음"이 되고, 그건 거짓이다. */
async function loadSavedNotes(email: string): Promise<Loaded<InspectionNote[]>> {
  try {
    const bms = await listBookmarks(email, "note");
    const ids = Array.from(new Set(bms.map((b) => b.targetId))).slice(0, 10);
    const resolved = await Promise.all(ids.map((id) => getNote(id).catch(() => null)));
    return loaded(resolved.filter((n): n is InspectionNote => n !== null && n.isPublic));
  } catch (e) {
    logger.error("[my] 저장한 노트 조회 실패", e);
    return { ok: false };
  }
}

type SavedPost = { id: string; title: string; href: string; meta: string };

/** [1056 · C2] 저장한 글(동네 글 북마크 type=post, PostInteractions 가 만든다) — 어디에도 목록이 없었다.
    여기엔 3건만(전체는 /my/watchlist?tab=saved). 조회 실패는 ok:false — 빈 배열로 누르면 "없음"이 되고, 그건 거짓이다. */
async function loadSavedPosts(email: string): Promise<Loaded<SavedPost[]>> {
  try {
    const bms = await listBookmarks(email, "post");
    const ids = Array.from(new Set(bms.map((b) => b.targetId))).slice(0, 3);
    const resolved = await Promise.all(ids.map((id) => getPost(id).catch(() => null)));
    return loaded(
      resolved
        .filter((p): p is NonNullable<typeof p> => p !== null)
        .map((p) => ({
          id: p.id,
          title: p.title,
          href: postHref(p),
          meta: [p.district || p.city, shortDate(p.createdAt)].filter(Boolean).join(" · "),
        })),
    );
  } catch (e) {
    logger.error("[my] 저장한 글 조회 실패", e);
    return { ok: false };
  }
}

/** 구매한 리포트 — 재열람 진입점. 제목은 리포트에서 되짚는다(최대 6건). */
async function loadMyPurchasedReports(
  email: string,
): Promise<Loaded<{ id: string; title: string; amount: number; at: string }[]>> {
  try {
    const purchases = (await listMyPurchases(email.trim().toLowerCase())).slice(0, 6);
    const items = await Promise.all(
      purchases.map(async (p) => {
        const r = await getReport(p.reportId).catch(() => null);
        return {
          id: p.reportId,
          title: r?.title ?? "삭제된 리포트",
          amount: p.amount,
          at: shortDate(p.purchasedAt),
        };
      }),
    );
    return loaded(items);
  } catch (e) {
    logger.error("[my] 구매 리포트 조회 실패", e);
    return { ok: false };
  }
}

/* ── 비로그인 안내 — 공용 GuestGate(h1 포함) ── */
function GuestView() {
  const menu = [
    /* [1218 · 41] 결정 카드 줄 제거(게스트 메뉴) — /decide 는 그대로 */
    { label: "포인트 상점", href: "/points/shop" },
    { label: "구독 · 멤버십", href: "/subscription" },
    { label: "고객센터", href: "/support" },
  ];
  return (
    <>
    {/* [1218 · 39] 이 기기에 저장한 노트(가입 전) — 로그인 카드 위. 0편이면 아무것도 그리지 않는다(클라이언트 · 마운트 뒤) */}
    <DeviceNotesCard signupHref={signupHref("/my")} />
    <GuestGate
      /* [1028 · 제안 5] 권유 제목·설명 → "로그인이 필요해요" + 이 화면에 있는 것 명사 한 줄 */
      title="로그인 필요"
      desc="임장노트 · 관심 단지 · 포인트 · 구독 관리"
      pathname="/my"
    >
      <div className="rise-in-1 card flex flex-col rounded-lg px-4 py-0.5">
        {menu.map((m, i, arr) => (
          <Link
            key={m.label}
            href={m.href}
            className={`flex justify-between py-[13px] t-body font-semibold text-text-1 no-underline ${
              i < arr.length - 1 ? "border-b border-divider" : ""
            }`}
          >
            <span>{m.label}</span>
            <span className="text-text-3">›</span>
          </Link>
        ))}
      </div>
    </GuestGate>
    </>
  );
}

export default async function MyPage() {
  const session = await safeAuth();

  if (!session?.user?.email) {
    return (
      <>
        {/* [1217 · 테마 통일] 비회원도 로그인한 사람과 같은 머리(제목 "마이" · t-title) — 예전엔 작은 경로 글자만 있었다.
            로그인 안내 카드(GuestGate)가 h1 을 가지므로 제목은 h2 */}
        <ShellTitle as="h2">마이</ShellTitle>
        <GuestView />
      </>
    );
  }

  const email = session.user.email;
  /* [1001] 비회원으로 결제한 주간권이 이 이메일에 대기 중이면 여기서 연결한다(선점 UPDATE, 중복 적용 없음) */
  await claimGuestPayments(email).catch(() => 0);

  const warn = (where: string) => (e: unknown) => logger.error(`[my] ${where} 조회 실패`, e);

  /* 로더는 전부 Loaded 로 — 하나가 실패해도 화면 전체가 죽지 않고, 그 칸만 "실패" 로 말한다 */
  const [
    profile,
    ledger,
    notesLoaded,
    savedNotesLoaded,
    savedPostsLoaded,
    purchasedLoaded,
    alertsLoaded,
    watchlistCount,
    analysesCount,
    recentLoaded,
    expert,
    onboarding,
    planExpiresAt,
    milestone,
    myGroup,
    savedSearchesLoaded,
  ] = await Promise.all([
    loadMeProfile(email, {
      name: session.user.name,
      plan: (session.user as { plan?: string }).plan,
      role: (session.user as { role?: string }).role,
    }),
    toLoaded(getBalance(email), warn("포인트")),
    toLoaded(listNotes(email), warn("내 노트")),
    loadSavedNotes(email),
    loadSavedPosts(email),
    loadMyPurchasedReports(email),
    toLoaded(listAlertSubscriptions(email), warn("알림 구독")),
    toLoaded(countWatchlist(email), warn("관심 단지 개수")),
    toLoaded(countRunsTotal(email), warn("AI 분석 횟수")),
    toLoaded(listRecentComplexes(email, 8), warn("최근 본 단지")),
    getExpertStatus(email),
    // 온보딩 진행은 저장된 신고값이 아니라 실데이터 서버 판정 (완주 200P 도 여기서 멱등 지급)
    getVerifiedOnboarding(email),
    loadPlanExpiresAt(email),
    loadMilestone(email, session.user.name ?? ""),
    loadMyGroupLine(email).catch(() => null),
    /* [1213 간결 · 9] 첫 화면 "저장 조건" 칸의 개수 — 설정 → 알림 → 저장 조건(4탭) 대신 허브에서 바로 */
    toLoaded(listSavedSearches(email), warn("저장 검색")),
  ]);

  /* 구독 카드에 결제 사실을 붙인다 — 자동결제면 다음 결제일·금액, 아니면 최근 결제 1건. */
  const [autopayLoaded, lastPaymentLoaded] = await Promise.all([
    profile.plan === "free"
      ? Promise.resolve(null)
      : getLiveSubscriptionByEmail(email.trim().toLowerCase()).then(
          (s) => (s ? toPublic(s) : null),
          () => null,
        ),
    profile.plan === "free"
      ? Promise.resolve(null)
      : loadBillingHistory(email, 5).then(
          (h) => (h.ok ? (h.payments.find((p) => p.status === "paid") ?? null) : null),
          () => null,
        ),
  ]);

  /* 무료 가치 카운터(AI 분석 월 사용량). 실패하면 null → 사용량 카드가 빠진다(기록은 남긴다). */
  const usage = await getUsageSummary(email, profile.plan as ProfilePlanTier).then(
    (u) => u,
    warn("사용량 요약"),
  );
  const aiUsage = usage?.items.find((i) => i.key === "ai_analysis") ?? null;

  const paid = isPaidPlan(profile.plan);
  const nearLimit = (usage?.items ?? [])
    .filter((i) => i.limit !== null && i.limit > 0 && i.used / i.limit >= 0.8)
    .map((i) => ({ label: i.label, used: i.used, limit: i.limit as number }));

  /* 세션 role 기준 — auth.ts 의 jwt 콜백이 app_users.role 을 매 요청 동기화한다 */
  const isAdminViewer = (session.user as { role?: string }).role === "admin";
  const name = profile.name?.trim() || email.split("@")[0] || "회원";

  /* 자동결제 상태 → 구독 카드 문구·행동 */
  const suspended = autopayLoaded?.status === "suspended" ? autopayLoaded : null;
  const relinkHref = suspended
    ? `/subscription/billing?tier=${suspended.plan}&billing=${suspended.billing}&mode=card`
    : null;
  /* 만료일은 app_users.plan_expires_at (일회성 결제·포인트 교환 경로).
     자동결제 구독은 next_charge_at 이 기준이라 만료일 대신 다음 결제일을 말한다. */
  /* [1015 · 규칙 D] 권유문("업그레이드하면 … 무제한이에요" — 집행되지 않는 약속이기도 했다: 플러스 AI 분석은 월 50회)을
     뺐다. 무료 플랜은 빈 줄(카드에 "현재 플랜 · 무료" + 버튼만). 나머지는 사실 한 줄. */
  const subscriptionLine =
    profile.plan === "free"
      ? ""
      : autopayLoaded && autopayLoaded.status === "active"
        ? `다음 결제 ${autopayLoaded.nextChargeAt ? formatKstDate(autopayLoaded.nextChargeAt) : "—"} · ${autopayLoaded.amount.toLocaleString("ko-KR")}원/${autopayLoaded.billing === "annual" ? "년" : "월"} 자동결제`
        : suspended
          ? "카드 결제 실패로 자동결제가 멈춰 있습니다. 카드를 다시 등록해 주세요."
          : planExpiresAt
            ? `${formatKstDate(planExpiresAt)}까지 이용 · 이후 무료 플랜 전환`
            : "결제 내역 · 해지 · 환불 접수는 구독 관리에서";

  const notes = notesLoaded.ok ? notesLoaded.value : [];
  const savedCount: Loaded<number> = savedNotesLoaded.ok
    ? loaded(savedNotesLoaded.value.length)
    : { ok: false };

  const data: MyHubData = {
    groupLine: myGroup
      ? {
          href: myGroup.next ? `/town/groups/${myGroup.groupId}?tab=schedule` : myGroup.groupCount === 1 ? `/town/groups/${myGroup.groupId}` : "/town/groups",
          label: `내 모임 ${myGroup.groupCount}곳`,
          detail: myGroup.next ? scheduleLine({ ...myGroup.next, place: myGroup.next.title, maxMembers: 0, attendeeCount: 0 }).replace(/ · 0\/0명$/, "") : "모임 보기",
        }
      : null,
    name,
    avatarUrl: profile.avatarUrl ?? null,
    plan: profile.plan,
    isAdminViewer,
    paid,
    profileInitial: { name: profile.name, primaryRegion: profile.primaryRegion ?? null },
    summary: buildActivitySummary({
      notes: notesLoaded.ok ? loaded(notes.length) : { ok: false },
      watchlist: watchlistCount,
      savedNotes: savedCount,
      analyses: analysesCount,
      points: ledger,
    }),
    ledger,
    nextStep: onboarding.isComplete ? null : nextOnboardingStep(onboarding.completedSteps),
    nearLimit,
    recent: sectionState(
      recentLoaded.ok ? loaded(recentComplexCards(recentLoaded.value, complexHrefFromId)) : { ok: false },
    ),
    notes: sectionState(
      notesLoaded.ok ? loaded(notes.map((n) => toHubNote(n, true))) : { ok: false },
      4,
    ),
    notesTotal: notesLoaded.ok ? notes.length : null,
    noteRegions: notes.map((n) => n.region),
    watchlistCount,
    savedNotes: sectionState(
      savedNotesLoaded.ok ? loaded(savedNotesLoaded.value.map((n) => toHubNote(n, false))) : { ok: false },
      3,
    ),
    savedSearchCount: savedSearchesLoaded.ok ? loaded(savedSearchesLoaded.value.length) : { ok: false },
    alerts: sectionState(
      alertsLoaded.ok
        ? loaded(alertsLoaded.value.map((a) => ({ id: a.id, type: a.type, value: a.value })))
        : { ok: false },
    ),
    /* 정상 조회 + 0건이면 섹션 자체를 그리지 않는다(구매는 드문 일이라 빈 줄이 소음) */
    purchased:
      purchasedLoaded.ok && purchasedLoaded.value.length === 0 ? null : sectionState(purchasedLoaded),
    expert: {
      isVerified: expert.isVerified,
      isBroker: expert.isBroker,
      brokerNo: expert.brokerNo ?? null,
      /* [1047] 인증 마크 문구 · 프로필 링크 */
      badgeText: expert.isVerified ? expertBadgeText(expert.category) : null,
      expertId: expert.expertId ?? null,
    },
    subscription: {
      line: subscriptionLine,
      lastPayment: lastPaymentLoaded
        ? {
            at: lastPaymentLoaded.paidAt ? formatKstDate(lastPaymentLoaded.paidAt) : "—",
            amount:
              lastPaymentLoaded.amount != null
                ? `${lastPaymentLoaded.amount.toLocaleString("ko-KR")}원`
                : "—",
          }
        : null,
      relinkHref,
    },
    aiUsage: aiUsage ? { lifetime: Boolean(aiUsage.lifetime), used: aiUsage.used, limit: aiUsage.limit } : null,
    /* [1049] 사용량 표 · 월별 기록 막대 — 이미 읽은 값으로만(추가 조회 0) */
    usage: usage
      ? usage.items.map((i) => ({
          key: String(i.key),
          label: i.label,
          used: i.used,
          limit: i.limit,
          ...(i.lifetime ? { lifetime: true } : {}),
          /* [1052] 줄마다 기간(이번 달 · 누적 · 보유)과 월 초기화 날짜 */
          ...(i.period ? { period: i.period } : {}),
          ...(i.resetsAt ? { resetsAt: i.resetsAt } : {}),
        }))
      : null,
    activity: notesLoaded.ok
      ? buildMyActivity(
          notes.map((n) => {
            const avg = inspectionAverageScore(n.scores);
            return { date: n.visitDate || n.createdAt, score100: avg > 0 ? Math.round(avg * 20) : null, isPublic: n.isPublic };
          }),
          new Date().toISOString(),
        )
      : null,
  };

  return (
    <>
      <ShellTitle>마이</ShellTitle>
      {/* [1219 · 38] 앱 알림이 꺼져 있을 때만 맨 위 한 줄 → 설정 › 알림(클라이언트 · 마운트 뒤 · 서버 푸시가 켜진 배포에서만) */}
      <PushOffLine configured={isWebPushConfigured()} />
      {milestone && <MilestonePopup {...milestone} />}
      {/* [1122 · 마이 정리] 격자 밖에 전폭으로 붙던 세 칸(저장한 글 · 팔로우 새 노트 · 내 분석)을 2열 격자 안으로 —
          왼쪽(활동) 끝 = 저장한 글 · 팔로우 / 오른쪽(관리) = 내 분석이 "더 보기" 위. 화면이 한 덩어리로 읽힌다 */}
      <MyHubView
        data={data}
        leftExtra={
          <>
      {/* [1131] 홈에서 옮겨 온 묶음 — 내 관심 지역 칩 · 내 관심단지 주간 브리핑 */}
      <MyHomeBrief />
      {/* [1056 · C2] 저장한 글 — 동네 글의 "저장"(북마크 type=post)이 어디에도 모이지 않았다. 3건 + 전체(/my/watchlist?tab=saved). */}
      {/* [1209] 저장한 글이 없으면 칸을 그리지 않는다(관심 단지 대시보드 "저장" 탭이 같은 목록) */}
      {!(savedPostsLoaded.ok && savedPostsLoaded.value.length === 0) && (
      <section className="card rounded-lg px-4 py-3" aria-label="저장한 글">
        <div className="flex items-center justify-between gap-3">
          <span className="t-caption font-bold text-text-3">저장한 글</span>
          <Link
            href="/my/watchlist?tab=saved"
            className="tap-line inline-flex min-h-[40px] shrink-0 items-center t-sub font-bold text-primary no-underline md:min-h-6"
          >
            전체 보기 ›
          </Link>
        </div>
        {!savedPostsLoaded.ok ? (
          <p className="m-0 mt-1 t-sub text-text-2">저장한 글 불러오기 실패 · 잠시 후 다시</p>
        ) : savedPostsLoaded.value.length === 0 ? (
          <p className="m-0 mt-1 t-body font-bold text-ink">저장한 글 없음</p>
        ) : (
          <ul className="m-0 mt-1 flex list-none flex-col divide-y p-0" data-tone="plain">
            {savedPostsLoaded.value.map((p) => (
              <li key={p.id}>
                <Link href={p.href} className="flex min-h-10 flex-col justify-center py-2 no-underline">
                  <span className="block truncate t-body font-semibold text-text-1">{p.title}</span>
                  <span className="block t-caption text-text-3">{p.meta}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}
      {/* [1057 · C2] 팔로우한 작성자의 새 노트 — 피드 API 는 있었으나 어느 화면도 그리지 않았다. 5건 · 자기 조회·자기 상태(서버 컴포넌트) */}
      <FollowedAuthorsNotes email={email} />
          </>
        }
        rightExtra={
          <>
      {/* [1025 · 결정·비서] 진입 링크 두 줄 — 헤더는 통합자 영역이라 여기(마이)에만 */}
      {/* [1121 · 기능 통폐합 3단계] 「내 분석」 한 칸 — AI 비서 · AI 분석 기록 · 결정 카드(예전엔 비서는 여기, 분석 기록은 포인트 칸 안에 흩어져 있었다).
          AI 도구 실행 입구는 AI 분석 허브(에이전트 포함) 하나 */}
      <section className="card rounded-lg px-4 py-0.5" aria-label="내 분석">
        <p className="m-0 pt-3 t-caption font-bold text-text-3">내 분석</p>
        <ul className="m-0 flex list-none flex-col divide-y p-0" data-tone="plain">
          {[
            { label: "AI 비서", sub: "이번 주 자동 알림 · 임장 일정 · 감시 목록", href: "/my/assistant" },
            { label: "AI 분석 기록", sub: "실행한 분석 다시 보기", href: "/my/analyses" },
            /* [1218 · 41] 결정 카드 줄 제거 — /decide 는 그대로 */
          ].map((m) => (
            <li key={m.href}>
              <Link href={m.href} className="flex min-h-10 items-center justify-between gap-3 py-[13px] no-underline">
                <span>
                  <span className="block t-body font-semibold text-text-1">{m.label}</span>
                  <span className="block t-caption text-text-3">{m.sub}</span>
                </span>
                <span className="text-text-3">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
          </>
        }
      />
    </>
  );
}
