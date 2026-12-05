import Link from "next/link";
import { Clock, Heart } from "lucide-react";

const LINK = "flex items-center gap-1 rounded-[0.5rem] px-2 py-1.5 text-sm font-semibold text-foreground hover:bg-secondary/60 transition-colors whitespace-nowrap";

/** 모든 화면 상단에 두는 "관심물건 · 최근물건" 바로가기. */
export function HeaderQuickLinks() {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-0.5 border-l border-border pl-2">
      <Link href="/favorites?tab=favorites" className={LINK} aria-label="관심물건">
        <Heart size={15} className="fill-rose-500 text-rose-500" />
        <span className="hidden sm:inline">관심물건</span>
      </Link>
      <Link href="/favorites?tab=recent" className={LINK} aria-label="최근물건">
        <Clock size={15} className="text-primary" />
        <span className="hidden sm:inline">최근물건</span>
      </Link>
    </div>
  );
}
