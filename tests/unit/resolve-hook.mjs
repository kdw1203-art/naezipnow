/**
 * resolve 훅 — @/ 별칭과 확장자 없는 상대 import 를 실제 .ts 파일로 해석한다.
 * register.mjs 가 등록한다. 테스트 실행 시에만 쓰인다.
 *
 * [2026-08-27 수리] 윈도우에서 상대 import 가 전부 깨져 있었다.
 *
 * 예전 코드는 부모 파일의 디렉터리를 이렇게 구했다:
 *     const dir = parentPath.slice(0, parentPath.lastIndexOf("/"));
 * 그런데 윈도우에서 fileURLToPath 는 역슬래시 경로를 돌려준다
 * (C:\...\tests\unit\x.test.ts). 거기엔 "/" 가 하나도 없으므로 lastIndexOf 는
 * -1 이고, slice(0, -1) 은 **파일명 마지막 한 글자만 잘라 낸다**:
 *     C:\...\tests\unit\x.test.t
 * 이걸 디렉터리로 쓰면 ../../lib/... 가 한 단계 얕게 풀려
 * tests/lib/... 를 찾다 실패하고, 훅이 그냥 통과시켜 ERR_MODULE_NOT_FOUND 가 난다.
 * 그래서 확장자를 **적어 준** 테스트(`.../ai-tools.ts`)만 통과하고, 확장자를
 * 생략한 테스트(plan-labels·billing-periods·fail-categories·imjang-* 등)는
 * 윈도우에서만 통째로 실패했다. 리눅스(CI·컨테이너)에서는 "/" 라 멀쩡했으므로
 * 아무도 못 봤다 — 플랫폼 하나에서만 죽는 조용한 고장이다.
 *
 * 경로 조작은 손으로 하지 않고 node:path 에 맡긴다(구분자를 아는 유일한 코드다).
 */
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = process.cwd();

/* [1007] 후보는 **파일**이어야 한다. 예전엔 existsSync 만 봐서 `@/lib/log` 가 lib/log.ts 대신
   같은 이름의 **디렉터리**(lib/log/ — sample.ts 가 생기며 처음 등장)에 걸려 ESM 이
   "Directory import is not supported" 로 죽었다. TypeScript 와 같은 순서(파일 → 확장자 → index)다. */
function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function firstExisting(baseNoExt) {
  for (const cand of [
    baseNoExt,
    `${baseNoExt}.ts`,
    `${baseNoExt}.tsx`,
    path.join(baseNoExt, "index.ts"),
  ]) {
    if (existsSync(cand) && isFile(cand)) return cand;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  /* [1054] `import "server-only"` — 표식 패키지가 node_modules 에 따로 없을 때(Next 가 컴파일본만 가진 설치)
     Next 의 빈 사본(empty.js)으로 푼다. 서버 전용 순수 함수(lib/region/monthly-report 등)를 테스트에서 그대로 부르기 위해서다. */
  if (specifier === "server-only") {
    try {
      return await nextResolve(specifier, context);
    } catch {
      const empty = path.resolve(ROOT, "node_modules/next/dist/compiled/server-only/empty.js");
      if (existsSync(empty)) return nextResolve(pathToFileURL(empty).href, context);
      throw new Error("server-only 를 풀 수 없음");
    }
  }
  /* [1253] `next/cache` 처럼 확장자 없는 next 하위 진입점 — ESM 은 package exports 가 없는 CJS 하위 경로를 못 푼다.
     next 가 루트에 둔 `next/<이름>.js` 로 푼다(서버 모듈이 unstable_cache 를 import 해도 순수 함수 테스트가 그대로 돈다). */
  if (/^next\/[a-z][a-z-]*$/.test(specifier)) {
    try {
      return await nextResolve(specifier, context);
    } catch {
      const js = path.resolve(ROOT, `node_modules/${specifier}.js`);
      if (existsSync(js)) return nextResolve(pathToFileURL(js).href, context);
      throw new Error(`${specifier} 를 풀 수 없음`);
    }
  }
  // @/foo/bar → <root>/foo/bar(.ts|.tsx|/index.ts)
  if (specifier.startsWith("@/")) {
    const hit = firstExisting(path.resolve(ROOT, specifier.slice(2)));
    if (hit) return nextResolve(pathToFileURL(hit).href, context);
  }
  // ./x or ../x without extension → add .ts/.tsx
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !/\.[cm]?[jt]sx?$/.test(specifier)
  ) {
    if (context.parentURL) {
      const dir = path.dirname(fileURLToPath(context.parentURL));
      const hit = firstExisting(path.resolve(dir, specifier));
      if (hit) return nextResolve(pathToFileURL(hit).href, context);
    }
  }
  return nextResolve(specifier, context);
}
