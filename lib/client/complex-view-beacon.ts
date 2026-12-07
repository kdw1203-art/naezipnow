/**
 * [1253 · E45] 깔때기 2칸 "단지 보기"(complex_view) — 단지 화면이 사람 방문에게 열렸을 때 단지마다 한 번(이 문서 안).
 *
 * 깔때기: search_results(검색해서 결과를 봤다) → complex_view → watch_alert_click · watchlist_add(관심·알림) → signup_complete.
 * 단지 화면은 사이트맵 URL 의 대부분이라 로봇이 가장 많이 여는 화면이다 — 컴퓨터 꼴 UA 는 첫 진짜 입력(또는 다른 사이트에서 온 문서)
 * 뒤에만 센다(lib/client/human-input · 규칙은 lib/metrics/human-visit). 같은 문서에서 같은 단지를 다시 열어도 한 번.
 * 화면 첫 로드에 싣지 않는다 — app/components/ComplexViewBeacon 이 붙은 뒤에 이 조각을 받는다(/complex/[id] 예산).
 */
import { whenHumanVisit } from "@/lib/client/human-input";
import { trackPlatformEvent } from "@/lib/platform-events-client";

const sent = new Set<string>();

/** 기다림을 건다 — 돌려준 함수로 거둔다(화면을 떠나면 그 화면의 기다림은 버린다) */
export function startComplexViewBeacon(complexId: string, path: string): () => void {
  const id = complexId.trim().slice(0, 120);
  if (!id || sent.has(id)) return () => {};
  return whenHumanVisit(() => {
    if (sent.has(id)) return;
    sent.add(id);
    trackPlatformEvent({
      eventName: "complex_view",
      source: "complex",
      campaign: "funnel",
      path: path.slice(0, 300),
      metadata: { funnel: "core", complexId: id },
    });
  });
}
