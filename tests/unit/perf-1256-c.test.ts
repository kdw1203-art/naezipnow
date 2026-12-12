/* [1256 · C] 반응 속도(INP) — /map 지도 누름 · 끌기, /signup 비밀번호 입력.
   RUM(2026-12-11 iPhone): /map INP p75 392ms(n=14 · 지도 칸 포인터 288~648ms), /signup INP 648ms(#signup-password · 키보드 · 그리기 지연 647ms).
   고친 자리(값 · 모양은 그대로, 다시 하는 일만 줄였다)가 되돌아가지 않게 본다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchZoneShape, uniqueShapeCenter, type ZoneShape } from "@/lib/redevelopment/zone-shapes";
import { absPctText, deltaText, signedPctText } from "@/lib/format/delta";
import { pyeongPriceLabel } from "@/lib/map/price-tiers";
import { buildRedevInfoHtml, redevMarkerLabel } from "@/lib/redevelopment/map-layer";
import { createMarkerHoverStore } from "@/lib/map/marker-hover-store";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** 이름(n)을 몇 번 읽었는지 세는 도형 — 도형 이름 열쇠를 도형마다 한 번만 만드는지 본다 */
function countingShape(name: string, lng: number, lat: number, half: number, reads: { n: number }): ZoneShape {
  const p = [lng - half, lat - half, lng + half, lat - half, lng + half, lat + half, lng - half, lat + half];
  const s = { k: "UQ", c: [lng, lat] as [number, number], a: half * half * 4e10, p } as Omit<ZoneShape, "n">;
  return Object.defineProperty(s, "n", { enumerable: true, get: () => (reads.n++, name) }) as ZoneShape;
}

test("1 · /map — 구역 도형 짝짓기: 결과는 그대로 · 도형 이름 열쇠는 도형마다 한 번 · 같은 배열 · 같은 구역은 다시 쓴다", () => {
  const reads = { n: 0 };
  const a = countingShape("가나1재정비촉진구역", 127.0, 37.5, 0.002, reads);
  const b = countingShape("다라2구역", 127.01, 37.5, 0.002, reads);
  const far = countingShape("가나1구역", 127.5, 37.9, 0.002, reads);
  const shapes = [a, b, far];
  assert.equal(matchZoneShape({ name: "가나1 재정비촉진", lat: 37.5, lng: 127.0 }, shapes), a);
  const afterFirst = reads.n;
  assert.equal(afterFirst, 2, "3km 안 도형 둘만 이름을 읽는다");
  /* 다른 구역 · 같은 도형 — 이름 열쇠를 다시 만들지 않는다 */
  assert.equal(matchZoneShape({ name: "다라2구역", lat: 37.5, lng: 127.01 }, shapes), b);
  assert.equal(matchZoneShape({ name: "마바3구역", lat: 37.5, lng: 127.0 }, shapes), null, "이름이 다르면 점이 안에 있어도 짝짓지 않는다");
  assert.equal(reads.n, afterFirst, "도형 이름은 한 번만 읽는다");
  /* 새 배열(지도가 도형을 더 받아 setZoneShapes([...]) 한 경우) — 결과는 같고, 이름 열쇠는 그대로 다시 쓴다 */
  const next = [...shapes];
  assert.equal(matchZoneShape({ name: "가나1 재정비촉진", lat: 37.5, lng: 127.0 }, next), a);
  assert.equal(reads.n, afterFirst);
  /* 배열을 고쳐 쓰면(push) 그 배열의 결과를 버린다 — 더 작은 같은 이름 도형이 새로 들면 그것을 고른다 */
  const small = countingShape("가나1구역", 127.0, 37.5, 0.001, reads);
  next.push(small);
  assert.equal(matchZoneShape({ name: "가나1 재정비촉진", lat: 37.5, lng: 127.0 }, next), small);
  /* uniqueShapeCenter 도 같은 열쇠 */
  assert.deepEqual(uniqueShapeCenter("다라2", shapes), { lng: 127.01, lat: 37.5, shapeName: "다라2구역" });
  const src = strip(read("lib/redevelopment/zone-shapes.ts"));
  assert.match(src, /const shapeKeyMemo = new WeakMap<ZoneShape, string>\(\);/);
  assert.match(src, /const matchMemo = new WeakMap<readonly ZoneShape\[\], \{ len: number; hits: Map<string, ZoneShape \| null> \}>\(\);/);
  assert.equal((src.match(/zoneNameKey\(s\.n\)/g) ?? []).length, 1, "도형 이름 열쇠는 기억해 두는 한 곳에서만 만든다");
  assert.equal((src.match(/sameZoneKey\(key, shapeNameKey\(s\)\)/g) ?? []).length, 2, "짝짓기 · 유일 도형 찾기 둘 다 기억한 열쇠를 쓴다");
});

test("2 · 숫자 서식 — 서식기를 다시 써도 글자는 toLocaleString 과 같다", () => {
  const vals = [0, -0, 0.04, -0.05, 0.05, 0.15, 1, -1, 2.25, 3.14159, -12.345, 1234.56, -98765.4321, 1e7];
  for (const v of vals) {
    for (const d of [0, 1, 2]) {
      const want = `${Math.abs(v).toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
      assert.equal(absPctText(v, d), want, `absPctText(${v}, ${d})`);
    }
  }
  assert.equal(deltaText(3.21), "▲ 3.2%");
  assert.equal(deltaText(-1234.56, { compact: true }), "▼1,234.6%");
  assert.equal(deltaText(0.04), "보합");
  assert.equal(signedPctText(1234.5), "+1,234.5%");
  for (const m of [1, 999.4, 999.5, 4020, 12345.6, 1_000_000]) {
    assert.equal(pyeongPriceLabel(m), `${Math.round(m).toLocaleString("ko-KR")}만/평`);
  }
  assert.equal(pyeongPriceLabel(0), null);
  assert.equal(pyeongPriceLabel(Number.NaN), null);
  assert.equal(redevMarkerLabel({ name: "한남3구역", stageKey: "moving", households: 5816 } as Parameters<typeof redevMarkerLabel>[0], "households"), "5,816세대");
  const html = buildRedevInfoHtml({ id: "x", name: "한남3구역", typeKey: "redevelopment", stageKey: "moving", households: 12345.4 } as Parameters<typeof buildRedevInfoHtml>[0]);
  assert.ok(html.includes("예정 12,345세대"));
  /* 부를 때마다 서식기를 새로 만들던 자리 */
  assert.doesNotMatch(strip(read("lib/format/delta.ts")).match(/function fixed\([\s\S]*?\n\}/)![0], /toLocaleString/);
  assert.match(read("lib/map/price-tiers.ts"), /pyeongFormat \?\?= new Intl\.NumberFormat\("ko-KR"\);/);
  assert.doesNotMatch(read("lib/redevelopment/map-layer.ts"), /p\.households\)\.toLocaleString/);
  assert.doesNotMatch(strip(read("components/map/NaverMap.tsx")).match(/function formatEokLabel\([\s\S]*?\n\}/)![0], /toLocaleString/);
});

test("3 · /map — 라벨 폭 실측은 (글꼴 · 글자)마다 한 번 · 시스템 글꼴만 잰다", () => {
  const src = strip(read("components/map/NaverMap.tsx"));
  const fn = src.match(/function textWidth\([\s\S]*?\n\}/)![0];
  assert.match(fn, /const hit = textWidthMemo\.get\(key\);\s*if \(hit !== undefined\) return hit;/);
  assert.match(fn, /if \(textWidthMemo\.size >= 4000\) textWidthMemo\.clear\(\);/);
  /* 캐시가 옳으려면 재는 글꼴이 바뀌지 않는 시스템 글꼴이어야 한다(웹폰트가 늦게 오면 폭이 달라진다) */
  const fonts = [...src.matchAll(/textWidth\([^,]+, "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(fonts.length >= 4);
  for (const f of fonts) assert.match(f, / sans-serif$/, f);
});

test("4 · /map — 호버 카드는 따로: 지도 화면 상태가 아니다 · 위치 읽기는 한 프레임에 한 번", () => {
  const mc = strip(read("app/map/map-client.tsx"));
  assert.doesNotMatch(mc, /setHoverMarker|setHoverPos|hoverPos/, "호버 상태가 지도 화면에 없다");
  assert.match(mc, /const \[hoverStore\] = useState\(\(\) => createMarkerHoverStore<MapMarkerData>\(\)\);/);
  assert.match(mc, /const next = m && String\(m\.id\)\.startsWith\("redev:"\) \? null : m;\s*hoverStore\.set\(next\);/, "정비사업 마커 제외 규칙 그대로");
  assert.match(mc, /<MarkerHoverCard store=\{hoverStore\} wrapRef=\{mapWrapRef\} \/>/);
  const card = strip(read("app/map/MarkerHoverCard.tsx"));
  assert.match(card, /setHoverMarker\(next\);\s*if \(!next\) setHoverPos\(null\);/, "내려오면 위치도 지운다(예전과 같다)");
  assert.match(card, /if \(!raf\) raf = requestAnimationFrame\(flush\);/);
  assert.match(card, /const r = el\.getBoundingClientRect\(\);/);
  /* 내려온 뒤 늦게 온 프레임이 위치를 다시 세우지 않는다(다음 호버는 예전처럼 위치 없이 시작) */
  assert.match(card, /if \(!last \|\| !store\.get\(\)\) return;/);
  assert.match(card, /el\.removeEventListener\("mousemove", onMove\);\s*if \(raf\) cancelAnimationFrame\(raf\);/);
  assert.match(card, /left: Math\.min\(hoverPos\.x \+ 16, Math\.max\(8, hoverPos\.w - 220\)\)/);
  assert.match(card, /top: Math\.min\(hoverPos\.y \+ 16, Math\.max\(8, hoverPos\.h - 180\)\)/);
  assert.match(card, /pointer-events-none absolute z-\[46\] w-\[212px\]/);
  for (const t of ["최근 실거래 없음", "직전 거래월 대비", "전월 대비", "세대수", "준공", "평균 전용"]) assert.ok(card.includes(t), t);
  /* 저장소 — 구독한 쪽에만 알린다 · 마지막 값 · 구독 해제 */
  const store = createMarkerHoverStore<{ id: string }>();
  const got: Array<{ id: string } | null> = [];
  const off = store.subscribe((m) => got.push(m));
  const a = { id: "danji:1" };
  store.set(a);
  store.set(null);
  assert.deepEqual(got, [a, null]);
  assert.equal(store.get(), null);
  off();
  store.set(a);
  assert.equal(got.length, 2, "해제 뒤에는 받지 않는다");
  assert.equal(store.get(), a);
});

test("5 · /signup — 비밀번호 키 하나에 가입 화면 전체를 다시 그리지 않는다(칸 · 강도 줄은 SignupPasswordField 안)", () => {
  const su = strip(read("app/signup/SignupClient.tsx"));
  assert.doesNotMatch(su, /const \[password, setPassword\] = useState/);
  assert.doesNotMatch(su, /scorePassword\(|setCaps\(/);
  assert.match(su, /const passwordRef = useRef\(""\);/);
  assert.match(su, /e\.preventDefault\(\);\s*const password = passwordRef\.current;/, "제출한 순간의 값 하나로 검사 · 요청 · 자동 로그인");
  assert.match(su, /<SignupPasswordField\s+valueRef=\{passwordRef\}\s+error=\{passwordErr\}\s+onEdit=\{clearPasswordErr\}\s+showPw=\{showPw\}\s+onToggleShow=\{toggleShowPw\}\s+\/>/);
  assert.match(su, /const clearPasswordErr = useCallback\(\(\) => setFieldErr\(\(f\) => \(\{ \.\.\.f, password: undefined \}\)\), \[\]\);/);
  const f = strip(read("app/signup/SignupPasswordField.tsx"));
  assert.match(f, /export const SignupPasswordField = memo\(function SignupPasswordField\(/);
  assert.match(f, /const \[password, setPassword\] = useState\(\(\) => valueRef\.current\);/, "메일 안내 → '이메일 고치기'로 다시 붙어도 친 값 그대로");
  assert.match(f, /valueRef\.current = e\.target\.value;\s*setPassword\(e\.target\.value\);\s*if \(passwordErr\) onEdit\(\);/);
  /* DOM · 문구는 예전과 같다 */
  for (const s of [
    'id="signup-password"',
    'type={showPw ? "text" : "password"}',
    'autoComplete="new-password"',
    'enterKeyHint="done"',
    'aria-describedby={passwordErr ? "signup-password-err" : "signup-password-meter"}',
    "비밀번호 ({PASSWORD_MIN}자 이상)",
    'id="signup-password-meter"',
    "`${password.length}/${PASSWORD_MIN}자`",
    "<CapsLockNote on={caps} />",
  ]) {
    assert.ok(f.includes(s), s);
  }
});
