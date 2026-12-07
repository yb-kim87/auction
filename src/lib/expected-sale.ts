import { offAuctionState } from "@/lib/auction-off-state";
import type { AuctionItem } from "@/types/auction";

/** 서버가 내려주는 예상 매도가 재료(금액은 만원). 구역 안 물건만 온다. */
export type ExpectedSaleRow = { id: string; zoneId: string; zoneName: string; badge?: string; officialManwon: number | null; gapManwon: number | null; tradeCount: number; listingCount: number };

/** 목록에 보여 줄 판단. done=낙찰·취하·변경이라 판단하지 않음, unknown=자료 부족, none=마진 미설정. */
export type SaleView = {
  zoneName: string;
  expected: number | null;
  diff: number | null;
  maxBid: number | null;
  verdict: "ok" | "short" | "none" | "unknown" | "done";
};

const MARGIN_KEY = "coachpick-safety-margin";

/** 재개발 조사표에서 쓰는 전세가율(%)을 그대로 따른다. */
export function readJeonseRatePct(): number {
  try {
    const n = Number(JSON.parse(localStorage.getItem("redev-research-params") ?? "{}").ratePct);
    return Number.isFinite(n) && n > 0 ? n : 126;
  } catch {
    return 126;
  }
}

/** 조사표에서 구역별로 직접 입력한 구역갭(만원). 없으면 null. */
function readGapOverride(zoneId: string): number | null {
  try {
    const text = (localStorage.getItem(`redev-zone-gap-${zoneId}`) ?? "").trim();
    return text && Number.isFinite(Number(text)) ? Math.round(Number(text)) : null;
  } catch {
    return null;
  }
}

export function readSafetyMargin(): string {
  try {
    return localStorage.getItem(MARGIN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveSafetyMargin(text: string) {
  try {
    if (text.trim()) localStorage.setItem(MARGIN_KEY, text.trim());
    else localStorage.removeItem(MARGIN_KEY);
  } catch {
    // 저장할 수 없으면 이번 화면에서만 쓴다.
  }
}

/** 예상 매도가 = 추정 전세가(공시가 × 전세가율) + 예상 구역갭. 안전마진 = 예상 매도가 − 최저가. */
export function saleView(item: AuctionItem, row: ExpectedSaleRow, ratePct: number, marginManwon: number | null): SaleView {
  const gap = readGapOverride(row.zoneId) ?? row.gapManwon;
  const expected = row.officialManwon != null && gap != null ? Math.round(row.officialManwon * (ratePct / 100)) + gap : null;
  const sold = (item.salePrice ?? 0) > 0;
  const price = Math.round((sold ? (item.salePrice as number) : item.minPrice) / 10_000);
  const diff = expected != null && price > 0 ? expected - price : null;
  const maxBid = expected != null && marginManwon != null ? expected - marginManwon : null;
  const verdict: SaleView["verdict"] =
    sold || offAuctionState(item.caseState) ? "done" : diff == null ? "unknown" : marginManwon == null ? "none" : diff >= marginManwon ? "ok" : "short";
  return { zoneName: row.zoneName, expected, diff, maxBid, verdict };
}

export function manText(manwon: number): string {
  const sign = manwon < 0 ? "-" : "";
  const abs = Math.abs(Math.round(manwon));
  const eok = Math.floor(abs / 10_000);
  const rest = abs % 10_000;
  if (!eok) return `${sign}${rest.toLocaleString("ko-KR")}만`;
  return `${sign}${eok}억${rest ? ` ${rest.toLocaleString("ko-KR")}만` : ""}`;
}
