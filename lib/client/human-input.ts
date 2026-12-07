/**
 * [1253 · E45] 브라우저 쪽 "사람 방문" 걸쇠 — 규칙은 lib/metrics/human-visit 머리 주석(한 곳).
 *
 * 방문 수 · 방문 기록(TrafficRecorder) · 웹 바이탈(WebVitalsReporter) · 깔때기 화면 이벤트(검색 결과 · 단지 보기)가
 * 이 걸쇠 하나를 본다. 컴퓨터 꼴 UA 는 이 문서에서 진짜 입력(누름 · 키 · 터치 · 휠)이 오거나 다른 사이트에서 온 문서일 때
 * 켜지고, 켜지면 이 문서가 끝날 때까지 꺼지지 않는다(화면을 옮겨도 같은 문서 = 같은 방문).
 * 입력은 window 캡처 단계에서 듣는다 — 그 입력이 부른 클릭 처리기(React)보다 먼저 켜진다.
 * React 없음 · 모듈을 불러올 때 브라우저 전역을 만지지 않는다(서버 렌더 안전).
 */
import { isBotBrowser } from "@/lib/client/is-bot-ua";
import { isProbeSession } from "@/lib/client/probe";
import { isRobotAgent, needsHumanEvidence } from "@/lib/metrics/human-visit";

/** 스크롤은 세지 않는다 — 브라우저가 스스로 일으킨 스크롤(위치 복원 · 전체 화면 캡처)도 진짜 입력(isTrusted)으로 온다 */
const INPUT_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel"] as const;

type HumanWindow = Window & { __nzHumanInput?: boolean };

let waiters: Array<() => void> | null = null;

/** 로봇 UA · 자동화(webdriver) · 점검 로봇 표식 — 이 문서는 무엇도 사람 방문으로 보내지 않는다 */
export function isAutomatedVisit(): boolean {
  if (typeof navigator === "undefined") return true;
  return isBotBrowser() || isRobotAgent(navigator.userAgent) || isProbeSession();
}

function cameFromOtherSite(): boolean {
  try {
    return document.referrer !== "" && new URL(document.referrer).host !== window.location.host;
  } catch {
    return false;
  }
}

/** 지금 이 문서가 사람 방문인가 */
export function isHumanVisit(): boolean {
  if (typeof window === "undefined" || isAutomatedVisit()) return false;
  if (!needsHumanEvidence(navigator.userAgent)) return true;
  return (window as HumanWindow).__nzHumanInput === true || cameFromOtherSite();
}

/** 입력 듣기를 건다(여러 번 불러도 한 벌) — 루트 레이아웃의 기록기가 문서마다 일찍 부른다 */
export function armHumanInput(): void {
  if (typeof window === "undefined" || waiters || (window as HumanWindow).__nzHumanInput === true) return;
  waiters = [];
  const on = (e: Event) => {
    if (!e.isTrusted) return;
    (window as HumanWindow).__nzHumanInput = true;
    for (const t of INPUT_EVENTS) window.removeEventListener(t, on, true);
    const list = waiters ?? [];
    waiters = null;
    for (const fn of list) {
      try {
        fn();
      } catch {
        /* 기록은 화면을 깨지 않는다 */
      }
    }
  };
  for (const t of INPUT_EVENTS) window.addEventListener(t, on, { capture: true, passive: true });
}

/**
 * 사람 방문이면 지금, 아니면 첫 진짜 입력 때 한 번 부른다. 자동화 · 로봇이면 영영 부르지 않는다.
 * 돌려준 함수로 기다림을 거둔다(effect 정리용).
 */
export function whenHumanVisit(fn: () => void): () => void {
  if (typeof window === "undefined" || isAutomatedVisit()) return () => {};
  if (isHumanVisit()) {
    fn();
    return () => {};
  }
  armHumanInput();
  waiters?.push(fn);
  return () => {
    if (waiters) waiters = waiters.filter((w) => w !== fn);
  };
}
