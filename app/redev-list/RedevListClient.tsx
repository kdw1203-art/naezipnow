"use client";

/* [1253 · 20] 전국 정비구역 목록 — 검색 양식 · 표 · 쪽 번호.
   화면(page.tsx)은 ISR 이라 서버가 기본 첫 쪽(조건 없음 · 지역순)만 그린다. 조건 · 쪽은 여기서 /api/redev-list(CDN 1시간)로 받는다.
   예전에는 화면 전체가 force-dynamic — 방문마다 오리진 렌더 + DB 세 번 · 응답 no-store 였다(점검 첫 응답 1.7초).
   useSearchParams 금지(프리렌더 HTML 에서 목록이 사라진다) — /listings 와 같은 레시피: 마운트 뒤 location.search + popstate,
   바꿀 때는 history.pushState. 주소 모양 · 조건 해석은 예전 그대로(nationalHref · parseNationalParams) — 지도의 구 링크
   (/redev-list?sido=…&sigungu=…)도 그대로 열린다. 자바스크립트 없이 연 사람은 기본 첫 쪽을 본다. */

import Link from "@/app/components/IntentLink";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { pageWindow } from "@/lib/community/board-query";
import {
  NATIONAL_PAGE_SIZE,
  NATIONAL_STAGES,
  nationalHref,
  parseNationalParams,
  type NationalListParams,
} from "@/lib/redevelopment/national";
/* 타입만(컴파일 때 지워진다) — 서버 모듈을 번들에 끌고 오지 않는다 */
import type { NationalListPayload } from "@/lib/redevelopment/national-list";

const DEFAULT_PARAMS: NationalListParams = parseNationalParams({});

function paramsFromSearch(search: string): NationalListParams {
  return parseNationalParams(Object.fromEntries(new URLSearchParams(search).entries()));
}

function hasFilter(p: NationalListParams): boolean {
  return Boolean(p.sido || p.sigungu || p.q || p.stage);
}

export function RedevListClient({ initial, sidos }: { initial: NationalListPayload; sidos: string[] }) {
  const [params, setParams] = useState<NationalListParams>(DEFAULT_PARAMS);
  const [data, setData] = useState<NationalListPayload>(initial);
  const [loading, setLoading] = useState(false);
  /* 같은 조건은 다시 받지 않는다(뒤로 가기 · 쪽 오가기). 서버가 그린 첫 쪽도 여기 넣는다 — 실패한 첫 쪽은 넣지 않아 마운트 뒤 다시 받는다 */
  const cacheRef = useRef(new Map<string, NationalListPayload>());
  const reqRef = useRef(0);
  const topRef = useRef<HTMLParagraphElement | null>(null);

  const load = async (p: NationalListParams) => {
    const key = nationalHref(p);
    const hit = cacheRef.current.get(key);
    const id = ++reqRef.current;
    if (hit) {
      setData(hit);
      setLoading(false);
      return;
    }
    setLoading(true);
    let next: NationalListPayload;
    try {
      const res = await fetch(`/api/redev-list${key.slice("/redev-list".length)}`, { headers: { accept: "application/json" } });
      next = res.ok ? ((await res.json()) as NationalListPayload) : { state: "error" };
    } catch {
      next = { state: "error" };
    }
    if (next.state !== "error") cacheRef.current.set(key, next);
    if (id !== reqRef.current) return; /* 더 늦게 고른 조건이 이긴다 */
    setData(next);
    setLoading(false);
  };

  useEffect(() => {
    if (initial.state !== "error") cacheRef.current.set(nationalHref(DEFAULT_PARAMS), initial);
    const read = () => {
      const p = paramsFromSearch(window.location.search);
      setParams(p);
      void load(p);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
    // 마운트 때 한 번 — 이후 조건은 go/popstate 가 바꾼다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (p: NationalListParams, scroll = false) => {
    window.history.pushState(null, "", nationalHref(p));
    setParams(p);
    void load(p);
    /* 아래 쪽 번호를 눌렀으면 목록 머리로 — 전체 이동이던 예전처럼 새 쪽의 처음부터 읽게 */
    if (scroll) {
      const top = topRef.current?.getBoundingClientRect().top;
      if (top !== undefined && top < 0) topRef.current?.scrollIntoView({ block: "start" });
    }
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form: Record<string, string> = {};
    new FormData(e.currentTarget).forEach((v, k) => {
      form[k] = typeof v === "string" ? v : "";
    });
    go({ ...parseNationalParams(form), page: 1 });
  };

  const onPage = (n: number) => (e: MouseEvent<HTMLAnchorElement>) => {
    /* 새 탭 · 새 창으로 여는 손짓은 그대로 둔다 — 새 화면도 주소를 읽어 같은 쪽을 그린다 */
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go({ ...params, page: n }, true);
  };

  const ok = data.state === "ok" ? data : null;
  const win = ok ? pageWindow(ok.page, ok.total, NATIONAL_PAGE_SIZE) : null;

  return (
    <>
      {/* key — 뒤로 가기 · 주소로 연 조건이 입력칸 기본값에 다시 앉게(입력칸은 비제어) */}
      <form
        key={nationalHref(params)}
        action="/redev-list"
        method="get"
        role="search"
        onSubmit={onSubmit}
        className="card flex flex-wrap items-center gap-2 rounded-2xl p-3"
      >
        <label htmlFor="rl-sido" className="sr-only">
          시도
        </label>
        <select id="rl-sido" name="sido" defaultValue={params.sido} className="min-h-10 rounded-lg border border-line bg-surface px-2.5 t-sub text-text-1">
          <option value="">시도 전체</option>
          {/* 목록에 없는 시도로 연 주소(오래된 링크)도 그 값이 보이게 */}
          {(params.sido && !sidos.includes(params.sido) ? [...sidos, params.sido] : sidos).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label htmlFor="rl-sigungu" className="sr-only">
          시군구
        </label>
        <input id="rl-sigungu" name="sigungu" type="search" defaultValue={params.sigungu} maxLength={40} placeholder="시군구" className="min-h-10 w-32 rounded-lg border border-line bg-surface px-3 t-body text-text-1" />
        <label htmlFor="rl-q" className="sr-only">
          구역 이름
        </label>
        <input id="rl-q" name="q" type="search" defaultValue={params.q} maxLength={40} placeholder="구역 이름" className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 t-body text-text-1" />
        <label htmlFor="rl-stage" className="sr-only">
          추진 단계
        </label>
        <select id="rl-stage" name="stage" defaultValue={params.stage} className="min-h-10 rounded-lg border border-line bg-surface px-2.5 t-sub text-text-1">
          <option value="">단계 전체</option>
          {NATIONAL_STAGES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <label htmlFor="rl-sort" className="sr-only">
          정렬
        </label>
        <select id="rl-sort" name="sort" defaultValue={params.sort} className="min-h-10 rounded-lg border border-line bg-surface px-2.5 t-sub text-text-1">
          <option value="">지역순</option>
          <option value="households">세대수 많은 순</option>
        </select>
        <button type="submit" className="btn-primary btn-md">
          검색
        </button>
      </form>

      <div aria-busy={loading} className={`flex flex-col gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {data.state === "missing" ? (
          <p className="card m-0 rounded-2xl p-5 t-body text-text-3">전국 정비구역 목록 준비 중</p>
        ) : !ok || !win ? (
          <p className="card m-0 rounded-2xl p-5 t-body text-text-3">정비구역 불러오기 실패 · 잠시 후 다시</p>
        ) : (
          <>
            <p ref={topRef} className="m-0 scroll-mt-24 px-1 t-caption text-text-3">
              {ok.total.toLocaleString("ko-KR")}곳 · {win.current} / {win.last}쪽 ·{" "}
              <a href={nationalHref({ ...params, page: 1 }).replace("/redev-list", "/redev-list/export")} className="tap-line font-bold text-primary">
                엑셀로 내려받기(CSV)
              </a>
            </p>
            {ok.rows.length === 0 ? (
              <p className="card m-0 rounded-2xl p-5 t-body text-text-3">{hasFilter(params) ? "검색 결과 없음" : "정비구역 없음 · 첫 수집 전"}</p>
            ) : (
              <div className="card overflow-x-auto rounded-2xl">
                <table className="w-full min-w-[720px] border-collapse text-left t-sub text-text-1">
                  <thead>
                    <tr className="t-caption text-text-3">
                      {["지역", "구역", "사업 유형", "추진 단계", "공급 예정", "시행자"].map((h) => (
                        <th key={h} scope="col" className="whitespace-nowrap border-b border-line px-3 py-2.5 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ok.rows.map((r) => (
                      <tr key={r.id} className="border-b border-line last:border-b-0">
                        <td className="whitespace-nowrap px-3 py-2.5 text-text-2">{r.region}</td>
                        <td className="px-3 py-2.5 font-bold text-ink">
                          {r.mapId ? (
                            <Link href={`/redevelopment/${r.mapId}`} className="tap-line text-primary">
                              {r.name} · 지도 ›
                            </Link>
                          ) : (
                            r.name
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">{r.type ?? "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">{r.stage ?? "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 t-num">{r.households ? `${r.households.toLocaleString("ko-KR")}세대` : "—"}</td>
                        <td className="px-3 py-2.5 text-text-2">{r.operator ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {win.last > 1 && (
              <nav aria-label="쪽 번호" className="flex flex-wrap items-center justify-center gap-1">
                {win.pages.map((n, i) =>
                  n === 0 ? (
                    <span key={`gap-${i}`} aria-hidden="true" className="px-1 t-sub text-text-3">
                      …
                    </span>
                  ) : (
                    /* 같은 화면 안의 쪽 넘김 — 미리 받기(Link)가 쓸모없는 RSC 를 부르지 않게 맨 <a> */
                    <a
                      key={n}
                      href={nationalHref({ ...params, page: n })}
                      onClick={onPage(n)}
                      aria-current={n === win.current ? "page" : undefined}
                      className={`flex h-10 min-w-10 items-center justify-center rounded-lg border px-2 t-sub font-bold no-underline ${
                        n === win.current ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-text-2"
                      }`}
                    >
                      {/* [1253 · 43] aria-label("N쪽")을 뺐다 — 보이는 "N"이 낭독 이름의 낱말과 달랐다(label-content-name-mismatch).
                          이름 = 보이는 N + sr-only "쪽" */}
                      {n}
                      <span className="sr-only">쪽</span>
                    </a>
                  ),
                )}
              </nav>
            )}
          </>
        )}
      </div>
    </>
  );
}
