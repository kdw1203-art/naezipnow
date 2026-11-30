/* [1219 · 37] 프로필 아바타 한 곳 — 사진이 없으면 이름 첫 글자 원(토큰 색).
   마이 허브 머리 · 설정 › 프로필 · 전문가 프로필 머리가 같은 규칙을 쓴다.
   첫 글자는 코드포인트 기준(Array.from) — slice(0, 1)은 이모지·보조 평면 글자를 반쪽으로 잘랐다.
   훅이 없다 — 서버 컴포넌트(MyHubView)와 클라이언트(SettingsClient) 양쪽에서 그대로 쓴다. */

import { avatarInitial } from "./avatar-initial";

export type InitialAvatarSize = "sm" | "md";
/** soft = 밝은 바탕(기본) · hanji = 남색 카드 위(전문가 프로필 머리) */
export type InitialAvatarTone = "soft" | "hanji";

const SIZE: Record<InitialAvatarSize, string> = {
  sm: "h-8 w-8 t-sub font-bold",
  md: "h-12 w-12 t-section",
};

const TONE: Record<InitialAvatarTone, string> = {
  soft: "bg-primary-soft text-primary",
  hanji: "bg-brand-hanji text-brand-hanji-ink",
};

export function InitialAvatar({
  name,
  src,
  size = "md",
  tone = "soft",
  fallback,
}: {
  name: string | null | undefined;
  src?: string | null;
  size?: InitialAvatarSize;
  tone?: InitialAvatarTone;
  fallback?: string;
}) {
  const box = size === "sm" ? "h-8 w-8" : "h-12 w-12";
  const url = typeof src === "string" ? src.trim() : "";
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        loading="lazy"
        decoding="async"
        src={url}
        alt=""
        className={`${box} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-avatar="initial"
      className={`flex ${SIZE[size]} shrink-0 items-center justify-center rounded-full ${TONE[tone]}`}
    >
      {avatarInitial(name, fallback)}
    </span>
  );
}
