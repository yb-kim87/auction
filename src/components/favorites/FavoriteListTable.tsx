import { Fragment, type ReactNode } from "react";
import { Heart } from "lucide-react";
import { formatWonShort } from "@/lib/investment-money";
import type { AuctionItem } from "@/types/auction";

export type FavoriteListSection = { key: string; header?: ReactNode; items: AuctionItem[] };

const COLS = "lg:grid lg:grid-cols-[6.5rem_minmax(16rem,1fr)_5rem_6rem_8rem_minmax(8rem,14rem)_2.5rem] lg:items-center lg:gap-3";

/** 관심물건·최근물건의 리스트 보기 — 한 화면에서 여러 물건을 비교하기 위한 한 줄 요약. */
export function FavoriteListTable({
  sections,
  memoOf,
  categoryOf,
  statusOf,
  noteOf,
  isFavorite,
  favoriteBusy,
  onToggleFavorite,
  onOpen,
}: {
  sections: FavoriteListSection[];
  memoOf: (id: string) => string | null | undefined;
  categoryOf: (id: string) => string | null | undefined;
  statusOf?: (item: AuctionItem) => string | null;
  noteOf?: (item: AuctionItem) => string;
  isFavorite: (id: string) => boolean;
  favoriteBusy: boolean;
  onToggleFavorite: (id: string) => void;
  onOpen: (item: AuctionItem) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className={`hidden border-b border-border bg-secondary/40 px-3 py-2 text-[0.68rem] font-semibold text-muted-foreground ${COLS}`}>
        <span>입찰일</span><span>물건</span><span className="text-right">전용(㎡)</span><span className="text-right">감정가</span><span className="text-right">최저가</span><span>분류 · 메모</span><span />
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
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpen(item)}
                onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(item); }}
                className={`relative cursor-pointer space-y-1 border-b border-border/70 px-3 py-2 pr-12 text-xs last:border-b-0 hover:bg-secondary/30 lg:space-y-0 lg:pr-3 ${COLS}`}
              >
                <div className="tabular-nums">
                  <span className={status ? "text-muted-foreground" : "font-semibold text-foreground"}>{item.bidDate || "미정"}</span>
                  {status && <span className="ml-1.5 inline-block rounded bg-gray-600 px-1.5 py-0.5 text-[0.65rem] font-bold text-white lg:ml-0 lg:mt-0.5">{status}</span>}
                  {note && <span className="block text-[0.65rem] text-muted-foreground">{note}</span>}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-primary">{item.auctionNo}</span>
                    <span className="text-[0.65rem] text-muted-foreground">{item.usage}{item.caseState ? ` · ${item.caseState}` : ""}</span>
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
                <div className="min-w-0">
                  {category && <span className="mr-1.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-medium text-primary">{category}</span>}
                  {memo && <span className="text-[0.7rem] text-foreground" title={memo}>{memo}</span>}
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
