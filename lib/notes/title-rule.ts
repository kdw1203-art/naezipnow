/**
 * [1081 · #17] 임장노트 제목 규칙 — "단지명 [전용면적] 임장노트 · YYYY년 M월".
 *
 * 왜: 저장 제목이 "○○ 임장 기록"뿐이라 공개 노트 51쪽의 <title>·h1 이 검색어("헬리오시티 84㎡ 임장") 꼴이 아니었다.
 * 면적은 입력했을 때만, 방문월은 방문일(YYYY-MM-DD)에서 — 없는 값은 지어내지 않는다. 순수 함수(클라이언트·서버·테스트 공용).
 */
export function noteTitleFor(input: { aptName: string; areaM2?: number | null; areaLabel?: string | null; visitDate?: string | null }): string {
  const apt = input.aptName.trim();
  const area = input.areaLabel?.trim() || (typeof input.areaM2 === "number" && Number.isFinite(input.areaM2) && input.areaM2 > 0 ? `${Math.floor(input.areaM2)}㎡` : "");
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(input.visitDate ?? ""));
  const when = m ? ` · ${m[1]}년 ${Number(m[2])}월` : "";
  return `${apt}${area ? ` ${area}` : ""} 임장노트${when}`;
}

/** [1082] 저장된 제목이 예전 규칙("○○ 임장 기록")이면 보여 줄 때 새 규칙으로 — DB 를 고치지 않고 공개 노트 51쪽의 <title>·JSON-LD 가
 *  검색어 꼴이 된다. 사용자가 직접 바꾼 제목(예전 꼴이 아닌 것)은 그대로. 면적은 metadata.unit 에서 온 값(없으면 생략). */
export function noteDisplayTitle(note: { title: string; aptName?: string | null; visitDate?: string | null }, unit?: { areaM2?: number | null; areaLabel?: string | null } | null): string {
  const m = /^(.+?)\s*임장 기록$/.exec(note.title.trim());
  if (!m) return note.title;
  return noteTitleFor({ aptName: note.aptName?.trim() || m[1], areaM2: unit?.areaM2 ?? null, areaLabel: unit?.areaLabel ?? null, visitDate: note.visitDate });
}

/** [1082] <title> — 제목에 이미 "임장노트"가 있으면 접미에서 한 번 더 붙이지 않는다("… 임장노트 · 송파구 임장노트" 금지) */
export function noteMetaTitle(title: string, region: string): string {
  return title.includes("임장노트") ? `${title} · ${region} | 내집나우` : `${title} · ${region} 임장노트 | 내집나우`;
}

/** [1222 · 11] 공유 미리보기(og:title · OG 카드 큰 글자) — "<단지명> 임장노트". 단지명이 없으면 노트 제목(이미 "임장노트"가 있으면 그대로).
 *  카카오톡 · 메신저 미리보기는 제목 한 줄만 보인다 — 지역 · 날짜 · "| 내집나우" 꼬리보다 단지 이름이 먼저 읽혀야 누른다. */
export function noteShareTitle(note: { title: string; aptName?: string | null }): string {
  const apt = note.aptName?.trim();
  if (apt) return `${apt} 임장노트`;
  const t = note.title.trim();
  if (!t) return "임장노트";
  return t.includes("임장노트") ? t : `${t} 임장노트`;
}

/** [1222 · 11] OG 카드 쿼리 값 — /api/og/note 는 빈 값을 예시 값("81" · "채광 상,…")으로 채운다. 점수 없는 노트에 81점을,
 *  축 없는 노트에 지어낸 4축을 그리지 않게 "없음" 을 그 라우트가 읽는 꼴로 보낸다(점수 "-" → "—" · 축 "," → 0개). */
export function ogNoteScoreParam(total: number | null | undefined): string {
  return typeof total === "number" && Number.isFinite(total) ? String(Math.round(total)) : "-";
}
export function ogNoteBadgesParam(badges: ReadonlyArray<string>): string {
  const list = badges.map((b) => b.trim()).filter(Boolean);
  return list.length > 0 ? list.join(",") : ",";
}
