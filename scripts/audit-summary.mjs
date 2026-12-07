#!/usr/bin/env node
/**
 * [1253 · 14] 월간 의존성 점검(.github/workflows/security-audit.yml) 요약 — `npm audit --omit=dev --json` 결과를 읽어
 * 운영 의존성의 high · critical 을 "같은 범위에서 고칠 판이 있다 / 메이저 버전 변경이 필요하다 / 고칠 판이 없다"로 나눈다.
 *
 * 왜: 예전 점검은 개발 도구까지 세고(`npm audit --audit-level=high`), 고칠 수 없는 것도 똑같이 빨갛게 만들어 매달 실패였다 —
 * 늘 빨간 점검은 아무도 안 본다. 이제 워크플로는 "npm audit fix 로 끝나는 운영 high · critical"이 있을 때만 실패하고,
 * 나머지는 `security-audit` 라벨 이슈 하나(본문 갱신 · 깨끗하면 닫힘)에 적는다.
 *
 * 쓰기: node scripts/audit-summary.mjs [audit.json] → audit.md 를 쓰고, GITHUB_OUTPUT 에 serious · fixable · major · unfixed 를 남긴다.
 * 순수 함수는 내보낸다(tests/unit/review-1253-b.test.ts). 저장소가 공개라 글은 무해하게(멘션 · 이슈 참조 · 표 칸) — mdSafe.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { mdSafe } from "./ops-alert-issue.mjs";

export const MARKER = "<!-- security-audit -->";
const ORDER = { critical: 0, high: 1, moderate: 2, low: 3, info: 4 };
const ADVISORY_CAP = 15;

/** fixAvailable → "auto"(npm audit fix 로 끝) · "major"(--force · 메이저 버전 변경) · "none"(고칠 판 없음) */
export function fixKind(fixAvailable) {
  if (fixAvailable === true) return "auto";
  if (fixAvailable && typeof fixAvailable === "object") return fixAvailable.isSemVerMajor ? "major" : "auto";
  return "none";
}

/** 패키지 이름은 코드 칸으로만 적는다(@scope 가 멘션이 되지 않게) — 이름에 올 수 없는 글자는 뺀다 */
function pkg(name) {
  return `\`${String(name ?? "").replace(/[^\w@/.-]/g, "")}\``;
}

export function summarizeAudit(report) {
  if (!report || typeof report !== "object") throw new Error("감사 결과(JSON)를 읽지 못함");
  if (report.error) throw new Error(`npm audit 실패 — ${report.error.summary || report.error.code || "원인 미상"}`);
  if (!report.vulnerabilities || typeof report.vulnerabilities !== "object") throw new Error("감사 결과에 vulnerabilities 가 없음(npm 7 이상 형식이 아님)");
  const rows = Object.values(report.vulnerabilities)
    .map((v) => {
      const via = Array.isArray(v?.via) ? v.via : [];
      const fa = v?.fixAvailable;
      return {
        name: String(v?.name ?? ""),
        severity: String(v?.severity ?? "info"),
        isDirect: Boolean(v?.isDirect),
        range: String(v?.range ?? ""),
        fix: fixKind(fa),
        fixTo: fa && typeof fa === "object" && fa.name ? `${fa.name}@${fa.version ?? "?"}` : null,
        viaPkgs: via.filter((x) => typeof x === "string"),
        advisories: via
          .filter((x) => x && typeof x === "object")
          .map((x) => ({ title: String(x.title ?? ""), url: String(x.url ?? ""), severity: String(x.severity ?? "") })),
      };
    })
    .sort((a, b) => (ORDER[a.severity] ?? 9) - (ORDER[b.severity] ?? 9) || a.name.localeCompare(b.name));
  const count = (sev) => rows.filter((r) => r.severity === sev).length;
  const serious = rows.filter((r) => r.severity === "critical" || r.severity === "high");
  return {
    counts: { critical: count("critical"), high: count("high"), moderate: count("moderate"), low: count("low") },
    rows,
    serious,
    fixable: serious.filter((r) => r.fix === "auto").length,
    major: serious.filter((r) => r.fix === "major").length,
    unfixed: serious.filter((r) => r.fix === "none").length,
  };
}

function fixText(r) {
  if (r.fix === "auto") return r.fixTo ? `npm audit fix → ${pkg(r.fixTo)}` : "npm audit fix";
  if (r.fix === "major") return `메이저 버전 변경 필요${r.fixTo ? ` → ${pkg(r.fixTo)}` : ""}`;
  return "고칠 판 없음";
}

export function auditMarkdown(s, { date = new Date().toISOString().slice(0, 10), runUrl = "" } = {}) {
  const c = s.counts;
  const lines = [
    MARKER,
    `## 의존성 취약점 — 운영 의존성(npm audit --omit=dev) · ${date}`,
    "",
    `critical ${c.critical} · high ${c.high} · moderate ${c.moderate} · low ${c.low}`,
    "",
  ];
  if (s.serious.length === 0) {
    lines.push("운영 의존성에 high · critical 없음.");
  } else {
    lines.push("| 패키지 | 심각도 | 직접 | 영향 범위 | 고칠 판 |", "|---|---|---|---|---|");
    for (const r of s.serious) {
      const via = r.isDirect ? "직접" : `간접${r.viaPkgs.length ? `(${r.viaPkgs.slice(0, 3).map(pkg).join(", ")})` : ""}`;
      lines.push(`| ${pkg(r.name)} | ${r.severity} | ${via} | ${mdSafe(r.range, 80)} | ${fixText(r)} |`);
    }
    lines.push(
      "",
      `- 같은 범위에서 고칠 판이 있는 것 ${s.fixable}건 — 이 점검을 실패시킨다(\`npm audit fix\` 후 package-lock.json 커밋).`,
      `- 메이저 버전 변경이 필요한 것 ${s.major}건 — 계획해서 올린다(실패시키지 않음).`,
      `- 고칠 판이 없는 것 ${s.unfixed}건 — 공지 대기(실패시키지 않음).`,
    );
    const adv = s.serious
      .flatMap((r) => r.advisories.map((a) => ({ ...a, name: r.name })))
      .sort((a, b) => (ORDER[a.severity] ?? 9) - (ORDER[b.severity] ?? 9))
      .slice(0, ADVISORY_CAP);
    if (adv.length > 0) {
      lines.push("", "권고(상위 " + ADVISORY_CAP + "):");
      for (const a of adv) {
        const url = /^https:\/\/github\.com\/advisories\/GHSA-[\w-]+$/.test(a.url) ? ` ${a.url}` : "";
        lines.push(`- [${mdSafe(a.severity, 10)}] ${pkg(a.name)} — ${mdSafe(a.title, 160)}${url}`);
      }
    }
  }
  if (runUrl) lines.push("", `실행: ${runUrl}`);
  return `${lines.join("\n")}\n`;
}

function main() {
  const file = process.argv[2] || "audit.json";
  let s;
  try {
    s = summarizeAudit(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    console.log(`::error::${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  }
  const server = process.env.GITHUB_SERVER_URL || "https://github.com";
  const runUrl = process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID ? `${server}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  const md = auditMarkdown(s, { runUrl });
  writeFileSync("audit.md", md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `serious=${s.serious.length}\nfixable=${s.fixable}\nmajor=${s.major}\nunfixed=${s.unfixed}\n`);
  }
  console.log(`운영 high·critical ${s.serious.length} — 고칠 판 ${s.fixable} · 메이저 ${s.major} · 없음 ${s.unfixed}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
