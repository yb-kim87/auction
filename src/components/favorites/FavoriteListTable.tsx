import { Fragment, type ReactNode } from "react";
import { Heart } from "lucide-react";
import { formatWonShort } from "@/lib/investment-money";
import type { AuctionItem } from "@/types/auction";
import { SaleVerdict } from "@/components/favorites/SaleVerdict";
import type { SaleView } from "@/lib/expected-sale";

export type FavoriteListSection = { key: string; header?: ReactNode; items: AuctionItem[] };

const COLS = "lg:grid lg:grid-cols-[6.5rem_minmax(16rem,1fr)_5rem_6rem_8rem_minmax(8rem,14rem)_2.5rem] lg:items-center lg:gap-3";
const COLS_SALE = "lg:grid lg:grid-cols-[6.5rem_minmax(14rem,1fr)_4rem_4.5rem_7rem_14rem_minmax(6rem,11rem)_2.5rem] lg:items-center lg:gap-3";

/** 관심물건·최근물건의 리스트 보기 — 한 화면에서 여러 물건을 비교하기 위한 한 줄 요약. */
export function FavoriteListTable({
  sections,
  memoOf,
  categoryOf,
  zoneOf,
  statusOf,
  noteOf,
  saleOf,
  isFavorite,
  favoriteBusy,
  onToggleFavorite,
  onOpen,
}: {
  sections: FavoriteListSection[];
  memoOf: (id: string) => string | null | undefined;
  categoryOf: (id: string) => string | null | undefined;
  /** 재개발 구역 이름(구역 안 물건만). 주면 물건 첫 줄에 보라색 뱃지로 보여 준다. */
  zoneOf?: (id: string) => string | null | undefined;
  statusOf?: (item: AuctionItem) => string | null;
  noteOf?: (item: AuctionItem) => string;
  /** 주면 "예상 매도가" 열이 생긴다. 구역 밖 물건은 null. */
  saleOf?: (item: AuctionItem) => SaleView | null;
  isFavorite: (id: string) => boolean;
  favoriteBusy: boolean;
  onToggleFavorite: (id: string) => void;
  onOpen: (item: AuctionItem) => void;
}) {
  const cols = saleOf ? COLS_SALE : COLS;
  // overflow-hidden이면 고정 머리글이 이 상자를 기준으로 붙어 첫 줄을 가린다. clip은 스크롤 상자를 만들지 않는다.
  return (
    <div className="overflow-clip rounded-xl border border-border bg-card">
      <div className={`sticky top-14 z-40 hidden border-b border-border bg-secondary/95 backdrop-blur px-3 py-2 text-[0.68rem] font-semibold text-muted-foreground shadow-sm ${cols}`}>
        <span>입찰일</span><span>물건</span><span className="text-right">전용(㎡)</span><span className="text-right">감정가</span><span className="text-right">최저가</span>{saleOf && <span>예상 매도가 · 안전마진</span>}<span>분류 · 메모</span><span />
      </div>
      {sections.map((section) => (
        <Fragment key={section.key}>
          {section.header && <div className="border-b border-border bg-secondary/25 px-3 py-1.5">{section.header}</div>}
          {section.items.map((item) => {
            const status = statusOf?.(item);
            const note = noteOf?.(item);
            const sold = (item.salePrice ?? 0) > 0;
            const price = sold ? (item.salePrice as number) : item.minPrice;
            const pct = item.appraisedValue > 0 && price > 0 ? Math.round((price / item.appraisedValue) * 100) : null;
            const category = categoryOf(item.id);
            const memo = memoOf(item.id);
            const favorite = isFavorite(item.id);
            const sale = saleOf?.(item) ?? null;
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(item)}
                onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(item); }}
                className={`relative cursor-pointer space-y-1 border-b border-border/70 px-3 py-2 pr-12 text-xs last:border-b-0 lg:space-y-0 lg:pr-3 ${sale?.verdict === "short" ? "border-l-4 border-l-amber-400 bg-amber-50/70 hover:bg-amber-100/60" : "hover:bg-secondary/30"} ${cols}`}
              >
                <div className="tabular-nums">
                  <span className={status ? "text-muted-foreground" : "font-semibold text-foreground"}>{item.bidDate || "미정"}</span>
                  {status && <span className={`ml-1.5 inline-block rounded px-1.5 py-0.5 text-[0.65rem] font-bold text-white lg:ml-0 lg:mt-0.5 lg:block lg:w-fit ${status === "낙찰" ? "bg-red-600" : "bg-gray-600"}`}>{status}</span>}
                  {note && <span className="block text-[0.65rem] text-muted-foreground">{note}</span>}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-primary">{item.auctionNo}</span>
                    {zoneOf?.(item.id) && <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[0.65rem] font-bold text-purple-700" title="재개발 구역">{zoneOf(item.id)}</span>}
                    <span className="text-[0.65rem] text-muted-foreground">{item.usage}{item.caseState ? ` · ${item.caseState}` : ""}</span>
                    {item.views > 0 && <span className="text-[0.65rem] font-semibold text-sky-700" title="수집 시점의 누적 조회수(관리자 전용)">조회 {item.views.toLocaleString("ko-KR")}</span>}
                    {item.specialNote && <span className="text-[0.65rem] font-medium text-red-600">{item.specialNote}</span>}
                  </div>
                  <p className="truncate text-[0.8rem] text-foreground" title={item.address}>{item.address}</p>
                </div>
                <div className="tabular-nums text-muted-foreground lg:text-right"><span className="lg:hidden">전용(㎡) </span>{String(item.area ?? "").match(/[\d.]+/)?.[0] ?? "-"}</div>
                <div className="tabular-nums lg:text-right"><span className="text-muted-foreground lg:hidden">감정가 </span>{item.appraisedValue > 0 ? formatWonShort(item.appraisedValue) : "-"}</div>
                <div className="tabular-nums lg:text-right">
                  <span className="text-muted-foreground lg:hidden">{sold ? "낙찰가 " : "최저가 "}</span>
                  <span className={`font-bold ${sold ? "text-red-700" : "text-foreground"}`}>{price > 0 ? formatWonShort(price) : "-"}</span>
                  {pct != null && <span className="ml-1 text-[0.65rem] text-muted-foreground">{sold ? "낙찰 " : ""}{pct}%</span>}
                </div>
                {saleOf && (
                  <div className="tabular-nums">{sale ? <><span className="text-muted-foreground lg:hidden">예상 매도가 </span><SaleVerdict view={sale} /></> : <span className="hidden text-muted-foreground lg:inline">-</span>}</div>
                )}
                <div className="min-w-0">
                  {category && <span className="mr-1.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-medium text-primary">{category}</span>}
                  {memo && <span className="line-clamp-3 break-words text-[0.7rem] text-foreground" title={memo}>{memo}</span>}
                </div>
                <button
                  type="button"
                  disabled={favoriteBusy}
                  onClick={(e) => { e.stopPropagation(); onToggleFavorite(item.id); }}
                  aria-label={favorite ? "관심 해제" : "관심 등록"}
                  aria-pressed={favorite}
                  className="absolute right-2 top-1.5 justify-self-end rounded-full p-1.5 hover:bg-secondary disabled:opacity-50 lg:static"
                >
                  <Heart size={15} className={favorite ? "fill-rose-500 text-rose-500" : "text-muted-foreground"} />
                </button>
              </div>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
