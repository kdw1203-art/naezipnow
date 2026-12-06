"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */

import Link from "@/app/components/IntentLink";
import { ConsultButton } from "./ConsultButton";
import { Icon } from "@/app/components/Icon";
import { expertTrustLine } from "@/lib/experts/trust-line";
/* [1012] 규칙 8 — 굵기 3단(400/500/700): 이 파일의 font-bold(800) 를 전부 font-bold(700) 로 내렸다. */

/* 전문가 목록 카드 (953 개편).
   953 전에는 카드 안에 상세 모달이 하나 더 있었다 — 상세 페이지(/town/experts/[id])가
   생긴 뒤로는 같은 내용을 두 번 그리는 셈이라 걷어냈다. 카드는 "고르는 단계"에
   필요한 것만 보여 준다: 누구인지(이름·자격·상호), 어디서(지역), 무엇을(분야),
   믿을 만한지(인증·후기·완료 상담·응답), 그리고 두 동작(상담 신청 / 프로필).
   브랜드: 아바타는 네이비 위 한지 글자, 후기 별은 주홍, CTA 만 나우블루. */

export type ExpertCardData = {
  id: string | null;
  name: string;
  title: string;
  /** 자격 유형 라벨(공인중개사 등) — 카테고리 칩 */
  typeLabel: string;
  initial: string;
  regionLine: string;
  regions: string[];
  tags: string[];
  /** 후기 평균 (reviews>0 일 때만 의미) */
  rating: number;
  reviews: number;
  consultations: number;
  /** 실측 또는 전문가가 적은 응답 안내 — 없으면 null */
  responseLabel: string | null;
  /** [1015] 경력 문자열(전문가가 적은 값) — 이름 아래 신뢰 줄에 쓴다(숨고 카드 순서). 없으면 null */
  experience: string | null;
  introduction: string;
  consultFeeLabel: string;
  verified: boolean;
  /** 실제 상담 가능 여부 (=인증됨) */
  actionable: boolean;
  pendingLabel: string | null;
  organization: string | null;
  brokerRegistrationNo: string | null;
};

export function Stars({ rating, size = 12 }: { rating: number; size?: number }) {
  const full = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-px text-brand-red" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" size={size} className={n <= full ? "" : "opacity-25"} />
      ))}
    </span>
  );
}

export function ExpertCard({ e, index }: { e: ExpertCardData; index: number }) {
  const href = e.id ? `/town/experts/${e.id}` : "/town/experts";
  const intro = e.introduction.trim();
  /* [967 · 26] 이름 아래 신뢰 한 줄 — 카드에 이미 실린 실측(인증·답변 수·응답·후기 수)만.
     예전엔 이 값들이 맨 아래 지표 줄에 흩어져 있어 "누구인지"와 "믿을 만한지"가
     카드의 양 끝으로 갈라져 있었다. 위로 올리고, 아래 줄은 평점 별·상담료만 남긴다
     (같은 숫자를 두 번 적지 않는다). 없는 값은 토막째 빠진다(null 이면 줄도 없다). */
  /* [1229 · 중복] 소유자 "중복 정리" — 이름 옆 "인증" 배지와 이 줄의 "인증 완료", 별 줄 "(4)"와 이 줄의 "후기 4건"이 같은 말이었다.
     이 줄은 배지 · 별 줄이 말하지 않는 것(답변 수 · 응답)만 */
  const trust = expertTrustLine({
    verified: false,
    consultations: e.consultations,
    responseLabel: e.responseLabel,
    reviews: 0,
  });

  /* [1015] 숨고 고수 카드의 정보 순서(사진 · 이름 → 평점·리뷰 수 → 경력 → 고용 수)를 따른다(브리프 규칙 M):
     평점 별과 후기 수를 맨 아래 지표 줄에서 이름 바로 아래로 올리고, 경력을 그 옆에 둔다. 아래 줄은 상담료만.
     새 데이터 없음 — 카드에 이미 실리던 값의 자리만 바꿨다. */
  return (
    <article
      className={`card tile rise-in-${Math.min(index + 1, 6)} flex flex-col gap-3 p-5 max-md:p-3.5`}
    >
      {/* 머리: 아바타 · 이름 · 인증 */}
      <div className="flex items-start gap-3">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-soft t-section text-primary"
          aria-hidden="true"
        >
          {e.initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {e.id ? (
              <Link href={href} className="truncate t-section text-ink no-underline hover:text-primary">
                {e.name}
              </Link>
            ) : (
              <span className="truncate t-section text-ink">{e.name}</span>
            )}
            {e.verified ? (
              <span
                title="자격 서류와 신원 확인을 거쳐 내집나우가 승인한 전문가예요"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-primary-soft chip-pad-tight t-caption font-bold text-primary"
              >
                <Icon name="shield" size={10} /> 인증
              </span>
            ) : (
              e.pendingLabel && (
                <span className="shrink-0 rounded-md border border-line chip-pad-tight t-caption font-semibold text-text-3">
                  {e.pendingLabel}
                </span>
              )
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 t-caption text-text-2">
            {e.reviews > 0 ? (
              <span className="inline-flex items-center gap-1">
                <Stars rating={e.rating} />
                <b className="t-num text-ink">{e.rating.toFixed(1)}</b>
                <span className="text-text-3">({e.reviews})</span>
              </span>
            ) : (
              <span className="text-text-3">후기 아직 없음</span>
            )}
            {e.experience && <span>경력 {e.experience}</span>}
          </div>
          {trust && (
            <p className="mt-0.5 truncate t-caption text-text-2" title={trust}>
              {trust}
            </p>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 t-sub text-text-2">
            <span className="font-bold">{e.typeLabel}</span>
            {e.title && e.title !== e.typeLabel && <span className="text-text-3">· {e.title}</span>}
          </div>
          <div className="truncate t-sub text-text-3">{e.regionLine}</div>
        </div>
      </div>

      {/* 공적으로 조회 가능한 신호 — 값이 있을 때만 */}
      {(e.organization || e.brokerRegistrationNo) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-bg px-2.5 py-1.5 t-caption text-text-2">
          {e.organization && <span className="font-bold text-text-1">{e.organization}</span>}
          {e.brokerRegistrationNo && (
            <span>
              등록번호 <span className="t-num font-semibold">{e.brokerRegistrationNo}</span>
            </span>
          )}
        </div>
      )}

      {/* 소개 두 줄 */}
      {intro && <p className="clamp-2 t-sub text-text-2">{intro}</p>}

      {/* 분야 */}
      {e.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {e.tags.map((t) => (
            <span key={t} className="chip-tag px-2 py-0.5 t-caption">
              {t}
            </span>
          ))}
        </div>
      )}

      {/* 지표 — 실측만. 없는 건 지표처럼 보이지 않게 뺀다.
          [967 · 26] 답변 수·응답 안내·후기 건수는 위 신뢰 한 줄로 올라갔다 — 여기는
          평점 별(값)과 상담료만. */}
      {e.consultFeeLabel !== "—" && (
        <div className="mt-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1 t-caption text-text-3">
          <span>상담료 {e.consultFeeLabel}</span>
        </div>
      )}

      <div className="flex gap-2">
        {e.actionable && e.id ? (
          <>
            {/* [1252 · 6] 카드마다 대표 단추(btn-primary)면 목록에 전문가 수 + "견적 요청"만큼 대표 단추가 섰다(규칙: 화면당 하나) —
                카드 안 "상담 신청"은 채운 보조(btn-soft) · 화면의 대표 단추는 "견적 요청" 하나. 상세 화면([id])의 상담 신청은 그대로 대표 */}
            <ConsultButton expertId={e.id} expertName={e.name} className="btn-soft flex-1 rounded-xl px-3 py-2.5 t-body" />
            <Link href={href} className="btn-secondary flex-1 rounded-xl px-3 py-2.5 text-center t-body no-underline">
              프로필
            </Link>
          </>
        ) : (
          <span className="flex-1 cursor-default rounded-xl border border-line bg-bg px-3 py-2.5 text-center t-body font-semibold text-text-3">
            인증 심사 중 · 상담 대기
          </span>
        )}
      </div>
    </article>
  );
}
