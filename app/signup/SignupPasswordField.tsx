"use client";
/* [1256 · C] 가입 반응(INP) — 비밀번호 칸 · 강도 줄 · Caps Lock 줄을 가입 화면(SignupClient · 상태 30여 개 · 900줄 한 컴포넌트)에서 떼어 냈다.
   예전엔 비밀번호 값이 가입 화면 상태라 글자 하나를 칠 때마다 화면 전체(소셜 단추 · 둘째 걸음의 기본 정보 칸 · 동의 칸까지)를 다시 그렸다.
   이제 키 하나는 이 칸만 다시 그린다. 가입 화면은 제출할 때 valueRef 로 값을 읽는다(그리기에는 쓰지 않는다).
   DOM · 문구 · 클래스 · 규칙(강도 줄은 칠 때만 · 오류 줄은 제출했을 때만 · Caps Lock)은 예전과 같다. */
import { memo, useState } from "react";
import { capsLockOn } from "@/lib/auth/auth-ux";
import { CapsLockNote } from "@/app/components/auth/CapsLockNote";
import { PASSWORD_MIN, scorePassword } from "@/lib/auth/signup-form";

export const SignupPasswordField = memo(function SignupPasswordField({
  valueRef,
  error,
  onEdit,
  showPw,
  onToggleShow,
}: {
  /** 지금 값 — 가입 화면이 제출 · 자동 로그인 때 읽는다. 칸이 다시 붙으면(메일 안내 → "이메일 고치기") 이 값으로 시작한다 */
  valueRef: { current: string };
  /** 제출했을 때 세운 오류 — 있으면 강도 줄 대신 이 줄 */
  error?: string;
  /** 오류가 서 있는 동안 고치기 시작하면 가입 화면이 오류를 내린다 */
  onEdit: () => void;
  showPw: boolean;
  onToggleShow: () => void;
}) {
  const [password, setPassword] = useState(() => valueRef.current);
  const [caps, setCaps] = useState(false);
  const pw = scorePassword(password);
  const passwordErr = error;
  return (
    <>
      <div className="njn-field relative">
        <input
          id="signup-password"
          name="password"
          type={showPw ? "text" : "password"}
          value={password}
          onChange={(e) => {
            valueRef.current = e.target.value;
            setPassword(e.target.value);
            if (passwordErr) onEdit();
          }}
          placeholder=" "
          autoComplete="new-password"
          enterKeyHint="done"
          aria-required="true"
          aria-invalid={passwordErr ? true : undefined}
          aria-describedby={passwordErr ? "signup-password-err" : "signup-password-meter"}
          style={{ paddingRight: 64 }}
          /* [1040] Caps Lock 표시 */
          onKeyDown={(e) => setCaps(capsLockOn(e))}
          onKeyUp={(e) => setCaps(capsLockOn(e))}
          onBlur={() => setCaps(false)}
        />
        <label htmlFor="signup-password">비밀번호 ({PASSWORD_MIN}자 이상)</label>
        <button
          type="button"
          onClick={onToggleShow}
          aria-pressed={showPw}
          aria-label={showPw ? "비밀번호 숨기기" : "비밀번호 표시"}
          className="absolute right-1 top-1/2 inline-flex h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-lg px-2 t-sub font-bold text-text-3"
        >
          {showPw ? "숨김" : "표시"}
        </button>
      </div>
      {/* [1039] 비밀번호 강도 — 서버가 거절(유출·흔한 비밀번호)하기 전에 화면에서 먼저 보인다. 막대 4칸 + 낱말 */}
      {password.length > 0 && !passwordErr && (
        <div id="signup-password-meter" className="-mt-1 flex items-center gap-2 px-1">
          <span className="flex flex-1 gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((k) => (
              <i
                key={k}
                className={`h-1 flex-1 rounded-sm ${
                  k <= pw.score ? (pw.score <= 1 ? "bg-danger" : pw.score === 2 ? "bg-warning" : "bg-success") : "bg-line"
                }`}
              />
            ))}
          </span>
          <span className={`t-caption font-bold ${pw.score <= 1 ? "text-danger" : pw.score === 2 ? "text-warning" : "text-success"}`}>
            {password.length < PASSWORD_MIN ? `${password.length}/${PASSWORD_MIN}자` : pw.hint}
          </span>
        </div>
      )}
      {passwordErr && (
        <p id="signup-password-err" className="-mt-1 px-1 t-caption font-bold text-danger">
          {passwordErr}
        </p>
      )}
      <CapsLockNote on={caps} />
    </>
  );
});
