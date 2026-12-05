/** 특이사항(탱크옥션 특수조건) 문구로 대항력 위험을 구분한다.
 * - pure: "대항력 있는 임차인"이고 HUG·HF 인수조건변경이 없는 물건(낙찰자가 보증금을 인수할 수 있음)
 * - mixed: 인수조건변경이 있지만 "대항력 있는 임차인" 표시도 함께 있는 물건(다른 임차인이 남아 있을 수 있어 확인 필요)
 * - waived: 인수조건변경만 있는 물건(실질적으로 대항력 포기) — 경고가 아닌 참고용 뱃지로 보증금만 알려 준다. */
export type OpposableRisk = { label: string; className: string; title: string };

/** 뱃지에 붙일 보증금 문구. */
function depositText(deposit: { amount: number; unknown: boolean } | null | undefined): string {
  if (!deposit) return "보증금 확인 필요";
  if (deposit.amount <= 0) return "보증금 미상";
  const man = Math.round(deposit.amount / 10_000);
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  const money = eok > 0 ? `${eok}억${rest ? ` ${rest.toLocaleString("ko-KR")}만` : ""}` : `${man.toLocaleString("ko-KR")}만`;
  return `보증금 ${money}${deposit.unknown ? " + 미상" : ""}`;
}

export function opposableRisk(specialNote: string | null | undefined, deposit?: { amount: number; unknown: boolean } | null): OpposableRisk | null {
  const note = specialNote ?? "";
  const waiver = /임차권\s*인수조건\s*변경/.test(note);
  if (!/대항력\s*있는\s*임차인/.test(note)) {
    if (!waiver) {
      if (!deposit?.unknown) return null;
      return { label: `대항력 임차인 · ${depositText(deposit)}`, className: "bg-orange-600 text-white", title: "임차현황 기준 대항력 있는 임차인의 보증금이 미상입니다(전입일이 말소기준일보다 빠름)." };
    }
    return { label: `HUG·HF 조건변경 · ${depositText(deposit)}`, className: "bg-emerald-50 text-emerald-800 border border-emerald-400", title: "임차권 인수조건변경 — 실질적으로 대항력 포기로 보는 물건입니다. 금액은 해당 임차인의 보증금입니다." };
  }
  if (waiver) {
    return { label: `대항력+HUG 확인 · ${depositText(deposit)}`, className: "bg-amber-100 text-amber-800 border border-amber-400", title: "HUG·HF 인수조건변경과 대항력 있는 임차인 표시가 함께 있습니다. 다른 임차인이 있는지 임차현황을 확인하세요." };
  }
  return { label: `대항력 임차인 · ${depositText(deposit)}`, className: "bg-orange-600 text-white", title: "대항력 있는 임차인 — 배당받지 못한 보증금은 낙찰자가 인수할 수 있습니다." };
}

/** 대항력 없는 후순위 임차인의 보증금 미상 뱃지(인수 대상은 아니고 점유·명도 확인용). */
export const JUNIOR_UNKNOWN_BADGE: OpposableRisk = {
  label: "미상(후순위)",
  className: "bg-gray-100 text-gray-700 border border-gray-300",
  title: "말소기준일 이후 전입한 후순위 임차인의 보증금이 미상입니다. 낙찰자 인수 대상은 아니며 점유·명도 확인이 필요합니다.",
};
