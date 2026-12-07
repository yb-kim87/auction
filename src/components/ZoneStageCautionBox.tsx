import type { ZoneStageCaution } from "@/lib/zone-stage-cautions";

/** 구역 사업종류·단계별 주의사항 상자(구역 상세와 물건의 재개발 조사 탭이 함께 쓴다). */
export function ZoneStageCautionBox({ cautions, className = "" }: { cautions: ZoneStageCaution[]; className?: string }) {
  if (cautions.length === 0) return null;
  return (
    <div className={`rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 ${className}`}>
      <p className="font-bold">단계별 주의사항</p>
      <ul className="mt-1.5 space-y-2">
        {cautions.map((caution) => (
          <li key={caution.id}>
            <span className="font-bold">{caution.title}</span>
            <p className="mt-0.5 leading-relaxed">
              {caution.description}{" "}
              {caution.sourceUrl && <a href={caution.sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 underline">관련 기준</a>}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
