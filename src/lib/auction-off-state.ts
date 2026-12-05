/** 낙찰 전에 진행에서 빠진 경매의 사건상태 — 진행 중 물건과 구분해 표시한다.
 * ended=true는 사건이 끝난 상태(취하 등, 회색), false는 다음 입찰일이 정해지지 않은 상태(변경 등, 파랑). */
const ENDED_STATES = ["취하", "기각", "각하", "취소"];
const PAUSED_STATES = ["변경", "미진행", "정지", "불허가"];

export type OffAuctionState = { label: string; ended: boolean; color: string; note: string };

export function offAuctionState(caseState: string | null | undefined): OffAuctionState | null {
  const label = caseState?.trim() ?? "";
  if (ENDED_STATES.includes(label)) return { label, ended: true, color: "#6b7280", note: `${label} · 진행 안 함` };
  if (PAUSED_STATES.includes(label)) return { label, ended: false, color: "#2563eb", note: `${label} · 입찰일 미정` };
  return null;
}
