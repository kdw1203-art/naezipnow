import type { AiAnalysisToolId } from "@/lib/ai/ai-tools";
import { TOOL_IDENTITIES } from "@/lib/ai/tool-identity";
import { WORKBENCH_ICONS } from "./tool-catalog";

/* [1255 · E] 도구 하나의 링크 · 이름 · 설명 · 아이콘 이름 — tool-catalog.ts 에서 옮겼다.
   tool-catalog 는 클라이언트(hub-hero)도 읽는 파일이라, 이 함수가 끌고 오던 tool-identity(lucide 아이콘 11종)가
   /analysis 첫 JS 에 그대로 실려 있었다. 서버 · 테스트만 이 파일을 부른다(허브 표의 카드는 workbench-cards.ts 가 조립한다). */
export function workbenchCard(id: AiAnalysisToolId) {
  const t = TOOL_IDENTITIES[id];
  return {
    href: `/analysis/ai/${id}`,
    title: t.title,
    desc: t.tagline,
    icon: WORKBENCH_ICONS[id] ?? "sparkles",
  };
}
