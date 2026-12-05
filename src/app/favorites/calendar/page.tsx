import { redirect } from "next/navigation";

/** 입찰 달력은 "내 물건"의 탭이 됐다 — 예전 주소는 그 탭으로 보낸다. */
export default function BidCalendarPage() {
  redirect("/favorites?tab=calendar");
}
