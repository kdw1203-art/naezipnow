#!/usr/bin/env node
/**
 * [1253 · 9] 운영 경보 → GitHub 이슈 하나(`ops-alert` 라벨). .github/workflows/ops-alert.yml 이 매시간 돌린다.
 *
 * 왜: 경보 메일(/api/cron/alert-email)이 2026-11-18 부터 SMTP 535 로 죽었다 — 그 뒤 심각 경보 70여 건이 아무에게도 닿지 않았다.
 * 메일이 살아나도 두 번째 통로로 남긴다(GitHub 알림 = 저장소 Watch 설정대로 소유자에게 메일 · 앱 알림).
 *
 * 동작(한 번 실행):
 *  1) `ops-alert` 라벨 이슈를 최신 순으로 읽는다. 열린 이슈의 본문(없으면 가장 최근 닫힌 이슈) 끝 표식
 *     `<!-- ops-alert:last-id=N;at=ISO -->` 이 커서다.
 *  2) 사이트 피드(/api/cron/ops-alert-feed · Bearer CRON_SECRET)에서 커서 뒤의 새 경보를 받는다.
 *  3) 열린 이슈가 있으면 새 경보마다 댓글 하나(최대 COMMENT_CAP · 넘치면 "외 N건" 한 개) → 본문(지금 울리는 경보 · 표식)을 고친다.
 *     열린 이슈가 없으면 알릴 것이 있을 때만 새로 연다 — 첫 이슈는 "메일이 끊긴 뒤 쌓인 심각 경보" 요약을 본문에 싣고
 *     댓글은 달지 않는다(70건 댓글 폭탄 금지). 소유자가 닫은 뒤라면 그 이슈의 커서 뒤에 새 경보가 왔을 때만 연다.
 *     열린 이슈가 둘 이상이면 가장 새 것만 남기고 닫는다.
 *  4) 피드를 못 읽으면 아무것도 쓰지 않고 실패로 끝난다(Actions 실패 알림이 따로 간다).
 *
 * env: SITE(기본 https://naezipnow.com) · CRON_SECRET · GH_TOKEN(또는 GITHUB_TOKEN) · GITHUB_REPOSITORY(owner/repo)
 *      OPS_ALERT_MIN_SEVERITY = critical(기본) | warn · DRY_RUN=1 이면 읽기만 하고 쓸 내용을 출력한다.
 * 저장소가 공개라 경보 글은 피드가 이미 가려서 준다(lib/ops/alert-feed.ts redactAlertText). 여기서는 마크다운만 무해하게 만든다
 * (멘션 · 이슈 참조 · 표 · 코드 울타리). 순수 함수는 내보낸다(tests/unit/review-1253-b.test.ts).
 */
import { pathToFileURL } from "node:url";

export const LABEL = "ops-alert";
export const ISSUE_TITLE = "운영 경보 — 메일 대신 이 이슈로 알림 (ops-alert)";
export const COMMENT_CAP = 10;
const MARKER_RE = /<!--\s*ops-alert:last-id=(\d+)(?:;at=([^\s>]+))?\s*-->/;
const DAY_MS = 86_400_000;
const SEVERITY_LABEL = { critical: "심각", warn: "주의" };

/** 본문 끝 표식 → 커서. 없거나 깨졌으면 null */
export function parseMarker(body) {
  const m = MARKER_RE.exec(String(body ?? ""));
  if (!m) return null;
  const lastId = Number(m[1]);
  if (!Number.isSafeInteger(lastId) || lastId < 0) return null;
  const at = m[2] && Number.isFinite(Date.parse(m[2])) ? m[2] : null;
  return { lastId, at };
}

export function markerLine(lastId, at) {
  return `<!-- ops-alert:last-id=${lastId};at=${at} -->`;
}

/** 피드 창(일) — 커서 시각부터 지금까지 + 하루 여유 · 1..14. 커서 시각을 모르면 2일 */
export function feedDays(at, now) {
  const t = at ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(t)) return 2;
  return Math.min(14, Math.max(1, Math.ceil((now.getTime() - t) / DAY_MS) + 1));
}

/** 이슈에 싣는 한 줄 — 멘션(@) · 이슈 참조(#123) · 표 칸(|) · 코드(`) · 태그(<)가 동작하지 않게. 자른 뒤에 바꾼다 */
export function mdSafe(text, max = 400) {
  let s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (s.length > max) s = `${s.slice(0, max - 1)}…`;
  return s
    .replace(/`/g, "'")
    .replace(/@/g, "@​")
    .replace(/#(?=\d)/g, "#​")
    .replace(/\|/g, "\\|")
    .replace(/</g, "&lt;");
}

/** KST 표기 "12-07 09:05" — 소유자가 읽는 시각 */
export function kstLabel(iso) {
  const t = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(t)) return "시각 미상";
  const k = new Date(t + 9 * 3_600_000).toISOString();
  return `${k.slice(5, 10)} ${k.slice(11, 16)}`;
}

function severityText(s) {
  return SEVERITY_LABEL[s] ?? mdSafe(s, 20);
}

function byCheckText(byCheck) {
  return (byCheck ?? [])
    .slice(0, 8)
    .map((c) => `\`${mdSafe(c.check, 80)}\` ${c.count}건`)
    .join(" · ");
}

/* "#<id>" 는 이슈 참조로 바뀐다 — 경보 번호는 "id <n>" 으로 적는다 */
export function alertComment(a) {
  return [
    `**${severityText(a.severity)}** · \`${mdSafe(a.check, 80)}\` · ${kstLabel(a.at)} KST`,
    "",
    mdSafe(a.detail) || "(내용 없음)",
    "",
    `<sub>경보 id ${Number(a.id) || 0} · 자세히: 운영 콘솔 /admin/ops</sub>`,
  ].join("\n");
}

export function overflowComment(skipped, byCheck) {
  return `외 ${skipped}건 더 — 한 회차에 댓글은 ${COMMENT_CAP}개까지만 단다. 이번 회차 검사별: ${byCheckText(byCheck)}\n\n자세히: 운영 콘솔 /admin/ops`;
}

function activeTable(active) {
  if (!active?.length) return "지금 울리고 있는 경보 없음.";
  return [
    "| 심각도 | 검사 | 횟수 | 처음 | 마지막 | 내용 |",
    "|---|---|---:|---|---|---|",
    ...active.map(
      (a) =>
        `| ${severityText(a.severity)} | \`${mdSafe(a.check, 80)}\` | ${Number(a.count) || 0} | ${kstLabel(a.since)} | ${kstLabel(a.last)} | ${mdSafe(a.detail, 160)} |`,
    ),
  ].join("\n");
}

/** 이슈 본문 — 매 실행 새로 쓴다(지금 울리는 경보 · 메일 상태 · 커서 표식) */
export function issueBody(feed, { intro = [], min = "critical" } = {}) {
  const unset = feed.emailConfigured === false ? " · 메일 발송 미설정" : "";
  const mail = feed.lastEmailAt ? `경보 메일 마지막 발송 ${kstLabel(feed.lastEmailAt)} KST${unset}` : `경보 메일 발송 기록 없음${unset}`;
  return [
    "운영 경보(ops.health_alert_log)를 매시간 옮겨 적는 이슈입니다 — 새 경보마다 댓글이 달립니다(GitHub 알림).",
    `기준: ${min === "warn" ? "주의 이상" : "심각"} 경보 · 출처 /api/cron/ops-alert-feed · .github/workflows/ops-alert.yml`,
    "다 해결되면 닫아도 됩니다 — 다음 경보가 오면 새 이슈가 열리고, 닫은 뒤의 경보부터 이어 적습니다.",
    "",
    ...intro,
    `### 지금 울리고 있는 경보 (${Number(feed.activeTotal ?? feed.active?.length) || 0})`,
    "",
    activeTable(feed.active),
    "",
    `<sub>${mail} · 마지막 확인 ${kstLabel(feed.now)} KST</sub>`,
    "",
    markerLine(Number(feed.lastId) || 0, feed.now),
  ].join("\n");
}

/** 새 이슈 머리말 — 처음이면 메일이 끊긴 뒤 쌓인 것(검사별), 닫힌 이슈 뒤라면 그 뒤로 온 경보(한 줄씩) */
export function openingIntro(feed, resumed) {
  if (resumed) {
    const shown = (feed.newAlerts ?? []).slice(0, COMMENT_CAP);
    if (shown.length === 0) return [];
    const total = Number(feed.newAlertsTotal ?? shown.length) || shown.length;
    return [
      `### 지난 이슈를 닫은 뒤 온 경보 (${total}건)`,
      "",
      ...shown.map((a) => `- **${severityText(a.severity)}** \`${mdSafe(a.check, 80)}\` · ${kstLabel(a.at)} KST — ${mdSafe(a.detail, 200)}`),
      ...(total > shown.length ? [`- 외 ${total - shown.length}건 — ${byCheckText(feed.newByCheck)}`] : []),
      "",
    ];
  }
  const u = feed.undelivered;
  if (!u?.count) return [];
  const since = feed.lastEmailAt ? `${kstLabel(feed.lastEmailAt)} KST 마지막 경보 메일 뒤` : "경보 메일 기록이 없는 동안";
  return [
    `### 아무에게도 닿지 않은 심각 경보 — ${since} ${u.count}건 (최근 ${Number(feed.days) || 30}일 창)`,
    "",
    ...(u.checks ?? []).slice(0, 15).map((c) => `- \`${mdSafe(c.check, 80)}\` ${Number(c.count) || 0}건`),
    "",
  ];
}

/** 커서 — 열린 이슈(가장 새 것), 없으면 표식이 있는 가장 최근 이슈. issues 는 최신 순 */
export function cursorOf(issues) {
  const list = (issues ?? []).filter((i) => !i.pull_request);
  const open = list.find((i) => i.state === "open");
  if (open) return parseMarker(open.body);
  for (const i of list) {
    const c = parseMarker(i.body);
    if (c) return c;
  }
  return null;
}

/**
 * 이번 실행에서 할 일 — 순수. issues 는 라벨 이슈 목록(최신 순).
 * action: "update"(열린 이슈에 댓글 · 본문) | "create"(새 이슈) | "none"(열린 이슈 없음 · 알릴 것 없음)
 */
export function planRun(issues, feed, { min = "critical" } = {}) {
  const list = (issues ?? []).filter((i) => !i.pull_request);
  const opens = list.filter((i) => i.state === "open");
  const open = opens[0] ?? null;
  if (open) {
    /* 표식이 없으면(손으로 지움 등) 이번엔 댓글 없이 커서만 다시 잡는다 — 창 안 경보를 전부 다시 달지 않게 */
    const baseline = !parseMarker(open.body);
    const shown = baseline ? [] : (feed.newAlerts ?? []).slice(0, COMMENT_CAP);
    const comments = shown.map(alertComment);
    const skipped = baseline ? 0 : (Number(feed.newAlertsTotal ?? shown.length) || 0) - shown.length;
    if (skipped > 0) comments.push(overflowComment(skipped, feed.newByCheck));
    return { action: "update", open, extraOpen: opens.slice(1), comments, body: issueBody(feed, { min }) };
  }
  const resumed = list.some((i) => parseMarker(i.body));
  const worth = resumed
    ? (Number(feed.newAlertsTotal) || 0) > 0
    : (Number(feed.undelivered?.count) || 0) > 0 || (Number(feed.activeTotal) || 0) > 0;
  if (!worth) return { action: "none", open: null, extraOpen: [], comments: [], body: "" };
  return { action: "create", open: null, extraOpen: [], comments: [], body: issueBody(feed, { min, intro: openingIntro(feed, resumed) }) };
}

/* ───────────────────────── 실행(네트워크) ───────────────────────── */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gh(method, path, body) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ops-alert-issue",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, ok: res.ok, json };
}

async function must(method, path, body) {
  const r = await gh(method, path, body);
  if (!r.ok) throw new Error(`GitHub ${method} ${path} → HTTP ${r.status}: ${JSON.stringify(r.json)?.slice(0, 300)}`);
  return r.json;
}

async function main() {
  const site = (process.env.SITE || "https://naezipnow.com").replace(/\/+$/, "");
  const secret = process.env.CRON_SECRET?.trim();
  const repo = process.env.GITHUB_REPOSITORY?.trim();
  const dry = process.env.DRY_RUN === "1";
  const min = process.env.OPS_ALERT_MIN_SEVERITY === "warn" ? "warn" : "critical";
  if (!secret) throw new Error("CRON_SECRET 미설정 — 저장소 Secrets 에 CRON_SECRET 이 있어야 피드를 읽는다");
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("GITHUB_REPOSITORY(owner/repo) 미설정");
  if (!(process.env.GH_TOKEN || process.env.GITHUB_TOKEN)) throw new Error("GH_TOKEN 미설정 — 워크플로가 GITHUB_TOKEN(issues: write)을 넘겨야 한다");

  const issues = await must("GET", `/repos/${repo}/issues?labels=${LABEL}&state=all&sort=created&direction=desc&per_page=20`);
  const cursor = cursorOf(issues);
  const q = new URLSearchParams({ after: String(cursor?.lastId ?? 0), min });
  /* 커서가 하나도 없으면 첫 실행 — 메일이 끊긴 뒤 쌓인 심각 경보 요약을 받는다(창 30일) */
  if (!cursor) q.set("undelivered", "1");
  else q.set("days", String(feedDays(cursor.at, new Date())));

  const res = await fetch(`${site}/api/cron/ops-alert-feed?${q}`, {
    headers: { Authorization: `Bearer ${secret}`, "User-Agent": "ops-alert-issue" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`피드 HTTP ${res.status} — ${site}/api/cron/ops-alert-feed`);
  const feed = await res.json();
  if (!feed?.ok) throw new Error(`피드 응답 이상: ${JSON.stringify(feed).slice(0, 200)}`);

  const plan = planRun(issues, feed, { min });
  console.log(
    `[ops-alert] 커서 ${cursor?.lastId ?? "없음"} → ${feed.lastId} · 새 경보 ${feed.newAlertsTotal} · 울리는 중 ${feed.activeTotal} · ` +
      (plan.action === "update" ? `이슈 #${plan.open.number} 댓글 ${plan.comments.length}` : plan.action === "create" ? "새 이슈" : "할 일 없음"),
  );
  if (dry || plan.action === "none") {
    if (dry && plan.body) console.log(plan.body);
    if (dry) for (const c of plan.comments) console.log(`--- 댓글 ---\n${c}`);
    return;
  }

  if (plan.action === "create") {
    /* 라벨이 없으면 만든다(이미 있으면 422 — 그대로 지나간다) */
    const l = await gh("POST", `/repos/${repo}/labels`, { name: LABEL, color: "b60205", description: "운영 경보 피드 (.github/workflows/ops-alert.yml)" });
    if (!l.ok && l.status !== 422) throw new Error(`라벨 생성 실패 HTTP ${l.status}`);
    const created = await must("POST", `/repos/${repo}/issues`, { title: ISSUE_TITLE, body: plan.body, labels: [LABEL] });
    console.log(`[ops-alert] 이슈 #${created.number} 열림`);
    return;
  }

  for (const [i, body] of plan.comments.entries()) {
    if (i > 0) await sleep(1_000); /* 연속 쓰기는 1초 간격(GitHub 2차 한도) */
    await must("POST", `/repos/${repo}/issues/${plan.open.number}/comments`, { body });
  }
  /* 표식(커서)은 댓글을 다 단 뒤에 옮긴다 — 중간에 죽으면 다음 회차가 같은 경보를 다시 단다(빠뜨리지 않는 쪽) */
  await must("PATCH", `/repos/${repo}/issues/${plan.open.number}`, { body: plan.body });
  for (const extra of plan.extraOpen) {
    await must("POST", `/repos/${repo}/issues/${extra.number}/comments`, { body: `#${plan.open.number} 에 이어 적는다 — 이 이슈는 닫는다.` });
    await must("PATCH", `/repos/${repo}/issues/${extra.number}`, { state: "closed", state_reason: "not_planned" });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`[ops-alert] ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
