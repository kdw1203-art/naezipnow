/**
 * [1256 · D4] Playwright 1.56 → 1.65.2 — ubuntu-latest 가 26.04 가 된 뒤(12-03~) "E2E Smoke"(매일) ·
 * "Weekly production review"(매주)가 `playwright install --with-deps chromium` 에서
 * "Playwright does not support chromium on ubuntu26.04-x64" 로 죽었다. 1.56 의 호스트 표는 ubuntu24.04 까지,
 * 1.65.2 의 playwright-core 에는 ubuntu26.04-x64 가 있다. 워크플로(.github/workflows)는 소유자 전용이라 손대지 않고
 * 잠금 파일로 올린다 — CI 는 `npm ci` 뒤 같은 버전의 `npx playwright install` 을 부른다.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const ver = (v: string) => v.replace(/^[^\d]*/, "").split(".").map((n) => Number.parseInt(n, 10));
const atLeast = (v: string, min: string) => {
  const a = ver(v);
  const b = ver(min);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
};

const PW = "1.65.2";

test("D4 package.json — @playwright/test ^1.65.2(devDependency)", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.devDependencies["@playwright/test"], `^${PW}`);
  assert.equal(pkg.dependencies?.["@playwright/test"], undefined, "런타임 의존성에 두지 않는다");
});

test("D4 잠금 파일 — @playwright/test · playwright · playwright-core 가 함께 1.65.2 · 다른 사본 없음", () => {
  const lock = JSON.parse(read("package-lock.json"));
  const pk = lock.packages as Record<string, { version?: string; resolved?: string; integrity?: string; dependencies?: Record<string, string>; engines?: { node?: string } }>;
  assert.equal(pk[""].devDependencies["@playwright/test"], `^${PW}`);
  for (const name of ["@playwright/test", "playwright", "playwright-core"]) {
    const e = pk[`node_modules/${name}`];
    assert.ok(e, name);
    assert.equal(e.version, PW, name);
    assert.match(e.resolved ?? "", new RegExp(`^https://registry\\.npmjs\\.org/.+-${PW.replace(/\./g, "\\.")}\\.tgz$`), name);
    assert.match(e.integrity ?? "", /^sha512-/, name);
  }
  assert.equal(pk["node_modules/@playwright/test"].dependencies?.playwright, PW);
  assert.equal(pk["node_modules/playwright"].dependencies?.["playwright-core"], PW);
  /* 중첩 사본이 남으면 CI 의 `npx playwright install` 과 테스트 러너가 다른 브라우저 판을 찾는다 */
  const copies = Object.entries(pk).filter(([k]) => /(^|\/)node_modules\/(@playwright\/test|playwright|playwright-core)$/.test(k));
  assert.deepEqual(
    copies.map(([k, v]) => `${k}@${v.version}`).sort(),
    [`node_modules/@playwright/test@${PW}`, `node_modules/playwright-core@${PW}`, `node_modules/playwright@${PW}`],
  );
  /* 26.04 호스트 표가 들어간 판(1.62.1 이상)보다 낮아지지 않는다 */
  assert.ok(atLeast(pk["node_modules/playwright-core"].version!, "1.62.1"));
});

test("D4 CI 와 맞물림 — Node 엔진(>=20) · 두 워크플로가 잠금 판으로 크로미움을 받는다(워크플로는 읽기만)", () => {
  const lock = JSON.parse(read("package-lock.json"));
  const engine = lock.packages["node_modules/playwright-core"].engines?.node as string;
  const floor = Number.parseInt(/>=\s*(\d+)/.exec(engine)?.[1] ?? "0", 10);
  assert.ok(floor > 0, engine);
  for (const wf of [".github/workflows/e2e.yml", ".github/workflows/weekly-review.yml"]) {
    const src = read(wf);
    const node = Number.parseInt(/node-version:\s*(\d+)/.exec(src)?.[1] ?? "0", 10);
    assert.ok(node >= floor, `${wf}: node ${node} >= ${floor}`);
    assert.match(src, /npm ci/, wf);
    assert.match(src, /npx playwright install --with-deps chromium/, wf);
  }
});
