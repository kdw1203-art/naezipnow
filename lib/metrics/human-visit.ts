/**
 * [1253 · E45] "사람 방문" 한 기준 — 방문 수 · 방문 기록 · 웹 바이탈 · 깔때기 화면 이벤트가 같은 규칙으로 **기록할 때** 거른다.
 * 순수 함수(서버 라우트 · 브라우저가 같이 쓴다). 브라우저 쪽 걸쇠는 lib/client/human-input.
 *
 * ── 왜 ───────────────────────────────────────────────────────────────────────
 * 운영 실측(2026-12-07): 성능 표본(web_vitals) 7일 3,439줄(79%)이 한 UA 꼴 "(X11; Linux x86_64) … Chrome/N Safari/N"
 * (헤드리스 크롬이 "Headless" 만 지운 값)이었고 그 줄에는 INP 가 하나도 없었다 — 누르지도 치지도 않았다. 맥 크롬(228줄) ·
 * 윈도 파이어폭스(57줄)도 INP 0 이었다. 사람으로 보이는 표본(윈도 크롬 · 엣지 · 아이폰 · 삼성 · 웨일)은 INP 가 실렸다.
 * 익명 하루 수는 21,584회(99% 컴퓨터 · 99% 한 화면) — 30일 /notes/new 8,523회 중 폰 23 · /signup 4,730회 중 폰 11.
 * 같은 기간 활동 이벤트는 7명. UA 표식 · navigator.webdriver 로는 이 꼴을 못 거른다(표식이 없고 webdriver 를 지운다).
 * 관리 화면은 그동안 "폰이거나 들어온 곳이 있는 방문"을 따로 셌다(1212 likelyHuman7) — 셀 때가 아니라 쌓을 때 거른다.
 *
 * ── 규칙(하나) ────────────────────────────────────────────────────────────────
 *  사람 방문 = ① 로봇 UA 아님(isRobotAgent — 화면 · 엣지 목록 lib/client/is-bot-ua + 방문 수 옛 목록 + 20자 미만)
 *            ② 자동화 아님(브라우저: navigator.webdriver · 점검 로봇 표식 nz_probe)
 *            ③ 컴퓨터 꼴 UA(터치 기기가 아닌 것)는 사람 증거가 있을 것 — 이 문서에서 진짜 입력(누름 · 키 · 터치 · 휠 · isTrusted,
 *               스크롤은 아님 — 브라우저가 스스로 일으킨다) 또는 다른 사이트에서 링크로 들어온 문서(document.referrer).
 *               폰 · 태블릿 UA 는 증거 없이 센다(사람 표본이 INP 를 실었다 · 로봇 표본은 1% 안팎).
 *  브라우저는 증거가 생길 때까지 보내지 않고(lib/client/human-input whenHumanVisit), 보낼 때 hv: 1 을 싣는다.
 *  서버는 ①과 "컴퓨터 꼴인데 hv 없음"을 버린다(isHumanBeacon — 응답은 같게, 클라이언트가 재시도하지 않도록).
 *
 * 빠지는 사람: 컴퓨터에서 링크 없이(주소 입력 · 즐겨찾기) 들어와 아무것도 누르지 않고 닫은 방문 · 옛 번들(배포 직후 잠깐).
 * 2026-12-08 08:43 KST(1253 배포) 이전 방문 수 · 성능 표본과 직접 비교하지 말 것(관리 › 방문 · 성능 화면에 적었다).
 * 다른 꼴의 로봇이 늘면 이 파일 한 곳(EXTRA_ROBOT_RE · needsHumanEvidence)만 고친다.
 */
import { isBotUserAgent } from "@/lib/client/is-bot-ua";

/** 방문 수(page-count)가 따로 보던 표식 가운데 is-bot-ua 에 없는 것 — 모니터 · 미리보기 · 스캐너 · 스크립트 */
const EXTRA_ROBOT_RE = /preview|embedly|python|vercel|uptime|monitor|scan|wget|go-http|axios/i;

/** 로봇 UA 인가 — 두 목록의 합 · 20자 미만(스크립트)도 로봇 */
export function isRobotAgent(userAgent: string | null | undefined): boolean {
  const ua = String(userAgent ?? "");
  if (ua.trim().length < 20) return true;
  return isBotUserAgent(ua) || EXTRA_ROBOT_RE.test(ua);
}

/** 기기 꼴 — t(태블릿) · m(폰) · d(컴퓨터). UA 만 본다(아이패드 데스크톱 모드 · 안드로이드 "데스크톱 사이트"는 d 로 읽힌다 — 손가락이 닿으면 곧 증거가 생긴다) */
export function deviceBase(userAgent: string | null | undefined): "d" | "m" | "t" {
  const ua = String(userAgent ?? "");
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "t";
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return "m";
  return "d";
}

/** 사람 증거(진짜 입력 · 다른 사이트에서 온 문서)가 있어야 세는 꼴인가 — 컴퓨터 꼴 UA */
export function needsHumanEvidence(userAgent: string | null | undefined): boolean {
  return deviceBase(userAgent) === "d";
}

/** 비콘이 실은 사람 증거 표시(hv) — 1 · true 만 */
export function hasHumanFlag(v: unknown): boolean {
  return v === 1 || v === true;
}

/** 서버 — 이 비콘을 사람 방문으로 받는가(로봇 UA 는 언제나 아니다 · 컴퓨터 꼴은 hv 가 있어야) */
export function isHumanBeacon(userAgent: string | null | undefined, hv: unknown): boolean {
  if (isRobotAgent(userAgent)) return false;
  return !needsHumanEvidence(userAgent) || hasHumanFlag(hv);
}
