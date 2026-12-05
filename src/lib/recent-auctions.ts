/** 상세창에서 열어 본 물건 기록("최근물건"). 이 브라우저에만 저장한다. */
const KEY = "coachpick-recent-auctions";
const MAX = 40;

export type RecentAuction = { id: string; at: number };

export function readRecentAuctions(): RecentAuction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((r) => r && typeof r.id === "string" && typeof r.at === "number") : [];
  } catch {
    return [];
  }
}

export function addRecentAuction(id: string) {
  if (typeof window === "undefined" || !id) return;
  const next = [{ id, at: Date.now() }, ...readRecentAuctions().filter((r) => r.id !== id)].slice(0, MAX);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 저장 공간이 없으면 기록만 생략한다.
  }
}

export function clearRecentAuctions() {
  if (typeof window !== "undefined") window.localStorage.removeItem(KEY);
}
