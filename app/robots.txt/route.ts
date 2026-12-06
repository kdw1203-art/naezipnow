import robots from "@/lib/seo/robots-rules";
import { buildRobotsTxt } from "@/lib/seo/robots-txt";

/**
 * /robots.txt — [1250] 메타데이터 규약(app/robots.ts)에서 라우트로 옮겼다. 규칙은 lib/seo/robots-rules.ts,
 * 글자 꼴은 lib/seo/robots-txt.ts(Next 가 내던 것과 같은 꼴). 다른 점은 하나 — 다음 웹마스터도구 확인 줄
 * (환경변수 DAUM_WEBMASTER_TOOL)을 파일 끝에 싣는다.
 *
 * force-static: 빌드 때 한 번 만들어 정적 파일로 낸다(종전과 같음). robots.txt 가 5xx 를 내면 구글은 사이트 전체를
 * 막힌 것으로 본다 — 요청마다 함수를 돌릴 이유가 없다. 환경변수를 바꾸면 다시 배포해야 반영된다.
 */
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(buildRobotsTxt(robots(), process.env.DAUM_WEBMASTER_TOOL), {
    headers: {
      "Content-Type": "text/plain",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
