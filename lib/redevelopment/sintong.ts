/**
 * [1244] 서울 신속통합기획 대상지 — 소유자 "서울 및 경기도에 집중해서 추가수집" · "누리집 접속 허용해".
 * 국토교통부 전국 정비구역 목록은 **구역 지정 뒤**부터 실린다. 지정 전 신속통합기획 대상지(후보)는 서울시 주택분야 누리집
 * "신속통합기획 온라인 아카이브 › 대상지 기록"에만 있다(제목 예: "[서남권] 양천구 신월1동 229 일대 재개발 (기획중)").
 * 공공누리 제4유형(출처표시 · 상업적 이용금지 · 변경금지) — 본문 · 그림은 옮기지 않고 **사실(자치구 · 지번/구역명 · 사업 종류 · 기획 상태)**만
 * 적고 원문으로 잇는다. 순수 함수(tests/unit/p1244-sintong.test.ts).
 */
import { firstLot } from "./zone-locate";

export const SINTONG_ARCHIVE_URL =
  "https://news.seoul.go.kr/citybuild/archives/category/integration-plan_c1/integration-archive_c1/target-record-n1";
export const SINTONG_SOURCE = "서울시 신속통합기획 온라인 아카이브(대상지 기록)";
export const SINTONG_MAX_PAGES = 20;

export type SintongTarget = {
  postId: string;
  gu: string;
  /** 지도 이름 — "신월1동 229 일대" · "금호21구역" · "상계주공5" */
  name: string;
  typeKey: "redev" | "rebuild";
  /** 제목 끝 괄호 — "기획중"이면 기획 중, 없으면 기획 완료로 공개된 기록 */
  status: "기획중" | "기획완료";
  lot: { dong: string; lot: string } | null;
};

/** 목록 쪽 HTML → (글 번호, 제목) — 제목은 "[권역] …" 로 시작하는 것만 */
export function parseSintongListing(html: string): { postId: string; title: string }[] {
  const out: { postId: string; title: string }[] = [];
  const seen = new Set<string>();
  const re = /<a[^>]+href="https?:\/\/news\.seoul\.go\.kr\/citybuild\/archives\/(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  for (const m of String(html ?? "").matchAll(re)) {
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
    if (!title.startsWith("[") || seen.has(m[1])) continue;
    seen.add(m[1]);
    out.push({ postId: m[1], title });
  }
  return out;
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#8211;/g, "–").replace(/&nbsp;/g, " ");
}

/** 제목 → 대상지. 자치구 · 사업 종류를 못 읽으면 null(지도에 올리지 않는다) */
export function parseSintongTitle(postId: string, title: string): SintongTarget | null {
  const t = String(title ?? "").replace(/\s+/g, " ").trim();
  const m = /^\[[^\]]+\]\s*([가-힣]{1,4}구)\s+(.+)$/.exec(t);
  if (!m) return null;
  const gu = m[1];
  let rest = m[2];
  const st = /\((기획중|기획완료)\)\s*$/.exec(rest);
  const status: SintongTarget["status"] = st?.[1] === "기획중" ? "기획중" : "기획완료";
  if (st) rest = rest.slice(0, st.index).trim();
  const ty = /(재개발|재건축)\s*$/.exec(rest);
  /* 종류가 빠진 제목("마포구 공덕동 11-24")은 이름으로 — 아파트 · 주공이면 재건축, 아니면 재개발 */
  const typeKey = ty ? (ty[1] === "재건축" ? "rebuild" : "redev") : /아파트|주공/.test(rest) ? "rebuild" : "redev";
  if (ty) rest = rest.slice(0, ty.index).trim();
  if (!rest) return null;
  const name = rest.replace(/(\d)\s*일대$/, "$1 일대");
  return { postId, gu, name, typeKey, status, lot: sintongLot(rest) };
}

/** 지번 — "신월1동 229 일대" · "삼선동1가 277" · "흑석동 204-104" · "수유동 산1". firstLot 은 "신월1동"처럼 숫자 든 동을 못 읽는다 */
export function sintongLot(text: string): { dong: string; lot: string } | null {
  const m = /([가-힣]+(?:\d+동|동\d+가|\d+가|동))\s*(산\s*)?(\d{1,4}(?:-\d{1,4})?)(?![\d-])(?!\s*(?:구역|지구|단지|차|번길|길|로))/.exec(String(text ?? ""));
  if (!m) return firstLot(text);
  return { dong: m[1], lot: `${m[2] ? "산" : ""}${m[3]}` };
}

export function sintongId(postId: string): string {
  return `st-${postId}`;
}

export function sintongPostUrl(postId: string): string {
  return `https://news.seoul.go.kr/citybuild/archives/${postId}`;
}

export function sintongSummary(t: Pick<SintongTarget, "status">): string {
  return `신속통합기획 대상지(정비구역 지정 전) · ${t.status} · 위치는 대표 지번 기준 · 구역 경계 아님`;
}
