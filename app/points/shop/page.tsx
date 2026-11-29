import Link from "next/link";
import { PageShell } from "@/app/components/PageShell";
import { SectionTabs } from "@/app/components/nav/SectionTabs";
import { POINT_TABS } from "@/app/town/hub-tabs";
import { Icon } from "@/app/components/Icon";
import { safeAuth } from "@/lib/safe-auth";
import { getBalance } from "@/lib/points/ledger";
import { ErrorState } from "@/app/components/ui/EmptyState";
import { logger } from "@/lib/log";
import { SPEND_ITEMS, POINTS_GRATUITOUS_NOTICE } from "@/lib/points/catalog";
import { ShopClient } from "./ShopClient";
import { buildPageMetadata } from "@/lib/seo/page-metadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* [970 · C-25] 접미 없던 제목을 buildPageMetadata 경유(`| 내집나우` 자동)로 + description.
   비로그인에게도 열린 공개 페이지(robots allow · 사이트맵 수록)라 canonical 도 같이 붙는다. */
export const metadata = buildPageMetadata({
  title: "포인트 상점",
  description:
    "활동으로 쌓은 포인트를 매물 상단 노출·닉네임 꾸미기 같은 서비스 내 혜택으로 교환해요. 현금 전환·구매는 안 돼요.",
  path: "/points/shop",
});

/* ── 비로그인 안내 (상품은 미리보기로 노출) ── */
function GuestView() {
  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-3">
      <div className="rise-in ai-panel flex flex-col items-center gap-2 rounded-3xl px-5 py-8 text-center">
        <div className="text-2xl"><Icon name="shopping-bag" size={24} /></div>
        {/* [1028 · 제안 5] 권유 제목("교환하세요")·설명 부제 → "~하려면 로그인이 필요해요" + 교환 품목 명사 한 줄(아래 목록과 같은 품목) */}
        <div className="mt-1 t-section font-bold text-white">
          로그인 필요 · 교환
        </div>
        <div className="text-xs leading-[1.6] text-ai-muted">
          매물 상단 노출 · 동네이야기 추천글 · 닉네임 효과
        </div>
        <Link
          href="/login?callbackUrl=/points/shop"
          className="btn-primary mt-3 rounded-lg px-6 py-2.5 t-body"
        >
          로그인하고 포인트 보기
        </Link>
      </div>

      <div className="rise-in-1 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SPEND_ITEMS.map((item) => (
          <div key={item.key} className="card rounded-2xl p-5 opacity-80">
            <div className="t-body font-bold text-ink">
              {item.label}
              {item.season && (
                <span className="ml-1.5 align-middle rounded-full bg-warning-soft px-2 py-0.5 t-caption font-bold text-warning">
                  {item.season} 한정
                </span>
              )}
            </div>
            <div className="mt-1 t-sub leading-[1.5] text-text-3">
              {item.desc}
            </div>
            <div className="mt-3 t-section font-bold text-primary">
              {item.cost.toLocaleString("ko-KR")}P
            </div>
          </div>
        ))}
      </div>
      <p className="rise-in-3 rounded-xl bg-[rgba(0,0,0,.03)] px-4 py-3 t-sub leading-[1.7] text-text-3">
        {POINTS_GRATUITOUS_NOTICE}
      </p>
    </div>
  );
}

/* [1082] 정적 216쪽 중 유일하게 h1 이 없던 화면(운영 실측 — 로그인 전 화면이 크롤된다) — 세 분기 모두 같은 제목 한 줄 */
/* [1215 · 7 · 42] 경로 줄("포인트 상점")은 제목과 같은 말이라 뺐다 — 포인트 묶음(지갑 · 상점 · 퀴즈 · 친구 초대) 탭 줄이 길을 잇는다 */
function ShopTitle() {
  return (
    <div className="mx-auto mb-3 w-full max-w-[720px]">
      <h1 className="t-title text-ink">포인트 상점</h1>
      <SectionTabs tabs={POINT_TABS} current="/points/shop" label="포인트" className="mt-2" />
    </div>
  );
}

export default async function PointsShopPage() {
  const session = await safeAuth();
  const email = session?.user?.email;

  if (!email) {
    return (
      <PageShell>
        <ShopTitle />
        <GuestView />
      </PageShell>
    );
  }

  /* 잔액 조회가 실패하면 예전에는 0 이 내려와 상점 상단에 "0 P" 가 사실처럼
     찍혔다. 가진 사람에게 없다고 말하는 셈이고, 그 상태로 구매를 누르면
     "포인트가 부족해요" 까지 따라온다. 못 읽었으면 못 읽었다고 쓴다. */
  const loaded = await getBalance(email).then(
    (balance) => ({ ok: true as const, balance }),
    (err: unknown) => {
      logger.error("[points/shop] 잔액 조회 실패", err);
      return { ok: false as const, cause: err instanceof Error ? err.message : String(err) };
    },
  );

  if (!loaded.ok) {
    return (
      <PageShell>
        <ShopTitle />
        <div className="mx-auto w-full max-w-[720px]">
          <ErrorState
            /* [1028 · 제안 3] 오류 문구 표준 — 실패한 것(보유 포인트 조회)만 말한다 */
            title="보유 포인트 불러오기 실패"
            desc="잠시 후 다시 시도해 주세요."
            cause={loaded.cause}
            action={{ label: "포인트 안내로 이동", href: "/points" }}
          />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <ShopTitle />
      <ShopClient initialBalance={loaded.balance} />
      {/* [992 · A1] "자료실 유료 리포트도 포인트로 구매" 배너 제거 — 자료실(/town/library)은 보관(비노출) */}
      {/* 무상성 고지 — PG 심사·소비자 오인 방지 공용(단일 출처) */}
      <p className="mx-auto mt-4 w-full max-w-[720px] rounded-xl bg-[rgba(0,0,0,.03)] px-4 py-3 t-sub leading-[1.7] text-text-3">
        {POINTS_GRATUITOUS_NOTICE}
      </p>
    </PageShell>
  );
}
