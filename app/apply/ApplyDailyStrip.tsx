import { buildApplyCalendar } from "@/lib/applyhome/calendar";
import { listRecentCompetition } from "@/lib/applyhome/store";
import { houseTypeLabel } from "@/lib/applyhome/normalize";
import { FooterNote } from "@/app/components/FooterNote";
import { groupUpcoming } from "./apply-upcoming";
import { ApplyHouseName } from "./ApplyHouseName";

/* ============================================================
   [994 · D4] 오늘의 청약 — 매일 적재된 저장소에서 서버가 그린다.

   왼쪽: 앞으로 7일 접수 시작·마감(캘린더 요약). 오른쪽: 최근 갱신된 경쟁률(1순위·해당지역 우선).
   기준일은 마지막 적재 시각이다(저장소 출처일 때). 저장소가 비어 라이브로 온 경우 그 사실을 적는다.
   숫자는 전부 청약홈 공공데이터 원문이고, 예측치는 만들지 않는다.
   ============================================================ */

function kstDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const k = new Date(d.getTime() + 9 * 3600_000);
  return `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, "0")}.${String(k.getUTCDate()).padStart(2, "0")} ${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}

function mmdd(date: string | null): string {
  if (!date) return "—";
  return date.slice(5).replace("-", ".");
}

export async function ApplyDailyStrip() {
  const [cal, comp] = await Promise.all([
    buildApplyCalendar().catch(() => null),
    listRecentCompetition(6).catch(() => []),
  ]);
  const ok = cal && cal.state === "ok" ? cal : null;
  const todayKst = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const weekEnd = new Date(Date.now() + 9 * 3600_000 + 7 * 86400_000).toISOString().slice(0, 10);
  const week = ok ? ok.days.filter((d) => d.date >= todayKst && d.date <= weekEnd) : [];
  const starts = week.reduce((n, d) => n + d.starts.length, 0);
  const ends = week.reduce((n, d) => n + d.ends.length, 0);
  const upcoming = week.flatMap((d) => [
    ...d.starts.map((it) => ({ kind: "접수" as const, date: d.date, it })),
    ...d.ends.map((it) => ({ kind: "마감" as const, date: d.date, it })),
  ]).slice(0, 4);

  if (!ok && comp.length === 0) return null;

  /* [1011] "적재"·"저장소 첫 적재 전" 을 걷었다(소유자 지시) — 우리가 자료를 어디에 어떻게 쌓는지는
     쓰는 사람이 알 필요가 없다. 신뢰도를 좌우하는 기준 시점과 갱신 주기는 그대로 남긴다. */
  const basis = ok
    ? ok.source === "store"
      ? `${kstDate(ok.fetchedAt) ?? "—"} 기준 · 매일 갱신`
      : "청약홈 즉시 조회"
    : null;

  /* [1015] 두 목록은 리퀴드 판(sand — 청약 접수·일정 톤). 카드 안 행 목록이라 lq-panel 로(브리프 규칙 I).
     빈 화면 문구의 "—" 잇기는 마침표로(규칙 D). */
  return (
    <section className="rise-in mb-4 grid grid-cols-1 gap-3 md:grid-cols-2 max-md:mb-3" aria-label="오늘의 청약">
      <div className="card flex flex-col gap-2 p-4 max-md:p-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="t-body font-bold text-ink">앞으로 7일 접수</h3>
          <span className="t-caption text-text-3">
            시작 <b className="text-ink">{starts}</b> · 마감 <b className="text-ink">{ends}</b>
          </span>
        </div>
        {upcoming.length === 0 ? (
          <p className="t-sub text-text-3">
            {ok ? "7일 내 접수 시작·마감 공고 없음" : "청약 일정 불러오기 실패 · 잠시 후 다시"}
          </p>
        ) : (
          /* [1215 · 26] 행마다 "11.30 접수"가 되풀이됐다 → 날짜 · 구분 머리 한 번, 그 아래 단지 행 */
          <div className="lq-panel flex flex-col" data-tone="sand">
            {groupUpcoming(upcoming).map((g) => (
              <section key={g.key} aria-label={`${mmdd(g.date)} ${g.kind}`} className="border-b py-1 last:border-b-0">
                <h4 className={`py-0.5 t-caption font-bold ${g.kind === "접수" ? "text-primary" : "text-warning"}`}>
                  {mmdd(g.date)} {g.kind}
                </h4>
                <ul className="flex flex-col">
                  {g.items.map((it, i) => (
                    <li key={i} className="flex items-center gap-2 py-1 t-sub">
                      {/* [1252 · 3] 이름은 말줄임 · 구별 표시(블록 등)는 늘 보이게 */}
                      <ApplyHouseName name={it.houseName} />
                      <span className="shrink-0 text-text-3">{it.region}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {/* [1103] "날짜별 캘린더 ›"는 뺐다 — 머리글 오른쪽 "청약 캘린더" 단추(TownHero heroCta)와 같은 곳(/apply/calendar)이 한 화면에 두 번이었다 */}
      </div>

      <div className="card flex flex-col gap-2 p-4 max-md:p-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="t-body font-bold text-ink">최근 발표 경쟁률</h3>
          <span className="t-caption text-text-3">1순위 · 해당지역 우선</span>
        </div>
        {comp.length === 0 ? (
          /* [1011] "첫 적재 뒤 표시돼요" 를 걷었다(소유자 지시) — 적재는 내부 말이다 */
          <p className="t-sub text-text-3">발표된 경쟁률 없음</p>
        ) : (
          <ul className="lq-panel flex flex-col" data-tone="sand">
            {comp.map((c) => (
              <li key={`${c.house_manage_no}:${c.house_ty}`} className="flex items-center gap-2 border-b py-1.5 last:border-b-0 t-sub">
                <span className="t-num w-[64px] shrink-0 rounded bg-bg px-1.5 py-px text-center t-caption font-bold">
                  {c.cmpet_rate_num != null ? `${c.cmpet_rate_num.toLocaleString("ko-KR")} : 1` : c.cmpet_rate ?? "—"}
                </span>
                <span className="truncate font-bold text-ink">{c.house_nm ?? "단지명 미제공"}</span>
                <span className="shrink-0 text-text-3">
                  {c.region ?? "—"} · {houseTypeLabel(c.house_ty)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {/* [1213 간결] 출처는 화면 푸터의 청약 한 줄(page.tsx) — 여기는 기준 시각만 */}
        {basis && <FooterNote label="청약 일정" as="p" className="t-caption text-text-3">{basis}</FooterNote>}
      </div>
    </section>
  );
}
