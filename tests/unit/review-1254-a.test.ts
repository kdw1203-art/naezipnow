/* [1254 · 1 · 6 · 10] 단지 하단 바 알림 먼저 · 전월세 월별 표 6개월 + 더 보기 · 경보 잡음(무해한 클라이언트 오류 · 실거래 신선도 대체 출처).
 * 순수 함수는 실제 코드를 부르고, 화면 · 수신부는 소스 문자열로 잠근다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isBenignClientError } from "../../lib/client/error-report";

const ROOT = new URL("../../", import.meta.url);
const raw = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
const code = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/* ── 10 · 무해한 클라이언트 오류 두 가지 ─────────────────────────────────── */

test("[1254 · 10] ResizeObserver 루프 알림은 브라우저 셋의 문구 모두 무해", () => {
  assert.equal(isBenignClientError("ResizeObserver loop limit exceeded"), true);
  assert.equal(isBenignClientError("ResizeObserver loop completed with undelivered notifications."), true);
  assert.equal(isBenignClientError("ResizeObserver loop completed with undelivered notifications.", "at x (a.js:1:2)"), true);
});

test("[1254 · 10] 스택 없는 'Script error.' 만 무해 — 스택이 있거나 다른 문구면 그대로 보고", () => {
  assert.equal(isBenignClientError("Script error."), true);
  assert.equal(isBenignClientError("Script error"), true);
  assert.equal(isBenignClientError("Script error.", ""), true);
  assert.equal(isBenignClientError("Script error.", "Error\n    at foo (https://naezipnow.com/_next/static/chunks/1.js:1:2)"), false);
  assert.equal(isBenignClientError("Uncaught TypeError: Script error in widget"), false);
  assert.equal(isBenignClientError("Cannot read properties of undefined (reading 'map')"), false);
  assert.equal(isBenignClientError("adsbygoogle.push() error: All 'ins' elements already have ads"), false);
  assert.equal(isBenignClientError(undefined), false);
  assert.equal(isBenignClientError(""), false);
});

test("[1254 · 10] 거름은 브라우저(보내기 전)와 수신부(옛 탭) 두 곳", () => {
  const reporter = code("app/components/ClientErrorReporter.tsx");
  assert.match(reporter, /isBenignClientError\(message, stack\)\) return;/);
  const route = code("app/api/metrics/client-error/route.ts");
  assert.match(route, /isBenignClientError\(body\.message, body\.stack\)/);
  /* 거른 요청도 200 — 브라우저가 재시도하지 않게 */
  assert.match(route, /skipped: true/);
});

test("[1254 · 10] 실거래 신선도 — 본 조회 실패 시 적재 기록의 마지막 성공을 읽고, 조회 오류를 버리지 않는다", () => {
  const src = code("lib/admin/source-freshness.ts");
  assert.match(src, /key: "molit_tx"[\s\S]*?fallback: \{\s*table: "market_ingest_log"[\s\S]*?value: "molit"[\s\S]*?value: "ok"/);
  assert.match(src, /const \{ data, error \} = await q\.maybeSingle\(\);\s*if \(error\)/);
  assert.match(src, /if \(!lastAt && s\.fallback\) lastAt = await latestAt\(/);
});

/* ── 1 · 하단 바: 관심 전에는 가격 알림 받기가 채움 ─────────────────────── */

test("[1254 · 1] 하단 바 — 담기 전(비로그인 포함) 채움 = 가격 알림 받기, 담은 뒤 = 이 단지 노트 쓰기", () => {
  const bar = code("app/complex/[id]/MobileActionBar.tsx");
  assert.match(bar, /readWatching\(complexId\)/);
  assert.match(bar, /"nuguzip:watchlist"/);
  assert.match(bar, /<WatchAlertCta complexId=\{complexId\} complexName=\{complexName\} source="complex" variant="bar" \/>/);
  /* 담기 전에는 하트 대신 노트 칸(같은 행동 두 번 X) · 담은 뒤에는 하트 + 노트 쓰기 채움 */
  assert.match(bar, /watching === true \? \(\s*<WatchlistButton/);
  assert.match(bar, /aria-label="이 단지 노트 쓰기"/);
  const cta = code("app/components/WatchAlertCta.tsx");
  assert.match(cta, /bar: "가격 알림 받기"/);
  assert.match(cta, /variant === "bar"/);
  /* 깔때기에서 하단 바 누름을 가른다 */
  assert.match(cta, /placement: "bar"/);
});

/* ── 6 · 전월세 월별 표: 폰 6개월 + 더 보기 ─────────────────────────────── */

test("[1254 · 6] 전월세 월별 — 폰은 최근 6개월만 펴고 나머지는 details 로 접는다(JS 0)", () => {
  const src = code("app/complex/[id]/ComplexRentSection.tsx");
  assert.match(src, /const MOBILE_HEAD = 6;/);
  assert.match(src, /shown\.slice\(0, MOBILE_HEAD\)\.map\(mobileRow\)/);
  assert.match(src, /<details className="group" data-rent-more="">/);
  assert.match(src, /이전 \{shown\.length - MOBILE_HEAD\}개월 더 보기/);
  assert.match(src, /shown\.slice\(MOBILE_HEAD\)\.map\(mobileRow\)/);
  assert.doesNotMatch(src, /"use client"/);
});
