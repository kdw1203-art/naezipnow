/**
 * 실거래 단지 ↔ 단지 대장(K-apt) 마스터 매칭 판정 — 순수 함수.
 *
 * 왜 별도 모듈인가: 2026-08-10 실사용자 신고로 드러난 오매칭의 재발 방지 코드다.
 * 지도 단지 패널의 "공작아파트"(안양 관양동 1588 = 공작부영2차, 1,710세대)에
 * 옆 단지 "공작럭키"(관양동 1587, 766세대)의 스펙 전부(세대수·시공사·주차·
 * kaptCode·도로명주소)가 붙어 있었다. 예전 판정이 "정규화 완전일치 없으면
 * 최단 이름"이라는 임의 규칙이었기 때문이다 — 후보가 여럿인데 판별 근거가
 * 없으면 고르지 말아야 한다(틀린 스펙이 빈 스펙보다 나쁘다).
 *
 * 판정 순서 (판별력 있는 신호만 쓴다):
 *   1) 지번 일치 — 실거래 주소("{시군구} {법정동} {지번}", molit toRow 형식)의
 *      법정동+지번이 마스터 jibunAddress 에 그대로 있으면 그 후보다. 필지가
 *      같다는 건 이름보다 강한 사실이다.
 *   2) 유일한 정규화 완전일치 — 완전일치가 둘이면(동명이단지: 목동성원류)
 *      이름은 판별력이 없다.
 *   3) 후보가 하나뿐이면 그 후보 ("리센츠"→"잠실리센츠" 같은 브랜드 기본형).
 *   4) 유일한 법정동 일치 — 같은 동 후보가 여럿이면 동은 판별력이 없다
 *      (공작 사례가 정확히 이것: 럭키·성일·부영 전부 관양동).
 *   5) 그 외 — null. 임의로 고르지 않는다.
 *
 * server-only 를 걸지 않는 이유: 비밀도 DB 도 없는 순수 판정이고, 실측 픽스처
 * (공작·목동성원)로 노드에서 직접 단위검증하는 것이 이 분리의 목적이다.
 */

import { currentSigunguCd, getSigunguInfo } from "@/lib/national-data/region-codes";
import { molitRegionLabel } from "@/lib/market/molit-core";

export type MasterCandidate = {
  name: string;
  metadata: Record<string, unknown> | null;
};

export type AddrSignal = { emd: string | null; jibun: string | null };

/** market_transactions.complex_name ↔ 대장 name 비교용 정규화 (complex-store 와 공유) */
export function normalizeComplexName(s: string): string {
  return s.replace(/\s+/g, "").replace(/아파트$/, "");
}

/**
 * MOLIT 적재 주소에서 법정동·지번을 뽑는다.
 * 형식은 lib/market/molit-transactions.ts toRow 의 [시군구, 법정동, 지번].join(" ").
 * 다른 형식(옛 ETL 등)이면 못 뽑은 대로 null — 짐작으로 채우지 않는다.
 */
export function parseMtAddress(address: string | null | undefined): AddrSignal {
  const toks = (address ?? "").trim().split(/\s+/).filter(Boolean);
  if (toks.length < 2) return { emd: null, jibun: null };
  const last = toks[toks.length - 1];
  const jibun = /^\d+(-\d+)?$/.test(last) ? last : null;
  const emdTok = jibun ? toks[toks.length - 2] : last;
  /* 법정동 표기: 관양동·여의도동·삼천동1가·교문리·조치원읍 … */
  const emd = /(동|가|리|읍|면)$/.test(emdTok) ? emdTok : null;
  return { emd, jibun };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type MasterPick = {
  best: MasterCandidate | null;
  /** 어떤 근거로 골랐나 / 왜 못 골랐나 — 로그·검증용 */
  reason:
    | "no_candidates"
    | "jibun"
    | "unique_exact_name"
    | "single_candidate"
    | "unique_emd"
    | "ambiguous";
};

export function pickBestMaster(
  candidates: MasterCandidate[],
  targetName: string,
  addr: AddrSignal,
): MasterPick {
  if (candidates.length === 0) return { best: null, reason: "no_candidates" };

  const target = normalizeComplexName(targetName);
  const info = candidates.map((c) => {
    const m = c.metadata ?? {};
    const jibunAddr = typeof m.jibunAddress === "string" ? m.jibunAddress : "";
    const cEmd = typeof m.emd === "string" ? m.emd : "";
    const exact = normalizeComplexName(c.name) === target;
    const emdHit =
      !!addr.emd && (cEmd === addr.emd || jibunAddr.includes(` ${addr.emd} `));
    /* 지번은 토큰 경계로 본다 — "1588" 이 "1588-5" 에 걸리면 안 된다. */
    const jibunHit =
      !!addr.emd &&
      !!addr.jibun &&
      new RegExp(
        `(^|\\s)${escapeRe(addr.emd)}\\s+${escapeRe(addr.jibun)}(?=\\s|$)`,
      ).test(jibunAddr);
    return { c, exact, emdHit, jibunHit };
  });

  /* 1) 지번 일치 — 유일할 때만 (둘이면 대장 자체가 중복이라 여기서 못 가른다) */
  const jibunHits = info.filter((i) => i.jibunHit);
  if (jibunHits.length === 1) return { best: jibunHits[0].c, reason: "jibun" };
  if (jibunHits.length > 1) return { best: null, reason: "ambiguous" };

  /* 2) 완전일치가 있으면 그 안에서만 가른다 — 완전일치가 둘이어도(동명이단지:
     목동성원류) 법정동이 하나를 유일하게 가리키면 그쪽이다. */
  const exacts = info.filter((i) => i.exact);
  const pool = exacts.length > 0 ? exacts : info;

  /* 3) 풀에 하나뿐이면 그 후보 — 유일 완전일치("공작럭키") 또는
     단일 후보 브랜드 기본형("리센츠"→"잠실리센츠"). */
  if (pool.length === 1) {
    return {
      best: pool[0].c,
      reason: pool[0].exact ? "unique_exact_name" : "single_candidate",
    };
  }

  /* 4) 풀 안에서 유일한 법정동 일치 — 전원이 같은 동이면(공작 사례: 럭키·성일·
     부영 전부 관양동) 동은 판별력이 없어 여기 걸리지 않는다. */
  const emdHits = pool.filter((i) => i.emdHit);
  if (emdHits.length === 1) return { best: emdHits[0].c, reason: "unique_emd" };

  /* 5) 판별 불가 — 예전엔 여기서 최단 이름을 임의로 골랐다(공작 사례의 원인). */
  return { best: null, reason: "ambiguous" };
}

/* ──────────────────────────────────────────────────────────────────────────
   [1254 · 1] 반대 방향 — 대장 1행(kapt id 화면)에서 실거래 (지역, 단지명)을 찾는다.

   예전(getComplexByKaptCode)은 대장 주소 앞 두 토막("인천광역시 남동구")을 실거래 지역("인천 남동구")으로 썼다 —
   운영 대장 22,410곳 중 0곳이 맞아 실거래 보강 왕복이 늘 0행이었다. 지역은 대장 행의 lawd_cd 를 적재와 **같은 규칙**
   (molit-transactions: molitRegionLabel(getSigunguInfo(현재 코드)))으로 바꾸면 22,410곳 전부 표기가 선다.

   단지명은 **정규화 완전일치만** 쓴다(운영 실측 12-08 · 그 지역 complex_tx_stats_base 안):
     · 완전일치 하나 8,978곳 · 동명 여럿 중 법정동으로 하나 7곳 · 못 가름 5곳.
     · 포함 관계(브랜드 기본형)는 쓰지 않는다 — 표본 40개에 "대치우성1차→대치" · "가락우성1차→우성" · "반지마을주공1·3단지→
       반지마을주공" 같은 옆 단지가 섞였다. 틀린 실거래가 붙은 화면보다 대장만으로 그린 화면이 낫다(공작아파트 사고의 원칙).
     · 대장 법정동(metadata.emd)을 알면 실거래 대표 주소에 그 동이 있어야 한다 — 완전일치 하나 792곳 중 7곳이 다른 동의
       같은 이름이었다("천지아파트" 온산읍 ↔ 언양읍 · "동아" 이도이동 ↔ 화북일동).
   ────────────────────────────────────────────────────────────────────────── */

/** 대장 lawd_cd(5자리 시군구) → market_transactions.region_name 표기. 모르는 코드 · 시도 단위(…000)는 null */
export function kaptRegionLabel(lawdCd: string | null | undefined): string | null {
  const cd = (lawdCd ?? "").trim();
  if (!/^\d{5}$/.test(cd) || cd.endsWith("000")) return null;
  const info = getSigunguInfo(currentSigunguCd(cd));
  return info ? molitRegionLabel(info) : null;
}

/** 대표 주소("{시군구} {법정동} {지번}")에 그 법정동 토막이 있는가 */
function addressHasEmd(address: string | null | undefined, emd: string): boolean {
  return ` ${(address ?? "").trim()} `.includes(` ${emd} `);
}

/**
 * 대장 이름 · 법정동 → 그 지역 실거래 단지명(정규화 완전일치 · 하나로 갈릴 때만). 못 가르면 null(지어내지 않는다).
 * rows 는 그 지역(region_name 하나)의 단지 목록이어야 한다.
 */
export function pickMarketNameForMaster(
  masterName: string,
  masterEmd: string | null | undefined,
  rows: readonly { complex_name: string | null; address: string | null }[],
): string | null {
  const target = normalizeComplexName(masterName ?? "");
  if (target.length < 2) return null;
  const emd = (masterEmd ?? "").trim();
  const hits = rows.filter(
    (r) =>
      typeof r.complex_name === "string" &&
      normalizeComplexName(r.complex_name) === target &&
      (!emd || addressHasEmd(r.address, emd)),
  );
  return hits.length === 1 ? (hits[0].complex_name as string) : null;
}
