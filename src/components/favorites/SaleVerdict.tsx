import { manText, type SaleView } from "@/lib/expected-sale";

/** 예상 매도가와 안전마진 판단. */
export function SaleVerdict({ view }: { view: SaleView }) {
  if (view.expected == null) return <span className="text-[0.7rem] text-muted-foreground">자료 부족 · 조사 필요</span>;
  return (
    <span className="block leading-snug" title={`${view.zoneName} 구역 · 추정 전세가 + 예상 구역갭`}>
      <span className="font-bold text-emerald-800">{manText(view.expected)}</span>
      {view.diff != null && view.verdict !== "done" && (
        <span className={`ml-1.5 text-[0.7rem] ${view.verdict === "short" ? "text-amber-700" : "text-muted-foreground"}`}>
          차익 {view.diff >= 0 ? "+" : ""}{manText(view.diff)}
        </span>
      )}
      {view.verdict === "ok" && <span className="ml-1.5 inline-block rounded bg-emerald-600 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">마진 충족</span>}
      {view.verdict === "short" && (
        <>
          <span className="ml-1.5 inline-block rounded bg-amber-500 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">마진 부족</span>
          {view.maxBid != null && <span className="block text-[0.65rem] text-amber-700">{view.maxBid > 0 ? `${manText(view.maxBid)} 이하일 때 충족` : "마진 확보 불가"}</span>}
        </>
      )}
    </span>
  );
}
