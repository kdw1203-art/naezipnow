#!/usr/bin/env node
/**
 * [1213 · 간결 게이트] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결하게 · 기능 레이어가 너무 깊지 않게".
 *
 * 화면 파일(app/**\/*.tsx · 관리자 · API · 법률 문서 제외)에서 세 가지를 센다:
 *   nest  — 접기(<details>) 안의 접기 · 팝업(PopupSheet) 안의 팝업 (2겹 이상)
 *   long  — 화면에 그대로 찍히는 한국어 문장 40자 초과([1218] 70 → 40)
 *   dup   — 같은 파일에 고지 문구("투자 권유" · "매물 호가 아님" · "해제 신고" · "참고용")가 두 번 이상(FooterNote 안은 제외)
 *
 * 한 번에 다 고칠 수 없어 래칫으로 둔다(check-type-ramp 와 같은 방식):
 *   파일별 수를 baseline 에 적고, 늘어나면 실패 · 줄면 --write 로 낮춘다.
 *
 *   node scripts/check-simple-ui.mjs            # 게이트
 *   node scripts/check-simple-ui.mjs --report   # 상위 30
 *   node scripts/check-simple-ui.mjs --write    # baseline 갱신
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const BASELINE = join(ROOT, "scripts", "simple-ui-baseline.json");
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "public", "coverage"]);
const SKIP_PREFIX = ["app/admin", "app/api", "app/ops", "app/legal", "app/terms", "app/privacy", "app/methodology", "app/data-sources", "app/developers"];
/* [1218] 소유자 "2줄 이상 설명은 최소화 · 푸터로" — 폰 두 줄(약 40자)부터 긴 문장으로 센다(예전 70) */
const LONG = 40;
const DUP_PHRASES = ["투자 권유", "매물 호가 아님", "해제 신고", "참고용"];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

/** 주석 제거 — 블록 주석 · JSX 주석 · 줄 주석(문자열 안 // 는 대충 보존) */
export function stripComments(src) {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

export function countNest(src) {
  let depth = 0;
  let n = 0;
  for (const m of src.matchAll(/<details\b|<\/details>|<PopupSheet\b|<\/PopupSheet>/g)) {
    if (m[0].startsWith("</")) depth = Math.max(0, depth - 1);
    else {
      depth += 1;
      if (depth >= 2) n += 1;
    }
  }
  return n;
}

export function countLong(src) {
  let n = 0;
  for (const m of src.matchAll(/>([^<>{}]+)</g)) {
    const t = m[1].replace(/\s+/g, " ").trim();
    /* [1218] 제네릭(useState<…>) · 비교식(a < b) 사이를 글자로 잘못 잡지 않는다 — 화면 문장에는 ; = => 가 없다 */
    if (/;|=>|\buseState\b|\s=\s/.test(t)) continue;
    if (/[가-힣]/.test(t) && [...t].length > LONG) n += 1;
  }
  return n;
}

export function countDup(src) {
  const outside = src.replace(/<FooterNote\b[\s\S]*?<\/FooterNote>/g, "");
  let n = 0;
  for (const ph of DUP_PHRASES) {
    const c = outside.split(ph).length - 1;
    if (c > 1) n += c - 1;
  }
  return n;
}

export function measure(src) {
  const s = stripComments(src);
  return { nest: countNest(s), long: countLong(s), dup: countDup(s) };
}

function main() {
  const files = walk(join(ROOT, "app"))
    .map((p) => relative(ROOT, p).split("\\").join("/"))
    .filter((f) => !SKIP_PREFIX.some((s) => f.startsWith(s)));
  const now = {};
  for (const f of files) {
    const m = measure(readFileSync(join(ROOT, f), "utf8"));
    if (m.nest || m.long || m.dup) now[f] = m;
  }
  const args = new Set(process.argv.slice(2));
  const total = (o) => Object.values(o).reduce((a, m) => ({ nest: a.nest + m.nest, long: a.long + m.long, dup: a.dup + m.dup }), { nest: 0, long: 0, dup: 0 });
  if (args.has("--report")) {
    const rows = Object.entries(now).sort((a, b) => b[1].nest * 10 + b[1].long + b[1].dup - (a[1].nest * 10 + a[1].long + a[1].dup)).slice(0, 30);
    for (const [f, m] of rows) console.log(`${f}  접기2겹 ${m.nest} · 긴문장 ${m.long} · 고지중복 ${m.dup}`);
    console.log("합계", total(now));
    return;
  }
  if (args.has("--write")) {
    writeFileSync(BASELINE, JSON.stringify(now, null, 2) + "\n");
    console.log("[check-simple-ui] baseline 갱신", total(now));
    return;
  }
  const base = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : {};
  const worse = [];
  for (const [f, m] of Object.entries(now)) {
    const b = base[f] ?? { nest: 0, long: 0, dup: 0 };
    for (const k of ["nest", "long", "dup"]) if (m[k] > b[k]) worse.push(`  ✗ ${f} — ${k} ${b[k]} → ${m[k]}`);
  }
  if (worse.length) {
    console.error("[check-simple-ui] 간결 규칙 이탈이 늘었습니다 (접기 안 접기 · 40자 넘는 문장 · 같은 고지 두 번)");
    console.error(worse.join("\n"));
    console.error("  문장은 한 줄로 · 고지는 <FooterNote> 로 · 접기는 한 겹만. 의도한 증가라면 --write 로 baseline 을 갱신합니다.");
    process.exit(1);
  }
  const t = total(now);
  console.log(`[check-simple-ui] OK — 접기2겹 ${t.nest} · 긴문장 ${t.long} · 고지중복 ${t.dup} (늘어난 곳 0)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
