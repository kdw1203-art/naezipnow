"use client";
/* [1255 · E] 작성 폼의 "자세히 적기"(일반 3단계) 전용 조각 다섯 — 회차 배너 · 단지 이어받기 · 도우미 탭 · 방문 정보 · 현장 체크.
   새 노트의 첫 화면은 30초 노트(퀵모드)라 이 마크업은 첫 로드에 필요 없는데, NoteForm 안에 있어 /notes/new 첫 JS 에
   그대로 실려 있었다(예산 472KB 에 1.3KB 남음). 마크업 · 클래스 · 문구 · 핸들러는 NoteForm 에서 그대로 옮겼고,
   상태는 전부 NoteForm 이 든다(props 로 받는다) — 단계를 오가거나 모드를 바꿔도 입력은 남고, 저장 경로도 그대로다.
   NoteForm 은 이 파일을 next/dynamic 으로 받는다(한 청크) — 서버가 그리는 수정 화면은 첫 HTML 에 그대로 있고,
   새 노트는 쉬는 틈에 미리 받아 두어 "자세히 적기"를 누르면 보통 바로 그려진다. */

import type { Dispatch, ReactNode, SetStateAction } from "react";
import nextDynamic from "next/dynamic";
import Link from "@/app/components/IntentLink";
import { Icon } from "@/app/components/Icon";
import type { NoteLocation } from "./NoteLocationSearch";
import type { NoteDraft as AiNoteDraft } from "@/lib/ai/note-draft-core";
import type { RevisitPrefill } from "@/lib/inspection/revisit-prefill";
import type { previousCheckChips } from "@/lib/inspection/revisit-chips";
import { carryOverAgeLabel, type CarryOverComplex } from "@/lib/notes/form-steps";
import { CHECK_ITEMS, countCheckedItems, type NoteLevel } from "@/lib/notes/note-scores";
import type { TodoItem } from "./NoteForm";

/* [OPT-27] 음성 녹음기 · [985 · 17] 현장 브리핑 · [985] AI 초안 — 도우미 탭을 연 뒤에만 그려진다(NoteForm 에서 옮긴 지연 조각 그대로).
   AI 초안 패널은 30초 노트도 쓰므로 NoteForm 에도 같은 청크를 가리키는 래퍼가 있다(같은 import → 같은 청크). */
const VoiceMemoRecorder = nextDynamic(
  () => import("./VoiceMemoRecorder").then((m) => m.VoiceMemoRecorder),
  { ssr: false, loading: () => <div className="h-10 animate-pulse rounded-xl bg-surface" /> },
);
const AiDraftPanel = nextDynamic(
  () => import("./AiDraftPanel").then((m) => m.AiDraftPanel),
  { ssr: false, loading: () => <div className="h-24 animate-pulse rounded-xl bg-surface" /> },
);
const FieldBriefCard = nextDynamic(
  () => import("./FieldBriefCard").then((m) => m.FieldBriefCard),
  { ssr: false },
);

const CHECK_KEYS: readonly string[] = CHECK_ITEMS;
const WEATHER_CHIPS = ["맑음", "흐림", "비", "눈", "더움", "추움"] as const;

/** 도우미 탭 — AI 초안 · 음성 메모(작성 모드만) · 현장 브리핑 */
export type HelperTab = "ai" | "voice" | "brief";

/* [995 · 3] 회차 배너 — 무엇을 이어받았고 무엇은 새로 적는지 먼저 말한다 */
export function NoteRevisitBanner({
  revisitSeed,
  revisitLinked,
  clearRevisitSeed,
}: {
  revisitSeed: RevisitPrefill;
  revisitLinked: boolean;
  clearRevisitSeed: () => void;
}) {
  return (
    <div role="status" className="rise-in card flex flex-col gap-1.5 rounded-lg px-4 py-3">
      <div className="flex items-start gap-2.5">
        <Icon name="repeat" size={18} className="shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="t-sub font-bold text-ink">
            {/* [1006] "3개월 전" — 언제 기록과 비교하는지 날짜만 두면 현장에서 셈을 해야 한다 */}
            재방문 ·{" "}
            {revisitSeed.previousAgoLabel
              ? `${revisitSeed.previousAgoLabel}(${revisitSeed.previousVisitDate})`
              : revisitSeed.previousVisitDate}{" "}
            기록 불러옴
          </div>
          <div className="t-caption text-text-3">
            {revisitSeed.unit ? "위치·타입·태그·체크 이어받음" : "위치·태그·체크 이어받음"} · 사진·메모는 새로 ·{" "}
            {revisitLinked
              ? `${revisitSeed.round}회차 · 저장 후 노트에서 지난 기록과 비교`
              : "다른 단지 · 회차로 묶지 않음"}
          </div>
        </div>
      </div>
      {/* [989] 문장 옆 텍스트 조작 — 24px(py-[5px] + 12px 글자) */}
      <div className="flex items-center gap-4 pl-7">
        <Link
          href={`/notes/${revisitSeed.previousNoteId}`}
          className="py-[5px] t-sub font-bold text-primary"
        >
          이전 노트 보기 ›
        </Link>
        <button
          type="button"
          onClick={clearRevisitSeed}
          className="py-[5px] t-sub font-bold text-text-3"
        >
          비우기
        </button>
      </div>
    </div>
  );
}

/* [984 · 05] 단지 이어받기 — 직전에 저장한 단지(언제 것인지 함께) */
export function NoteCarryOverCard({
  carryOver,
  setLoc,
  setCarryOverUsed,
}: {
  carryOver: CarryOverComplex;
  setLoc: Dispatch<SetStateAction<NoteLocation>>;
  setCarryOverUsed: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <div className="rise-in card flex items-center gap-2.5 rounded-lg px-4 py-3">
      <Icon name="pin" size={18} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate t-body font-bold text-ink">
          {carryOver.aptName}
        </div>
        <div className="truncate t-caption text-text-3">
          {carryOverAgeLabel(carryOver.savedAt, Date.now())} 이 기기에서 쓴 노트 ·{" "}
          {carryOver.region}
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          setLoc({
            aptName: carryOver.aptName,
            region: carryOver.region,
            complexId: carryOver.complexId,
            lat: carryOver.lat,
            lng: carryOver.lng,
          });
          setCarryOverUsed(true);
        }}
        className="chip shrink-0 border border-line-strong bg-surface px-3 t-sub font-bold text-primary"
      >
        이어받기
      </button>
      <button
        type="button"
        onClick={() => setCarryOverUsed(true)}
        aria-label="이어받기 제안 닫기"
        className="tap-44 shrink-0 text-text-3"
      >
        ✕
      </button>
    </div>
  );
}

/* [995 · 5a] 도우미 한 줄 탭 — 탭은 다시 누르면 닫힌다(기본이 닫힘) */
export function NoteHelperTabs({
  isEdit,
  aiDraftMeta,
  voiceMemos,
  setVoiceMemos,
  briefCount,
  helperTab,
  setHelperTab,
  loc,
  visit,
  preferAi,
  fromWelcome,
  isGuest,
  openAiSignup,
  applyAiDraft,
  setMemo,
  fieldContext,
  todoItems,
  setTodoItems,
}: {
  isEdit: boolean;
  aiDraftMeta: { llm: boolean; model: string | null; scored: boolean } | null;
  voiceMemos: string[];
  setVoiceMemos: (urls: string[]) => void;
  briefCount: number | null;
  helperTab: HelperTab | null;
  setHelperTab: Dispatch<SetStateAction<HelperTab | null>>;
  loc: NoteLocation;
  visit: Record<string, string>;
  preferAi: boolean;
  fromWelcome: boolean;
  isGuest: boolean | null;
  openAiSignup: () => void;
  applyAiDraft: (d: AiNoteDraft) => void;
  setMemo: Dispatch<SetStateAction<string>>;
  fieldContext: unknown;
  todoItems: TodoItem[];
  setTodoItems: Dispatch<SetStateAction<TodoItem[]>>;
}) {
  const helperTabs: Array<{ id: HelperTab; label: string; badge: string | null }> = [
    ...(!isEdit
      ? [
          {
            id: "ai" as const,
            label: "AI 초안",
            badge: aiDraftMeta ? "적용됨" : null,
          },
          {
            id: "voice" as const,
            label: "음성 메모",
            badge: voiceMemos.length > 0 ? String(voiceMemos.length) : null,
          },
        ]
      : []),
    {
      id: "brief" as const,
      label: "현장 브리핑",
      badge: briefCount != null && briefCount > 0 ? String(briefCount) : null,
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      {/* 라벨은 tablist 밖에 — 탭이 아닌 것을 탭 목록 안에 두면 보조기기가 개수를 틀린다 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span id="note-helper-label" className="t-caption font-bold text-text-3">
          도우미
        </span>
      <div
        role="tablist"
        aria-labelledby="note-helper-label"
        className="flex flex-wrap items-center gap-1.5"
      >
        {helperTabs.map((t) => {
          const selected = helperTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`note-helper-tab-${t.id}`}
              aria-selected={selected}
              aria-controls="note-helper-panel"
              onClick={() => setHelperTab(selected ? null : t.id)}
              /* [1012-R2 · 규칙 9] 선택 탭 = 한지 + 남색(.chip-active) */
              className={`chip min-h-10 border px-3 t-sub font-bold ${
                selected ? "chip-active" : "border-line bg-surface text-text-2"
              }`}
            >
              {t.label}
              {t.badge && (
                <span className="ml-1 font-semibold text-text-3">· {t.badge}</span>
              )}
            </button>
          );
        })}
      </div>
      </div>
      {helperTab && (
        <div
          role="tabpanel"
          id="note-helper-panel"
          aria-labelledby={`note-helper-tab-${helperTab}`}
          className="rise-in"
        >
          {helperTab === "ai" && !isEdit && (
            <AiDraftPanel
              region={loc.region}
              aptName={loc.aptName}
              complexId={loc.complexId ?? null}
              purpose={visit["목적"] || null}
              emphasize={preferAi || fromWelcome}
              /* [1005 · A2] 비회원은 401 을 받으러 가지 않는다 — 로그인 안내로 */
              guest={isGuest === true}
              onLoginNeeded={openAiSignup}
              onApply={applyAiDraft}
            />
          )}
          {helperTab === "voice" && !isEdit && (
            <VoiceMemoRecorder
              memos={voiceMemos}
              onChange={setVoiceMemos}
              guest={isGuest === true}
              onTranscript={(text) =>
                setMemo((prev) =>
                  /* [1012] 규칙 4 — 본문에 남는 🎙 접두를 글자 "(음성)" 로 */
                  prev.trim() ? `${prev.trimEnd()}\n\n(음성) ${text}` : `(음성) ${text}`,
                )
              }
            />
          )}
          {helperTab === "brief" && fieldContext !== null && (
            <FieldBriefCard context={fieldContext} todoItems={todoItems} setTodoItems={setTodoItems} />
          )}
          {/* 카드가 비면 빈 상자 대신 이유를 적는다 — "조회했는데 없다"(briefCount 0)와
              "아직 안 골랐다/못 받았다"(fieldContext null)는 다른 사실이다.
              판정 전(briefCount null)에는 아무 말도 얹지 않는다. */}
          {helperTab === "brief" && (fieldContext === null || briefCount === 0) && (
            <p className="rounded-lg border border-line bg-surface px-4 py-3 t-sub text-text-3">
              {fieldContext === null
                ? loc.region.trim()
                  ? "이 지역 브리핑 없음. 위치를 고른 직후라면 잠시 뒤 다시."
                  : "위치를 고르면 실거래·공기질·개발계획 표시"
                : "이 지역 실거래·공기질·개발계획 데이터 없음"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* 방문 정보 — 유형 · 시간대 · 목적 칩 · 방문일 · 날씨. 칩 목록(VISIT_GROUPS)과 시계 → 시간대 판정은 NoteForm 것을 받는다 */
export function NoteVisitCard({
  visitGroups: VISIT_GROUPS,
  visit,
  setVisit,
  timeSlotTouchedRef,
  nowTimeSlot: timeSlotFromClock,
  visitDate,
  setVisitDate,
  todayIso,
  visitDateTouchedRef,
  visitDateFromPhoto,
  setVisitDateFromPhoto,
  weather,
  setWeather,
  weatherHint,
}: {
  visitGroups: { label: string; options: string[] }[];
  visit: Record<string, string>;
  setVisit: Dispatch<SetStateAction<Record<string, string>>>;
  timeSlotTouchedRef: { current: boolean };
  nowTimeSlot: () => string;
  visitDate: string;
  setVisitDate: Dispatch<SetStateAction<string>>;
  todayIso: string;
  visitDateTouchedRef: { current: boolean };
  visitDateFromPhoto: boolean;
  setVisitDateFromPhoto: Dispatch<SetStateAction<boolean>>;
  weather: string;
  setWeather: Dispatch<SetStateAction<string>>;
  weatherHint: string | null;
}) {
  return (
    <div className="rise-in-2 card flex flex-col gap-2.5 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="t-body font-bold text-ink">방문 정보</div>
        <button
          type="button"
          onClick={() => {
            timeSlotTouchedRef.current = true;
            setVisit((prev) => ({
              ...prev,
              시간대: timeSlotFromClock(),
            }));
          }}
          /* [989] 실측 세로 18px — 칩 줄 옆에 붙는 텍스트 버튼이라 24px 로만 키운다 · [1079] 폰은 .tap-line(32px) */
          className="tap-line shrink-0 py-1 t-sub font-bold text-primary"
        >
          지금 시간대
        </button>
      </div>
      {VISIT_GROUPS.map((g) => (
        <div key={g.label} className="flex items-start gap-2">
          <span className="w-14 shrink-0 pt-2 t-sub text-text-2">{g.label}</span>
          <div className="flex flex-wrap gap-1.5">
            {g.options.map((opt) => {
              const active = visit[g.label] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    if (g.label === "시간대") timeSlotTouchedRef.current = true;
                    setVisit((prev) => ({ ...prev, [g.label]: opt }));
                  }}
                  /* [1012-R2 · 규칙 9 · 채점 C] 선택 표시 = 한지 + 남색(.chip-active). 파랑 외곽선+소프트는
                     CTA 와 같은 색이라 "눌러야 할 것"으로 읽혔다 — 나우블루는 CTA·링크·하락 delta 에만. */
                  className={`chip rounded-full border px-3 py-1.5 t-sub ${
                    active ? "chip-active" : "border-line bg-surface text-text-2"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {/* [967 · 2] 방문일 — 오늘까지만. 촬영일로 채웠으면 그 사실을 적는다 */}
      <div className="flex items-start gap-2">
        <label htmlFor="note-visit-date" className="w-14 shrink-0 pt-1.5 t-sub text-text-2">
          방문일
        </label>
        <div className="flex flex-1 flex-col gap-1">
          <input
            id="note-visit-date"
            type="date"
            value={visitDate}
            max={todayIso}
            onChange={(e) => {
              const v = e.target.value;
              visitDateTouchedRef.current = true;
              setVisitDateFromPhoto(false);
              /* 빈 값(지우기)은 오늘로 — 방문일 없는 노트는 목록에서 정렬이 깨진다 */
              setVisitDate(v && v <= todayIso ? v : todayIso);
            }}
            className="w-full min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1.5 t-sub text-text-1 outline-none"
            aria-label="방문일"
          />
          {visitDateFromPhoto && (
            <span role="status" className="t-caption text-text-3">
              사진 촬영일
            </span>
          )}
        </div>
      </div>
      <div className="flex items-start gap-2">
        <span className="w-14 shrink-0 pt-1.5 t-sub text-text-2">날씨</span>
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            {WEATHER_CHIPS.map((opt) => {
              const active = weather === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setWeather(active ? "" : opt)}
                  /* [1012-R2 · 규칙 9] 같은 줄의 유형·시간대·목적 칩과 같은 선택 표시(한지 + 남색) */
                  className={`chip rounded-full border px-3 py-1.5 t-sub ${
                    active ? "chip-active" : "border-line bg-surface text-text-2"
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {weatherHint && (
            <button
              type="button"
              onClick={() => setWeather(weatherHint.slice(0, 40))}
              className="self-start rounded-lg border border-line bg-bg px-2.5 py-1.5 text-left t-sub text-text-2"
            >
              제안 · {weatherHint.slice(0, 48)}
              {weatherHint.length > 48 ? "…" : ""}
            </button>
          )}
          <input
            type="text"
            value={weather}
            onChange={(e) => setWeather(e.target.value.slice(0, 40))}
            placeholder="직접 입력 (선택)"
            /* [968 · 29] 한 줄 입력 — Enter 는 자판 닫기("완료") */
            enterKeyHint="done"
            className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 t-sub text-text-1 outline-none"
            aria-label="방문 날씨"
          />
        </div>
      </div>
    </div>
  );
}

/* 현장 체크 — 세그먼트 평가(9항목 → 5축 점수) + 종합 만족도. 칸 하나의 좋음 · 보통 · 아쉬움은 NoteForm 의 renderLevels(30초 노트와 같은 손잡이) */
export function NoteFieldChecks({
  checks,
  revisitLinked,
  revisitSeed,
  previousChips,
  renderLevels,
  satisfaction,
  setSatisfaction,
}: {
  checks: Record<string, NoteLevel>;
  revisitLinked: boolean;
  revisitSeed: RevisitPrefill | null;
  previousChips: ReturnType<typeof previousCheckChips>;
  renderLevels: (item: string, cell: string) => ReactNode;
  satisfaction: number | null;
  setSatisfaction: Dispatch<SetStateAction<number | null>>;
}) {
  return (
    <div className="rise-in-3 card flex flex-col gap-2.5 p-4">
      <div className="t-body font-bold text-ink">
        현장 체크{" "}
        <span className="t-sub font-medium text-text-3">
          {/* [970 · B-10] 고른 항목만 점수가 된다 · [1213 간결 · 45] 이름 + 개수만(설명 문장은 뺐다) */}
          {countCheckedItems(checks)}/{CHECK_KEYS.length}
        </span>
      </div>
      {/* [995 · 3] 지난 체크 — 읽기만. 지난 값을 칸에 채워 두면 안 본 것을 본 것처럼
          저장하게 되므로, 옆에 두고 이번 관찰과 견주게만 한다. 좋음 ✓ · 보통 – · 아쉬움 ✗ */}
      {revisitLinked && revisitSeed && previousChips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-bg px-2.5 py-1.5"
          aria-label={`지난 체크 (${revisitSeed.previousVisitDate})`}
        >
          <span className="t-caption font-bold text-text-3">
            지난 체크 · {revisitSeed.previousVisitDate}
          </span>
          {previousChips.map((c) => (
            <span key={c.label} className="t-caption text-text-2">
              {c.label}{" "}
              <span aria-hidden="true" className={c.glyph === "✗" ? "text-danger" : c.glyph === "✓" ? "text-primary" : ""}>
                {c.glyph}
              </span>
              <span className="sr-only">{c.level}</span>
            </span>
          ))}
        </div>
      )}
      {CHECK_KEYS.map((item) => (
        <div key={item} className="flex items-center gap-2.5">
          <span className="w-12 shrink-0 t-body font-semibold text-text-1">
            {item}
          </span>
          {/* [989] h-9(36px) → 모바일에서만 44px */}
          {renderLevels(item, "h-9 px-2 max-md:h-11")}
        </div>
      ))}

      {/* 종합 만족도 — [970 · B-10] 기본 "미입력". 슬라이더를 움직이면 값이 생기고,
          "지우기"로 다시 미입력으로 돌아간다(안 건드린 노트에 7.5 를 적지 않는다). */}
      <div className="mt-0.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between t-sub">
          <span className="text-text-2">종합 만족도</span>
          <span className="flex items-center gap-2">
            {satisfaction === null ? (
              <span className="font-bold text-text-3">미입력</span>
            ) : (
              <>
                <span className="font-bold text-primary">{satisfaction.toFixed(1)} / 10</span>
                <button
                  type="button"
                  onClick={() => setSatisfaction(null)}
                  className="tap rounded-md px-1.5 py-0.5 t-caption font-bold text-text-3"
                >
                  지우기
                </button>
              </>
            )}
          </span>
        </div>
        {/* 모바일10 — 히트 영역 확대: 슬라이더 입력 높이를 36px 로 (트랙은
            그대로, 터치 판정 영역만 넓어진다). 미입력일 때는 가운데(5)에 흐리게 둔다 */}
        <input
          type="range"
          min={0}
          max={10}
          step={0.5}
          value={satisfaction ?? 5}
          onChange={(e) => setSatisfaction(Number(e.target.value))}
          /* [989] 슬라이더도 모바일에서 44px — 손잡이를 잡는 조작이라 세로가 좁으면 놓친다 */
          /* [1026b] 미입력 = 회색 손잡이·채움 없는 막대(흐리게) — 가운데 5 에 파란 채움이 있으면 값을 고른 것처럼 읽혔다. 움직이면 보통 모양 */
          className={`h-9 w-full cursor-pointer max-md:h-11 ${satisfaction === null ? "accent-line-strong opacity-40" : "accent-primary"}`}
          aria-label="종합 만족도"
          aria-valuetext={satisfaction === null ? "미입력" : `${satisfaction.toFixed(1)} / 10`}
        />
      </div>
    </div>
  );
}
