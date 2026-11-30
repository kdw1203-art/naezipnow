"use client";

import { FooterNote } from "@/app/components/FooterNote";
import { Switch } from "@/app/components/ui/Switch";
import { useTheme } from "next-themes";
import { suppressThemeTransitions } from "@/app/components/theme-transition";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "@/app/components/IntentLink";
/* [1103 · 번들] signOut(next-auth/react · 5.5KB 조각)은 탈퇴 접수 뒤 한 번만 부른다 — 그때 받는다(DeleteAccountSection).
   PageShell 은 서버 page.tsx 가 감싼다 — 여기서 import 하면 서버 조각인 푸터(사업자 고지 · 링크 목록 7.8KB)까지 클라이언트 번들에 실렸다. */
import { useToast } from "@/app/components/toast/use-toast";
import { DELETE_CONFIRM_WORD, DELETE_GRACE_DAYS } from "@/lib/account/deletion";
import { useUnsavedGuard } from "@/lib/client/use-unsaved-guard";
import { hasSession } from "@/lib/client/has-session";
import type { ProfileEditSheet as ProfileEditSheetComponent } from "../ProfileEditSheet";
import type { ProfileInitial } from "../profile-fields";
import { InitialAvatar } from "../InitialAvatar";
import { shouldShowSaveToast } from "./save-toast";
import { settingsTabFromQuery } from "./settings-tab";
import { formatKstDate } from "@/lib/format/kst";
/* [1026c · 번들] 표시·기록 탭과 푸시 구독은 그 탭을 열 때만 필요하다 — 첫 로드에서 뗀다
   (배포 빌드 /my/settings 496KB > 미등재 상한 495KB 로 1026b 배포가 멈췄다. 예산은 올리지 않는다). */
import nextDynamic from "next/dynamic";
const RecordPrefsTab = nextDynamic(() => import("./RecordPrefsTab").then((m) => m.RecordPrefsTab), {
  ssr: false,
  loading: () => <div aria-busy="true" className="card h-40 rounded-2xl" />,
});
/* [1040] 비밀번호 변경 줄 — 펼치기 전에는 글자 한 줄이면 되므로 폼(강도 규칙·Caps Lock)을 뒤로 미룬다.
   이 화면은 번들 상한(미등재 495KB) 바로 아래라 정적 import 하면 넘는다(499KB 실측). 받아 오는 동안은 같은 모양의 줄. */
const PasswordChangeRow = nextDynamic(() => import("./PasswordChange").then((m) => m.PasswordChangeRow), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-between border-b border-divider py-3 t-body font-semibold text-text-1">
      <span>비밀번호 변경</span>
      <span className="t-sub text-text-3">›</span>
    </div>
  ),
});
const PushSubscribe = nextDynamic(() => import("@/components/PushSubscribe").then((m) => m.PushSubscribe), {
  ssr: false,
  loading: () => <div aria-busy="true" className="h-10" />,
});
import { AccountFactsCards } from "./AccountFacts";

/* 설정 — 진짜 설정만 유지, 네비게이션성 항목 제거.
   섹션([1218 · 42] 세 묶음): 계정(프로필·비밀번호·구독·연결된 로그인·가입일·데이터 내보내기·개인정보·로그아웃·탈퇴) ·
   알림 · 화면(테마 · [1006] 면적 단위·노트 기본 공개·퀵 기록·투자자 역할 — RecordPrefsTab).
   저장되는 토글만 실배선(/api/me/notification-prefs · /api/me/consents · /api/me/preferences),
   저장 API 없는 항목은 지어내지 않고 링크·정직한 안내로 대체. [1000] 데이터 내보내기는
   /api/me/export 로 실제 동작. */

/**
 * 이 서버가 실제로 **보낼 수 있는 채널**. 서버 컴포넌트(page.tsx)가 env 를 보고 넘긴다.
 *
 * 2026-07-28: 이 화면에는 푸시 알림 토글이 8개 있었는데 운영에는 VAPID 키가 없었다.
 * 토글은 저장까지 정상으로 되고(=초록불이 켜지고) 알림만 영영 오지 않는다. 로그인
 * 화면의 소셜 버튼과 같은 부류인데, 그쪽은 눌러 보면 에러라도 나서 알 수 있었던 반면
 * 이건 **틀렸다는 걸 알 방법이 사용자에게 없다**. 그래서 더 나쁘다.
 *
 * 원칙: 지금 보낼 수 없는 채널은 설정 줄을 그리지 않는다. 키가 들어오면 다시 나타난다.
 */
export type NotifyChannels = {
  /** Resend 설정됨 — 알림 메일이 실제로 나감 */
  email: boolean;
  /** VAPID 공개키+개인키 둘 다 있음 — 웹 푸시가 실제로 나감 */
  push: boolean;
  /** NCP SENS 설정됨 — 가격 알림 문자가 실제로 나감 */
  sms: boolean;
};

/* [1218 · 42] 네 탭(계정 · 표시·기록 · 알림 · 개인정보) → 세 묶음(계정 · 알림 · 화면). 항목·동작은 그대로, 묶음만 바꿨다.
   계정 = 프로필 · 비밀번호 · 구독 · 연결된 로그인 · 내보내기 · 개인정보(선택 동의 · 노트 공개 범위 · 처리방침) · 로그아웃 · 탈퇴
   알림 = 알림함 · 이메일 · 푸시 · 문자(그대로)
   화면 = 화면 테마(계정에서 옮김) · 표시·기록 기본값(면적 단위 · 노트 기본 공개 · 퀵 기록 · 투자자 역할 — RecordPrefsTab) */
type TabKey = "account" | "notification" | "display";

const TABS: { key: TabKey; label: string }[] = [
  { key: "account", label: "계정" },
  { key: "notification", label: "알림" },
  { key: "display", label: "화면" },
];

/* /api/me/notification-prefs 의 실제 컬럼과 1:1 매핑 (마케팅은 개인정보 탭에서 별도 노출) */
type PrefKey =
  | "emailComments"
  | "emailLikes"
  | "emailMeeting"
  | "emailExpert"
  | "emailMarketing"
  | "pushComments"
  | "pushLikes"
  | "pushMeeting"
  | "pushExpert"
  | "pushReengagement"
  | "pushListingStale"
  | "pushAttendance"
  | "pushWeeklyDigest"
  | "emailWatchlistTx";

type Prefs = Record<PrefKey, boolean> & {
  /** SMS(NCP SENS) 관심단지 가격 알림 — 별도 카드에서 관리 */
  alertPhone?: string | null;
  smsPriceAlerts?: boolean;
};

const PREF_GROUPS: {
  title: string;
  /** 이 묶음이 실제로 나가는 통로 — 꺼져 있으면 묶음째 그리지 않는다 */
  channel: keyof NotifyChannels;
  rows: { key: PrefKey; label: string; desc?: string }[];
}[] = [
  {
    title: "이메일 알림",
    channel: "email",
    /* [1057 · C5] emailLikes("좋아요 · 저장") · emailExpert("전문가 상담 답변") 스위치를 뺐다 — 두 값을 읽는 메일 발송자가 어디에도 없어
       (1056 확인) 켜도 꺼도 아무 메일이 오가지 않는 죽은 스위치였다. 타입·컬럼(PrefKey · notification_preferences)은 그대로 둔다. */
    rows: [
      { key: "emailComments", label: "댓글 · 답글", desc: "내 글·노트에 반응이 달리면" },
      { key: "emailMeeting", label: "임장 모임 · 모임 채팅", desc: "새 메시지 · 일정 변경" },
      {
        key: "emailWatchlistTx",
        label: "관심단지 새 실거래",
        desc: "담아둔 단지에 새 실거래가 신고되면 하루 1통으로 묶어서 (기본 켜짐)",
      },
    ],
  },
  {
    title: "푸시 알림",
    channel: "push",
    rows: [
      { key: "pushComments", label: "댓글 · 답글" },
      { key: "pushLikes", label: "좋아요 · 저장" },
      { key: "pushMeeting", label: "임장 모임 · 모임 채팅" },
      { key: "pushExpert", label: "전문가 상담 답변" },
      {
        key: "pushReengagement",
        label: "쓰다 만 기록 알림",
        desc: "작성 중이던 임장노트가 남아 있을 때 한 번만",
      },
      {
        key: "pushListingStale",
        label: "내 매물 신선도 알림",
        desc: "등록한 매물이 21일 넘게 그대로면 끌어올리기 안내, 60일이면 마감 제안",
      },
      {
        key: "pushAttendance",
        label: "출석 리마인드",
        /* [1056 · A6] "저녁" → 실제 실행 시각(etl.yml alerts 잡 06:00 UTC = 15:00 KST) */
        desc: "오늘 출석을 아직 안 했으면 매일 15시경 · 1회 (기본 켜짐)",
      },
      {
        key: "pushWeeklyDigest",
        label: "주간 다이제스트",
        /* [1056 · A6] "저녁 · 기본 꺼짐" → 월요일 오후(15시쯤) · 기본 켜짐(DEFAULT_PREFS.pushWeeklyDigest=true) */
        desc: "매주 월요일 15시경 · 최근 7일 뉴스·실거래 요약 1회 (기본 켜짐)",
      },
    ],
  },
];

/* [961] 토글 시각부는 공용 Switch(네이비 트랙 + 주홍 온점 손잡이)로 통일 */
const Toggle = Switch;

/* SMS(문자) 알림 옵트인 — 관심단지 가격 변동을 NCP SENS 문자로 수신.
   전화번호 저장 + 토글 + 동의 문구. 저장 시 토스트. */
function SmsAlertCard({
  initialPhone,
  initialOn,
}: {
  initialPhone: string | null;
  initialOn: boolean;
}) {
  const { showToast } = useToast();
  const [phone, setPhone] = useState(initialPhone ?? "");
  const [savedPhone, setSavedPhone] = useState<string | null>(initialPhone);
  const [on, setOn] = useState(initialOn);
  const [busy, setBusy] = useState(false);

  const digits = phone.replace(/\D/g, "");
  const phoneValid = /^01\d{8,9}$/.test(digits);
  /* [966] 이 화면에서 "저장" 버튼이 따로 있는 입력은 이 번호 하나다(토글은 전부 즉시
     저장). 적어 두고 저장 안 누른 채 새로고침하면 한 번 묻는다. */
  useUnsavedGuard(digits !== "" && digits !== (savedPhone ?? "").replace(/\D/g, ""));

  async function patch(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    try {
      const res = await fetch("/api/me/notification-prefs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as {
        prefs?: { alertPhone?: string | null; smsPriceAlerts?: boolean };
      };
      if (data.prefs) {
        setSavedPhone(data.prefs.alertPhone ?? null);
        setOn(Boolean(data.prefs.smsPriceAlerts));
      }
      return true;
    } catch {
      showToast("저장 실패 · 잠시 후 다시");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function savePhone() {
    if (!phoneValid) {
      showToast("올바른 휴대폰 번호를 입력해 주세요");
      return;
    }
    if (await patch({ alertPhone: digits })) showToast("번호를 저장했어요");
  }

  async function toggle() {
    if (busy) return;
    if (!on) {
      if (!savedPhone && !phoneValid) {
        showToast("먼저 휴대폰 번호를 입력·저장해 주세요");
        return;
      }
      const body = savedPhone
        ? { smsPriceAlerts: true }
        : { alertPhone: digits, smsPriceAlerts: true };
      if (await patch(body)) showToast("SMS 알림을 켰어요");
    } else {
      if (await patch({ smsPriceAlerts: false })) showToast("SMS 알림을 껐어요");
    }
  }

  return (
    <div className="card flex flex-col rounded-2xl px-4 py-1">
      <div className="pb-1 pt-3 t-sub font-bold text-text-3">SMS 알림 (문자)</div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => void toggle()}
        disabled={busy}
        className="flex w-full items-center justify-between py-[11px] text-left disabled:opacity-60"
      >
        <span>
          <span className="block t-body font-semibold text-text-1">
            관심단지 가격 변동 SMS 받기
          </span>
          <span className="block t-caption text-text-3">
            새 실거래 신고 문자 알림
          </span>
        </span>
        <Toggle on={on} />
      </button>
      <div className="flex items-center gap-2 border-t border-divider py-2.5">
        <input
          type="tel"
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="휴대폰 번호 (예: 01012345678)"
          aria-label="SMS 알림 수신 번호"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 t-body text-ink outline-none placeholder:text-text-3"
        />
        <button
          type="button"
          onClick={() => void savePhone()}
          disabled={busy || !phoneValid}
          className="shrink-0 rounded-lg bg-primary px-3 py-2 t-sub font-bold text-white disabled:opacity-50"
        >
          번호 저장
        </button>
      </div>
      {/* [1213 간결] 두 줄 → 한 줄 */}
      <p className="pb-2.5 t-caption text-text-3">SMS 알림에만 사용 · 언제든 해지 · 통신사 요금 적용</p>
    </div>
  );
}

/* 공통: notification-prefs 훅 (GET + 낙관적 PATCH + 롤백 + 저장 토스트) */
function usePrefs() {
  const { showToast } = useToast();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "guest" | "error">("loading");
  const [saveError, setSaveError] = useState<string | null>(null);
  /* [1000] 저장 성공 토스트 — 연타하면 1.5초 안에는 한 번만(save-toast.ts) */
  const lastToastAt = useRef(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/me/notification-prefs", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) return setPhase("guest");
        if (!res.ok) return setPhase("error");
        const data = (await res.json()) as { prefs?: Prefs };
        if (!data.prefs) return setPhase("error");
        setPrefs(data.prefs);
        setPhase("ready");
      } catch {
        if (!cancelled) setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* 값을 지정해 저장 — 개인정보 탭의 마케팅 토글이 동의 API 와 **같은 목표값**을 쓰기 위해
     (toggle 은 현재값의 반대라, 두 저장소가 어긋나 있으면 서로 반대로 뒤집힌다).
     [1009 · T] label 을 주면 결과를 그 이름으로 말한다 — "‘댓글 · 답글’ 알림을 껐어요"(끌 때는 "되돌리기"). 예전엔 무엇을
     바꿨든 "저장했어요" 한 가지였고, 실수로 끈 알림을 되살리려면 목록에서 다시 찾아야 했다. 이름 없는 저장은 예전처럼
     "저장했어요"를 1.5초 간격으로만(save-toast). */
  const setPref = useCallback(
    async (key: PrefKey, next: boolean, label?: string) => {
      if (!prefs) return;
      const prev = prefs[key];
      setPrefs({ ...prefs, [key]: next });
      setSaveError(null);
      try {
        const res = await fetch("/api/me/notification-prefs", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [key]: next }),
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { prefs?: Prefs };
        if (data.prefs) setPrefs(data.prefs);
        if (label) {
          /* "쓰다 만 기록 알림"처럼 이름이 이미 "알림"으로 끝나면 "알림"을 두 번 붙이지 않는다 */
          const name = label.endsWith("알림") ? `‘${label}’을` : `‘${label}’ 알림을`;
          if (next) showToast(`${name} 켰어요`);
          else
            showToast(`${name} 껐어요`, {
              label: "되돌리기",
              onClick: () => void setPrefRef.current?.(key, true, label),
            });
          return;
        }
        const now = Date.now();
        if (shouldShowSaveToast(lastToastAt.current, now)) {
          lastToastAt.current = now;
          showToast("저장했어요");
        }
      } catch {
        setPrefs((p) => (p ? { ...p, [key]: prev } : p));
        setSaveError("저장 실패 · 잠시 후 다시");
      }
    },
    [prefs, showToast],
  );
  /* 되돌리기는 토스트가 뜬 뒤(다음 렌더)에 눌린다 — 그때의 최신 prefs 로 저장하도록 ref 로 부른다 */
  const setPrefRef = useRef<typeof setPref | null>(null);
  setPrefRef.current = setPref;

  const toggle = useCallback(
    (key: PrefKey, label?: string) => {
      if (!prefs) return Promise.resolve();
      return setPref(key, !prefs[key], label);
    },
    [prefs, setPref],
  );

  return { prefs, phase, saveError, toggle, setPref };
}

function GuestCard() {
  return (
    <div className="card flex flex-col items-center gap-2.5 rounded-2xl px-4 py-8 text-center">
      {/* [1077] 해요체 → 사실 낱말 */}
      <div className="t-body font-bold text-ink">설정 저장 · 로그인 필요</div>
      <Link
        href={`/login?callbackUrl=${encodeURIComponent("/my/settings")}`}
        className="btn-primary rounded-xl px-5 py-2.5 t-body no-underline"
      >
        로그인
      </Link>
    </div>
  );
}

/* ---------------- 알림 탭 ---------------- */
/** [1097 · 성능] 알림 설정은 화면이 한 번만 읽는다(SettingsClient 의 usePrefs) — 전엔 탭마다 훅을 새로 만들어 탭을 오갈 때마다
    /api/me/notification-prefs 를 다시 받았고, 알림 탭에서 끈 값이 개인정보 탭에선 옛 값으로 보일 수 있었다 */
type PrefsApi = ReturnType<typeof usePrefs>;

function NotificationTab({ channels, prefsApi }: { channels: NotifyChannels; prefsApi: PrefsApi }) {
  const { prefs, phase, saveError, toggle } = prefsApi;
  const groups = PREF_GROUPS.filter((g) => channels[g.channel]);

  return (
    <div className="flex flex-col gap-3">
      {/* 관심 지역 알림 구독 관리 — 실제 구독은 알림센터에서 */}
      <Link
        href="/notifications"
        className="card flex items-center justify-between rounded-2xl px-4 py-3.5 no-underline"
      >
        <div>
          <div className="t-body font-bold text-ink">관심 지역 · 급매 알림 구독</div>
          <div className="t-caption text-text-3">구독한 지역·키워드 추가/삭제</div>
        </div>
        {/* [970 · C-24] 흰 카드 위 "›" 가 on-dark-muted(한지 72%)라 안 보였다 → text-text-3 */}
        <span className="text-text-3">›</span>
      </Link>

      {phase === "loading" && (
        <div className="card rounded-2xl px-4 py-8 text-center t-body text-text-3">
          알림 설정을 불러오는 중…
        </div>
      )}
      {phase === "guest" && <GuestCard />}
      {phase === "error" && (
        <div className="card rounded-2xl px-4 py-8 text-center t-body text-text-3">
설정 불러오기 실패 · 잠시 후 다시
        </div>
      )}

      {phase === "ready" && prefs && (
        <>
          {saveError && (
            <div className="rounded-xl bg-danger-soft px-4 py-2.5 text-xs font-semibold text-danger">
              {saveError}
            </div>
          )}
          {groups.map((group) => (
            <div key={group.title} className="card flex flex-col rounded-2xl px-4 py-1">
              <div className="flex items-center justify-between pb-1 pt-3">
                <span className="t-sub font-bold text-text-3">{group.title}</span>
                {/* 푸시는 서버 키만으로는 못 간다 — 이 브라우저의 구독 허용까지 있어야
                    비로소 도착한다. 그래서 켜는 입구를 토글 바로 옆에 둔다.
                    (예전엔 모바일 메뉴에만 있어서 PC 사용자는 켤 방법이 없었다.) */}
                {group.channel === "push" && <PushSubscribe />}
              </div>
              {group.rows.map((row, i) => (
                <button
                  key={row.key}
                  type="button"
                  role="switch"
                  aria-checked={prefs[row.key]}
                  onClick={() => void toggle(row.key, row.label)}
                  className={`flex w-full items-center justify-between py-[11px] text-left ${
                    i < group.rows.length - 1 ? "border-b border-divider" : ""
                  }`}
                >
                  <span>
                    <span className="block t-body font-semibold text-text-1">{row.label}</span>
                    {row.desc && <span className="block t-caption text-text-3">{row.desc}</span>}
                  </span>
                  <Toggle on={prefs[row.key]} />
                </button>
              ))}
            </div>
          ))}
          {channels.sms && (
            <SmsAlertCard
              initialPhone={prefs.alertPhone ?? null}
              initialOn={prefs.smsPriceAlerts ?? false}
            />
          )}
          {groups.length === 0 && !channels.sms ? (
            /* 채널이 하나도 없을 때 빈 화면만 두면 "설정이 사라졌다" 로 읽힌다.
               지금 상태를 그대로 말한다 — 알림함은 채널과 무관하게 항상 동작한다. */
            <div className="card rounded-2xl px-4 py-6 text-center t-sub text-text-2">
              메일 · 푸시 · 문자 알림 꺼짐 · 새 소식은 위 <span className="font-bold text-text-1">알림함</span>
            </div>
          ) : (
            <div className="t-caption text-text-3">
              변경 즉시 저장
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- 개인정보 탭 — 마케팅 수신 동의(실배선) + 처리방침 ----------------
   여기 마케팅 토글은 **발송 스위치가 아니라 동의 기록**이다. 그래서 위 알림 탭과 달리
   메일 발송이 꺼져 있어도 감추지 않는다 — 동의·철회는 언제든 할 수 있어야 한다. */
function usePrivacyConsents() {
  const [phase, setPhase] = useState<"guest" | "loading" | "ready" | "error">("loading");
  const [marketing, setMarketing] = useState(false);
  const [location, setLocation] = useState(false);
  /* [1006] 동의 기록의 마지막 갱신 시각(user_consents.updated_at) — 계정 탭과 같은 사실을 여기서도 */
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/me/consents", { cache: "no-store" });
        if (res.status === 401) {
          if (!cancelled) setPhase("guest");
          return;
        }
        if (!res.ok) {
          if (!cancelled) setPhase("error");
          return;
        }
        const data = (await res.json()) as {
          consents?: { marketing?: boolean; location?: boolean; updatedAt?: string | null };
        };
        if (!cancelled) {
          setMarketing(Boolean(data.consents?.marketing));
          setLocation(Boolean(data.consents?.location));
          setUpdatedAt(data.consents?.updatedAt ?? null);
          setPhase("ready");
        }
      } catch {
        if (!cancelled) setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function patch(partial: { marketing?: boolean; location?: boolean }) {
    setSaveError(null);
    /* [1055] 네트워크 실패(오프라인)를 잡는다 — 전엔 처리되지 않은 거부로 토글이 움직이지 않고 아무 말도 없었다 */
    try {
      const res = await fetch("/api/me/consents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partial),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setSaveError(data.error ?? "동의 저장 실패 · 잠시 후 다시");
        return;
      }
      const data = (await res.json()) as {
        consents?: { marketing?: boolean; location?: boolean; updatedAt?: string | null };
      };
      if (typeof data.consents?.marketing === "boolean") setMarketing(data.consents.marketing);
      if (typeof data.consents?.location === "boolean") setLocation(data.consents.location);
      if (data.consents?.updatedAt !== undefined) setUpdatedAt(data.consents.updatedAt ?? null);
    } catch {
      setSaveError("동의 저장 실패 · 잠시 후 다시");
    }
  }

  return { phase, marketing, location, updatedAt, saveError, patch };
}

function PrivacyTab({ prefsApi }: { prefsApi: PrefsApi }) {
  const { prefs, phase, saveError, setPref } = prefsApi;
  const consents = usePrivacyConsents();
  /* [1000] 표시는 동의 기록(consents.marketing) **하나만** 본다. 예전엔 `emailMarketing ||
     consents.marketing` 이라 한쪽만 켜져 있어도 켜진 것으로 그렸고, 끄려고 누르면 한쪽은
     꺼지고 다른 쪽은 켜지는 식으로 어긋났다. 저장은 여전히 둘 다(발송 스위치 + 동의 기록). */
  const marketingOn = consents.marketing;

  return (
    <div className="flex flex-col gap-3">
      <div className="card flex flex-col rounded-2xl px-4 py-1">
        <div className="pb-1 pt-3 t-sub font-bold text-text-3">선택 동의 · 철회</div>
        {phase === "guest" || consents.phase === "guest" ? (
          <div className="py-4">
            <GuestCard />
          </div>
        ) : phase === "loading" || consents.phase === "loading" ? (
          <div className="py-6 text-center t-body text-text-3">불러오는 중…</div>
        ) : phase === "error" || !prefs || consents.phase === "error" ? (
          <div className="py-6 text-center t-body text-text-3">
동의 기록 불러오기 실패 · 잠시 후 다시
          </div>
        ) : (
          <>
            <button
              type="button"
              role="switch"
              aria-checked={marketingOn}
              onClick={() => {
                const next = !marketingOn;
                void setPref("emailMarketing", next);
                void consents.patch({ marketing: next });
                /* [1007 · P2] GA4 newsletter_opt_in — 켤 때만(동의 게이트 뒤에서만 전송, 실패 무시) */
                /* [1086] 계측 모듈은 켜는 순간에만 받는다(노트 쓰기와 같은 방식) — 이 화면은 미등재 상한 495KB 에 0.4KB 남아 있었다 */
                if (next) void import("@/lib/analytics/events").then(({ trackNewsletterOptIn }) => trackNewsletterOptIn("settings")).catch(() => {});
              }}
              className="flex w-full items-center justify-between border-b border-divider py-[13px] text-left"
            >
              <span>
                <span className="block t-body font-semibold text-text-1">
                  혜택 · 소식 이메일 받기
                </span>
                <span className="block t-caption text-text-3">
                  새 기능 · 이벤트 · 할인 안내 (선택 · 언제든 해제)
                </span>
              </span>
              <Toggle on={marketingOn} />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={consents.location}
              onClick={() => void consents.patch({ location: !consents.location })}
              className="flex w-full items-center justify-between py-[13px] text-left"
            >
              <span>
                <span className="block t-body font-semibold text-text-1">
                  위치정보 이용 동의
                </span>
                <span className="block t-caption text-text-3">
                  주변 단지·지도 편의 (선택 · 언제든 철회)
                </span>
              </span>
              <Toggle on={consents.location} />
            </button>
            <div className="py-2 t-caption text-text-3">
              변경 즉시 저장
              {consents.updatedAt
                ? ` · 마지막 갱신 ${formatKstDate(consents.updatedAt)}`
                : "· 아직 바꾼 기록 없음"}
            </div>
          </>
        )}
      </div>
      {(saveError || consents.saveError) && (
        <div className="rounded-xl bg-danger-soft px-4 py-2.5 text-xs font-semibold text-danger">
          {saveError || consents.saveError}
        </div>
      )}

      <div className="card flex flex-col gap-2 rounded-2xl p-4">
        <div className="t-body font-bold text-ink">노트 공개 범위</div>
        {/* [1213 간결] 세 줄 → 사실 나열 한 줄 */}
        <p className="t-sub text-text-2">노트별 공개 · 사진 EXIF 자동 삭제 · 인물·차량번호는 직접 확인</p>
        <Link href="/notes?mine=1" className="btn-soft btn-md mt-1 w-full no-underline">
          내 노트에서 공개 설정하기
        </Link>
      </div>

      <div className="card flex flex-col gap-1.5 rounded-2xl p-4">
        <div className="t-body font-bold text-ink">개인정보 처리</div>
        <p className="t-sub text-text-2">열람 · 정정 · 삭제 · 개인정보 처리방침 절차</p>
        <div className="flex flex-wrap gap-3 t-sub">
          <Link
            href="/legal/privacy"
            className="inline-block py-[5px] font-bold text-primary no-underline"
          >
            개인정보처리방침 ›
          </Link>
          <Link
            href="/legal/privacy-request"
            className="inline-block py-[5px] font-bold text-primary no-underline"
          >
            열람·삭제 요청 ›
          </Link>
        </div>
      </div>
    </div>
  );
}

/* [966] 화면 테마 — 시스템 / 라이트 / 다크. 전체 메뉴의 토글은 라이트↔다크만
   오가므로 "시스템을 따르기" 는 여기서만 고를 수 있다. next-themes 의 theme 는
   서버에서 알 수 없어(localStorage) 마운트 뒤에만 컨트롤을 그린다 — 하이드레이션
   불일치 방지. 그 전엔 같은 높이의 빈 자리만 둔다. */
type ThemeChoice = "system" | "light" | "dark";
const THEME_OPTIONS: ReadonlyArray<{ value: ThemeChoice; label: string }> = [
  { value: "system", label: "시스템" },
  { value: "light", label: "라이트" },
  { value: "dark", label: "다크" },
];

function ThemeRow() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const current: ThemeChoice =
    theme === "dark" || theme === "light" || theme === "system" ? theme : "light";
  return (
    <div className="flex items-center justify-between gap-3 border-b border-divider py-3">
      <span className="t-body font-semibold text-text-1">화면 테마</span>
      {mounted ? (
        /* [1000] 유리 알약(.lg-capsule) — 선택 항목은 aria-pressed 로 흰 알약이 뜬다 */
        <div className="lg-capsule" role="group" aria-label="화면 테마">
          {THEME_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={current === o.value}
              onClick={() => {
                /* [1104] 전환 끄기는 실제로 바꿀 때만(같은 칸을 다시 누르면 next-themes 도 아무것도 안 한다) — ThemeProvider 주석 */
                if (o.value !== theme) suppressThemeTransitions();
                setTheme(o.value);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <span className="h-8" aria-hidden="true" />
      )}
    </div>
  );
}

/* [1000] 프로필 — 이름·관심 지역. 이 화면은 정적(세션 없음)이라 값을 클라이언트에서 읽고,
   편집은 /my 히어로와 같은 ProfileEditSheet 로 한다(저장 뒤 onSaved 로 즉시 반영). */
/* [1103 · 번들] 편집 시트(폼 검증 · 지역 목록 · 모달 — 첫 로드 25KB)는 따로 받는 조각이다. 프로필 조회와 **같이** 받기 시작해
   보통은 값이 올 때 이미 와 있다(단추가 값과 함께 선다). 늦으면 같은 모양의 잠긴 단추가 그 사이만 선다. */
const loadProfileEditSheet = () => import("../ProfileEditSheet").then((m) => m.ProfileEditSheet);

function ProfileRows() {
  const [profile, setProfile] = useState<ProfileInitial | null>(null);
  /* [1219 · 37] 사진 주소 — 없으면 이름 첫 글자 원(마이 허브와 같은 InitialAvatar) */
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "guest" | "error">("loading");
  const [Sheet, setSheet] = useState<typeof ProfileEditSheetComponent | null>(null);

  useEffect(() => {
    let alive = true;
    loadProfileEditSheet()
      .then((C) => {
        if (alive) setSheet(() => C);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/me/profile", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) return setPhase("guest");
        if (!res.ok) return setPhase("error");
        const data = (await res.json()) as {
          profile?: { name?: string | null; primaryRegion?: string | null; avatarUrl?: string | null };
        };
        if (!data.profile) return setPhase("error");
        setAvatarUrl(typeof data.profile.avatarUrl === "string" ? data.profile.avatarUrl : null);
        setProfile({
          name: data.profile.name ?? null,
          primaryRegion: data.profile.primaryRegion ?? null,
        });
        setPhase("ready");
      } catch {
        if (!cancelled) setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (phase === "guest") return null;

  return (
    /* [1054] id="region" — 홈 "내 지역으로 바꾸기"(/my/settings#region)가 이 프로필 판(관심 지역 행 · 편집 단추)에
       내려앉는다. 전에는 같은 이름의 앵커가 없어 화면 맨 위에 멈췄다. scroll-mt 는 붙는 헤더 높이만큼. */
    <div id="region" className="card flex scroll-mt-[72px] flex-col rounded-2xl px-4 py-1">
      <div className="flex items-center justify-between gap-2 pb-1 pt-2">
        <span className="t-sub font-bold text-text-3">프로필</span>
        {phase === "ready" && profile &&
          (Sheet ? (
            <Sheet variant="button" initial={profile} onSaved={setProfile} />
          ) : (
            <button type="button" disabled aria-busy="true" className="btn-soft btn-md shrink-0">
              편집
            </button>
          ))}
      </div>
      {phase === "loading" ? (
        <div className="py-4 text-center t-sub text-text-3">프로필을 불러오는 중…</div>
      ) : phase === "error" || !profile ? (
        <div className="py-4 text-center t-sub text-text-3">
프로필 불러오기 실패 · 잠시 후 다시
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-divider py-3">
            <span className="t-body font-semibold text-text-1">이름 · 닉네임</span>
            <span className="flex min-w-0 items-center gap-2">
              <InitialAvatar name={profile.name} src={avatarUrl} size="sm" />
              <span className="min-w-0 truncate t-body text-text-2">
                {profile.name?.trim() || "설정 안 함"}
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-3">
            <span className="t-body font-semibold text-text-1">관심 지역</span>
            <span className="min-w-0 truncate t-body text-text-2">
              {profile.primaryRegion?.trim() || "설정 안 함"}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- 계정 탭 ---------------- */
function AccountTab({ guest, prefsApi }: { guest: boolean; prefsApi: PrefsApi }) {
  /* [970 · C-03] 이 화면은 정적(세션 없음)이라 비로그인에게도 비밀번호 변경·구독·로그아웃·
     회원탈퇴가 그대로 보였다(알림 탭만 401 로 GuestCard). 게스트면 계정 항목 대신
     GuestCard — [1218 · 42] 화면 테마는 「화면」 묶음으로 옮겼다(로그인과 무관, 거기서 그대로 고른다). */
  if (guest) return <GuestCard />;
  /* [1218 · 42] 예전 개인정보 탭은 이 묶음 아래(#privacy) — "선택 동의" 줄의 변경 단추는 탭 전환 대신 그 자리로 내린다 */
  const onGoPrivacy = () => document.getElementById("privacy")?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="flex flex-col gap-3">
      <ProfileRows />

      {/* 계정 관리 */}
      <div className="card flex flex-col rounded-2xl px-4 py-1">
        <div className="pb-1 pt-3 t-sub font-bold text-text-3">계정</div>
        {/* [1040] 비밀번호 찾기(메일 링크)로 보내던 줄 → 이 자리에서 바꾼다(지금 비밀번호 확인 · POST /api/me/password) */}
        <PasswordChangeRow />
        {/* [1218 · 42] 화면 테마 → 「화면」 묶음 */}
        {/* [1000] 구독 관리는 /my/subscription(현재 플랜·자동결제·해지·결제 내역) */}
        <Link
          href="/my/subscription"
          className="flex items-center justify-between py-3 t-body font-semibold text-text-1 no-underline"
        >
          <span>구독 · 결제 관리</span>
          <span className="text-text-3">›</span>
        </Link>
      </div>

      {/* [1006] 연결된 로그인 수단 · 가입일 · 동의 갱신일 — GET /api/me/account 의 사실만 */}
      <AccountFactsCards onGoPrivacy={onGoPrivacy} />

      {/* [1000] 데이터 내보내기 — GET /api/me/export (JSON). 내려받기는 브라우저가 처리한다. */}
      <div className="card flex flex-col gap-2 rounded-2xl p-4">
        <span className="t-body font-bold text-ink">내 데이터 내보내기</span>
        {/* [1213 간결] 포함 항목 목록은 푸터 각주로(글은 그대로) */}
        <p className="t-sub text-text-2">JSON 파일 하나 · 결제 비밀값 제외</p>
        <FooterNote label="내보내기 항목">
          프로필 · 노트 요약 · 관심·저장·알림 · 포인트(최근 500건)
        </FooterNote>
        <FooterNote label="내보내기 항목">결제·설정 · 내 집 마련 여정 · 사진·본문 제외</FooterNote>
        <a
          href="/api/me/export"
          download
          className="btn-outline btn-md self-start no-underline"
        >
          JSON으로 내려받기
        </a>
        <p className="t-caption text-text-3">10분에 3회까지</p>
      </div>

      {/* [1218 · 42] 개인정보(예전 탭) — 선택 동의 · 노트 공개 범위 · 처리방침 */}
      <div id="privacy" className="scroll-mt-[72px]">
        <PrivacyTab prefsApi={prefsApi} />
      </div>

      {/* 로그아웃 · 회원탈퇴 */}
      <div className="card flex flex-col gap-2 rounded-2xl p-4">
        <Link
          href="/logout"
          prefetch={false}
          className="btn-soft btn-md w-full no-underline"
        >
          로그아웃
        </Link>
        <DeleteAccountSection />
      </div>
    </div>
  );
}

/* [965] 회원탈퇴 — 약관·FAQ 가 약속한 "서비스 내 기능". 절차는 SOP(docs/ops/
   privacy-requests.md) 그대로: 접수 즉시 로그인 차단·공개 글 비공개 → 30일 유예 →
   파기. 실수를 막기 위해 '탈퇴' 를 직접 입력해야 한다. */
function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (confirm.trim() !== DELETE_CONFIRM_WORD) {
      setError(`'${DELETE_CONFIRM_WORD}' 를 정확히 입력해 주세요.`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/me/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirm.trim(), reason: reason.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        purgeAfter?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "탈퇴 요청 실패 · 잠시 후 다시");
        return;
      }
      const when = data.purgeAfter
        ? new Date(data.purgeAfter).toLocaleDateString("ko-KR", {
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        : `${DELETE_GRACE_DAYS}일 뒤`;
      setDone(when);
      window.setTimeout(() => {
        /* [1103 · 번들] 이때만 받는다 — 조각을 못 받으면(오프라인) 로그아웃 화면이 같은 일을 한다 */
        void import("next-auth/react")
          .then(({ signOut }) => signOut({ callbackUrl: "/?bye=1" }))
          .catch(() => window.location.assign("/logout"));
      }, 2500);
    } catch {
      setError("저장 실패 · 잠시 후 다시");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="rounded-lg bg-primary-soft px-4 py-3 t-sub text-primary">
        탈퇴 요청 접수 · 개인정보는 <b>{done}</b> 이후 파기 · 취소는 가입 이메일로 고객센터 · 곧 로그아웃
      </div>
    );
  }

  if (!open) {
    return (
      <div className="flex flex-col items-center gap-1">
        {/* [1006] 글자만 있는 버튼 — 문장 속 링크 규칙(24px 히트)을 맞춘다 */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-[24px] items-center px-2 t-sub font-bold text-danger underline-offset-2 hover:underline"
        >
          회원탈퇴
        </button>
        <p className="text-center t-sub text-text-3">
          탈퇴 시 공개 글은 즉시 비공개되고, 개인정보는 {DELETE_GRACE_DAYS}일 뒤 파기돼요
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-danger/30 bg-danger-soft/40 p-3">
      <div className="t-body font-bold text-ink">정말 탈퇴하시겠어요?</div>
      <ul className="flex list-disc flex-col gap-1 pl-4 t-sub text-text-2">
        <li>접수 즉시 로그인이 막히고, 공개한 임장노트·매물은 비공개로 바뀝니다.</li>
        <li>
          개인정보는 {DELETE_GRACE_DAYS}일 뒤 파기됩니다. 그 사이 가입 이메일로 고객센터에
          알리면 취소할 수 있어요.
        </li>
        <li>이용권 남은 기간 소멸 · 자동결제 구독은 먼저 해지</li>
        <li>결제·환불 기록은 법령상 가명 처리 후 보관</li>
      </ul>
      <label className="flex flex-col gap-1 t-sub text-text-2">
        떠나는 이유를 알려 주시면 개선에 참고할게요 (선택)
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          className="rounded-lg border border-line bg-surface px-3 py-2 t-body text-ink outline-none focus:border-primary"
        />
      </label>
      <label className="flex flex-col gap-1 t-sub text-text-2">
        확인을 위해 <b className="text-ink">{DELETE_CONFIRM_WORD}</b> 를 입력해 주세요
        <input
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          className="rounded-lg border border-line bg-surface px-3 py-2 t-body text-ink outline-none focus:border-danger"
        />
      </label>
      {error && (
        <p role="alert" className="t-sub font-bold text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
            setConfirm("");
          }}
          disabled={busy}
          className="btn-soft flex-1 rounded-lg p-2.5 text-center text-xs font-bold"
        >
          취소
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={busy || confirm.trim() !== DELETE_CONFIRM_WORD}
          className="flex-1 rounded-lg bg-danger p-2.5 text-center text-xs font-bold text-white disabled:opacity-50"
        >
          {busy ? "접수 중…" : "탈퇴 요청"}
        </button>
      </div>
    </div>
  );
}

export function SettingsClient({ channels }: { channels: NotifyChannels }) {
  const [tab, setTab] = useState<TabKey>("account");
  /* [970 · C-03] 탭 공통 세션 판정 — 알림 탭은 401 로 알지만 계정 탭은 API 를 안 부른다.
     헤더 아바타와 같은 1회 호출(hasSession). 판정 전(null)엔 로그인 상태로 그려 깜빡임을
     줄이고, 게스트로 판명되면 계정 탭이 GuestCard 로 바뀐다. */
  const [guest, setGuest] = useState<boolean | null>(null);
  const prefsApi = usePrefs();
  /* [1219 · 38] /my/settings?tab=notification — 마이 맨 위 "앱 알림 꺼짐 · 켜기 ›" 가 알림 묶음으로 바로 연다.
     정적 화면이라 useSearchParams(Suspense 경계) 대신 마운트 뒤 주소를 한 번 읽는다 */
  useEffect(() => {
    try {
      const want = settingsTabFromQuery(window.location.search);
      if (want) setTab(want);
    } catch {
      /* 주소 파싱 실패 — 계정 묶음 그대로 */
    }
  }, []);
  useEffect(() => {
    let dead = false;
    hasSession()
      .then((authed) => {
        if (!dead) setGuest(!authed);
      })
      .catch(() => {
        if (!dead) setGuest(false);
      });
    return () => {
      dead = true;
    };
  }, []);
  /* [1103 · 번들] 셸(PageShell title="설정")은 page.tsx(서버)가 감싼다 — DOM 은 그대로(셸 children 자리에 이 div) */
  return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
        {/* [1000] 탭은 유리 알약(.lg-capsule) — 같은 화면의 상태라 링크가 아니라 버튼(aria-pressed) */}
        <div className="rise-in lg-capsule self-start" role="group" aria-label="설정 구분">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="rise-in-1">
          {tab === "account" && <AccountTab guest={guest === true} prefsApi={prefsApi} />}
          {tab === "notification" && <NotificationTab channels={channels} prefsApi={prefsApi} />}
          {/* [1218 · 42] 화면 = 화면 테마 + 표시·기록 기본값(예전 두 곳) */}
          {tab === "display" && (
            <div className="flex flex-col gap-3">
              <div className="card flex flex-col rounded-2xl px-4 py-1">
                <div className="pb-1 pt-3 t-sub font-bold text-text-3">화면</div>
                <ThemeRow />
              </div>
              {guest === true ? (
                <GuestCard />
              ) : (
                <RecordPrefsTab onGoNotification={() => setTab("notification")} />
              )}
            </div>
          )}
        </div>
      </div>
  );
}
