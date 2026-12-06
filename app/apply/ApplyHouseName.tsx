import { splitHouseName } from "@/lib/applyhome/house-name";

/**
 * [1252 · 3] 청약 공고 이름 한 칸 — 바탕 이름은 말줄임, 구별 표시(블록 · 공급 유형 · 회차)는 늘 보이게(lib/applyhome/house-name).
 * 같은 날 "세종스마트시티 엘 수자인(…" 네 줄이 똑같아 보이던 것 → "세종스마트시티 엘 수… L8블록". 원래 공식 이름은 title(PC 마우스 올림).
 * meta(지역 · 유형)는 PC 만 보인다 — 폰에선 이름 뒤에서 늘 잘려 보이지 않던 자리라 화면 읽기에만 남긴다(sr-only).
 */
export function ApplyHouseName({ name, meta, className = "" }: { name: string; meta?: string | null; className?: string }) {
  const { base, tag } = splitHouseName(name);
  return (
    <span className={`flex min-w-0 items-baseline gap-1.5 ${className}`} title={name}>
      <span className="min-w-0 truncate font-bold text-ink">{base}</span>
      {tag ? <span className="shrink-0 font-bold text-text-2">{tag}</span> : null}
      {meta ? <span className="min-w-0 truncate t-sub font-medium text-text-3 max-md:sr-only">{meta}</span> : null}
    </span>
  );
}

export default ApplyHouseName;
