import { offAuctionState } from "@/lib/auction-off-state";
import type { AuctionItem } from "@/types/auction";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function bidDateKey(value?: string | null): string {
  const key = (value ?? "").trim().slice(0, 10).replace(/[./]/g, "-");
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : "";
}

/** 진행 목록에서 빠지는 이유. 진행 중이면 null. */
export function doneLabel(item: AuctionItem, today: string): string | null {
  if ((item.salePrice ?? 0) > 0) return "낙찰";
  const off = offAuctionState(item.caseState);
  if (off) return off.note;
  const key = bidDateKey(item.bidDate);
  if (!key) return "입찰일 미정";
  return key < today ? "입찰일 지남" : null;
}

export function todayKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 진행 물건은 입찰일이 가까운 순으로 날짜별로 묶고, 나머지(낙찰·취하·변경·지난 기일)는 따로 모은다. */
export function groupByBidDate(items: AuctionItem[]) {
  const today = todayKey();
  const upcoming = new Map<string, AuctionItem[]>();
  const done: AuctionItem[] = [];
  for (const item of items) {
    if (doneLabel(item, today)) {
      done.push(item);
      continue;
    }
    const key = bidDateKey(item.bidDate);
    upcoming.set(key, [...(upcoming.get(key) ?? []), item]);
  }
  const groups = [...upcoming.keys()].sort().map((key) => {
    const date = new Date(`${key}T00:00:00`);
    const dday = Math.round((date.getTime() - new Date(`${today}T00:00:00`).getTime()) / 86_400_000);
    return {
      key,
      label: `${key.slice(5).replace("-", ".")} (${WEEKDAYS[date.getDay()]})`,
      dday,
      items: upcoming.get(key)!,
    };
  });
  done.sort((a, b) => bidDateKey(b.bidDate).localeCompare(bidDateKey(a.bidDate)));
  return { groups, done, today };
}
