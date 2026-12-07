#!/usr/bin/env node
/**
 * [1250 · 10] 유형별 공유 그림 4장 — 가이드 · 동 실거래 · 용어사전 · 지역 리포트 → public/og/{guide,dong,glossary,region-report}.png
 *
 * ── 왜 ────────────────────────────────────────────────────────────────
 * 네 유형이 모두 같은 기본 카드(/og-image)를 써서 카카오톡에 공유하면 무엇을 보냈는지 구분이 안 됐다.
 * 주소마다 그리면(/api/og) 쪽 수만큼 렌더 비용이 든다(가이드·용어 수백 · 동 수천 쪽) — 유형별로 한 장씩만 미리 그려 둔다.
 * 정적 파일이라 런타임 · 빌드 비용이 없고 CDN 이 그대로 낸다(미들웨어 매처가 .png 를 건너뛴다).
 * 판면은 기본 카드(app/og-image/route.tsx · 브랜드 마스터 v2.1 §07)와 같은 색 · 글꼴 · 모서리 표식에 유형 띠와 그림표만 더했다.
 *
 * 사용: node scripts/generate-og-type-cards.mjs   (글귀 · 색을 바꾸면 다시 돌려 PNG 를 함께 커밋한다)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { ImageResponse } from "next/og.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "public", "og");
const font = readFileSync(join(root, "lib", "og", "fonts", "Pretendard-Bold.subset.ttf"));

const NAVY = "#0B2545";
const RED = "#C8442B";
const HANJI = "#F6F1E7";
const SAND = "#8A7F6E";

const h = React.createElement;
const box = (style, ...children) => h("div", { style: { display: "flex", ...style } }, ...children);

/** 유형별 그림표 — 굵은 선 + 주홍 온점(브랜드 심볼과 같은 문법) */
const ICONS = {
  /* 펼친 책 */
  guide: [
    h("path", { key: 1, d: "M20 50 C 60 38, 92 42, 110 56 L 110 176 C 92 162, 60 158, 20 170 Z", fill: "none", stroke: NAVY, strokeWidth: 9, strokeLinejoin: "round" }),
    h("path", { key: 2, d: "M200 50 C 160 38, 128 42, 110 56 L 110 176 C 128 162, 160 158, 200 170 Z", fill: "none", stroke: NAVY, strokeWidth: 9, strokeLinejoin: "round" }),
    h("circle", { key: 3, cx: 110, cy: 206, r: 11, fill: RED }),
  ],
  /* 지도 핀 + 동네 블록 */
  dong: [
    h("path", { key: 1, d: "M110 24 C 70 24, 46 52, 46 86 C 46 128, 110 176, 110 176 C 110 176, 174 128, 174 86 C 174 52, 150 24, 110 24 Z", fill: "none", stroke: NAVY, strokeWidth: 9, strokeLinejoin: "round" }),
    h("circle", { key: 2, cx: 110, cy: 86, r: 16, fill: RED }),
    h("path", { key: 3, d: "M30 206 L 190 206", fill: "none", stroke: NAVY, strokeWidth: 9, strokeLinecap: "round" }),
  ],
  /* 사전 — 가 / 나 줄 */
  glossary: [
    h("rect", { key: 1, x: 40, y: 26, width: 140, height: 180, rx: 14, fill: "none", stroke: NAVY, strokeWidth: 9 }),
    h("path", { key: 2, d: "M72 78 L 148 78 M72 116 L 148 116 M72 154 L 124 154", fill: "none", stroke: NAVY, strokeWidth: 9, strokeLinecap: "round" }),
    h("circle", { key: 3, cx: 152, cy: 154, r: 10, fill: RED }),
  ],
  /* 막대 그래프 */
  "region-report": [
    h("path", { key: 1, d: "M30 206 L 190 206", fill: "none", stroke: NAVY, strokeWidth: 9, strokeLinecap: "round" }),
    h("path", { key: 2, d: "M62 178 L 62 128 M110 178 L 110 84 M158 178 L 158 108", fill: "none", stroke: NAVY, strokeWidth: 22, strokeLinecap: "round" }),
    h("circle", { key: 3, cx: 110, cy: 40, r: 12, fill: RED }),
  ],
};

/** 글귀는 사실만 — 그 유형 화면이 실제로 보여 주는 것 */
const CARDS = [
  { key: "guide", badge: "가이드", lines: ["임장부터 계약까지,", "순서대로 정리했습니다"], sub: "임장 체크리스트 · 전세 안전 점검 · 실거래가 읽는 법" },
  { key: "dong", badge: "동네 실거래", lines: ["우리 동네 아파트,", "실거래가로 봅니다"], sub: "단지별 매매 신고 · 최근 거래 · 국토교통부 기준" },
  { key: "glossary", badge: "부동산 용어사전", lines: ["어려운 부동산 용어,", "한 줄로 풀었습니다"], sub: "전세가율 · 청약가점 · LTV · DSR · 취득세" },
  { key: "region-report", badge: "지역 월간 리포트", lines: ["우리 지역 아파트,", "한 달 실거래 리포트"], sub: "거래량 · 평균가 · 중앙값 · 전월세 — 국토교통부 신고 기준" },
];

function mark(style) {
  return box(
    { position: "absolute", width: 18, height: 18, ...style },
    box({ position: "absolute", left: 0, top: 0, width: 18, height: 1, background: SAND, opacity: 0.55 }),
    box({ position: "absolute", left: 0, top: 0, width: 1, height: 18, background: SAND, opacity: 0.55 }),
  );
}

function card(c) {
  return box(
    { width: "1200px", height: "630px", flexDirection: "column", justifyContent: "space-between", background: HANJI, fontFamily: "Pretendard", position: "relative", overflow: "hidden", padding: "60px 72px" },
    mark({ left: 28, top: 28 }),
    mark({ right: 28, top: 28, transform: "scaleX(-1)" }),
    mark({ left: 28, bottom: 28, transform: "scaleY(-1)" }),
    mark({ right: 28, bottom: 28, transform: "scale(-1)" }),
    /* 잠금(심볼 + 워드마크) · 유형 띠 */
    box(
      { alignItems: "center", justifyContent: "space-between" },
      box(
        { alignItems: "center", gap: "20px" },
        h(
          "svg",
          { width: 78, height: 72, viewBox: "0 0 120 120" },
          h("path", { d: "M52 28 L68 28", fill: "none", stroke: NAVY, strokeWidth: 7, strokeLinecap: "round" }),
          h("path", { d: "M14 46 C 38 64, 82 64, 106 46", fill: "none", stroke: NAVY, strokeWidth: 7, strokeLinecap: "round" }),
          h("circle", { cx: 60, cy: 86, r: 8.5, fill: RED }),
        ),
        box(
          { flexDirection: "column", gap: "4px" },
          box({ fontSize: "36px", fontWeight: 700, letterSpacing: "4px", color: NAVY }, "내집나우"),
          box({ fontSize: "14px", fontWeight: 700, letterSpacing: "6px", color: SAND }, "NAEJIP NOW"),
        ),
      ),
      box({ background: NAVY, color: HANJI, fontSize: "28px", fontWeight: 700, padding: "12px 26px", borderRadius: "999px", letterSpacing: "1px" }, c.badge),
    ),
    /* 헤드라인 · 그림표 */
    box(
      { alignItems: "center", justifyContent: "space-between" },
      box(
        { flexDirection: "column", fontSize: "66px", fontWeight: 700, color: NAVY, lineHeight: 1.22, letterSpacing: "-1px" },
        ...c.lines.map((l) => h("span", { key: l }, l)),
      ),
      h("svg", { width: 220, height: 230, viewBox: "0 0 220 230" }, ...ICONS[c.key]),
    ),
    /* 근거 · 도메인 */
    box(
      { alignItems: "flex-end", justifyContent: "space-between", fontSize: "24px", color: SAND },
      box({ letterSpacing: "0.5px" }, c.sub),
      box({ fontSize: "22px", letterSpacing: "1px" }, "naezipnow.com"),
    ),
  );
}

mkdirSync(OUT, { recursive: true });
for (const c of CARDS) {
  const res = new ImageResponse(card(c), { width: 1200, height: 630, fonts: [{ name: "Pretendard", data: font, weight: 700, style: "normal" }] });
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(join(OUT, `${c.key}.png`), buf);
  console.log(`public/og/${c.key}.png ${(buf.length / 1024).toFixed(1)}KB`);
}
