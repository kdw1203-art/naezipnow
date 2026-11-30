/* [1219 · 13~18] 노트 쓰기(30초 노트) — 지금 여기 · 사진 위치 · 지난 탭 값 · 자판 위 저장 · 자판 "다음" · 숫자 자판.
   순수 함수(lib/notes/nearest-complex · photo-exif · device-notes · last-taps · enter-next)는 값으로, 화면(use client)은 소스 단정으로. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  NEAR_RADIUS_M,
  distanceM,
  findNearestComplex,
  inKorea,
  nearBox,
  nearestPoint,
  pointToLocation,
  regionFromDetail,
} from "../../lib/notes/nearest-complex";
import { readExifGpsFromBuffer } from "../../lib/notes/photo-exif";
import { lastNoteLine, pickLastNote } from "../../lib/notes/device-notes";
import { loadLastTaps, tapsFromSaved } from "../../lib/notes/last-taps";
import { nextFieldOf } from "../../lib/notes/enter-next";
import { COMPLEX_ID_SEP } from "../../lib/seo/complex-slug";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");
const form = strip(read("app/notes/new/NoteForm.tsx"));
const qs = form.indexOf("{quickMode && !isEdit && !deviceSaved && (");
const quick = form.slice(qs, form.indexOf("{!quickMode && (", qs));
const nameId = (region: string, name: string) => Buffer.from(`${region}${COMPLEX_ID_SEP}${name}`, "utf8").toString("base64url");

/* ── 테스트용 JPEG(EXIF GPS) 조립 — 리틀 엔디언 TIFF · IFD0 에 GPSInfo 하나 ── */
function gpsJpeg(lat: [number, number, number], latRef: string, lng: [number, number, number], lngRef: string): ArrayBuffer {
  const b: number[] = [];
  const u16 = (n: number) => b.push(n & 0xff, (n >> 8) & 0xff);
  const u32 = (n: number) => b.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff);
  /* TIFF 헤더(8) · IFD0(2 + 12 + 4 = 18) → GPS IFD 는 26 에서 · 항목 4개(2 + 48 + 4 = 54) → 유리수는 80 부터 */
  b.push(0x49, 0x49);
  u16(0x2a);
  u32(8);
  u16(1);
  u16(0x8825); u16(4); u32(1); u32(26);
  u32(0);
  const ratOff = 26 + 2 + 4 * 12 + 4;
  u16(4);
  u16(1); u16(2); u32(2); b.push(latRef.charCodeAt(0), 0, 0, 0);
  u16(2); u16(5); u32(3); u32(ratOff);
  u16(3); u16(2); u32(2); b.push(lngRef.charCodeAt(0), 0, 0, 0);
  u16(4); u16(5); u32(3); u32(ratOff + 24);
  u32(0);
  for (const [v, den] of [
    [lat[0], 1],
    [lat[1], 1],
    [lat[2] * 100, 100],
    [lng[0], 1],
    [lng[1], 1],
    [lng[2] * 100, 100],
  ]) {
    u32(Math.round(v));
    u32(den);
  }
  const tiff = b;
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const size = app1.length + 2;
  const bytes = [0xff, 0xd8, 0xff, 0xe1, (size >> 8) & 0xff, size & 0xff, ...app1, 0xff, 0xd9];
  return new Uint8Array(bytes).buffer;
}

test("[1219 · 13 · 14] 가장 가까운 단지 — 반경 400m 안 · 직선거리 · 모양이 틀린 항목은 버린다", () => {
  const at = { lat: 37.5, lng: 127.0 };
  assert.ok(Math.abs(distanceM(at, { lat: 37.501, lng: 127.0 }) - 111) < 2, "위도 0.001° ≈ 111m");
  const box = nearBox(at);
  assert.ok(box.minLat < at.lat && box.maxLat > at.lat && box.minLng < at.lng && box.maxLng > at.lng);
  assert.ok(Math.abs(distanceM(at, { lat: box.maxLat, lng: at.lng }) - NEAR_RADIUS_M) < 2);
  const pts = [
    { id: "far", name: "먼단지", lat: 37.51, lng: 127.0 },
    { id: "b", name: "둘째", lat: 37.5015, lng: 127.0 },
    { id: "a", name: " 첫째 ", lat: 37.5005, lng: 127.0 },
    { id: "", name: "id없음", lat: 37.5, lng: 127.0 },
    { id: "x", name: "좌표없음" },
    null,
  ];
  assert.deepEqual(nearestPoint(at, pts), { id: "a", name: "첫째", lat: 37.5005, lng: 127.0 });
  assert.equal(nearestPoint(at, [pts[0]]), null, "반경 밖이면 없음");
  assert.equal(inKorea({ lat: 35.6, lng: 139.7 }), false, "국외 좌표는 묻지 않는다");
});

test("[1219 · 13 · 14] 조회는 지도 고르기와 같은 /api/map/clusters(포인트 줌) · 실패 = 없음 · 단지 → NoteLocation", async () => {
  const urls: string[] = [];
  const ok = (async (u: string) => {
    urls.push(u);
    return new Response(JSON.stringify({ mode: "points", points: [{ id: nameId("서울 송파구", "헬리오시티"), name: "헬리오시티", lat: 37.4972, lng: 127.1074 }] }));
  }) as unknown as typeof fetch;
  const hit = await findNearestComplex({ lat: 37.4971, lng: 127.1075 }, ok);
  assert.equal(hit?.name, "헬리오시티");
  assert.match(urls[0], /^\/api\/map\/clusters\?minLat=[\d.]+&maxLat=[\d.]+&minLng=[\d.]+&maxLng=[\d.]+&zoom=16$/);
  /* 같은 좌표는 한 번만 묻는다 */
  await findNearestComplex({ lat: 37.4971, lng: 127.1075 }, ok);
  assert.equal(urls.length, 1);
  const bad = (async () => new Response("x", { status: 500 })) as unknown as typeof fetch;
  assert.equal(await findNearestComplex({ lat: 37.3, lng: 127.3 }, bad), null);
  assert.equal(await findNearestComplex({ lat: 0, lng: 0 }, ok), null);
  assert.deepEqual(pointToLocation(hit!), { aptName: "헬리오시티", region: "서울 송파구", complexId: hit!.id, lat: 37.4972, lng: 127.1074 });
  assert.equal(pointToLocation({ id: "kapt.A1", name: "가락", lat: 37.5, lng: 127.1 }).region, "", "kapt.* 는 상세 응답으로 채운다");
  assert.equal(regionFromDetail({ complex: { city: "서울", district: "송파구" } }), "서울 송파구");
});

test("[1219 · 14] 사진 EXIF GPS — 도·분·초 → 도 · 남·서 부호 · GPS 없음 · 깨진 바이트는 null", () => {
  const xy = readExifGpsFromBuffer(gpsJpeg([37, 29, 49.92], "N", [127, 6, 26.64], "E"));
  assert.ok(xy && Math.abs(xy.lat - 37.4972) < 1e-4 && Math.abs(xy.lng - 127.1074) < 1e-4, JSON.stringify(xy));
  const sw = readExifGpsFromBuffer(gpsJpeg([33, 52, 0], "S", [151, 12, 0], "W"));
  assert.ok(sw && sw.lat < 0 && sw.lng < 0);
  assert.equal(readExifGpsFromBuffer(gpsJpeg([0, 0, 0], "N", [0, 0, 0], "E")), null, "0,0 은 없는 값");
  assert.equal(readExifGpsFromBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer), null);
  assert.equal(readExifGpsFromBuffer(new Uint8Array([1, 2, 3]).buffer), null);
  /* 사진을 고를 때 촬영 시각과 같은 자리에서 읽는다(리사이즈 전 원본 · 동적 import) */
  assert.match(form, /const \{ times, xy \} = await import\("@\/lib\/notes\/photo-exif"\)\.then\(\(m\) => m\.readPhotoExif\(picked\)\);\s*if \(xy\) setPhotoXY\(xy\);/);
  assert.doesNotMatch(form, /^import [^\n]*photo-exif/m, "정적 import 없음(첫 로드 예산)");
  assert.doesNotMatch(form, /photoXY[^\n]*metadata|metadata[^\n]*photoXY/, "GPS 는 저장하지 않는다");
});

test("[1219 · 13 · 14] 위치 제안 — 위치가 비었을 때만 · 권한을 이미 준 기기만(묻지 않는다) · 지연 조각", () => {
  assert.match(form, /const QuickLocHint = nextDynamic\(/);
  assert.match(quick, /\{!loc\.aptName\.trim\(\) && <QuickLocHint photoXY=\{photoXY\} onPick=\{setLoc\} \/>\}/);
  assert.ok(quick.indexOf("<QuickLocHint") < quick.indexOf("<NoteLocationSearch"), "30초 노트 맨 위");
  const h = strip(read("app/notes/new/QuickLocHint.tsx"));
  assert.match(h, /\.query\(\{ name: "geolocation" as PermissionName \}\)/);
  assert.match(h, /if \(!alive \|\| st\.state !== "granted"\) return;/, "granted 가 아니면 getCurrentPosition 을 부르지 않는다");
  assert.ok(h.indexOf('st.state !== "granted"') < h.indexOf("getCurrentPosition"));
  assert.match(h, /지금 여기: <b className="text-ink">\{here\.name\}<\/b>/);
  assert.match(h, /사진 위치: <b className="text-ink">\{photoHit\.name\}<\/b>/);
  assert.match(h, /채우기/);
  assert.doesNotMatch(h, /btn-cta|btn-primary/, "채움 파랑 없음(저장 하나)");
});

test("[1219 · 15] 지난 탭 값 — 같은 편 고르기 · 적힌 탭만 · 내 노트는 상세 한 번 · 빈 칸만 채운다", async () => {
  const now = Date.UTC(2026, 10, 30);
  const DAY = 86_400_000;
  const mine = [
    { id: "n-old", aptName: "은마아파트", score: 80, createdAt: new Date(now - 9 * DAY).toISOString() },
    { id: "n-new", aptName: "은마 아파트", score: 60, createdAt: new Date(now - 2 * DAY).toISOString() },
  ];
  const draft = { checks: { 채광: "좋음", 소음: "엉뚱", 없는항목: "좋음" }, satisfaction: 8 };
  const device = [{ aptName: "은마아파트", stars: 4, savedAt: new Date(now - 1 * DAY).toISOString(), draft }];
  assert.equal(pickLastNote({ aptName: "은마아파트" }, mine, [])?.mineId, "n-new");
  assert.equal(pickLastNote({ aptName: "은마아파트" }, mine, device)?.draft, draft, "더 최근 = 이 기기 편");
  assert.equal(lastNoteLine({ aptName: "은마아파트" }, mine, device, now), "지난번 ★4 · 어제", "지난번 한 줄은 그대로");
  assert.deepEqual(tapsFromSaved(draft.checks, draft.satisfaction), { checks: { 채광: "좋음" }, satisfaction: 8 });
  assert.equal(tapsFromSaved({ 소음: "엉뚱" }, 6), null, "탭이 없으면 버튼 없음");
  assert.equal(tapsFromSaved(undefined, 6), null);
  assert.equal(tapsFromSaved({ 주차: "아쉬움" }, 42)?.satisfaction, null, "만족도 범위 밖은 없음");
  assert.deepEqual(await loadLastTaps(pickLastNote({ aptName: "은마아파트" }, mine, device)), { checks: { 채광: "좋음" }, satisfaction: 8 });
  const urls: string[] = [];
  const f = (async (u: string) => {
    urls.push(u);
    return new Response(JSON.stringify({ note: { metadata: { fieldRatings: { 교통: "보통", 학군: "좋음" }, satisfaction: 7 } } }));
  }) as unknown as typeof fetch;
  assert.deepEqual(await loadLastTaps({ t: now, stars: 3, mineId: "n-new" }, f), { checks: { 교통: "보통", 학군: "좋음" }, satisfaction: 7 });
  assert.deepEqual(urls, ["/api/inspection/notes/n-new"]);
  assert.equal(await loadLastTaps({ t: now, stars: 3 }, f), null);
  assert.equal(await loadLastTaps(null, f), null);
  /* 화면 — QuickLastNote 같은 줄의 버튼 · 지금 고른 탭 · 별점은 덮지 않는다 */
  const ln = strip(read("app/notes/new/QuickLastNote.tsx"));
  assert.match(ln, /void loadLastTaps\(pickLastNote\(target, m, device\)\)/);
  assert.match(ln, /\{taps && p\.onFill \? \(/);
  assert.match(ln, />\s*지난 탭 값 불러오기\s*</);
  assert.match(quick, /onFill=\{\(t\) => \{\s*setChecks\(\(c\) => \(\{ \.\.\.t\.checks, \.\.\.c \}\)\);\s*setSatisfaction\(\(v\) => v \?\? t\.satisfaction\);/);
});

test("[1219 · 16] 자판 위 저장 — 30초 노트 입력 중 · visualViewport 바닥 · 입력 중 숨김 규칙 밖 · 지연 조각", () => {
  assert.match(form, /const NoteSaveBar = nextDynamic\(/);
  assert.match(form, /<NoteSaveBar\s+show=\{showSaveBar\}\s+quick=\{quickMode && !isEdit && !deviceSaved\}\s+ctaRef=\{ctaRef\}/);
  assert.doesNotMatch(form, /className="note-savebar/, "바 본문은 NoteForm 밖(첫 로드 예산)");
  const bar = strip(read("app/notes/new/NoteSaveBar.tsx"));
  assert.match(bar, /Math\.round\(window\.innerHeight - h - top\)/, "innerHeight − vv.height − vv.offsetTop");
  assert.match(bar, /const top = vv\?\.offsetTop \?\? 0;\s*const h = vv\?\.height \?\? window\.innerHeight;/);
  assert.match(bar, /vv\?\.addEventListener\("resize", sync\);\s*vv\?\.addEventListener\("scroll", sync\);/);
  assert.match(bar, /className=\{`\$\{kb === null \? "note-savebar " : ""\}fixed/, "자판 위 바는 .note-savebar(입력 중 숨김)를 쓰지 않는다");
  assert.match(bar, /style=\{kb === null \? undefined : \{ bottom: kb \+ 8 \}\}/);
  assert.match(bar, /if \(r && r\.bottom > top && r\.top \+ 96 < top \+ h\) return setBottom\(null\);/, "원래 저장이 자판 위에 보이면 띄우지 않는다");
  assert.match(bar, /if \(kb === null && !p\.show\) return null;/);
  /* 한 손 모드 단계 바도 지연 조각으로 */
  assert.match(form, /\{!quickMode && oneHand && <NoteStepNav step=\{step\} aboveSaveBar=\{showSaveBar\} onGo=\{goStep\} \/>\}/);
});

test("[1219 · 17 · 18] 자판 다음 · 숫자 자판", () => {
  assert.equal(nextFieldOf(["a", "b", "c"], "a"), "b");
  assert.equal(nextFieldOf(["a", "b", "c"], "c"), null);
  assert.equal(nextFieldOf(["a"], "z"), null);
  const en = read("lib/notes/enter-next.ts");
  assert.match(en, /if \(e\.key !== "Enter" \|\| e\.nativeEvent\.isComposing\) return;/, "한글 조합 중 Enter 는 그대로");
  const unit = strip(read("app/notes/new/NoteUnitPick.tsx"));
  assert.match(unit, /<section data-enter-scope/);
  assert.equal((unit.match(/enterKeyHint="next"\s+onKeyDown=\{focusNextOnEnter\}/g) ?? []).length, 2, "면적 → 동 → 층");
  assert.match(unit, /inputMode="decimal"\s+pattern="\[0-9\]\*\[\.\]\?\[0-9\]\*"/);
  assert.match(unit, /inputMode="numeric"\s+pattern="-\?\[0-9\]\*"/);
  const fd = strip(read("app/notes/new/NoteFieldDetail.tsx"));
  assert.match(fd, /<section data-enter-scope/);
  assert.match(fd, /inputMode="numeric"\s+pattern="\[0-9\]\*"/);
  assert.equal((fd.match(/enterKeyHint="next"\s+onKeyDown=\{focusNextOnEnter\}/g) ?? []).length, 2, "숫자 칸들 · 가까운 역");
  assert.match(fd, /<textarea[\s\S]*?enterKeyHint="done"/, "여러 줄 칸은 완료");
  const man = strip(read("app/notes/new/NoteLocationManual.tsx"));
  assert.match(man, /enterKeyHint="next"\s+onKeyDown=\{focusNextOnEnter\}/);
  assert.match(quick, /id="note-quick-memo"[\s\S]*?enterKeyHint="done"/, "한 줄 메모는 완료 그대로");
});
