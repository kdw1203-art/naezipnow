/* [1244] 서울 신속통합기획 대상지(지정 전) — 누리집 아카이브 제목 → 자치구 · 지번/구역명 · 종류 · 기획 상태 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSintongListing, parseSintongTitle, sintongId, sintongLot } from "../../lib/redevelopment/sintong";
import { STAGES, STAGE_COLORS, stageLabel } from "../../lib/redevelopment/types";

test("[1244] 제목 해석 — 지번 · 기획중 · 종류", () => {
  const a = parseSintongTitle("544406", "[서남권] 양천구 신월1동 229 일대 재개발 (기획중)");
  assert.deepEqual(a, { postId: "544406", gu: "양천구", name: "신월1동 229 일대", typeKey: "redev", status: "기획중", lot: { dong: "신월1동", lot: "229" } });
  const b = parseSintongTitle("542573", "[동북권] 성북구 삼선동1가 277 일대 재개발");
  assert.equal(b?.status, "기획완료");
  assert.deepEqual(b?.lot, { dong: "삼선동1가", lot: "277" });
  const c = parseSintongTitle("531448", "[동북권] 노원구 상계주공5 재건축");
  assert.equal(c?.typeKey, "rebuild");
  assert.equal(c?.lot, null);
  assert.equal(parseSintongTitle("1", "[서북권] 마포구 공덕동 11-24")?.typeKey, "redev", "종류가 빠지면 이름으로");
  assert.equal(parseSintongTitle("1", "[동남권] 대치미도 아파트 재건축"), null, "자치구가 없으면 싣지 않는다");
  assert.equal(sintongId("544406"), "st-544406");
  assert.deepEqual(sintongLot("수유동 산1 일대"), { dong: "수유동", lot: "산1" });
  assert.equal(sintongLot("금호21구역"), null);
});

test("[1244] 목록 HTML → 글 번호 · 제목(권역 꼬리표로 시작하는 것만)", () => {
  const html = '<a href="https://news.seoul.go.kr/citybuild/archives/544406?listPage=1">[서남권] 양천구 신월1동 229 일대 재개발 (기획중)</a>'
    + '<a href="https://news.seoul.go.kr/citybuild/archives/544406?listPage=1">[서남권] 양천구 신월1동 229 일대 재개발 (기획중)</a>'
    + '<a href="https://news.seoul.go.kr/citybuild/archives/111">공지사항</a>';
  assert.deepEqual(parseSintongListing(html), [{ postId: "544406", title: "[서남권] 양천구 신월1동 229 일대 재개발 (기획중)" }]);
});

test("[1244] 진행단계 맨 앞 '신속통합기획'(지정 전) · 다른 색", () => {
  assert.equal(STAGES[0].key, "candidate");
  assert.equal(stageLabel("candidate"), "신속통합기획");
  assert.equal(new Set(Object.values(STAGE_COLORS)).size, STAGES.length);
});
