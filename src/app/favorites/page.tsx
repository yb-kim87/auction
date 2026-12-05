import { Suspense } from "react";
import { FavoritesPageClient } from "@/components/favorites/FavoritesPageClient";

export default function FavoritesPage() {
  return (
    <Suspense fallback={null}>
      <FavoritesPageClient />
    </Suspense>
  );
}
