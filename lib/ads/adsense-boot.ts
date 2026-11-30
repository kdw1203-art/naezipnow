/**
 * [968 · 15] 애드센스 스크립트 로드 시점.
 *
 * 왜: `adsbygoogle.js` 가 모든 페이지 <head> 에 정적 async 태그로 있어 모바일에서도
 * 첫 화면(LCP)과 대역폭을 나눴다. 사이드·수동 유닛(AdSenseUnit)은 `hidden lg:block`
 * 이라 1024px 미만에서는 그려지지도 않는데 스크립트는 먼저 받았다.
 *
 * 규칙(인라인 부트 스크립트와 클라이언트 주입기가 **같은 상수**를 쓴다):
 *  - 제외 경로(adsense-policy 의 prefix 목록)면 태그 자체를 넣지 않는다.
 *  - 뷰포트 ≥ 1024px: 지금처럼 즉시 — 단 fetchpriority="low" 로 LCP 자원에 밀린다.
 *  - 뷰포트 < 1024px: `load` 뒤 첫 입력(스크롤·터치·키) 또는 20초([1051] 6초 → [1085] 20초) → requestIdleCallback(상한 4s)에 넣는다. AdZoneUnit 이
 *    그 전에 `adsbygoogle.push({})` 를 해도 배열 큐에 쌓였다가 스크립트가 붙으면
 *    처리되므로 피드·본문 광고는 그대로 나온다(시점만 늦다).
 *  - 클라이언트 내비게이션으로 제외 경로 → 일반 경로로 들어오면 AdSenseLoader 가
 *    `ensureAdSenseScript` 로 같은 규칙을 다시 적용한다(멱등 — id 로 중복 방지).
 *  - 광고 **요청** 잠금(pauseAdRequests)은 종전대로 AdSenseLoader 가 푼다.
 *
 * 순수 문자열/판정 함수는 브라우저 없이 테스트한다.
 */

export const ADSENSE_SCRIPT_ID = "adsbygoogle-js";
/** Tailwind `lg` 경계 — AdSenseUnit 의 `hidden lg:block` 과 같은 값 */
export const ADSENSE_DESKTOP_MEDIA = "(min-width: 1024px)";
/** 모바일에서 idle 콜백이 안 와도 이 안에는 넣는다 */
export const ADSENSE_IDLE_TIMEOUT_MS = 4000;
/**
 * [1051 · 속도] 폰 첫 진입: `load` 뒤 이만큼 기다렸다가(또는 그 전에 첫 스크롤·터치·키 입력이 오면 그때) idle 에 넣는다.
 * 운영 실측(2026-10-09 · Lighthouse 모바일 · 홈): 광고 스크립트를 막으면 TBT 4,510ms → 3,180ms
 * (Google FundingChoices 724ms + DoubleClick 577ms 가 첫 화면 직후 주 스레드를 잡았다 · 전송 ≈300KB).
 * 폰 광고 칸은 첫 화면 아래(피드 사이)라 첫 입력 뒤에 붙어도 보이는 시점은 같다.
 */
export const ADSENSE_MOBILE_DELAY_MS = 8_000;
/* [1230 · 조회수 집계] 20초 → 8초. 애드센스는 광고 코드가 실린 화면만 "페이지 조회"로 센다 — 폰에서 손대지 않고 20초 안에
   나간 방문은 조회도 노출도 0이었다. 첫 스크롤·터치에 바로 붙는 규칙은 그대로라 대부분은 종전과 같고, 손대지 않고 읽는
   사람만 8초 뒤에 붙는다(1085 실측의 6초보다는 늦춰 하이드레이션 구간과 겹침을 줄인다). */
/* [1085 · 속도] 6초 → 20초. 운영 Lighthouse 폰(2026-10-22 · 홈): 광고 스크립트가 붙으면 TBT 1,798ms · 막으면 794ms —
   6초 타이머가 첫 화면이 아직 하이드레이션·지연 조각을 그리는 구간에 겹쳤다(FundingChoices 268ms · DoubleClick 250ms 긴 작업).
   폰 광고 칸은 첫 화면 아래(피드 사이)라 첫 스크롤·터치(ADSENSE_WAKE_EVENTS)에 바로 붙는 규칙은 그대로 — 사람이 보는
   광고 시점은 거의 같고, 20초 동안 손대지 않고 읽는 사람만 그 뒤에 붙는다. 데스크톱(≥1024px)은 종전대로 즉시. */
/** 기다림을 끝내는 첫 입력 */
export const ADSENSE_WAKE_EVENTS = ["scroll", "pointerdown", "keydown", "touchstart"] as const;

export function adSenseScriptSrc(client: string): string {
  return `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
}

/** 경로 제외 판정 — adsense-policy 의 isAdsExcludedPath 와 같은 규칙(prefix 또는 prefix/) */
export function pathExcluded(pathname: string, prefixes: readonly string[]): boolean {
  const path = pathname.split("?")[0] ?? pathname;
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * <head> 인라인 부트 스크립트(ES5 — 구형 웹뷰에서도 문법 오류로 죽지 않게).
 * CSP 는 script-src 'unsafe-inline' 이라(lib/security/content-security-policy) nonce 불요 —
 * 기존 폰트 스왑 인라인 스크립트와 같은 조건이다.
 */
export function buildAdSenseBootScript(client: string, excludedPrefixes: readonly string[]): string {
  const src = JSON.stringify(adSenseScriptSrc(client));
  const ex = JSON.stringify(excludedPrefixes);
  const id = JSON.stringify(ADSENSE_SCRIPT_ID);
  const media = JSON.stringify(ADSENSE_DESKTOP_MEDIA);
  return (
    "(function(){" +
    `var ex=${ex},p=location.pathname,i;` +
    'for(i=0;i<ex.length;i++){if(p===ex[i]||p.indexOf(ex[i]+"/")===0)return;}' +
    "function add(){" +
    `if(document.getElementById(${id}))return;` +
    /* [1031 · 애드센스 저품질] 본문이 없는 화면(404)은 광고 스크립트를 싣지 않는다 — 정책 "게시자 콘텐츠 없는 화면의 광고".
       화면이 <main data-nz-noads> 로 표시하면 폰(load 뒤 idle 삽입)과 화면 전환(AdSenseLoader)에서 멈춘다. 데스크톱 첫 진입은
       head 파싱 중 즉시 넣으므로 본문 표식을 못 본다 — 경로로 아는 화면은 ADSENSE_EXCLUDED_PATH_PREFIXES 가 막는다. */
    'if(document.querySelector("[data-nz-noads]"))return;' +
    'var s=document.createElement("script");' +
    `s.id=${id};s.async=true;s.src=${src};s.crossOrigin="anonymous";s.setAttribute("fetchpriority","low");` +
    "document.head.appendChild(s);}" +
    `if(window.matchMedia&&window.matchMedia(${media}).matches){add();return;}` +
    /* [1051] 폰: load → (첫 입력 또는 ADSENSE_MOBILE_DELAY_MS) → idle → 삽입. 둘 중 먼저 온 쪽 한 번만 */
    `var ev=${JSON.stringify(ADSENSE_WAKE_EVENTS)},done=false,j;` +
    "function go(){if(done)return;done=true;" +
    "if(window.removeEventListener){for(j=0;j<ev.length;j++)window.removeEventListener(ev[j],wake);}" +
    `if(window.requestIdleCallback)window.requestIdleCallback(add,{timeout:${ADSENSE_IDLE_TIMEOUT_MS}});else setTimeout(add,1500);}` +
    "function wake(){go();}" +
    `function later(){for(j=0;j<ev.length;j++)window.addEventListener(ev[j],wake,{passive:true});setTimeout(go,${ADSENSE_MOBILE_DELAY_MS});}` +
    'if(document.readyState==="complete")later();else window.addEventListener("load",later,{once:true});' +
    "})();"
  );
}

/* ───────────── 클라이언트 주입기 (AdSenseLoader 가 경로 변경 때 부른다) ───────────── */

function appendScript(client: string) {
  if (document.getElementById(ADSENSE_SCRIPT_ID)) return;
  const s = document.createElement("script");
  s.id = ADSENSE_SCRIPT_ID;
  s.async = true;
  s.src = adSenseScriptSrc(client);
  s.crossOrigin = "anonymous";
  s.setAttribute("fetchpriority", "low");
  document.head.appendChild(s);
}

/**
 * 스크립트가 아직 없으면 뷰포트 규칙대로 넣는다(멱등). 부트 스크립트가 제외 경로에서
 * 넣지 않은 뒤 클라이언트 내비게이션으로 일반 경로에 들어온 경우가 대상이다.
 * 호출자가 경로 제외 판정을 끝낸 뒤 부른다.
 */
export function ensureAdSenseScript(client: string): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(ADSENSE_SCRIPT_ID)) return;
  /* [1031] 본문 없는 화면 표식 — 404 로 클라이언트 이동한 경우 */
  if (document.querySelector("[data-nz-noads]")) return;
  const desktop =
    typeof window.matchMedia === "function" && window.matchMedia(ADSENSE_DESKTOP_MEDIA).matches;
  if (desktop) {
    appendScript(client);
    return;
  }
  const idle = () => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === "function") {
      w.requestIdleCallback(() => appendScript(client), { timeout: ADSENSE_IDLE_TIMEOUT_MS });
    } else {
      window.setTimeout(() => appendScript(client), 1500);
    }
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}
