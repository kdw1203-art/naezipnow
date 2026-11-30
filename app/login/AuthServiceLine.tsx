/* [1222 · 28] 가입 · 로그인 화면에 밖에서 바로 들어온 사람(주 120회 — /signup 64 · /login 56)에게 "여기가 무엇인지" 한 줄.
   서버 컴포넌트(“use client” 없음) — 클라이언트 화면(LoginClient · SignupClient)에 이미 그려진 JSX 로 넘긴다(새 클라이언트 무게 0).
   링크는 next/link 그대로 — 두 화면 모두 이미 IntentLink(next/link)를 싣고 있다. */
import Link from "next/link";

export function AuthServiceLine() {
  return (
    <p className="m-0 flex flex-wrap items-baseline gap-x-2 t-caption text-text-3">
      <span>내집나우 · 아파트 임장노트 · 실거래가</span>
      <Link href="/notes" prefetch={false} className="tap-line font-bold text-text-2 underline-offset-2 hover:underline">
        예시 노트 보기 ›
      </Link>
    </p>
  );
}

export default AuthServiceLine;
