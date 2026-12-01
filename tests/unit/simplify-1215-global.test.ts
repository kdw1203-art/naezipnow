/* [1215 · 공용 정리] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결 · 내용은 직관" ·
 * "기능은 2번 안에 · 접기 안에 접기 없음" · 강조색은 ▲빨강/▼파랑만 · 채움 파랑은 주 단추 하나 — 공용 부품 몫의 잠금.
 *  39 헤더 회원가입 알약 → 작은 글자 링크          40 탭바 "기록" 떠 있는 원 → 바 안의 한 칸
 *  43·17 카드 한 모양(그림자 없음 · 반경 두 단계)   44 보조 링크 회색 + 꺾쇠
 *  45 칩은 글자만                                   46 공용 부품 주황 · 초록 강조 걷음
 *  15·16 빈 상태 한 줄 + 단추 하나 · 실패 "불러오기 실패 · 다시"
 *  18 아이콘 16 · 20 두 단계                         19 탭 두 가지(밑줄 · 세그먼트)
 *  47 한 검색(단지 · 지역 · 동네)                    49 비회원 관심 단지 3곳(이 기기)
 *  50 공유 미리보기 카드 — 단지 · 지역 · 노트는 이미 동적 카드(/api/og*)를 메타데이터로 싣는다
 *  13 공용 부품 채움 파랑 하나 + 테두리 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  GUEST_WATCH_FULL_LINE,
  GUEST_WATCH_KEY,
  GUEST_WATCH_LIMIT,
  addGuestWatch,
  isGuestWatching,
  readGuestWatch,
  removeGuestWatch,
} from "../../lib/client/guest-watchlist";
import { iconPx } from "../../lib/client/icon-size";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
const cssTail = () => {
  const css = read("app/globals.css");
  const at = css.indexOf("[1215 · 공용 정리]");
  assert.ok(at > 0, "globals.css 끝에 [1215 · 공용 정리] 블록");
  return css.slice(at);
};

test("39 헤더 — 회원가입은 채움 · 알약이 아닌 작은 글자 링크(폰에서도 보임) · 로그인 그대로", () => {
  const h = strip(read("app/components/HeaderAuth.tsx"));
  assert.match(h, /href=\{signupHref\}\s+prefetch=\{false\}\s+className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-1 t-sub font-semibold text-text-2 no-underline/);
  assert.doesNotMatch(h, /btn-navy|btn-primary/);
  assert.match(h, /href=\{loginHref\}/);
  /* 로그인한 사람은 아바타 메뉴(게스트 링크는 loading · guest 가지에서만) */
  assert.match(h, /if \(state\.status === "loading" \|\| state\.status === "guest"\) \{/);
});

test("40 탭바 — 기록은 바 안의 한 칸(돌출 · 원 · 그림자 없음) · 다른 탭과 같은 높이", () => {
  const t = strip(read("app/components/TabBar.tsx"));
  assert.doesNotMatch(t, /-mt-3\.5|njn-fab|h-\[44px\] w-\[44px\]/);
  /* [1218 · 43] 네이비 알약(.tabbar-write)도 걷었다 — 기록 칸은 다른 탭과 같은 한 모양(20px 아이콘 칸) · 라벨만 text-primary */
  assert.doesNotMatch(t, /tabbar-write/);
  /* [1230] owner-approved: 탭바 기록 · 현재 탭 강조색 파랑(text-primary) → 잉크(text-ink) — 머리 메뉴(1229 · E13)와 같은 테마 */
  assert.match(t, /isActive\(tab\) \|\| tab\.center \? "text-ink" : "text-text-2"/);
  assert.match(t, /grid grid-cols-5 items-stretch/);
  assert.match(t, /\{ label: "기록", icon: "square-plus", href: "\/notes\/new", center: true \}/);
  const tail = cssTail();
  assert.match(tail, /\.tabbar-write \{\s*background: var\(--brand-navy\);\s*color: var\(--on-dark\);/);
  assert.match(tail, /\.dark \.tabbar-write \{\s*background: var\(--on-dark\);\s*color: var\(--brand-navy\);/);
});

test("43·17 카드 한 모양 — 그림자 없음 · 올려도 선만 · 반경 두 단계 · 패딩 두 단계 · 포커스 링은 살림", () => {
  const tail = cssTail();
  assert.match(tail, /\.card:not\(:focus-visible\) \{\s*box-shadow: none;/);
  assert.match(tail, /\.card \{\s*border: 1px solid var\(--border\);\s*border-radius: var\(--radius-card\);/);
  assert.match(tail, /\.bento \{\s*border-radius: var\(--radius-card\);/);
  assert.match(tail, /\.card:hover:not\(:focus-visible\),\s*\.tile:hover:not\(:focus-visible\) \{\s*box-shadow: none;\s*transform: none;/);
  assert.match(tail, /\.card-pad-lg \{\s*padding: var\(--pad-card\);/);
  assert.doesNotMatch(tail, /#[0-9a-fA-F]{3,6}\b/, "토큰만");
});

test("44 보조 링크 — 회색 글자 + 꺾쇠(공용 부품 · 검색)", () => {
  const sh = strip(read("app/components/ui/SectionHead.tsx"));
  assert.match(sh, /className="more-link inline-flex shrink-0 items-center gap-0\.5 py-\[5px\] t-sub font-semibold text-text-2 no-underline hover:text-text-1"/);
  assert.match(sh, /<Icon name="chevron-right" size=\{16\} \/>/);
  assert.doesNotMatch(sh, /text-primary/);
  assert.match(read("app/components/Icon.tsx"), /"chevron-right": '<path d="m9 18 6-6-6-6"\/>'/);
  for (const f of [
    "app/components/AreaError.tsx",
    "app/components/EmbedSnippet.tsx",
    "app/components/explain/ExplainSheet.tsx",
    "app/components/signals/SignalBoard.tsx",
    "app/components/nav/StartSteps.tsx",
  ]) {
    assert.match(strip(read(f)), /font-semibold text-text-2/, f);
  }
  assert.match(read("app/components/RegionAlertButton.tsx"), /const TEXT_LINK = "inline-flex min-h-\[40px\] items-center gap-1\.5 t-sub font-semibold text-text-2 no-underline";/);
  const search = strip(read("app/search/search-client.tsx"));
  assert.match(search, /font-semibold text-text-2">\s*더 보기 ›/);
  assert.match(search, /font-semibold text-text-2"\s*>\s*지도 ›/);
  assert.match(strip(read("app/search/UnifiedSuggestPanel.tsx")), /text-left t-sub font-semibold text-text-2 transition-colors hover:bg-bg hover:text-text-1"/);
});

test("45 칩 — 공용 칩은 글자만(아이콘 프롭 · 아이콘 import 없음) · 추천 칩은 중립 칩", () => {
  const chip = read("app/components/ui/Chip.tsx");
  assert.doesNotMatch(chip, /import \{ Icon \}/);
  assert.doesNotMatch(chip, /icon\??:/);
  const jb = strip(read("app/components/JourneyBanner.tsx"));
  assert.match(jb, /className="group chip border border-line bg-surface px-2\.5 py-1 t-sub font-semibold text-text-1 no-underline/);
  assert.doesNotMatch(jb, /bg-primary-soft px-2\.5 py-1/);
});

test("46 강조색 — 공용 부품에 주황(warning) · 초록(success) 강조 없음", () => {
  for (const f of [
    "app/components/talk/TalkPanel.tsx",
    "app/components/signals/SignalBoard.tsx",
    "app/components/ReportButton.tsx",
    "app/components/KeywordAlertButton.tsx",
    "app/components/auth/CapsLockNote.tsx",
  ]) {
    assert.doesNotMatch(strip(read(f)), /text-warning|text-success|bg-success-soft|bg-warning-soft|border-warning-border/, f);
  }
});

test("15·16 빈 상태 한 줄 + 단추 하나(테두리) · 실패 한 모양 \"불러오기 실패 · 다시\"", () => {
  const e = strip(read("app/components/ui/EmptyState.tsx"));
  assert.match(e, /empty-line flex min-w-0 items-center gap-3/);
  assert.match(e, /<span className="font-bold text-ink">\{title\}<\/span>\s*\{desc && <span className="text-text-3"> · \{desc\}<\/span>\}/);
  assert.match(e, /<Button href=\{action\.href\} variant="outline" size="sm" className="shrink-0">/);
  assert.doesNotMatch(e, /variant="primary"/, "빈 · 실패 상태에 채움 파랑 없음");
  assert.match(e, /title = "불러오기 실패",/);
  assert.match(e, /retryLabel = "다시",/);
  assert.match(e, /error-line flex min-w-0 items-center gap-2/);
  assert.match(e, /<Icon name="warning" size=\{16\} \/>/);
  /* 관리자 톤은 원인 원문을 읽어야 해 예전 블록 그대로 */
  assert.match(e, /\{cause && visibleCause\(cause, tone\) && <p className=\{CAUSE\[tone\]\}>\{cause\}<\/p>\}/);
  /* [1219 · 46] 오류 화면 단추는 루트와 같은 "다시 시도" 하나 */
  assert.match(read("app/components/AreaError.tsx"), /retryLabel="다시 시도"/);
});

test("18 아이콘 크기 두 단계 — 16 · 20(24 이상은 그림 자리라 그대로)", () => {
  assert.equal(iconPx(11), 16);
  assert.equal(iconPx(14), 16);
  assert.equal(iconPx(17), 16);
  assert.equal(iconPx(18), 20);
  assert.equal(iconPx(20), 20);
  assert.equal(iconPx(22), 20);
  assert.equal(iconPx(28), 28);
  const icon = read("app/components/Icon.tsx");
  assert.match(icon, /size = 20,/);
  assert.match(icon, /width=\{px\}\s+height=\{px\}/);
});

test("19 탭 두 가지 — 화면 이동 = 밑줄 탭(SectionTabs · .news-tabs) · 상태 전환 = 세그먼트(.seg) · 세그먼트 호버 파랑 없음", () => {
  assert.match(read("app/components/nav/SectionTabs.tsx"), /className=\{`region-tabs news-tabs \$\{className\}`\.trim\(\)\}/);
  assert.match(read("app/components/ui/Segmented.tsx"), /className=\{`seg seg-slide/);
  assert.match(cssTail(), /\.seg > button:hover \{\s*color: var\(--ink\);/);
});

test("47 한 검색 — 단지 · 지역 · 동네가 한 화면 · 헤더 제안도 같은 순서 · 같은 이름", () => {
  const c = strip(read("app/search/search-client.tsx"));
  const ci = c.indexOf('key: "complexes"');
  const si = c.indexOf('key: "stories"');
  const li = c.indexOf('key: "listings"');
  assert.ok(ci > 0 && si > ci && li > si, "단지 → 동네 → 매물");
  assert.match(c, /key: "stories",\s*label: "동네"/);
  assert.match(c, /const ALL_GROUP_LABELS = \["단지", "동네", "매물", "임장노트", "뉴스"\];/);
  assert.match(c, /aria-label="지역"/);
  const u = read("app/search/unified-suggest.ts");
  assert.ok(u.indexOf('push("story", "동네"') < u.indexOf('push("listing", "매물"'), "헤더 제안도 동네가 매물보다 먼저");
  assert.match(read("app/components/HeaderSearch.tsx"), /placeholder="단지 · 지역 · 동네 검색"/);
  /* [1217 · 머리 빈칸] 폰 검색칸은 좁아 "단지 · ..."로 잘렸다 — 보이는 글자는 "검색", 같은 이름은 aria-label 에 */
  assert.match(read("app/components/Header.tsx"), /aria-label="단지 · 지역 · 동네 검색"[\s\S]{0,400}<span className="truncate">검색<\/span>/);
});

function memStorage(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

test("49 비회원 관심 단지 — 3곳까지 이 기기 · 4번째는 full(저장 안 함) · 깨진 값 · 저장소 불가는 조용히", () => {
  assert.equal(GUEST_WATCH_LIMIT, 3);
  const s = memStorage();
  assert.equal(addGuestWatch("a", "A단지", s, 1).status, "added");
  assert.equal(addGuestWatch("a", "A단지", s, 2).status, "exists");
  assert.equal(addGuestWatch("b", "B단지", s, 3).status, "added");
  assert.equal(addGuestWatch("c", "C단지", s, 4).status, "added");
  const full = addGuestWatch("d", "D단지", s, 5);
  assert.equal(full.status, "full");
  assert.deepEqual(readGuestWatch(s).map((x) => x.complexId), ["a", "b", "c"]);
  assert.ok(isGuestWatching("b", s));
  assert.equal(removeGuestWatch("b", s).status, "removed");
  assert.equal(addGuestWatch("d", "D단지", s, 6).status, "added");
  assert.deepEqual(readGuestWatch(s).map((x) => x.complexId), ["a", "c", "d"]);
  /* 깨진 값은 빈 목록 */
  s.data.set(GUEST_WATCH_KEY, "{not json");
  assert.deepEqual(readGuestWatch(s), []);
  /* 저장소가 던지면 unavailable · 읽기는 빈 목록 */
  const broken = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  assert.deepEqual(readGuestWatch(broken), []);
  assert.equal(addGuestWatch("x", "X", broken).status, "unavailable");
  assert.equal(addGuestWatch("x", "X", null).status, "unavailable");
  assert.match(GUEST_WATCH_FULL_LINE, /^관심 단지는 가입 없이 3곳까지 · 더 담으려면 가입$/);
});

test("49 관심 문 — 로그인한 사람은 넘겨받은 버튼 그대로 · 비회원은 하트(채움 파랑 없음) · 4번째 한 줄 + 가입 링크", () => {
  const g = strip(read("app/components/GuestWatchGate.tsx"));
  assert.match(g, /if \(readAuthedHint\(\) \|\| !storageWorks\(\)\) \{\s*setMode\("member"\);/);
  assert.match(g, /if \(mode !== "guest"\) return <>\{children\}<\/>;/);
  assert.match(g, /\{GUEST_WATCH_FULL_LINE\} ·\{" "\}/);
  assert.match(g, /href=\{signupReturnHref\(pathname\)\}/);
  assert.doesNotMatch(g, /btn-primary|bg-primary\b/);
  assert.match(g, /try \{\s*const k = "__nz_probe";/);
  /* 홈 · 마이의 관심 카드 — 비회원이면 이 기기 목록, 로그인은 예전 서버 브리핑 */
  const b = strip(read("app/components/HomeWatchlistBrief.tsx"));
  assert.match(b, /const g = readGuestWatch\(\);/);
  assert.match(b, /aria-label="이 기기의 관심 단지"/);
  assert.match(b, /return fetchHomeBrief\(\);/);
});

test("50 공유 미리보기 — 단지 · 지역 · 노트는 동적 카드(/api/og*)를 메타데이터로 싣는다(파일 카드로 덮지 않는다)", () => {
  assert.match(read("app/complex/[id]/page.tsx"), /\/api\/og\/complex\?/);
  assert.match(read("app/region/[id]/page.tsx"), /\/api\/og\?/);
  assert.match(read("app/notes/[id]/(index)/page.tsx"), /\/api\/og\/note\?/);
  for (const f of ["app/api/og/complex/route.tsx", "app/api/og/note/route.tsx"]) {
    assert.match(read(f), /ogFonts\(\)/, `${f}: Pretendard 서브셋`);
  }
  /* 지역 카드는 공용 제목 카드(/api/og) — 있다는 것만 잠근다(글꼴 경로는 그 라우트 담당) */
  assert.match(read("app/api/og/route.tsx"), /export async function GET/);
});

test("13 공용 부품 — 채움 파랑 하나 + 테두리(GuestGate · NextActions)", () => {
  const gate = strip(read("app/components/GuestGate.tsx"));
  assert.equal((gate.match(/btn-primary/g) ?? []).length, 1);
  assert.match(gate, /className="btn-secondary rounded-xl px-5 py-2\.5 t-body font-bold no-underline"/);
  assert.doesNotMatch(gate, /btn-soft/);
  const na = strip(read("app/components/NextActions.tsx"));
  assert.match(na, /a\.primary \? "btn-primary" : "btn-secondary"/);
});

test("[1215 · 49] 단지 화면 — 비회원 관심 단지 문은 붙은 뒤에 받는 조각(첫 로드 예산 435KB 유지)", () => {
  const page = readFileSync("app/complex/[id]/page.tsx", "utf8");
  assert.match(page, /import \{ GuestWatchGateLazy as GuestWatchGate \} from "@\/app\/components\/GuestWatchGateLazy";/);
  assert.match(readFileSync("app/components/GuestWatchGateLazy.tsx", "utf8"), /import\("\.\/GuestWatchGate"\)/);
  assert.match(readFileSync("scripts/check-bundle-budget.mjs", "utf8"), /"\/complex\/\[id\]\/page": 435,/);
});
