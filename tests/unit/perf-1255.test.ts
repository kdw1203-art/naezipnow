/* [1255] 성능 — /analysis · /notes/new 첫 JS 예산 여유(각각 2.5KB 미만 → 8KB 이상). 예산은 올리지 않았다.
   되돌아가지 않게 새 지연 경계(따로 받는 조각)와 클라이언트 모듈에서 뗀 정적 import 만 본다 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { workbenchCard } from "../../app/analysis/workbench-card.ts";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("1 · /analysis — 클라이언트도 읽는 tool-catalog 는 tool-identity(lucide 아이콘)를 부르지 않는다", () => {
  const catalog = strip(read("app/analysis/tool-catalog.ts"));
  assert.doesNotMatch(catalog, /from "@\/lib\/ai\/tool-identity"/);
  assert.doesNotMatch(catalog, /export function workbenchCard/);
  /* workbenchCard 는 workbench-card.ts 로 — 값은 그대로 */
  const card = read("app/analysis/workbench-card.ts");
  assert.match(card, /import \{ TOOL_IDENTITIES \} from "@\/lib\/ai\/tool-identity";/);
  const c = workbenchCard("ai-diagnosis");
  assert.equal(c.href, "/analysis/ai/ai-diagnosis");
  assert.ok(c.title.length > 0 && c.desc.length > 0 && c.icon.length > 0);
  /* 클라이언트 파일은 workbench-card 를 부르지 않는다(부르면 tool-identity 가 다시 첫 JS 에 실린다) */
  for (const p of ["app/analysis/hub-hero.tsx", "app/analysis/hub-tiers.tsx", "app/analysis/hub-tool-rows.tsx", "app/analysis/tool-cards-client.tsx"]) {
    if (existsSync(p)) assert.doesNotMatch(read(p), /workbench-card"/, p);
  }
});

test("2 · /analysis — 지역 시세 지도(RegionMapPicker)는 '지도'를 누른 뒤 받는 조각 · 같은 높이 자리표시", () => {
  const src = read("app/analysis/region-sise-client.tsx");
  assert.doesNotMatch(src, /^import \{ RegionMapPicker \}/m, "정적 import 없음");
  assert.match(
    src,
    /const RegionMapPicker = nextDynamic\(\s*\(\) => import\("@\/app\/components\/region\/RegionMapPicker"\)\.then\(\(m\) => m\.RegionMapPicker\),\s*\{\s*ssr: false,\s*loading: /,
  );
  assert.match(src, /h-\[600px\] animate-pulse rounded-2xl bg-bg max-md:h-\[420px\]/);
  assert.match(src, /useState<"table" \| "map">\("table"\)/, "기본은 표 — 지도는 누를 때만");
});

const PARTS = ["NoteRevisitBanner", "NoteCarryOverCard", "NoteHelperTabs", "NoteVisitCard", "NoteFieldChecks"] as const;

test("3 · /notes/new — '자세히 적기' 조각 다섯은 한 청크(NoteStepParts) · 서버 렌더 유지 · 자리표시 있음", () => {
  const form = read("app/notes/new/NoteForm.tsx");
  assert.match(form, /^export const loadNoteStepParts = \(\) => import\("\.\/NoteStepParts"\);$/m);
  assert.doesNotMatch(form, /^import (?!type )[^;]*from "\.\/NoteStepParts"/m, "값 정적 import 없음(타입만)");
  for (const name of PARTS) {
    const re = new RegExp(`const ${name} = nextDynamic\\(\\(\\) => loadNoteStepParts\\(\\)\\.then\\(\\(m\\) => m\\.${name}\\), \\{\\n  loading: `);
    assert.match(form, re, `${name} 지연 래퍼 + 자리표시`);
    const decl = form.slice(form.indexOf(`const ${name} = nextDynamic(`));
    const body = decl.slice(0, decl.indexOf("\n});") + 4);
    /* 수정 화면(/notes/[id]/edit)은 서버가 그린다 — ssr:false 로 바꾸면 첫 HTML 에서 카드가 빠진다 */
    assert.doesNotMatch(body, /ssr: false/, `${name} 은 서버 렌더 그대로`);
    assert.ok(form.includes(`<${name}`), `${name} 사용`);
  }
  /* 쉬는 틈 미리 받기 — 30초 노트에서 "자세히 적기"를 누르면 보통 바로 그려진다 */
  assert.match(form, /void loadNoteStepParts\(\)\.catch\(/);
  assert.match(form, /w\.requestIdleCallback\(preload, \{ timeout: 3000 \}\)/);
  /* ?tpl · ?revisit(일반 3단계로 열림)은 조회와 나란히 받는다 */
  const entry = read("app/notes/new/NoteNewEntry.tsx");
  assert.match(entry, /import \{ NoteForm, loadNoteStepParts, type NoteFormTemplate \} from "\.\/NoteForm";/);
  assert.match(entry, /void loadNoteStepParts\(\)\.catch\(/);
  /* 옮긴 것들이 NoteForm 첫 JS 에 다시 들어오지 않게 */
  const code = strip(form);
  for (const gone of ["WEATHER_CHIPS", "VoiceMemoRecorder", "FieldBriefCard", "carryOverAgeLabel", "지금 시간대", "이어받기 제안 닫기"]) {
    assert.ok(!code.includes(gone), `NoteForm 에 ${gone} 없음`);
  }
});

test("4 · NoteStepParts — use client · 다섯 조각 내보냄 · 상태는 props(저장 경로 그대로)", () => {
  const src = read("app/notes/new/NoteStepParts.tsx");
  assert.ok(src.startsWith('"use client";'));
  for (const name of PARTS) assert.match(src, new RegExp(`^export function ${name}\\(`, "m"), name);
  assert.match(src, /^export type HelperTab = "ai" \| "voice" \| "brief";$/m);
  /* 조각 안에서 상태를 새로 만들지 않는다 — 입력은 전부 NoteForm 상태(단계 · 모드를 오가도 남고, 저장 payload 도 그대로) */
  assert.doesNotMatch(src, /\buse(State|Reducer|Effect)\b/);
  assert.doesNotMatch(src, /localStorage|fetch\(/);
  /* 도우미 탭의 지연 조각(음성 · 브리핑 · AI 초안)은 그대로 ssr:false */
  for (const lazy of ["VoiceMemoRecorder", "AiDraftPanel", "FieldBriefCard"]) {
    assert.match(src, new RegExp(`const ${lazy} = nextDynamic\\(\\s*\\(\\) => import\\("\\./${lazy}"\\)\\.then\\(\\(m\\) => m\\.${lazy}\\),\\s*\\{ ssr: false`), lazy);
  }
  /* 다른 클라이언트 파일이 NoteStepParts 를 값으로 정적 import 하면 그 화면 첫 JS 에 다시 실린다 */
  for (const p of ["app/notes/new/NoteNewEntry.tsx", "app/notes/new/FieldBriefCard.tsx", "app/notes/new/NoteDetailFields.tsx"]) {
    assert.doesNotMatch(read(p), /^import (?!type )[^;]*from "\.\/NoteStepParts"/m, p);
  }
});
