/* [1257] 소유자 2026-12-27 "사용량이 많아서 비용이 추가로 나오고 있어 최적화를 통해 비용을 절감시켜줘".
 *  실측(Vercel 청구 11-25~12-26 · 배포 목록):
 *   ① main 커밋 하나에 운영 배포가 두 번 — Git 연동(source git, Vercel 빌드 머신 192s) + 9분 뒤 deploy.yml(source cli, prebuilt).
 *      같은 SHA 를 두 번 올려 Vercel 빌드 CPU 를 따로 쓰고, 배포마다 비워지는 ISR 캐시를 두 번 다시 채웠다.
 *      빌드가 몰린 주(12-02~09)에 ISR 쓰기 · 원본 전송도 가장 컸다.
 *   ② Vercel Web Analytics 는 이벤트마다 요금 — 같은 페이지뷰를 GA4 와 1st-party TrafficRecorder 가 이미 모은다.
 *  여기서는 그 두 결정을 잠근다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

test("[1257 · 1] main 은 Git 연동으로 배포하지 않는다 — 운영 배포는 deploy.yml 한 곳", () => {
  const v = JSON.parse(read("vercel.json")) as { git?: { deploymentEnabled?: Record<string, boolean> | boolean } };
  const de = v.git?.deploymentEnabled;
  assert.ok(de && typeof de === "object", "git.deploymentEnabled 는 브랜치별 객체(미리보기는 계속 켜 둔다)");
  assert.equal((de as Record<string, boolean>).main, false, "main 의 Git 연동 배포 끔");

  /* 대신 deploy.yml 이 main 푸시마다 운영으로 올려야 한다 — 이게 빠지면 운영 배포가 멈춘다 */
  const wf = read(".github/workflows/deploy.yml");
  assert.match(wf, /push:\s*\n(?:\s*#.*\n)*\s*branches:\s*\["main"\]/, "main 푸시에 실행");
  assert.match(wf, /vercel build \$\{\{ github\.ref_name == 'main' && '--prod'/, "운영 빌드");
  assert.match(wf, /vercel deploy --prebuilt[^\n]*'--prod'/, "운영 배포");
});

test("[1257 · 2] Vercel Web Analytics 컴포넌트 없음 — GA4 · TrafficRecorder 는 그대로", () => {
  const src = strip(read("app/layout.tsx"));
  assert.doesNotMatch(src, /@vercel\/analytics/, "import 없음");
  assert.doesNotMatch(src, /<Analytics\s*\/>/, "컴포넌트 없음");
  assert.match(src, /<Ga4GtagLoader\s*\/>/, "GA4 유지");
  assert.match(src, /<TrafficRecorder\s*\/>/, "1st-party 페이지뷰 유지");
});
