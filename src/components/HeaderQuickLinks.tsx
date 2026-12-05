import Link from "next/link";

const LINK = "flex items-center gap-1 whitespace-nowrap px-1 py-0.5 text-[11px] leading-none text-muted-foreground hover:text-foreground hover:underline transition-colors";
const DOT = <span aria-hidden="true" className="h-[3px] w-[3px] rounded-full bg-current opacity-60" />;

/** 모든 화면 상단 오른쪽 위 모서리에 두는 작은 "관심물건 · 최근물건" 바로가기.
 * 메뉴의 가로 공간을 차지하지 않도록 위에 띄운다. */
export function HeaderQuickLinks() {
  return (
    <div className="absolute right-2 top-0.5 flex items-center gap-1 sm:right-5">
      <Link href="/favorites?tab=favorites" className={LINK}>
        {DOT}
        관심물건
      </Link>
      <Link href="/favorites?tab=recent" className={LINK}>
        {DOT}
        최근물건
      </Link>
    </div>
  );
}
