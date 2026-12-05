"use client";

import { useQuery } from "@tanstack/react-query";
import { RedevelopmentEditResearchPanel } from "@/app/admin/RedevelopmentEditResearchPanel";
import { fetchAuctionsByIds, fetchFavorites } from "@/lib/api";
import { DEFAULT_BOUNDARY_TOLERANCE_M } from "@/lib/zone-geometry";

/** 재개발 구역 안(또는 근처) 물건의 상세창에 붙이는 "재개발 조사" 탭(관리자 전용 — 조사 API가 관리자만 허용).
 * 목록마다 응답에 nearZone이 없을 수 있어 물건을 id로 다시 읽어 판단한다. */
export function useRedevelopmentTab(auctionId: string | null | undefined, isAdmin: boolean) {
  const enabled = isAdmin && !!auctionId;
  const itemQuery = useQuery({
    queryKey: ["redev-auction-item", auctionId],
    queryFn: async () => (await fetchAuctionsByIds([auctionId as string]))[0] ?? null,
    enabled,
    staleTime: 60_000,
  });
  const favoritesQuery = useQuery({ queryKey: ["redev-favorites"], queryFn: fetchFavorites, enabled, staleTime: 30_000 });

  const nearZone = (itemQuery.data as { nearZone?: boolean } | null | undefined)?.nearZone;
  if (!enabled || !nearZone) return null;
  const category = favoritesQuery.data?.find((f) => f.auctionId === auctionId)?.category;
  return {
    label: "재개발 조사",
    content: (
      <RedevelopmentEditResearchPanel
        key={auctionId}
        auctionId={auctionId as string}
        isFavorite={category === "재개발"}
        toleranceM={DEFAULT_BOUNDARY_TOLERANCE_M}
        // 보던 목록과 상세창이 유지되도록 새 탭에서 관리자 재개발 화면의 구역 상세를 연다.
        onOpenZone={(zoneId) => {
          const url = new URL("/admin", window.location.origin);
          url.searchParams.set("popup", "auction-compare");
          url.searchParams.set("zoneId", zoneId);
          window.open(url.toString(), "_blank", "noopener");
        }}
      />
    ),
  };
}
