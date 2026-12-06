import type { MetadataRoute } from "next";

/**
 * [1250] robots.txt 글자 만들기 — lib/seo/robots-rules.ts 의 규칙을 글자로 옮긴다.
 *
 * 꼴은 Next 15 의 메타데이터 규약(app/robots.ts)이 내던 것과 **한 글자도 다르지 않게** 둔다
 * (next/dist/build/webpack/loaders/metadata/resolve-route-data.js resolveRobots 와 같은 순서·같은 빈 줄).
 * 옮긴 이유는 하나 — 그 규약은 주석 줄을 못 내서 다음(카카오) 웹마스터도구의 소유 확인 줄을 실을 수 없었다.
 */
const toArray = <T,>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);

export function serializeRobots(data: MetadataRoute.Robots): string {
  let out = "";
  for (const rule of toArray(data.rules)) {
    for (const agent of toArray(rule.userAgent || ["*"])) out += `User-Agent: ${agent}\n`;
    if (rule.allow) for (const item of toArray(rule.allow)) out += `Allow: ${item}\n`;
    if (rule.disallow) for (const item of toArray(rule.disallow)) out += `Disallow: ${item}\n`;
    if (rule.crawlDelay) out += `Crawl-delay: ${rule.crawlDelay}\n`;
    out += "\n";
  }
  if (data.host) out += `Host: ${data.host}\n`;
  if (data.sitemap) for (const item of toArray(data.sitemap)) out += `Sitemap: ${item}\n`;
  return out;
}

const DAUM_PREFIX = "#DaumWebMasterTool:";

/**
 * [1250] 다음 웹마스터도구 소유 확인 줄. 값은 Vercel 환경변수 DAUM_WEBMASTER_TOOL — 다음이 보여 주는 줄을
 * 그대로 붙여도(`#DaumWebMasterTool:…`) 앞머리 없이 코드만 넣어도 된다. 공개 값이다(robots.txt 에 그대로 보인다).
 * 줄바꿈·공백·다른 글자가 섞이면 싣지 않는다 — robots.txt 에 엉뚱한 줄이 끼면 규칙 전체가 흔들린다.
 * 다음은 이 줄을 "파일 아래"에 두라고 안내한다.
 */
export function daumWebmasterLine(raw: string | undefined): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  const code = v.startsWith(DAUM_PREFIX) ? v.slice(DAUM_PREFIX.length) : v;
  if (!/^[A-Za-z0-9:+/=_-]{8,300}$/.test(code)) return "";
  return `\n${DAUM_PREFIX}${code}\n`;
}

export function buildRobotsTxt(data: MetadataRoute.Robots, daumCode: string | undefined): string {
  return serializeRobots(data) + daumWebmasterLine(daumCode);
}
