/* [1259] 소유자 2026-12-30 "응"(운영 배포를 PR 합칠 때마다가 아니라 하루 한 번 새벽 3시로).
 *  근거: 운영 배포마다 ISR 캐시가 통째로 비워져 로봇이 단지 화면 2.6만 쪽을 2~3일에 걸쳐 다시 그려 저장한다 —
 *  청구서 1·2위(ISR 쓰기 · 원본 전송). 배포가 몰린 12-02~09 주의 ISR 쓰기가 다음 주의 약 2.3배.
 *  여기서는 ① 푸시로는 배포하지 않음 ② 매일 03:07 KST · 수동 실행(force) ③ 운영 커밋과 같거나 문서·테스트·CI 만
 *  바뀌었으면 건너뜀 ④ 판정을 못 하면 배포(모르면 올린다)를 잠근다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldSkipBuild } from "../../scripts/vercel-ignore.mjs";

const wf = readFileSync(".github/workflows/deploy.yml", "utf8");
const onBlock = wf.slice(wf.indexOf("\non:"), wf.indexOf("\nenv:"));
const gate = wf.slice(wf.indexOf("  gate:"), wf.indexOf("  deploy:\n"));

test("[1259 · 1] 푸시로는 배포하지 않는다 — 매일 03:07 KST · 수동 실행만", () => {
  assert.doesNotMatch(onBlock, /^\s*push:/m, "main 에 합쳐도 바로 배포하지 않는다");
  assert.doesNotMatch(onBlock, /pull_request/);
  assert.match(onBlock, /- cron: "7 18 \* \* \*"/, "18:07 UTC = 03:07 KST");
  assert.match(onBlock, /workflow_dispatch:\s*\n\s*inputs:\s*\n\s*force:/, "급한 수정은 수동 실행");
  assert.match(onBlock, /type: boolean\s*\n\s*default: false/);
});

test("[1259 · 2] 배포 잡은 판정 잡 뒤에 · 판정이 배포일 때만", () => {
  assert.match(wf, /  deploy:\n    needs: gate\n    if: needs\.gate\.outputs\.deploy == 'true'\n/);
  assert.match(gate, /outputs:\s*\n\s*deploy: \$\{\{ steps\.decide\.outputs\.deploy \}\}/);
  assert.match(gate, /fetch-depth: 0/, "운영 커밋과 비교하려면 이력 전체");
  /* 비밀은 그 스텝 env 에만 */
  assert.match(gate, /env:\s*\n\s*VERCEL_TOKEN: \$\{\{ secrets\.VERCEL_TOKEN \}\}/);
});

test("[1259 · 3] 판정 — 같은 커밋 · 문서만이면 건너뜀, 모르면 배포", () => {
  assert.match(gate, /\[ "\$FORCE" = "true" \] && go true/, "force 는 비교 없이 배포");
  assert.match(gate, /target=production&state=READY&limit=1/, "최신 운영 배포");
  assert.match(gate, /meta\?\.githubCommitSha/);
  assert.match(gate, /\[ -z "\$PROD_SHA" \] && go true/, "운영 커밋을 못 읽으면 배포");
  assert.match(gate, /\[ "\$PROD_SHA" = "\$HEAD_SHA" \] && go false/, "같으면 건너뜀");
  assert.match(gate, /git cat-file -e "\$\{PROD_SHA\}\^\{commit\}" 2>\/dev\/null \|\| go true/, "이력에 없으면 배포");
  assert.match(gate, /node scripts\/vercel-ignore\.mjs --dry "\$\{PROD_SHA\}\.\.\$\{HEAD_SHA\}" \|\| true\)/, "판정 스크립트가 죽어도 배포 쪽으로");
  assert.match(gate, /\*"→ 생략"\*\) go false/);
  assert.match(gate, /\*\) go true/);
  /* 판정 스크립트의 규칙: 문서·테스트·CI 만 → 생략, 코드 한 줄이라도 → 빌드 */
  assert.equal(shouldSkipBuild({ ref: null, changedFiles: [".github/workflows/deploy.yml", "tests/unit/cost-1259.test.ts"] }).skip, true);
  assert.equal(shouldSkipBuild({ ref: null, changedFiles: ["docs/a.md", "app/page.tsx"] }).skip, false);
  assert.equal(shouldSkipBuild({ ref: null, changedFiles: [] }).skip, false, "비교 실패(0개)는 배포");
});

test("[1259 · 4] 운영 빌드 · 배포 단계는 그대로(main 기준)", () => {
  assert.match(wf, /vercel build \$\{\{ github\.ref_name == 'main' && '--prod'/);
  assert.match(wf, /vercel deploy --prebuilt[^\n]*'--prod'/);
  assert.match(wf, /name: Vercel pause pre-check\n\s*if: github\.ref_name == 'main'/);
});
