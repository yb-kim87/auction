"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, ClipboardList, Clock, FileText, Heart, LogOut, Target } from "lucide-react";
import { clearRecentAuctions, readRecentAuctions, type RecentAuction } from "@/lib/recent-auctions";
import { doneLabel, groupByBidDate } from "@/lib/bid-date-groups";
import type { AuctionItem } from "@/types/auction";
import { clearAuthCookie } from "@/lib/auth";
import {
  fetchAuctionsByIds,
  fetchExpectedSales,
  fetchFavorites,
  fetchRecommendations,
  addFavorite,
  removeFavorite,
  logoutUser,
  fetchMyBidPlans,
  fetchAssignments,
  fetchRedevelopmentMapData,
  type FavoriteItem,
  type BidPlanWithAuction,
  type AuctionAssignment,
} from "@/lib/api";
import { useRedevelopmentTab } from "@/components/useRedevelopmentTab";
import { AuctionDetailModal } from "@/components/AuctionDetailModal";
import { RecommendCard, type LoanInfo } from "@/components/RecommendCard";
import { CaseStateBadge } from "@/components/CaseStateBadge";
import { BidCalendar } from "@/components/favorites-calendar/BidCalendar";
import { SaleVerdict } from "@/components/favorites/SaleVerdict";
import { readJeonseRatePct, readSafetyMargin, saleView, saveSafetyMargin, type SaleView } from "@/lib/expected-sale";
import { FavoriteListTable, type FavoriteListSection } from "@/components/favorites/FavoriteListTable";
import { formatWonShort, parseMoneyToWon } from "@/lib/investment-money";
import { AppHeader, HEADER_BTN, HEADER_NAV_TRAILING, HEADER_TAB_ACTIVE } from "@/components/AppHeader";
import { AccountNavLink } from "@/components/AccountNavLink";
import { useProfileStore } from "@/store/useProfileStore";

const UNCATEGORIZED = "미분류";
type MyTab = "favorites" | "recent" | "plans" | "assignments" | "calendar";
const CARD_GRID = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3";
const LAYOUT_KEY = "coachpick-favorites-layout";

function viewedLabel(at?: number): string {
  if (!at) return "";
  return `${new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} 열람`;
}

function PlanMetric({
  label,
  value,
  primary = false,
  positive,
}: {
  label: string;
  value: string;
  primary?: boolean;
  positive?: boolean;
}) {
  const valueClass = primary
    ? "text-primary"
    : positive === true
      ? "text-blue-600"
      : positive === false
        ? "text-red-500"
        : "text-foreground";
  return (
    <div className="flex items-center justify-between gap-3 lg:block lg:text-right">
      <span className="text-[0.66rem] text-muted-foreground lg:hidden">{label}</span>
      <span className={`text-sm font-bold ${valueClass}`} style={{ fontFamily: "'Inter', 'Noto Sans KR', sans-serif" }}>{value}</span>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = { draft: "제출됨", reviewed: "코치 확인됨" };

/** 과제제출 탭의 항목 하나 — 제출 현황 표시 전용. 수정은 물건 상세의
 * 수익계산기(제출 당시와 동일한 화면)에서 하도록 안내한다(사용자 요청,
 * 2026-08-07: "그냥 아예 그쪽으로 가서 수정하게 하는건 어때?" — 이
 * 탭에 별도 수정 폼을 두면 메모/전화시세/안전마진은 고칠 수 있어도
 * 입찰가·매도가는 여기서 못 고쳐 혼란스러웠음). */
function AssignmentCard({
  assignment,
  itemAvailable,
  onOpenDetail,
}: {
  assignment: AuctionAssignment;
  itemAvailable: boolean;
  onOpenDetail: (auctionId: string) => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[0.68rem] font-semibold text-primary">{assignment.auctionNo || "사건번호 없음"}</span>
            <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[0.6rem] font-semibold text-amber-700">
              {STATUS_LABEL[assignment.status] ?? assignment.status}
            </span>
          </div>
          <p className="mt-1 text-[0.82rem] font-semibold text-foreground">{assignment.address || "주소 정보 없음"}</p>
          <p className="mt-1 text-[0.68rem] text-muted-foreground">
            {new Date(assignment.updatedAt).toLocaleString("ko-KR")} 제출
          </p>
        </div>
        <div className="flex items-center gap-3">
          <PlanMetric label="입찰가" value={formatWonShort(assignment.targetBidPrice)} />
          <PlanMetric label="예상 매도가" value={formatWonShort(assignment.finalMarketPrice)} />
          <PlanMetric
            label="최종수익"
            value={formatWonShort(assignment.finalProfit)}
            positive={assignment.finalProfit >= 0}
            primary
          />
          <button
            type="button"
            onClick={() => onOpenDetail(assignment.auctionId)}
            disabled={!itemAvailable}
            title={itemAvailable ? undefined : "물건 정보를 불러오는 중이거나 삭제된 물건입니다."}
            className="rounded-lg border border-primary/25 bg-primary/[0.05] px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/[0.1] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            물건 상세에서 수정
          </button>
        </div>
      </div>

      {assignment.memo && (
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">메모</span> · {assignment.memo}
        </p>
      )}

      {assignment.coachFeedback && (
        <div className="rounded-lg border border-primary/20 bg-primary/[0.05] px-3 py-2 text-xs text-foreground">
          <span className="font-semibold text-primary">코치 피드백</span> · {assignment.coachFeedback}
        </div>
      )}
    </div>
  );
}

export function FavoritesPageClient() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const profile = useProfileStore((s) => s.profile);
  const fetchProfile = useProfileStore((s) => s.fetchProfile);
  const clearProfile = useProfileStore((s) => s.clearProfile);

  // 관심물건/입찰계획/과제제출을 각각 독립된 쿼리로 관리한다 — 예전에는
  // Promise.all로 묶어 공용 .catch에서 실패 시 favorites까지 통째로 []로
  // 리셋했는데, 그러면 관심물건 조회 자체는 성공했는데도 입찰계획 쪽 API가
  // 실패하면 "내 물건" 화면에 관심물건이 0개로 잘못 표시되는 버그가 있었다
  // (사용자 리포트, 2026-08-04). React Query는 쿼리마다 에러 상태가
  // 독립적이라 이 문제를 자연스럽게 해결한다. favorites 쿼리키는 홈페이지와
  // 동일한 ["favorites"]를 써서 캐시를 공유한다.
  const favoritesQuery = useQuery({ queryKey: ["favorites"], queryFn: fetchFavorites });
  const bidPlansQuery = useQuery({ queryKey: ["my-bid-plans"], queryFn: fetchMyBidPlans });
  const assignmentsQuery = useQuery({ queryKey: ["my-assignments"], queryFn: fetchAssignments });
  const favorites = favoritesQuery.data ?? [];
  const bidPlans = bidPlansQuery.data ?? [];
  const assignments = assignmentsQuery.data ?? [];

  // 관심물건 카드를 추천 물건 페이지와 동일한 카드(RecommendCard)로 보여주기
  // 위해 최소 필요자금/예상 수익 계산에 쓰는 loanInfoByItemId도 함께
  // 받아온다 — favoritesOnly=true는 예산/필터와 무관하게 관심등록한 물건
  // 전체를 반환한다(사용자 요청, 2026-08-05). 입찰계획/과제제출에는 있지만
  // 관심물건에는 없는 물건도 상세보기가 가능해야 하므로 함께 받아온다
  // (사용자 요청, 2026-08-07).
  const bidPlanIds = bidPlans.map((p) => p.auctionId);
  const assignmentIds = assignments.map((a) => a.auctionId);
  const favoriteAuctionIds = favorites.map((x) => x.auctionId);
  const itemsQuery = useQuery({
    queryKey: ["favorites-items", bidPlanIds, assignmentIds, favoriteAuctionIds],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // 관심물건과 그 밖의 물건(입찰계획·과제)을 동시에 읽는다. 최근물건 카드의 대출 정보도 함께 계산해 둔다.
      const favSet = new Set(favoriteAuctionIds);
      const otherIds = Array.from(new Set([...bidPlanIds, ...assignmentIds].filter((id) => !favSet.has(id))));
      const loanIds = Array.from(new Set([...otherIds, ...readRecentAuctions().map((r) => r.id)]));
      const [res, others] = await Promise.all([
        fetchRecommendations(undefined, { limit: 100, offset: 0 }, { favoritesOnly: true, loanIds }),
        otherIds.length > 0 ? fetchAuctionsByIds(otherIds).catch(() => []) : Promise.resolve([]),
      ]);
      // 승인 전이거나 100건을 넘어 빠진 관심물건만 추가로 읽는다.
      const got = new Set(res.items.map((item) => item.id));
      const missing = favoriteAuctionIds.filter((id) => !got.has(id));
      const extra = missing.length > 0 ? await fetchAuctionsByIds(missing).catch(() => []) : [];
      return { items: [...res.items, ...extra, ...others], loanInfoByItemId: res.loanInfoByItemId ?? {} };
    },
    // 핵심 목록(관심물건/입찰계획/과제제출)이 먼저 자리를 잡은 뒤에만 보강
    // 조회를 시작한다(기존 useEffect가 첫 단계 완료 후에만 두 번째 단계를
    // 실행하던 순서를 그대로 유지).
    enabled: !favoritesQuery.isPending && !bidPlansQuery.isPending && !assignmentsQuery.isPending,
  });
  const items = itemsQuery.data?.items ?? [];
  const loanInfoByItemId = itemsQuery.data?.loanInfoByItemId ?? {};
  const loading = favoritesQuery.isPending || bidPlansQuery.isPending || assignmentsQuery.isPending;

  const [selectedItem, setSelectedItem] = useState<AuctionItem | null>(null);
  const [selectedItemModalTab, setSelectedItemModalTab] = useState<"info" | "profit">("info");
  const [openAssignmentEditor, setOpenAssignmentEditor] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  // 탭은 주소(?tab=)로 정한다 — 상단 "관심물건·최근물건" 바로가기는 이 화면에 있을 때도 눌린다.
  const tabParam = useSearchParams().get("tab");
  const activeTab: MyTab =
    tabParam === "recent" || tabParam === "plans" || tabParam === "assignments" || tabParam === "calendar" ? tabParam : "favorites";
  const setActiveTab = (tab: MyTab) =>
    router.replace(`/favorites?tab=${tab}`, { scroll: false });
  const [favoriteView, setFavoriteView] = useState<"date" | "category">("date");
  // 카드/리스트 선택은 다음에 들어와도 유지한다.
  const [layout, setLayout] = useState<"card" | "list">("card");
  useEffect(() => {
    if (window.localStorage.getItem(LAYOUT_KEY) === "list") setLayout("list");
  }, []);
  const changeLayout = (next: "card" | "list") => {
    setLayout(next);
    window.localStorage.setItem(LAYOUT_KEY, next);
  };

  const [recent, setRecent] = useState<RecentAuction[]>([]);
  useEffect(() => {
    if (activeTab === "recent" && !selectedItem) setRecent(readRecentAuctions());
  }, [activeTab, selectedItem]);
  const recentIds = recent.map((r) => r.id);
  const recentQuery = useQuery({
    queryKey: ["recent-auction-items", recentIds],
    queryFn: () => fetchAuctionsByIds(recentIds),
    enabled: activeTab === "recent" && recentIds.length > 0,
    placeholderData: keepPreviousData,
  });

  const isAdmin = profile?.role === "admin";
  const redevelopmentTab = useRedevelopmentTab(selectedItem?.id, isAdmin);
  // 리스트에 "어느 재개발 구역인지" 표시(관리자 전용) — 지도 데이터의 경매→구역 연결을 이름으로 바꿔 둔다.
  const zoneMapQuery = useQuery({
    queryKey: ["favorites-redev-zone-names"],
    queryFn: fetchRedevelopmentMapData,
    enabled: isAdmin && (activeTab === "favorites" || activeTab === "recent"),
    staleTime: 5 * 60_000,
  });
  const zoneNamesByAuctionId = useMemo(() => {
    const map = new Map<string, string>();
    const data = zoneMapQuery.data;
    if (!data) return map;
    // 지도와 같은 기준 — 재개발닷컴 구역만 쓴다(숨긴 옛 구역 제외).
    const nameById = new Map(data.zones.filter((z) => z.sourceDatasetId === "jaegebal").map((z) => [z.id, z.name] as const));
    for (const a of data.auctions) {
      const names = a.zoneIds.map((id) => nameById.get(id)).filter((n): n is string => !!n);
      if (names.length > 0) map.set(a.id, names.join(", "));
    }
    return map;
  }, [zoneMapQuery.data]);

  // 재개발 구역 안 물건의 예상 매도가와 안전마진 판단(관리자 전용). 마진은 만원 단위로 이 브라우저에 저장한다.
  const [marginText, setMarginText] = useState("");
  const [ratePct, setRatePct] = useState(126);
  useEffect(() => {
    setMarginText(readSafetyMargin());
    setRatePct(readJeonseRatePct());
  }, [selectedItem]);
  const marginNumber = Number(marginText.replace(/,/g, ""));
  const safetyMargin = marginText.trim() && Number.isFinite(marginNumber) && marginNumber >= 0 ? Math.round(marginNumber) : null;
  const saleIds = Array.from(new Set([...favorites.map((x) => x.auctionId), ...recentIds])).sort();
  const salesQuery = useQuery({
    queryKey: ["favorite-expected-sales", saleIds, ratePct],
    queryFn: () => fetchExpectedSales(saleIds.slice(0, 200), ratePct),
    enabled: isAdmin && saleIds.length > 0 && (activeTab === "favorites" || activeTab === "recent"),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  const saleRowById = new Map((salesQuery.data ?? []).map((row) => [row.id, row]));
  const saleOf = (item: AuctionItem): SaleView | null => {
    const row = saleRowById.get(item.id);
    return row ? saleView(item, row, ratePct, safetyMargin) : null;
  };
  const isConsultant = profile?.role === "consultant";

  useEffect(() => {
    fetchProfile().catch(() => {});
  }, [fetchProfile]);

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch {
      // ignore
    }
    clearAuthCookie();
    clearProfile();
    router.replace("/login");
  };

  const toggleFavoriteMutation = useMutation({
    mutationFn: async (vars: { auctionId: string; next: boolean; category?: string | null; memo?: string | null }) => {
      if (vars.next) {
        await addFavorite(vars.auctionId, vars.category, vars.memo);
      } else {
        await removeFavorite(vars.auctionId);
      }
    },
    onMutate: async ({ auctionId, next, category, memo }) => {
      setFavoriteBusy(true);
      await queryClient.cancelQueries({ queryKey: ["favorites"] });
      const previous = queryClient.getQueryData<FavoriteItem[]>(["favorites"]);
      queryClient.setQueryData<FavoriteItem[]>(["favorites"], (prev = []) => {
        const withoutExisting = prev.filter((favorite) => favorite.auctionId !== auctionId);
        return next
          ? [...withoutExisting, { auctionId, category: category?.trim() || null, memo: memo == null ? prev.find((f) => f.auctionId === auctionId)?.memo ?? null : memo.trim() || null }]
          : withoutExisting;
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context) queryClient.setQueryData(["favorites"], context.previous);
    },
    onSettled: () => setFavoriteBusy(false),
  });

  async function handleToggleFavorite(auctionId: string, next: boolean, category?: string | null, memo?: string | null) {
    await toggleFavoriteMutation.mutateAsync({ auctionId, next, category, memo });
  }

  const itemById = useMemo(() => {
    const map = new Map<string, AuctionItem>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.auctionId)), [favorites]);
  const availableCapital = parseMoneyToWon(profile?.investableFunds ?? "");
  const firstTimeBuyer = profile?.firstTimeBuyer ?? false;
  const housingCount = profile?.housingCount ?? null;

  const groups = useMemo(() => {
    const byCategory = new Map<string, AuctionItem[]>();
    for (const fav of favorites) {
      const item = itemById.get(fav.auctionId);
      if (!item) continue;
      const key = fav.category?.trim() || UNCATEGORIZED;
      const list = byCategory.get(key) ?? [];
      list.push(item);
      byCategory.set(key, list);
    }
    const categories = Array.from(byCategory.keys()).sort((a, b) => {
      if (a === UNCATEGORIZED) return 1;
      if (b === UNCATEGORIZED) return -1;
      return a.localeCompare(b, "ko");
    });
    return { byCategory, categories };
  }, [favorites, itemById]);

  const visibleItems = useMemo(() => {
    if (!activeCategory) {
      // 전체 보기: 카테고리 순서대로 이어붙이되 중복 없이(하나의 물건이 한
      // 카테고리에만 속하므로 자연히 중복이 없다).
      return groups.categories.flatMap((c) => groups.byCategory.get(c) ?? []);
    }
    return groups.byCategory.get(activeCategory) ?? [];
  }, [activeCategory, groups]);

  const dateGroups = groupByBidDate(visibleItems);
  const recentById = new Map((recentQuery.data ?? []).map((item) => [item.id, item]));
  const recentItems = recentIds.map((id) => recentById.get(id)).filter((item): item is AuctionItem => !!item);

  function renderCard(item: AuctionItem, status?: string | null, viewed?: string) {
    const fav = favorites.find((f) => f.auctionId === item.id);
    const sale = isAdmin ? saleOf(item) : null;
    return (
      <div key={item.id} className="space-y-1.5">
        {(status || viewed) && (
          <div className="flex items-center gap-2 text-[0.72rem]">
            {status && <span className="rounded bg-gray-600 px-1.5 py-0.5 font-bold text-white">{status}</span>}
            {viewed && <span className="text-muted-foreground">{viewed}</span>}
          </div>
        )}
        {fav?.memo && (
          <div className="flex items-start gap-1.5 rounded-lg border border-primary/20 bg-primary/[0.06] px-3 py-2 text-[0.72rem] text-foreground">
            <Heart size={12} className="mt-0.5 shrink-0 fill-current text-primary" />
            <span className="line-clamp-2"><span className="font-semibold text-primary">메모</span> · {fav.memo}</span>
          </div>
        )}
        {sale && (
          <div className={`rounded-lg border px-3 py-2 text-[0.75rem] ${sale.verdict === "short" ? "border-amber-400 bg-amber-50" : "border-border bg-card"}`}>
            <span className="mr-1.5 text-muted-foreground">예상 매도가</span>
            <SaleVerdict view={sale} />
          </div>
        )}
        <RecommendCard
          item={item}
          loanInfo={loanInfoByItemId[item.id]}
          firstTimeBuyer={firstTimeBuyer}
          housingCount={housingCount}
          availableCapital={availableCapital}
          isFavorite={favoriteIds.has(item.id)}
          favoriteBusy={favoriteBusy}
          onToggleFavorite={() => void handleToggleFavorite(item.id, !favoriteIds.has(item.id))}
          onOpen={() => {
            setSelectedItemModalTab("info");
            setOpenAssignmentEditor(false);
            setSelectedItem(item);
          }}
        />
        {fav?.category && (
          <div className="rounded-lg border border-border bg-card px-3 py-2 text-[0.72rem] text-muted-foreground">
            <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-medium text-primary">{fav.category}</span>
          </div>
        )}
      </div>
    );
  }

  function dateHeader(g: (typeof dateGroups.groups)[number]) {
    return (
      <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
        {g.label}
        <span className={`rounded-full px-2 py-0.5 text-xs ${g.dday <= 3 ? "bg-red-100 text-red-700" : "bg-primary/10 text-primary"}`}>{g.dday === 0 ? "오늘" : `D-${g.dday}`}</span>
        <span className="text-xs font-medium text-muted-foreground">{g.items.length}건</span>
      </h2>
    );
  }

  function renderList(sections: FavoriteListSection[], statusOf?: (item: AuctionItem) => string | null, noteOf?: (item: AuctionItem) => string) {
    return (
      <FavoriteListTable
        sections={sections}
        statusOf={statusOf}
        saleOf={isAdmin ? saleOf : undefined}
        noteOf={noteOf}
        memoOf={(id) => favorites.find((f) => f.auctionId === id)?.memo}
        categoryOf={(id) => favorites.find((f) => f.auctionId === id)?.category}
        zoneOf={isAdmin ? (id) => zoneNamesByAuctionId.get(id) : undefined}
        isFavorite={(id) => favoriteIds.has(id)}
        favoriteBusy={favoriteBusy}
        onToggleFavorite={(id) => void handleToggleFavorite(id, !favoriteIds.has(id))}
        onOpen={(item) => {
          setSelectedItemModalTab("info");
          setOpenAssignmentEditor(false);
          setSelectedItem(item);
        }}
      />
    );
  }

  // 안전마진 입력과 충족/부족 건수(진행 중인 재개발 물건 기준).
  function marginBar(items: AuctionItem[]) {
    if (!isAdmin) return null;
    const verdicts = items.map((item) => saleOf(item)?.verdict);
    const count = (v: SaleView["verdict"]) => verdicts.filter((x) => x === v).length;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-xs">
        <label className="flex items-center gap-1.5 font-bold text-foreground">
          안전마진
          <input
            inputMode="numeric"
            value={marginText}
            onChange={(e) => {
              const next = e.target.value.replace(/[^\d]/g, "");
              setMarginText(next);
              saveSafetyMargin(next);
            }}
            placeholder="예: 4000"
            className="w-24 rounded-md border border-border bg-card px-2 py-1 text-right text-sm tabular-nums"
          />
          만원
        </label>
        {salesQuery.isError ? (
          <span className="text-destructive">예상 매도가를 불러오지 못했습니다. 새로고침해 주세요.</span>
        ) : salesQuery.isFetching && !salesQuery.data ? (
          <span className="text-muted-foreground">예상 매도가 계산 중...</span>
        ) : safetyMargin != null ? (
          <span className="flex items-center gap-2 font-semibold">
            <span className="text-emerald-700">충족 {count("ok")}건</span>
            <span className="text-amber-700">부족 {count("short")}건</span>
            <span className="text-muted-foreground">자료 부족 {count("unknown")}건</span>
          </span>
        ) : (
          <span className="text-muted-foreground">금액을 넣으면 예상 매도가 − 최저가가 그보다 작은 재개발 물건을 "마진 부족"으로 표시합니다.</span>
        )}
      </div>
    );
  }

  const layoutToggle = (
    <div className="inline-flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="목록 모양">
      {([["card", "카드"], ["list", "리스트"]] as const).map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => changeLayout(value)}
          aria-pressed={layout === value}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold ${layout === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-secondary/30">
      <AppHeader
        maxWidth="1400"
        nav={
          <>
            <Link href="/" className={HEADER_BTN}>
              추천 물건
            </Link>
            <Link href="/search" className={HEADER_BTN}>
              전체 검색
            </Link>
            {isConsultant && (
              <Link href="/consultant" className={HEADER_BTN}>
                컨설턴트
              </Link>
            )}
            <span className={HEADER_TAB_ACTIVE}>내 물건</span>
            <div className={HEADER_NAV_TRAILING}>
              <Link
                href="/courses/my"
                className={`${HEADER_BTN} border border-primary/20 bg-primary/5 text-primary hover:bg-primary/10`}
              >
                강의실
              </Link>
              {isAdmin && (
                <Link href="/admin" className={HEADER_BTN}>
                  관리자
                </Link>
              )}
              <AccountNavLink name={profile?.name} />
              <button type="button" onClick={handleLogout} className={HEADER_BTN}>
                <LogOut size={16} />
                로그아웃
              </button>
            </div>
          </>
        }
      />

      <main className="max-w-[1400px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Target size={18} className="text-primary" />
            <div>
              <h1 className="text-lg font-bold text-foreground">내 물건</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">관심 후보와 저장한 입찰 계획을 한곳에서 관리합니다.</p>
            </div>
          </div>
          <div className="inline-flex rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setActiveTab("favorites")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${activeTab === "favorites" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <Heart size={14} /> 관심물건 <span className="opacity-75">{favorites.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("recent")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${activeTab === "recent" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <Clock size={14} /> 최근물건
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("plans")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${activeTab === "plans" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <FileText size={14} /> 입찰계획 <span className="opacity-75">{bidPlans.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("assignments")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${activeTab === "assignments" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <ClipboardList size={14} /> 과제제출 <span className="opacity-75">{assignments.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${activeTab === "calendar" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <Calendar size={14} /> 입찰 달력
            </button>
          </div>
        </div>

        {loading ? (
          <div className="rounded-sm border border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">
            불러오는 중...
          </div>
        ) : activeTab === "calendar" ? (
          <BidCalendar
            onOpen={(item) => {
              setSelectedItemModalTab("info");
              setOpenAssignmentEditor(false);
              setSelectedItem(item);
            }}
          />
        ) : activeTab === "favorites" ? (
          favorites.length === 0 ? (
          <div className="rounded-sm border border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">
            아직 등록한 관심물건이 없습니다. 물건 상세에서 "관심등록"을 눌러 추가해 보세요.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label="관심물건 보기 방식">
              {([["date", "입찰일순"], ["category", "카테고리순"]] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFavoriteView(value)}
                  aria-pressed={favoriteView === value}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold ${favoriteView === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {layoutToggle}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveCategory(null)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  activeCategory === null
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-muted-foreground border-border hover:bg-secondary/60"
                }`}
              >
                전체 ({favorites.length})
              </button>
              {groups.categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setActiveCategory(c)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    activeCategory === c
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground border-border hover:bg-secondary/60"
                  }`}
                >
                  {c} ({groups.byCategory.get(c)?.length ?? 0})
                </button>
              ))}
            </div>

            {marginBar(visibleItems)}
            {favoriteView === "category" ? (
              layout === "list" ? (
                renderList([{ key: "category", items: visibleItems }], (item) => doneLabel(item, dateGroups.today))
              ) : (
                <div className={CARD_GRID}>{visibleItems.map((item) => renderCard(item))}</div>
              )
            ) : (
              <div className="space-y-5">
                {dateGroups.groups.length === 0 && (
                  <p className="rounded-xl border border-border bg-card px-6 py-10 text-center text-sm text-muted-foreground">입찰을 앞둔 관심물건이 없습니다.</p>
                )}
                {layout === "list" ? (
                  dateGroups.groups.length > 0 && renderList(dateGroups.groups.map((g) => ({ key: g.key, header: dateHeader(g), items: g.items })))
                ) : (
                  dateGroups.groups.map((g) => (
                    <section key={g.key} className="space-y-2">
                      {dateHeader(g)}
                      <div className={CARD_GRID}>{g.items.map((item) => renderCard(item))}</div>
                    </section>
                  ))
                )}
                {dateGroups.done.length > 0 && (
                  <details className="rounded-xl border border-border bg-card p-3">
                    <summary className="cursor-pointer text-sm font-bold text-muted-foreground">낙찰·취하·변경·지난 기일 {dateGroups.done.length}건</summary>
                    <div className="mt-3">
                      {layout === "list"
                        ? renderList([{ key: "done", items: dateGroups.done }], (item) => doneLabel(item, dateGroups.today))
                        : <div className={CARD_GRID}>{dateGroups.done.map((item) => renderCard(item, doneLabel(item, dateGroups.today)))}</div>}
                    </div>
                  </details>
                )}
              </div>
            )}
          </>
          )
        ) : activeTab === "recent" ? (
          recentIds.length === 0 ? (
            <div className="rounded-xl border border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">
              아직 열어 본 물건이 없습니다. 물건 상세를 열면 여기에 최근 순서로 쌓입니다.
            </div>
          ) : recentQuery.isPending ? (
            <div className="rounded-xl border border-border bg-card px-6 py-16 text-center text-sm text-muted-foreground">불러오는 중...</div>
          ) : recentQuery.isError ? (
            <div className="rounded-xl border border-border bg-card px-6 py-16 text-center text-sm text-destructive">최근물건을 불러오지 못했습니다. 새로고침해 주세요.</div>
          ) : (
            <div className="space-y-3">
              {marginBar(recentItems)}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>이 브라우저에서 최근에 열어 본 순서입니다.</span>
                <div className="flex items-center gap-2">
                  {layoutToggle}
                  <button type="button" onClick={() => { clearRecentAuctions(); setRecent([]); }} className="rounded-lg border border-border bg-card px-2.5 py-1.5 font-medium hover:bg-secondary">기록 지우기</button>
                </div>
              </div>
              {layout === "list" ? (
                renderList([{ key: "recent", items: recentItems }], (item) => doneLabel(item, dateGroups.today), (item) => viewedLabel(recent.find((r) => r.id === item.id)?.at))
              ) : (
                <div className={CARD_GRID}>
                  {recentItems.map((item) => renderCard(item, doneLabel(item, dateGroups.today), viewedLabel(recent.find((r) => r.id === item.id)?.at)))}
                </div>
              )}
            </div>
          )
        ) : activeTab === "plans" ? (
          bidPlans.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-6 py-16 text-center">
            <FileText size={28} className="mx-auto text-muted-foreground/50" />
            <p className="mt-3 text-sm font-semibold text-foreground">저장한 입찰 계획이 없습니다.</p>
            <p className="mt-1 text-xs text-muted-foreground">물건 상세의 수익계산기에서 입찰가와 매도가를 설정한 후 계획을 저장해 보세요.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="hidden grid-cols-[minmax(15rem,1.5fr)_7rem_7rem_7rem_7rem_6rem] gap-3 border-b border-border bg-secondary/40 px-4 py-2.5 text-[0.68rem] font-semibold text-muted-foreground lg:grid">
                <span>물건</span><span className="text-right">계획 입찰가</span><span className="text-right">예상 매도가</span><span className="text-right">투입자금</span><span className="text-right">예상수익</span><span className="text-right">수익률</span>
              </div>
              {bidPlans.map((plan) => {
                const item = itemById.get(plan.auctionId);
                const auction = item ?? plan.auction;
                const profitRate = plan.requiredEquity && plan.requiredEquity > 0 && plan.finalProfit != null
                  ? (plan.finalProfit / plan.requiredEquity) * 100
                  : null;
                const hasFavorite = favoriteIds.has(plan.auctionId);
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => {
                      if (!item) return;
                      setSelectedItemModalTab("profit");
                      setOpenAssignmentEditor(false);
                      setSelectedItem(item);
                    }}
                    disabled={!item}
                    className="grid w-full gap-3 border-b border-border/70 px-4 py-4 text-left transition-colors last:border-b-0 hover:bg-secondary/25 disabled:cursor-default lg:grid-cols-[minmax(15rem,1.5fr)_7rem_7rem_7rem_7rem_6rem] lg:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[0.68rem] font-semibold text-primary">{auction?.auctionNo ?? "삭제된 물건"}</span>
                        {hasFavorite && <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[0.6rem] font-semibold text-rose-600">관심물건</span>}
                        {item && <CaseStateBadge caseState={item.caseState} />}
                      </div>
                      <p className="mt-1 truncate text-[0.82rem] font-semibold text-foreground">{auction?.address ?? "물건 정보를 찾을 수 없습니다."}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.65rem] text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><Calendar size={11} />{auction?.bidDate || "입찰일 미정"}</span>
                        <span>{new Date(plan.updatedAt).toLocaleDateString("ko-KR")} 저장</span>
                      </div>
                      {plan.memo && <p className="mt-1.5 truncate text-[0.68rem] text-muted-foreground">메모 · {plan.memo}</p>}
                    </div>
                    <PlanMetric label="계획 입찰가" value={formatWonShort(plan.bidPrice)} />
                    <PlanMetric label="예상 매도가" value={formatWonShort(plan.salePrice)} />
                    <PlanMetric label="투입자금" value={plan.requiredEquity != null ? formatWonShort(plan.requiredEquity) : "-"} primary />
                    <PlanMetric label="예상수익" value={plan.finalProfit != null ? formatWonShort(plan.finalProfit) : "-"} positive={plan.finalProfit != null ? plan.finalProfit >= 0 : undefined} />
                    <PlanMetric label="수익률" value={profitRate != null ? `${profitRate.toFixed(1)}%` : "-"} positive={profitRate != null ? profitRate >= 0 : undefined} />
                  </button>
                );
              })}
            </div>
          </div>
          )
        ) : assignments.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-6 py-16 text-center">
            <ClipboardList size={28} className="mx-auto text-muted-foreground/50" />
            <p className="mt-3 text-sm font-semibold text-foreground">제출한 과제가 없습니다.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              물건 상세의 수익계산기에서 "과제제출" 버튼을 눌러 제출해 보세요.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {assignments.map((assignment) => (
              <AssignmentCard
                key={assignment.id}
                assignment={assignment}
                itemAvailable={itemById.has(assignment.auctionId)}
                onOpenDetail={(auctionId) => {
                  const item = itemById.get(auctionId);
                  if (!item) return;
                  setSelectedItemModalTab("profit");
                  setOpenAssignmentEditor(true);
                  setSelectedItem(item);
                }}
              />
            ))}
          </div>
        )}
      </main>

      <AuctionDetailModal
        item={selectedItem}
        extraTab={redevelopmentTab}
        onClose={() => setSelectedItem(null)}
        onSaved={(saved) => {
          setSelectedItem(saved);
          // 메모 등 수정한 값이 목록에도 바로 보이도록 다시 읽는다.
          void queryClient.invalidateQueries({ queryKey: ["favorites"] });
          void queryClient.invalidateQueries({ queryKey: ["favorites-items"] });
          void queryClient.invalidateQueries({ queryKey: ["recent-auction-items"] });
        }}
        editable={false}
        isAdmin={isAdmin}
        viewerRole={profile?.role ?? null}
        initialTab={selectedItemModalTab}
        initialShowAssignmentEditor={openAssignmentEditor}
        hasBidPlan={selectedItem ? bidPlans.some((p) => p.auctionId === selectedItem.id) : null}
        isFavorite={selectedItem ? favoriteIds.has(selectedItem.id) : false}
        favoriteBusy={favoriteBusy}
        favoriteMemo={selectedItem ? favorites.find((f) => f.auctionId === selectedItem.id)?.memo ?? null : null}
        favoriteCategory={selectedItem ? favorites.find((f) => f.auctionId === selectedItem.id)?.category ?? null : null}
        onToggleFavorite={
          selectedItem
            ? (next, category, memo) => handleToggleFavorite(selectedItem.id, next, category, memo)
            : undefined
        }
      />
    </div>
  );
}
