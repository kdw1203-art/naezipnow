/* [OPT-29] 번들 예산 게이트 — next build 산출물의 라우트별 First-Load JS 상한.
   예산을 넘으면 빌드를 실패시켜 번들 다이어트가 회귀하지 않게 한다.
   측정 방식: .next/app-build-manifest.json 의 라우트별 파일 목록 + 실제 파일 크기(gzip 아님·raw).
   예산은 2026-08-24 실측값 + ~25% 여유로 설정 — 낮추는 방향의 조정만 허용. */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MANIFEST = path.join(ROOT, ".next", "app-build-manifest.json");

/** 라우트: raw KB 상한 (실측 + 여유)
 *
 * [F90] 2026-08-27 재조정 — 여유를 25% 에서 ~8% 로 좁힌다.
 *
 * 처음 예산을 잡을 때는 다이어트 직후라 어디까지 줄어들지 몰라 25% 를 뒀다.
 * 그 뒤 사흘 동안 다섯 라우트가 전부 예산의 63~79% 에 머물렀다 — 즉 지금 예산은
 * "회귀를 잡는 선"이 아니라 "100KB 를 더 늘려도 초록불인 선"이다. 게이트가
 * 실제로 막는 것이 없으면 없는 것과 같다.
 *
 * 여유를 8% 로 좁히면 라우트당 30~40KB 까지는 조용히 늘어나도 되고(정상적인
 * 기능 추가), 그 이상은 빌드가 멈춰 이유를 말하게 된다. 늘리는 방향의 조정은
 * 여전히 근거(무엇이 얼마나 늘었고 왜 필요한가)와 함께여야 한다. */
const BUDGETS_KB = {
  "/page": 495, // 실측 457KB (2026-08-27)
  "/map/page": 375, // 실측 347KB — MapClientLazy 분리 후
  /* [1090] 셸(PageShell)을 app/analysis/layout.tsx 로 올려 페이지 몫이 483 → 437KB 로 보인다(내려받는 양은 레이아웃 ∪ 페이지라 비슷하다 · 1087 단지와 같은 계산상 변화).
     게이트가 느슨해지지 않게 490 → 450KB 로 낮춘다. */
  "/analysis/page": 450, // [1090] 실측 437KB(셸이 레이아웃으로)
  "/analysis/ai/[tool]/page": 480, // 실측 441KB
  /* [1240] 470 → 471: "저장 없이 떠남" 측정(소유자 "다 진행해줘")은 손댄 뒤에만 따로 불러오는 조각(NoteLeaveBeacon)으로 뺐고,
     첫 로드에 남는 건 불러오기 한 줄 · 부르는 자리뿐(로컬 469.42 → 469.79KB). Vercel 빌드는 로컬보다 0.2~1.1KB 크게 재서
     470 반올림 경계를 넘을 수 있다 — 1KB 만 올린다. 다음에 이 화면에 더할 때는 먼저 덜어 낸다. */
  /* [1253 · 17] 471 → 472: 이 화면 코드는 그대로인데 Next 15.5.29(보안 패치 — ISR 캐시 오염 등)로 모든 화면이 함께 싣는
     런타임 청크(31255)가 169.82 → 171.26KB(+1,481B)가 됐다. 운영 청크와 모듈 단위로 견줘 바뀐 것은 Next 내부 모듈 9개뿐
     (배포 id 꼬리표 · RSC 클라이언트 · 라우터 리듀서) — 이 화면의 청크(30572 · 43747 · 52619 · 4bd1b696 · 페이지)는 운영과 해시가 같다.
     로컬 471.44KB · Vercel 추정 471.8KB(런타임 표 +0.35). 앱 코드가 아니라 프레임워크 몫이라 그만큼(1KB)만 올린다. */
  "/notes/new/page": 472, // 실측 로컬 471.4KB(2026-12-08 · Next 15.5.29)
  /* [968 · 4] 단지 허브 — 홈(466KB)보다 큰 468KB(2026-09-06 제안서 실측)인데 목록에 없었다.
     사이트맵 URL 의 대부분(2.5만)이 이 라우트라 회귀를 가장 먼저 잡아야 할 곳이다.
     예산 470 은 실측 + 여유 0.4% — PriceTrendChart 서버 컴포넌트화·시세/내 기록 탭
     next/dynamic 분리 뒤의 값을 빌드에서 확인하고 낮추는 방향으로 조정한다. */
  /* [1087] 셸(PageShell — 헤더·옆 메뉴·푸터·탭바)을 app/complex/[id]/layout.tsx 로 올렸다(ISR HTML 에 로딩용 셸이 한 벌 더 저장되던 것 · 비용).
     셸 청크가 페이지 몫에서 레이아웃 몫으로 옮겨 이 표의 측정(페이지 몫만 · 루트·중첩 레이아웃 제외 — 다른 라우트와 같은 규칙)이 474 → 424KB 로
     줄었다. 실제 내려받는 양(페이지 ∪ 단지 레이아웃)은 478KB 다(1086 의 페이지 몫 474KB 와 비슷 · 레이아웃 진입 청크 몫). 게이트가 느슨해지지 않게 예산을 480 → 435 로 낮춘다(낮추는 방향만 허용). */
  "/complex/[id]/page": 435, // [968·4] 단독 실측 461KB → 병합 빌드 467KB(홈·셸 공용 청크 +6KB). [969] 480 · [1087] 435(셸 레이아웃 이동 뒤 424KB)
};

let manifest;
try {
  manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
} catch {
  console.log("· .next/app-build-manifest.json 없음 — 번들 예산 검사를 건너뜁니다(빌드 산출물 필요).");
  process.exit(0);
}

const pages = manifest.pages ?? {};
let failed = false;
const lines = [];
for (const [route, budgetKb] of Object.entries(BUDGETS_KB)) {
  const files = pages[route];
  if (!Array.isArray(files)) {
    lines.push(`· ${route}: 매니페스트에 없음(라우트 이름 변경?) — 건너뜀`);
    continue;
  }
  let bytes = 0;
  for (const f of new Set(files)) {
    if (!f.endsWith(".js")) continue;
    try {
      bytes += statSync(path.join(ROOT, ".next", f)).size;
    } catch {
      /* 파일 없음 — 무시 */
    }
  }
  const kb = Math.round(bytes / 1024);
  const over = kb > budgetKb;
  if (over) failed = true;
  lines.push(`${over ? "✗" : "✓"} ${route}: ${kb}KB / 예산 ${budgetKb}KB${over ? "  ← 초과!" : ""}`);
}
console.log(lines.join("\n"));

/* [B009 2026-08-31] 예산 목록 밖의 무거운 라우트 감시.
 *
 * 예산은 5개 라우트만 지키는데 라우트는 169개다 — 새 페이지가 500KB 로 태어나도
 * 이 게이트는 초록불이었다. 목록에 없는 라우트 중 최대 예산(495KB)을 넘는 것이
 * 생기면 실패시킨다: "이 라우트를 다이어트하거나, 근거와 함께 예산 목록에
 * 올려라"가 요구사항이 된다. 기존 라우트가 이미 넘는 상태로 발견되면 그날이
 * 등재일이다. */
const MAX_UNLISTED_KB = Math.max(...Object.values(BUDGETS_KB));
const unlistedOver = [];
/* [1051 · 배포 막힘] 로컬 실측과 Vercel 실측은 같지 않다 — Vercel 에는 로컬(.env.production)에 없는 NEXT_PUBLIC_* 값이 여럿 있어
   번들에 문자열로 들어간다. 1047·1048 은 로컬 495.2KB(반올림 495 → 통과)였던 /notes/[id] 가 Vercel 에서 496KB 로 실패해
   운영 배포가 두 번 막혔다. 상한까지 NEAR_KB 안쪽인 라우트는 실패가 아니라 "여유 부족" 경고로 적는다(소수점 실측 그대로). */
const NEAR_KB = 2.5;
const near = [];
for (const [route, files] of Object.entries(pages)) {
  if (route in BUDGETS_KB) continue;
  if (!Array.isArray(files)) continue;
  let bytes = 0;
  for (const f of new Set(files)) {
    if (!f.endsWith(".js")) continue;
    try {
      bytes += statSync(path.join(ROOT, ".next", f)).size;
    } catch {
      /* 파일 없음 — 무시 */
    }
  }
  const kb = Math.round(bytes / 1024);
  if (kb > MAX_UNLISTED_KB) unlistedOver.push(`✗ ${route}: ${kb}KB (미등재 상한 ${MAX_UNLISTED_KB}KB)`);
  else if (bytes / 1024 > MAX_UNLISTED_KB - NEAR_KB) near.push(`  ${route}: ${(bytes / 1024).toFixed(1)}KB (미등재 상한 ${MAX_UNLISTED_KB}KB)`);
}
for (const [route, budgetKb] of Object.entries(BUDGETS_KB)) {
  const files = pages[route];
  if (!Array.isArray(files)) continue;
  let bytes = 0;
  for (const f of new Set(files)) {
    if (!f.endsWith(".js")) continue;
    try {
      bytes += statSync(path.join(ROOT, ".next", f)).size;
    } catch {
      /* 파일 없음 — 무시 */
    }
  }
  /* [1253] 위 끝은 반올림 값으로 — 471.44KB / 예산 471 은 반올림(471)으로 통과하면서 "여유 부족"에도 안 잡혔다(소수 471.44 > 471).
     Vercel 은 로컬보다 크게 재므로 이런 경계가 가장 위험하다 */
  if (Math.round(bytes / 1024) <= budgetKb && bytes / 1024 > budgetKb - NEAR_KB) near.push(`  ${route}: ${(bytes / 1024).toFixed(1)}KB (예산 ${budgetKb}KB)`);
}
if (near.length > 0) {
  console.log(`⚠ 여유 ${NEAR_KB}KB 미만 — Vercel 빌드는 로컬보다 조금 크다(공개 설정값). 다음 기능을 얹기 전에 줄일 것:\n${near.join("\n")}`);
}
if (unlistedOver.length > 0) {
  failed = true;
  console.error(unlistedOver.join("\n"));
  console.error("  예산 목록 밖 라우트가 최대 예산을 넘었습니다 — 다이어트하거나 실측 근거와 함께 BUDGETS_KB 에 올리세요.");
}

if (failed) {
  console.error("\n번들 예산 초과 — 무거워진 임포트를 분리(next/dynamic)하거나 예산 근거를 갱신하세요.");
  process.exit(1);
}
console.log("✓ 번들 예산 통과");
