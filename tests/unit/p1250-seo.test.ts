/* [1250] 포털 검색 개선 — 소유자 요청("포털에서 검색이 잘되도록 개선해줘").
   ① 공유 카드가 홈 제목을 물려받던 문제 ② og:url 누락 ③ 다음 웹마스터도구 확인 줄 ④ 사이트 이름 후보 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
/* lib/seo/page-metadata 는 alternates → next/headers 를 물고 있어 이 테스트 로더로는 못 불러온다 — 글자로 본다 */
import robots from "../../lib/seo/robots-rules.ts";
import { buildRobotsTxt, daumWebmasterLine, serializeRobots } from "../../lib/seo/robots-txt.ts";

const read = (p: string) => readFileSync(p, "utf8");

function pages(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) pages(p, out);
    else if (/^page\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

/** `openGraph: {` 에서 짝이 맞는 `}` 까지(facts-1027 과 같은 셈법) */
function openGraphBlocks(src: string): string[] {
  const res: string[] = [];
  const re = /openGraph:\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth += 1;
      else if (src[i] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    res.push(src.slice(m.index, i + 1));
  }
  return res;
}

/** 맨 바깥 층에 그 열쇠가 있는가 — images 안의 url 은 세지 않는다 */
function hasTopLevelKey(block: string, key: string): boolean {
  const body = block.slice(block.indexOf("{") + 1, block.lastIndexOf("}"));
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "{" || ch === "[" || ch === "(") depth += 1;
    else if (ch === "}" || ch === "]" || ch === ")") depth -= 1;
    else if (depth === 0 && body.startsWith(key, i) && !/[\w$.]/.test(body[i - 1] ?? " ") && /^\s*[:,}]/.test(body.slice(i + key.length, i + key.length + 3))) {
      return true;
    }
  }
  return false;
}

test("① 루트 공유 카드에는 제목·설명이 없다 — 비워 둬야 Next 가 그 쪽의 제목·설명으로 채운다", () => {
  const meta = read("lib/seo/page-metadata.ts");
  const base = meta.slice(meta.indexOf("export const BASE_OPEN_GRAPH = {"), meta.indexOf("} as const;", meta.indexOf("export const BASE_OPEN_GRAPH = {")));
  assert.ok(base.length > 0);
  assert.doesNotMatch(base, /\b(title|description)\s*:/, "루트 카드에 제목·설명이 있으면 다른 쪽이 홈 제목을 물려받는다");
  assert.match(base, /\.\.\.OG_SITE,/);
  assert.match(base, /images: DEFAULT_OG_IMAGES,/);
  assert.match(meta, /export const OG_SITE = \{ siteName: SITE_NAME, locale: "ko_KR" \} as const;/);
  assert.match(read("app/layout.tsx"), /openGraph: BASE_OPEN_GRAPH,/);
  /* Next 가 실제로 그렇게 채우는지 — 판이 바뀌면 이 가정부터 다시 본다 */
  const next = read("node_modules/next/dist/lib/metadata/resolve-metadata.js");
  assert.match(next, /function inheritFromMetadata\(target, metadata\)[\s\S]{0,200}target\.title = metadata\.title/);
  /* 홈은 브랜드 문장을 따로 적는다 */
  assert.match(read("app/page.tsx"), /openGraph: pageOpenGraph\("\/", \{/);
});

test("② og:url — canonical 과 같은 값 · 색인되는 쪽은 빠짐없이", () => {
  const meta = read("lib/seo/page-metadata.ts");
  assert.match(meta, /export function ogUrl\(path: string\): string \{\s*return seoAlternates\(path\)\.canonical as string;/, "og:url 은 canonical 과 같은 규칙");
  assert.match(meta, /return \{ \.\.\.BASE_OPEN_GRAPH, images: \[\.\.\.DEFAULT_OG_IMAGES\], url: ogUrl\(path\), \.\.\.extra \};/);

  /* canonical(seoAlternates)을 내는 색인 대상 쪽은 og:url 도 낸다 — 도우미(pageOpenGraph·buildPageMetadata)거나,
     openGraph 를 직접 적었다면 맨 바깥 층에 url 이 있어야 한다. 보관(ARCHIVED_ROBOTS)·noindex 전용 쪽은 뺀다. */
  const missing: string[] = [];
  for (const f of pages("app")) {
    const s = read(f);
    if (!/seoAlternates\(/.test(s) || /ARCHIVED_ROBOTS/.test(s)) continue;
    if (/robots:\s*\{\s*index:\s*false/.test(s) && !/index:\s*true/.test(s)) continue;
    const blocks = openGraphBlocks(s);
    const viaHelper = /pageOpenGraph\(|buildPageMetadata\(/.test(s);
    const literalOk = blocks.length > 0 && blocks.every((b) => hasTopLevelKey(b, "url"));
    if (!((viaHelper && blocks.length === 0) || literalOk)) missing.push(f);
  }
  assert.deepEqual(missing, [], `og:url 이 없는 쪽: ${missing.join(", ")}`);
});

test("③ robots.txt — 규칙은 lib/seo/robots-rules · 글자 꼴은 Next 와 같게 · 정적 파일", () => {
  assert.equal(existsSync("app/robots.ts"), false, "메타데이터 규약과 라우트가 같이 있으면 빌드가 충돌한다");
  const route = read("app/robots.txt/route.ts");
  assert.match(route, /export const dynamic = "force-static";/);
  assert.match(route, /buildRobotsTxt\(robots\(\), process\.env\.DAUM_WEBMASTER_TOOL\)/);

  /* Next 15 resolveRobots 와 같은 꼴 — 무리마다 빈 줄 · Host · Sitemap 순 */
  assert.equal(
    serializeRobots({
      rules: [
        { userAgent: "*", allow: ["/", "/api/og/"], disallow: "/admin" },
        { userAgent: ["A", "B"], disallow: "/" },
      ],
      host: "https://x.com",
      sitemap: ["https://x.com/s1.xml", "https://x.com/s2.xml"],
    }),
    "User-Agent: *\nAllow: /\nAllow: /api/og/\nDisallow: /admin\n\nUser-Agent: A\nUser-Agent: B\nDisallow: /\n\nHost: https://x.com\nSitemap: https://x.com/s1.xml\nSitemap: https://x.com/s2.xml\n",
  );
  const txt = buildRobotsTxt(robots(), undefined);
  assert.ok(txt.startsWith("User-Agent: *\nAllow: /\n"));
  assert.match(txt, /\nSitemap: https:\/\/naezipnow\.com\/sitemap\.xml\n/);
  assert.doesNotMatch(txt, /DaumWebMasterTool/, "값이 없으면 줄도 없다");
});

test("③ 다음 웹마스터도구 줄 — 앞머리 있어도 없어도 · 이상한 글자는 싣지 않는다", () => {
  const code = "0123456789abcdef0123456789abcdef:dGVzdA==";
  assert.equal(daumWebmasterLine(`#DaumWebMasterTool:${code}`), `\n#DaumWebMasterTool:${code}\n`);
  assert.equal(daumWebmasterLine(`  ${code}\n`), `\n#DaumWebMasterTool:${code}\n`, "앞뒤 공백·줄바꿈은 걷는다");
  assert.equal(daumWebmasterLine(undefined), "");
  assert.equal(daumWebmasterLine(""), "");
  assert.equal(daumWebmasterLine("abc123\nDisallow: /"), "", "가운데 줄바꿈 = 규칙을 끼워 넣는 꼴 — 싣지 않는다");
  assert.equal(daumWebmasterLine("abc 123 def 456"), "");
  assert.equal(daumWebmasterLine("short"), "", "너무 짧은 값");
  assert.ok(buildRobotsTxt(robots(), code).endsWith(`\n\n#DaumWebMasterTool:${code}\n`), "파일 맨 끝");
});

test("④ 사이트 이름 후보(alternateName) — Organization·WebSite 둘 다", () => {
  const src = read("app/components/SiteJsonLd.tsx");
  assert.match(src, /const SITE_ALTERNATE_NAMES = \["naezipnow", "naezipnow\.com"\];/);
  assert.equal((src.match(/alternateName: SITE_ALTERNATE_NAMES,/g) ?? []).length, 2);
});
