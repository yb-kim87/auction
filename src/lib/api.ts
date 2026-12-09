import type {
  AuctionItem,
  AuctionAnalysisResult,
  AuctionRightsReview,
  AuctionKnowledgeItem,
  CafeCrawlStatus,
  KnowledgeDraftItem,
  KnowledgeDraftStatus,
  UpdateAuctionPayload,
  UserProfile,
  UserRole,
} from "@/types/auction";
import { http, apiFetch, extractApiErrorMessage } from "@/lib/http";

/** 브라우저는 항상 같은 출처(/api)로 호출 — JWT HttpOnly 쿠키 전달 */
const API_BASE = "/api";

const FETCH_CREDENTIALS: RequestCredentials = "include";

function withJsonHeaders(extra?: HeadersInit): HeadersInit {
  const headers = new Headers(extra);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

async function parseJsonResponseText<T>(text: string): Promise<T | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T | null> {
  return parseJsonResponseText<T>(await res.text());
}

async function readJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  const data = await parseJsonResponseText<T>(text);
  if (data !== null) return data;
  const snippet = text.trim().slice(0, 200);
  throw new Error(
    snippet || `서버 응답을 해석하지 못했습니다. (HTTP ${res.status})`,
  );
}

async function parseErrorMessage(res: Response) {
  const text = await res.text();
  const data = await parseJsonResponseText<{ message?: string | string[] }>(text);
  if (data?.message) {
    if (typeof data.message === "string") return data.message;
    if (Array.isArray(data.message)) return data.message.join(", ");
  }
  const trimmed = text.trim();
  if (trimmed && !trimmed.startsWith("{")) return trimmed.slice(0, 200);
  return null;
}

export async function loginUser(username: string, password: string) {
  const res = await apiFetch(`${API_BASE}/auth/login`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "로그인에 실패했습니다.",
    );
  }
  return readJsonResponse<{ ok: boolean }>(res);
}

/** access 토큰(30분) 만료 시 refresh 토큰(30일)으로 새 토큰 쌍을 발급받는다. */
export async function refreshAuthToken(): Promise<boolean> {
  const res = await apiFetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  return res.ok;
}

export async function logoutUser() {
  const res = await apiFetch(`${API_BASE}/auth/logout`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "로그아웃에 실패했습니다.",
    );
  }
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  return fetchMyProfile();
}

export async function signupUser(input: {
  username: string;
  password: string;
  name: string;
  phone: string;
  investableFunds: string;
  existingLoanAmount: string;
  housingCount: number;
  creditScore: string;
  annualNetIncome: string;
  investmentGoal: string;
  targetReturn: string;
  firstTimeBuyer: boolean;
}) {
  const res = await apiFetch(`${API_BASE}/auth/signup`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "회원가입에 실패했습니다.",
    );
  }
  return readJsonResponse<{ ok: boolean }>(res);
}

export async function fetchAuctions(): Promise<AuctionItem[]> {
  const res = await apiFetch(`${API_BASE}/auctions`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 데이터를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export type AuctionReferenceLink = {
  label: string;
  url: string;
};

/** 물건 상세 우측 "외부 참고링크"(부동산플래닛 등, 탱크옥션 사이드 메뉴를
 * 분석해 동일하게 구성). 좌표가 없으면 서버가 주소로 지오코딩 후
 * 캐싱하므로 첫 호출만 약간 느릴 수 있다. */
export async function fetchAuctionReferenceLinks(id: string): Promise<AuctionReferenceLink[]> {
  const res = await apiFetch(`${API_BASE}/auctions/${encodeURIComponent(id)}/reference-links`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "참고링크를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

/** 전체 물건 목록을 다 받지 않고 지정한 id들만 조회한다(관심물건 페이지
 * 등 소수 건만 필요할 때 사용). */
export async function fetchAuctionsByIds(ids: string[]): Promise<AuctionItem[]> {
  if (ids.length === 0) return [];
  const res = await apiFetch(`${API_BASE}/auctions/by-ids?ids=${encodeURIComponent(ids.join(","))}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 데이터를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export type FavoriteItem = { auctionId: string; category: string | null; memo: string | null };

export async function fetchFavoriteIds(): Promise<string[]> {
  const res = await apiFetch(`${API_BASE}/favorites`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "관심물건 목록을 불러오지 못했습니다.",
    );
  }
  const data = await readJsonResponse<{ auctionIds?: string[] }>(res);
  return data.auctionIds ?? [];
}

export async function fetchFavoriteCategories(): Promise<string[]> {
  const res = await apiFetch(`${API_BASE}/favorites/categories`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카테고리 목록을 불러오지 못했습니다.",
    );
  }
  const data = await readJsonResponse<{ categories?: string[] }>(res);
  return data.categories ?? [];
}

export async function createFavoriteCategory(name: string): Promise<string> {
  const res = await apiFetch(`${API_BASE}/favorites/categories`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ name: name.trim() }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카테고리를 추가하지 못했습니다.",
    );
  }
  const data = await readJsonResponse<{ name?: string }>(res);
  return data.name ?? name.trim();
}

export async function fetchFavorites(): Promise<FavoriteItem[]> {
  let data: { items?: FavoriteItem[]; auctionIds?: string[] };
  try {
    const res = await http.get<{ items?: FavoriteItem[]; auctionIds?: string[] }>("/favorites");
    data = res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "관심물건 목록을 불러오지 못했습니다."));
  }

  // 신규 API는 카테고리를 포함한 items를 반환하지만, 배포 전/구버전 API는
  // auctionIds만 반환한다. 운영 API 전환 시점과 무관하게 내 물건 목록이
  // 비어 보이지 않도록 기존 응답도 미분류 관심물건으로 변환한다.
  if (Array.isArray(data.items)) return data.items;
  return (data.auctionIds ?? []).map((auctionId) => ({ auctionId, category: null, memo: null }));
}

export async function addFavorite(auctionId: string, category?: string | null, memo?: string | null): Promise<void> {
  try {
    await http.post(`/favorites/${auctionId}`, {
      category: category?.trim() || null,
      memo: memo == null ? null : memo.trim(),
    });
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "관심물건 등록에 실패했습니다."));
  }
}

export type AuctionDislikeItem = { auctionId: string; reason: string | null; createdAt: string };

/** 내가 싫어요 한 경매물건(사유 포함). */
export async function fetchDislikes(): Promise<AuctionDislikeItem[]> {
  try {
    const res = await http.get<{ items: AuctionDislikeItem[] }>("/dislikes");
    return res.data.items ?? [];
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "싫어요 목록을 불러오지 못했습니다."));
  }
}

/** 싫어요 등록 또는 사유 수정. */
export async function setAuctionDislike(auctionId: string, reason: string | null): Promise<void> {
  try {
    await http.put(`/dislikes/${auctionId}`, { reason: reason?.trim() || null });
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "싫어요 등록에 실패했습니다."));
  }
}

export async function removeAuctionDislike(auctionId: string): Promise<void> {
  try {
    await http.delete(`/dislikes/${auctionId}`);
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "싫어요 해제에 실패했습니다."));
  }
}

export async function removeFavorite(auctionId: string): Promise<void> {
  try {
    await http.delete(`/favorites/${auctionId}`);
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "관심물건 해제에 실패했습니다."));
  }
}

export interface BidPlan {
  id: string;
  username: string;
  auctionId: string;
  bidPrice: number;
  salePrice: number;
  finalProfit: number | null;
  requiredEquity: number | null;
  memo: string;
  inputsJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface BidPlanWithAuction extends BidPlan {
  auction: {
    id: string;
    address: string;
    auctionNo: string;
    court: string;
    status: string;
    bidDate: string;
  } | null;
}

export async function fetchBidPlan(auctionId: string): Promise<BidPlan | null> {
  const res = await apiFetch(`${API_BASE}/bid-plans/${auctionId}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "저장된 입찰 계획을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchMyBidPlans(): Promise<BidPlanWithAuction[]> {
  const res = await apiFetch(`${API_BASE}/bid-plans`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "입찰 계획 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

/** 코치(관리자) 전용 — 과제 검토 화면에서 제출자의 저장된 입찰계획
 * 상세(계산기 전체 입력값 포함)를 조회한다(사용자 요청, 2026-08-07). */
export async function fetchCoachBidPlan(username: string, auctionId: string): Promise<BidPlan | null> {
  const res = await apiFetch(`${API_BASE}/bid-plans/coach/${encodeURIComponent(username)}/${encodeURIComponent(auctionId)}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "입찰계획을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function saveBidPlan(
  auctionId: string,
  input: {
    bidPrice: number;
    salePrice: number;
    finalProfit: number | null;
    requiredEquity: number | null;
    memo: string;
    inputs: Record<string, unknown>;
  },
): Promise<BidPlan> {
  const res = await apiFetch(`${API_BASE}/bid-plans/${auctionId}`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "입찰 계획 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteBidPlan(auctionId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/bid-plans/${auctionId}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "입찰 계획 삭제에 실패했습니다.");
  }
}

export type UserActionType =
  | "impression"
  | "click"
  | "detail_view"
  | "ai_analysis_click"
  | "favorite"
  | "dislike"
  | "reviewed";

export type LogActionInput = {
  itemId: string;
  actionType: UserActionType;
  durationSeconds?: number;
  metadata?: Record<string, unknown> | null;
};

/** 사용자 행동 로그 — 향후 개인화 추천용 수집. 실패해도 화면 동작을 막지 않음. */
export function logUserAction(input: LogActionInput): void {
  apiFetch(`${API_BASE}/actions`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  }).catch(() => {
    // 수집 실패는 무시 — UX에 영향 주지 않음
  });
}

export function logUserActionsBatch(items: LogActionInput[]): void {
  if (items.length === 0) return;
  apiFetch(`${API_BASE}/actions/batch`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ items }),
  }).catch(() => {
    // 수집 실패는 무시
  });
}

export interface AdminAuctionPage {
  items: AuctionItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function fetchAdminAuctions(options: {
  page?: number;
  pageSize?: number;
  search?: string;
} = {}): Promise<AdminAuctionPage> {
  const params = new URLSearchParams({
    page: String(options.page ?? 1),
    pageSize: String(options.pageSize ?? 20),
  });
  if (options.search?.trim()) params.set("search", options.search.trim());

  const res = await apiFetch(`${API_BASE}/auctions/manage?${params.toString()}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 데이터를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse<AdminAuctionPage>(res);
}

export type RightsRuleOption = {
  value: string;
  label: string;
  description: string;
};

export type RightsAnalysisRule = {
  code: string;
  title: string;
  description: string;
  legalBasis: string;
  defaultValue: string;
  value: string;
  options: RightsRuleOption[];
  editable: boolean;
  sortOrder: number;
  updatedBy: string;
  updatedAt: string | null;
};

export async function fetchRightsAnalysisRules(): Promise<RightsAnalysisRule[]> {
  const res = await apiFetch(`${API_BASE}/ai/rights-rules`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "권리분석 규칙을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateRightsAnalysisRule(
  code: string,
  value: string,
): Promise<RightsAnalysisRule> {
  const res = await apiFetch(`${API_BASE}/ai/rights-rules/${encodeURIComponent(code)}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ value }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "권리분석 규칙을 저장하지 못했습니다.");
  }
  return readJsonResponse(res);
}

/** AI 운영 화면처럼 전체 물건 매핑이 필요한 곳에서만 페이지를 순차 조회한다. */
export async function fetchAllAdminAuctions(): Promise<AuctionItem[]> {
  const first = await fetchAdminAuctions({ page: 1, pageSize: 100 });
  if (first.totalPages <= 1) return first.items;

  const rest = await Promise.all(
    Array.from({ length: first.totalPages - 1 }, (_, index) =>
      fetchAdminAuctions({ page: index + 2, pageSize: 100 }),
    ),
  );
  return [first, ...rest].flatMap((page) => page.items);
}

export async function fetchPendingAuctions(): Promise<AuctionItem[]> {
  const res = await apiFetch(`${API_BASE}/auctions/pending`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "승인 대기 목록을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchMyAuctions(): Promise<AuctionItem[]> {
  const res = await apiFetch(`${API_BASE}/auctions/my`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "내 등록 물건을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchAuctionCount(): Promise<{ total: number; pending: number }> {
  const res = await apiFetch(`${API_BASE}/auctions/count`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) return { total: 0, pending: 0 };
  return readJsonResponse(res);
}

export async function uploadAuctionExcel(file: File) {
  const formData = new FormData();
  formData.append("file", file);

  const res = await apiFetch(`${API_BASE}/auctions/upload`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    body: formData,
  });

  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "엑셀 업로드에 실패했습니다.",
    );
  }

  return readJsonResponse<{
    imported: number;
    created: number;
    updated: number;
    total: number;
    status?: string;
  }>(res);
}

export async function createAuction(data: UpdateAuctionPayload) {
  const res = await apiFetch(`${API_BASE}/auctions`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 등록에 실패했습니다.",
    );
  }
  return readJsonResponse<AuctionItem>(res);
}

export function getTemplateDownloadUrl() {
  return `${API_BASE}/auctions/template`;
}

export async function updateMyAuction(id: string, data: UpdateAuctionPayload) {
  const res = await apiFetch(`${API_BASE}/auctions/my/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 수정에 실패했습니다.",
    );
  }
  return readJsonResponse<AuctionItem>(res);
}

export async function deleteMyAuction(id: string) {
  const res = await apiFetch(`${API_BASE}/auctions/my/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 삭제에 실패했습니다.",
    );
  }
  return readJsonResponse<{ deleted: number; total: number }>(res);
}

export async function deleteAuction(id: string) {
  const res = await apiFetch(`${API_BASE}/auctions/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 삭제에 실패했습니다.",
    );
  }
  return readJsonResponse<{ deleted: number; total: number }>(res);
}

export async function deleteAuctions(ids: string[]) {
  const res = await apiFetch(`${API_BASE}/auctions/delete-many`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "선택 항목 삭제에 실패했습니다.",
    );
  }
  return readJsonResponse<{ deleted: number; total: number }>(res);
}

export async function deleteAllAuctions() {
  const res = await apiFetch(`${API_BASE}/auctions/all`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "전체 삭제에 실패했습니다.",
    );
  }
  return readJsonResponse<{ deleted: number; total: number }>(res);
}

export async function fetchAuctionChangeHistory(auctionId: string) {
  const res = await apiFetch(`${API_BASE}/auctions/${auctionId}/changes`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "변경 이력을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse<import("@/types/auction").AuctionChangeLogEntry[]>(res);
}

export async function updateAuction(id: string, data: UpdateAuctionPayload) {
  const res = await apiFetch(`${API_BASE}/auctions/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "물건 수정에 실패했습니다.",
    );
  }
  return readJsonResponse<AuctionItem>(res);
}

export async function approveAuction(id: string) {
  const res = await apiFetch(`${API_BASE}/auctions/${id}/approve`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "승인에 실패했습니다.",
    );
  }
  return readJsonResponse<AuctionItem>(res);
}

export async function rejectAuction(id: string) {
  const res = await apiFetch(`${API_BASE}/auctions/${id}/reject`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "반려에 실패했습니다.",
    );
  }
  return readJsonResponse<AuctionItem>(res);
}

export async function approveAuctions(ids: string[]) {
  const res = await apiFetch(`${API_BASE}/auctions/approve-many`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "일괄 승인에 실패했습니다.",
    );
  }
  return readJsonResponse<{ approved: number; pending: number }>(res);
}

export async function rejectAuctions(ids: string[]) {
  const res = await apiFetch(`${API_BASE}/auctions/reject-many`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "일괄 반려에 실패했습니다.",
    );
  }
  return readJsonResponse<{ rejected: number; pending: number }>(res);
}

export async function fetchUsers(): Promise<UserProfile[]> {
  const res = await apiFetch(`${API_BASE}/users`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "회원 목록을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function updateUserRole(id: string, role: UserRole) {
  const res = await apiFetch(`${API_BASE}/users/${id}/role`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "권한 변경에 실패했습니다.",
    );
  }
  return readJsonResponse<UserProfile>(res);
}

/** 수강생 이용 기한 설정 — expiresAt은 "YYYY-MM-DD"(그날 한국시간 끝까지) 또는 null(기한 없음). */
export async function updateUserRoleExpiry(id: string, expiresAt: string | null) {
  const res = await apiFetch(`${API_BASE}/users/${id}/role-expiry`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ expiresAt }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "이용 기한 변경에 실패했습니다.");
  }
  return readJsonResponse<UserProfile>(res);
}

export async function updateUserAiAnalysisLimit(id: string, limit: number) {
  const res = await apiFetch(`${API_BASE}/users/${id}/ai-limit`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ limit }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "AI 분석 제한 변경에 실패했습니다.",
    );
  }
  return readJsonResponse<UserProfile>(res);
}

export async function deleteUser(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/users/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "회원 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

/** 사이트 전역 설정(사용자 요청, 2026-08-08) — 현재는 "등기·임차인
 * 정보를 수강생 이하 등급에게 숨길지" 토글 하나. */
export interface SiteSettings {
  id: string;
  hideRegistryTenantForStudents: boolean;
  assignmentNotifyEnabled: boolean;
  assignmentNotifyCoachPhone: string;
  assignmentCreatedTemplateCode: string;
  coachFeedbackTemplateCode: string;
  updatedAt: string;
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  const res = await apiFetch(`${API_BASE}/settings`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "설정을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateSiteSettings(
  patch: Partial<
    Pick<
      SiteSettings,
      | "hideRegistryTenantForStudents"
      | "assignmentNotifyEnabled"
      | "assignmentNotifyCoachPhone"
      | "assignmentCreatedTemplateCode"
      | "coachFeedbackTemplateCode"
    >
  >,
): Promise<SiteSettings> {
  const res = await apiFetch(`${API_BASE}/settings`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "설정 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchMyProfile(): Promise<UserProfile> {
  const res = await apiFetch(`${API_BASE}/users/me`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "회원 정보를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function updateMyProfile(input: {
  name?: string;
  currentPassword?: string;
  newPassword?: string;
  investableFunds?: string;
  existingLoanAmount?: string;
  housingCount?: number;
  creditScore?: string;
  annualNetIncome?: string;
  targetReturn?: string;
  investmentGoal?: string;
  firstTimeBuyer?: boolean;
}): Promise<UserProfile> {
  const res = await apiFetch(`${API_BASE}/users/me`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "회원 정보 수정에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export type LoanPolicy = {
  id: string;
  label: string;
  /** 낙찰가(최저가) 대비 대출 비율 */
  loanRatio: number;
  /** 감정가 대비 대출 비율. 실제 대출한도는 min(감정가×이 비율, 낙찰가×loanRatio) */
  appraisalRatio: number;
  regulatedArea: boolean;
  loanUnavailable: boolean;
  businessLoanOnly: boolean;
  /** 방빼기(방공제) 적용 대상 — "none"(미적용)/"appraisal"(감정가 기준)/
   * "bid"(낙찰가 기준)/"both"(둘 다). min 계산 전에 해당 기준 금액에서
   * 먼저 차감한다. */
  roomDeductionTarget: "none" | "appraisal" | "bid" | "both";
  sortOrder: number;
};

export async function fetchLoanPolicies(): Promise<LoanPolicy[]> {
  const res = await apiFetch(`${API_BASE}/loan-policies`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "대출 정책을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function updateLoanPolicy(
  id: string,
  input: {
    loanRatio: number;
    appraisalRatio: number;
    loanUnavailable: boolean;
    roomDeductionTarget: "none" | "appraisal" | "bid" | "both";
  },
): Promise<LoanPolicy> {
  const res = await apiFetch(`${API_BASE}/loan-policies/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "대출 정책 저장에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchIncomeLoanMultiplier(): Promise<number> {
  const res = await apiFetch(`${API_BASE}/loan-policies/income-multiplier`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "소득 대비 대출 배수를 불러오지 못했습니다.");
  }
  const data = await readJsonResponse<{ value: number }>(res);
  return data.value;
}

export async function updateIncomeLoanMultiplier(value: number): Promise<number> {
  const res = await apiFetch(`${API_BASE}/loan-policies/income-multiplier`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ value }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "소득 대비 대출 배수 저장에 실패했습니다.");
  }
  const data = await readJsonResponse<{ value: number }>(res);
  return data.value;
}

export type TagRule = {
  id: string;
  tagName: string;
  tagCode: string;
  category: "fact" | "strategy";
  field: string;
  operator: string;
  value: string;
  active: boolean;
  sortOrder: number;
};

export type StrategyRule = {
  id: string;
  strategyCode: string;
  requiredFactCodes: string[];
  /** 연결된 노출 라벨(StrategyLabel) id 목록. 전략 하나가 여러 라벨(배지)을 동시에 가질 수 있음. */
  labelIds: string[];
  description: string;
  active: boolean;
  sortOrder: number;
};

export type StrategyLabel = {
  id: string;
  label: string;
  icon: string;
};

export type TagRuleFieldDef = {
  key: string;
  label: string;
  type: "number" | "string" | "boolean";
  hasValueOptions?: boolean;
};
export type TagRuleOperatorDef = { key: string; label: string; types: string[] };

export async function fetchTagRules(): Promise<TagRule[]> {
  const res = await apiFetch(`${API_BASE}/tag-rules`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "태그 규칙을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export type TagRuleMatchCounts = {
  factCounts: Record<string, number>;
  strategyCounts: Record<string, number>;
};

export async function fetchTagRuleMatchCounts(): Promise<TagRuleMatchCounts> {
  const res = await apiFetch(`${API_BASE}/tag-rules/match-counts`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매칭 건수를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchTagRuleFields(): Promise<{
  fields: TagRuleFieldDef[];
  operators: TagRuleOperatorDef[];
}> {
  const res = await apiFetch(`${API_BASE}/tag-rules/fields`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "태그 필드 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchTagRuleFieldValueOptions(fieldKey: string): Promise<string[]> {
  const res = await apiFetch(`${API_BASE}/tag-rules/fields/${encodeURIComponent(fieldKey)}/value-options`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "값 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function createTagRule(input: {
  tagName: string;
  field: string;
  operator: string;
  value: string;
  active?: boolean;
  sortOrder?: number;
}): Promise<TagRule> {
  const res = await apiFetch(`${API_BASE}/tag-rules`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "태그 규칙 생성에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateTagRule(
  id: string,
  input: Partial<{
    tagName: string;
    field: string;
    operator: string;
    value: string;
    active: boolean;
    sortOrder: number;
  }>,
): Promise<TagRule> {
  const res = await apiFetch(`${API_BASE}/tag-rules/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "태그 규칙 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function removeTagRule(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/tag-rules/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "태그 규칙 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function backfillTagRules(): Promise<{ total: number; updated: number }> {
  const res = await apiFetch(`${API_BASE}/tag-rules/backfill`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "태그 재계산에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function analyzeSecurityLogNow(): Promise<{
  ran: boolean;
  reason?: string;
  candidates?: number;
  alerts?: number;
  suppressed?: number;
  aiUsed?: boolean;
}> {
  const res = await apiFetch(`${API_BASE}/security-log/analyze-now`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "보안 로그 분석 실행에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type SecurityLogAlert = {
  id: string;
  ip: string;
  ruleCode: string;
  severity: "warning" | "critical";
  summary: string;
  source: "rules" | "rules_ai";
  telegramSent: boolean;
  suppressed: boolean;
  requestCount: number;
  pathsJson: string;
  createdAt: string;
};

export async function fetchSecurityLogAlerts(): Promise<SecurityLogAlert[]> {
  const res = await apiFetch(`${API_BASE}/security-log/alerts`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "보안 판정 이력을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchRecentSecurityLog(): Promise<{ lines: string[] }> {
  const res = await apiFetch(`${API_BASE}/security-log/recent`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "보안 로그를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export type SecurityLogIpExclusion = {
  id: string;
  ip: string;
  note: string;
  createdAt: string;
};

export async function fetchSecurityLogIpExclusions(): Promise<SecurityLogIpExclusion[]> {
  const res = await apiFetch(`${API_BASE}/security-log/ip-exclusions`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "예외 IP 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function addSecurityLogIpExclusion(
  ip: string,
  note: string,
): Promise<SecurityLogIpExclusion> {
  const res = await apiFetch(`${API_BASE}/security-log/ip-exclusions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: FETCH_CREDENTIALS,
    body: JSON.stringify({ ip, note }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "예외 IP 추가에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function removeSecurityLogIpExclusion(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/security-log/ip-exclusions/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "예외 IP 삭제에 실패했습니다.");
  }
}

export async function fetchStrategyRules(): Promise<StrategyRule[]> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-rules`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "Strategy 규칙을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function createStrategyRule(input: {
  strategyCode: string;
  requiredFactCodes: string[];
  labelIds?: string[];
  description?: string;
  active?: boolean;
  sortOrder?: number;
}): Promise<StrategyRule> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-rules`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "Strategy 규칙 생성에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateStrategyRule(
  id: string,
  input: Partial<{
    strategyCode: string;
    requiredFactCodes: string[];
    labelIds: string[];
    description: string;
    active: boolean;
    sortOrder: number;
  }>,
): Promise<StrategyRule> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-rules/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "Strategy 규칙 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function removeStrategyRule(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-rules/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "Strategy 규칙 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchStrategyLabels(): Promise<StrategyLabel[]> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-labels`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "Strategy 문구를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function createStrategyLabel(input: {
  label: string;
  icon?: string;
}): Promise<StrategyLabel> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-labels`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "라벨 생성에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateStrategyLabel(
  id: string,
  input: Partial<{ label: string; icon: string }>,
): Promise<StrategyLabel> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-labels/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "라벨 수정에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function removeStrategyLabel(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/tag-rules/strategy-labels/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "Strategy 문구 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type RegulatedRegion = {
  id: string;
  name: string;
  createdAt: string;
};

export async function fetchRegulatedRegions(): Promise<RegulatedRegion[]> {
  const res = await apiFetch(`${API_BASE}/regulated-regions`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "규제지역 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function addRegulatedRegion(name: string): Promise<RegulatedRegion> {
  const res = await apiFetch(`${API_BASE}/regulated-regions`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "규제지역 추가에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function removeRegulatedRegion(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/regulated-regions/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "규제지역 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type AiPlatformEngineType = "normalizer" | "feature" | "tag";
export type AiPlatformActionType = "auto_generate" | "manual_update" | "regenerate";

export type AiPlatformHistoryEntry = {
  id: string;
  itemId: string;
  engineType: AiPlatformEngineType;
  actionType: AiPlatformActionType;
  beforeData: string | null;
  afterData: string;
  changedBy: string;
  createdAt: string;
};

export type NormalizedDataRow = {
  id: string;
  itemId: string;
  normalizedData: Record<string, unknown>;
  normalizedSources: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type AiFeatureRow = {
  id: string;
  itemId: string;
  features: Record<string, unknown>;
  featureSources: Record<string, unknown>;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type AiTagRow = {
  id: string;
  itemId: string;
  autoTags: string[];
  manualTags: string[] | null;
  finalTags: string[];
  tagSources: Record<string, unknown>;
  confidence: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};

async function aiPlatformGet<T>(path: string, fallbackError: string): Promise<T> {
  const res = await apiFetch(`${API_BASE}/ai-platform/${path}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? fallbackError);
  return readJsonResponse(res);
}

async function aiPlatformRegenerate(
  engine: "normalizer" | "features" | "tags",
  itemIds: string[] | undefined,
): Promise<{ count: number }> {
  const res = await apiFetch(`${API_BASE}/ai-platform/${engine}/regenerate`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ itemIds }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "재생성에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export function fetchNormalizedDataList(): Promise<NormalizedDataRow[]> {
  return aiPlatformGet("normalizer", "정규화 데이터를 불러오지 못했습니다.");
}
export function fetchNormalizedDataHistory(itemId: string): Promise<AiPlatformHistoryEntry[]> {
  return aiPlatformGet(`normalizer/${itemId}/history`, "이력을 불러오지 못했습니다.");
}
export function regenerateNormalizedData(itemIds?: string[]) {
  return aiPlatformRegenerate("normalizer", itemIds);
}
export async function updateNormalizedData(
  itemId: string,
  data: Record<string, unknown>,
): Promise<NormalizedDataRow> {
  const res = await apiFetch(`${API_BASE}/ai-platform/normalizer/${itemId}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "수정에 실패했습니다.");
  return readJsonResponse(res);
}

export function fetchAiFeatureList(): Promise<AiFeatureRow[]> {
  return aiPlatformGet("features", "Feature 데이터를 불러오지 못했습니다.");
}
export function fetchAiFeatureHistory(itemId: string): Promise<AiPlatformHistoryEntry[]> {
  return aiPlatformGet(`features/${itemId}/history`, "이력을 불러오지 못했습니다.");
}
export function regenerateAiFeatures(itemIds?: string[]) {
  return aiPlatformRegenerate("features", itemIds);
}
export async function updateAiFeature(
  itemId: string,
  data: Record<string, unknown>,
): Promise<AiFeatureRow> {
  const res = await apiFetch(`${API_BASE}/ai-platform/features/${itemId}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "수정에 실패했습니다.");
  return readJsonResponse(res);
}

export function fetchAiTagList(): Promise<AiTagRow[]> {
  return aiPlatformGet("tags", "Tag 데이터를 불러오지 못했습니다.");
}
export function fetchAiTagHistory(itemId: string): Promise<AiPlatformHistoryEntry[]> {
  return aiPlatformGet(`tags/${itemId}/history`, "이력을 불러오지 못했습니다.");
}
export function regenerateAiTags(itemIds?: string[]) {
  return aiPlatformRegenerate("tags", itemIds);
}
export async function updateAiManualTags(
  itemId: string,
  manualTags: string[] | null,
): Promise<AiTagRow> {
  const res = await apiFetch(`${API_BASE}/ai-platform/tags/${itemId}/manual-tags`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ manualTags }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "수정에 실패했습니다.");
  return readJsonResponse(res);
}

export type RecommendationFilters = {
  /** 다중 선택 가능(사용자 요청, 2026-07-23). */
  city?: string[];
  propType?: string[];
  maxFailureRate?: string;
  favoritesOnly?: boolean;
  loanIds?: string[];
  progressStatus?: "all" | "active" | "ended";
  search?: string;
  /** 사용자에게 노출되는 전략 라벨(예: "경쟁이 적은 투자")로 필터링,
   * 다중 선택 가능. */
  strategyLabel?: string[];
  /** 권리분석(임차인·점유 + 등기 권리내역)에 이 단어 중 하나라도 들어 있는 물건만 — 컨설팅수강생 이상만 적용된다. */
  rightsKeyword?: string[];
  /** 키워드 검색 범위 — table(임차현황표, 기본) / memo([기타사항] 메모) / all(글 전체). */
  rightsScope?: "table" | "memo" | "all";
  /** true면 키워드를 가진 임차인 중 대항력(전입일 < 말소기준일)이 있는 임차인이 있는 물건만. */
  rightsOpposable?: boolean;
  /** 전용면적(㎡) 범위 필터. */
  minArea?: number;
  maxArea?: number;
  minViews?: number;
  maxViews?: number;
  minBidders?: number;
  maxBidders?: number;
  /** "N개년 실거래 개수" 필터(사용자 요청, 2026-08-10) — 예: 1개년+10
   * 이면 올해 실거래 건수가 10건 이상인 물건만. 항상 올해를 포함해
   * 직전 연도까지 합산한다(1~3). 하나만 지정하면 무시됨. */
  tradingYears?: number;
  tradingMinCount?: number;
};

/** 추천 물건 화면의 라벨 필터 드롭박스를 채울 전략 라벨 전체 목록. */
export async function fetchStrategyLabelOptions(): Promise<
  Array<{ id: string; label: string }>
> {
  try {
    const res = await http.get<Array<{ id: string; label: string }>>("/recommendations/strategy-labels");
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "라벨 목록을 불러오지 못했습니다."));
  }
}

export async function fetchRecommendations(
  budget?: string,
  page?: { limit: number; offset: number },
  filters?: RecommendationFilters,
): Promise<{
  items: AuctionItem[];
  hasCriteria: boolean;
  loanRatio: number | null;
  loanPolicyLabel: string | null;
  loanInfoByItemId: Record<
    string,
    {
      loanRatio: number;
      appraisalRatio: number;
      loanPolicyLabel: string;
      requiredEquity: number;
      regulatedArea: boolean;
      incomeLoanLimit: number | null;
      existingLoanWon: number;
      loanUnavailable?: boolean;
      roomDeductionWon?: number;
      roomDeductionTarget?: "none" | "appraisal" | "bid" | "both";
    }
  >;
  total: number;
  hasMore: boolean;
  creditScoreWarning: boolean;
}> {
  const query = new URLSearchParams();
  if (budget) query.set("budget", budget);
  if (page) {
    query.set("limit", String(page.limit));
    query.set("offset", String(page.offset));
  }
  if (filters?.city && filters.city.length > 0) query.set("city", filters.city.join(","));
  if (filters?.propType && filters.propType.length > 0)
    query.set("propType", filters.propType.join(","));
  if (filters?.maxFailureRate) query.set("maxFailureRate", filters.maxFailureRate);
  if (filters?.favoritesOnly) query.set("favoritesOnly", "true");
  if (filters?.loanIds && filters.loanIds.length > 0) query.set("loanIds", filters.loanIds.slice(0, 200).join(","));
  if (filters?.progressStatus) query.set("progressStatus", filters.progressStatus);
  if (filters?.search) query.set("search", filters.search);
  if (filters?.strategyLabel && filters.strategyLabel.length > 0)
    query.set("strategyLabel", filters.strategyLabel.join(","));
  if (filters?.rightsKeyword && filters.rightsKeyword.length > 0)
    query.set("rightsKeyword", filters.rightsKeyword.join(","));
  if (filters?.rightsScope) query.set("rightsScope", filters.rightsScope);
  if (filters?.rightsOpposable) query.set("rightsOpposable", "true");
  if (filters?.minArea != null) query.set("minArea", String(filters.minArea));
  if (filters?.maxArea != null) query.set("maxArea", String(filters.maxArea));
  if (filters?.minViews != null) query.set("minViews", String(filters.minViews));
  if (filters?.maxViews != null) query.set("maxViews", String(filters.maxViews));
  if (filters?.minBidders != null) query.set("minBidders", String(filters.minBidders));
  if (filters?.maxBidders != null) query.set("maxBidders", String(filters.maxBidders));
  if (filters?.tradingYears != null) query.set("tradingYears", String(filters.tradingYears));
  if (filters?.tradingMinCount != null) query.set("tradingMinCount", String(filters.tradingMinCount));
  try {
    const res = await http.get("/recommendations", { params: query });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, "추천 물건을 불러오지 못했습니다."));
  }
}

export async function askAi(input: {
  question: string;
  auctionId?: string;
}): Promise<{ answer: string; matchedCount?: number; criteriaApplied?: boolean }> {
  const res = await apiFetch(`${API_BASE}/ai/ask`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "질문 처리에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type AuctionCompareRow = {
  id: string;
  auctionNo: string;
  address: string;
  usage: string;
  area: string;
  appraisedValue: number;
  minPrice: number;
  naverPrice: number;
  naverPriceFloorLabel: string | null;
  bidDate: string;
};

export async function compareAuctions(
  auctionIdA: string,
  auctionIdB: string,
): Promise<{
  table: { a: AuctionCompareRow; b: AuctionCompareRow };
  ai: { summary: string; betterChoice: string; reasons: string[] } | null;
}> {
  const res = await apiFetch(`${API_BASE}/ai/compare`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ auctionIdA, auctionIdB }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "비교에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type CrawlerPhase =
  | "idle"
  | "starting"
  | "logging_in"
  | "collecting"
  | "crawling"
  | "stopped"
  | "error";

export type CrawlerUrlEntry = {
  label: string;
  url: string;
  /** 진행상태를 "매각"으로 검색했을 때만 채워짐(낙찰가/낙찰일). */
  salePrice?: number;
  saleDate?: string;
};

export type CrawlerStatus = {
  workerRunning: boolean;
  browserReady: boolean;
  phase: CrawlerPhase;
  preset: string;
  urls: CrawlerUrlEntry[];
  completed: number;
  total: number;
  created: number;
  updated: number;
  repeatAfterCollect: boolean;
  scheduledTime: string | null;
  scheduleEnabled: boolean;
  scheduleRepeatDaily: boolean;
  excludeDuplicates: boolean;
  error: string | null;
  lastMessage: string | null;
  tankLoggedIn?: boolean | null;
  remoteWorker?: boolean;
};

export type CrawlerSearchConfig = {
  listType: "auction" | "public";
  propertyTypes: string[];
  status: string;
  appraisalMin: string;
  appraisalMax: string;
  preserveRegistryFrom: string;
  /** 보존등기 상한 연도(탱크옥션 prsvEnd, 예: "2005" = ~2005년, "구축" 조건의 핵심). */
  preserveRegistryTo?: string;
  excludeSpecialConditions: string[];
  /** 특수조건 선택 항목들을 어떻게 적용할지. 탱크옥션 splSrchType과 동일.
   * 미지정/undefined면 "exclude"(선택 제외, 기존 동작)로 취급한다. */
  specialConditionMode?: "include-any" | "include-all" | "exclude";
  pageSize: string;
  caseYear?: string;
  caseSerial?: string;
  itemNumber?: string;
  regionSiCd?: string;
  regionGuCd?: string;
  regionDnCd?: string;
  regionAdrPlural?: string;
  addressKeyword?: string;
  addressKeywordType?: string;
  minPriceMin?: string;
  minPriceMax?: string;
  minPricePctMin?: string;
  minPricePctMax?: string;
  landAreaMin?: string;
  landAreaMax?: string;
  buildingAreaMin?: string;
  buildingAreaMax?: string;
  totalFloorMin?: string;
  totalFloorMax?: string;
  /** 해당층(물건이 위치한 층) 하한 — 순수 층수(예: "1"). "저층 단타" 조건의 핵심. */
  objectFloorMin?: string;
  /** 해당층 상한(순수 층수, 예: "3"). */
  objectFloorMax?: string;
  failCountMin?: string;
  failCountMax?: string;
  bidDateFrom?: string;
  bidDateTo?: string;
  auctionType?: string;
  saleDivision?: string;
};

export type CrawlerAlgorithmConfig = {
  enabled: boolean;
  minArea: number;
  minGapPriceMan: number;
  minHouseholds: number;
  registryKeyword: string;
  telegramEnabled: boolean;
};

/**
 * v1: 기존 Selenium 전체 경로. v2: HTTPX(목록/상세)+Selenium(네이버) 하이브리드.
 * v3: 완전 HTTPX(브라우저 없음). 미지정 시 v1(기존 동작).
 */
export type CrawlerVersion = "v1" | "v2" | "v3";

/** 매일 예약 작업의 관심조건 목록에서 선택할 수 있는 특수 항목 — 탱크옥션 검색이
 * 아니라, 입찰기일이 오늘인 기존 DB 물건을 재조회해 낙찰 여부/변경사항을 갱신한다. */
export const TODAY_BID_DATE_PRESET_ID = "__TODAY_BID_DATE__";
export const TODAY_BID_DATE_PRESET_LABEL = "당일물건 조회(낙찰/변경 갱신)";

export type CrawlerScheduleConfig = {
  enabled: boolean;
  time: string;
  /** @deprecated 하위호환용 단일 프리셋. 새 UI는 presets(배열)를 사용한다. */
  preset: string;
  /** 매일 예약 작업이 순서대로 수집·조회할 관심조건(저장된 검색조건) 이름 목록.
   * 비어 있으면 preset(단일)을 사용한다. */
  presets?: string[];
  repeatAfterCollect: boolean;
  excludeDuplicates: boolean;
  repeatDaily: boolean;
  oneTimeCompleted?: boolean;
  crawlerVersion?: CrawlerVersion;
  /** 매일 작업을 실행하지 않을 요일 목록. 0=일 1=월 2=화 3=수 4=목 5=금 6=토(KST 기준). */
  excludeWeekdays?: number[];
  /** 신규 물건이 나오면 텔레그램으로 알릴 관심조건 이름. */
  alertPresets?: string[];
};

export type CrawlerCredentialsConfig = {
  userId: string;
  password: string;
};

export type SavedSearchPreset = {
  id: string;
  name: string;
  search: CrawlerSearchConfig;
  createdAt: string;
  updatedAt: string;
};

export type TankFavoriteSearch = {
  id: string;
  title: string;
  count?: number;
  search: Partial<CrawlerSearchConfig>;
};

export type CrawlerConfig = {
  search: CrawlerSearchConfig;
  algorithm: CrawlerAlgorithmConfig;
  schedule: CrawlerScheduleConfig;
  credentials: CrawlerCredentialsConfig;
  naverCredentials?: CrawlerCredentialsConfig;
  savedSearches?: SavedSearchPreset[];
};

export type CrawlerLogEntry = {
  at: string;
  level: "info" | "warn" | "error";
  message: string;
  /** 매일 예약 작업(스케줄러) 실행 중 남겨진 로그인지. */
  scheduler?: boolean;
};

export async function fetchCrawlerStatus(): Promise<CrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/crawler/status`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "크롤러 상태를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export type CrawlerResaleRunSummary = {
  totalRequested: number;
  /** 완료 판정용 — 이 값이 totalRequested에 도달하면 매도분석이 100%
   * 끝난 것(완납일이 없어 분석을 시도조차 안 한 건도 포함해서 센다). */
  processed: number;
  attempted: number;
  candidateFound: number;
  displayed: number;
  items: Array<{
    auctionNo: string;
    address: string;
    score: number | null;
    tier: string | null;
    displayed: boolean;
  }>;
};

/** "매도분석" 체크박스를 켜고 "조회 시작"한 실행의 매도분석 결과 합계
 * (요청한 전체 건수 기준, 크롤링 필요/불필요 물건 모두 포함). 실행
 * 중이 아니면 null. */
export async function fetchCrawlerResaleRunSummary(): Promise<CrawlerResaleRunSummary | null> {
  const res = await apiFetch(`${API_BASE}/crawler/resale-run-summary`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "매도분석 결과를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchCrawlerLogs(limit = 200): Promise<CrawlerLogEntry[]> {
  const res = await apiFetch(`${API_BASE}/crawler/logs?limit=${limit}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "크롤러 로그를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function crawlerLogin(credentials?: {
  userId?: string;
  password?: string;
}) {
  const res = await apiFetch(`${API_BASE}/crawler/login`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(credentials ?? {}),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "로그인 요청에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchCrawlerConfig(): Promise<CrawlerConfig> {
  const res = await apiFetch(`${API_BASE}/crawler/config`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "크롤러 설정을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function updateCrawlerConfig(
  config: Partial<CrawlerConfig>,
): Promise<CrawlerConfig> {
  const res = await apiFetch(`${API_BASE}/crawler/config`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(config),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "크롤러 설정 저장에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function checkTankLoginV3(): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/crawler/tank-login-check`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: "{}",
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "탱크옥션 로그인 확인에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

/** 나이스옥션 작업창(탱크옥션 작업창과 완전히 독립된 병렬 시스템) API
 * 클라이언트(사용자 요청, 2026-08-07). */
export type NiceCrawlerPhase =
  | "idle"
  | "collecting_objids"
  | "matching"
  | "fetching_details"
  | "stopped"
  | "error";

export type NiceCrawlerUrlEntry = { objId: string; label: string };

export type NiceCrawlerResaleRunSummary = CrawlerResaleRunSummary;

export type NiceCrawlerStatus = {
  id: string;
  running: boolean;
  phase: NiceCrawlerPhase;
  totalObjIds: number;
  matched: number;
  completed: number;
  created: number;
  updated: number;
  skipped: number;
  lastMessage: string | null;
  error: string | null;
  updatedAt: string;
  /** 작업목록 스테이징(2026-08-07) — JSON 문자열로 내려온다. */
  urls: string | null;
  resaleAnalysisEnabled: boolean;
};

/** status.urls(JSON 문자열)를 파싱한다 — 비어있거나 파싱 실패 시 []. */
export function parseNiceCrawlerUrls(status: NiceCrawlerStatus | null): NiceCrawlerUrlEntry[] {
  if (!status?.urls) return [];
  try {
    const parsed = JSON.parse(status.urls);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type NiceCrawlerLogEntry = {
  id: string;
  at: string;
  level: "info" | "warn" | "error";
  message: string;
};

export async function fetchNiceCrawlerStatus(): Promise<NiceCrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/status`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "나이스옥션 작업창 상태를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchNiceCrawlerLogs(limit = 200): Promise<NiceCrawlerLogEntry[]> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/logs?limit=${limit}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "나이스옥션 로그를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function niceCrawlerClearLogs(): Promise<void> {
  await apiFetch(`${API_BASE}/nice-crawler/logs/clear`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
}

export type NiceSearchConfig = {
  objTypes: "경매" | "공매";
  yongdoCd: string[];
  objProgStatusCd: string[];
  caseYear?: string;
  caseSerial?: string;
  courtCd?: string;
  pnuCd?: string;
  dspslDxdyYmdStart?: string;
  dspslDxdyYmdEnd?: string;
  uchalCntStart?: string;
  uchalCntEnd?: string;
  gamjungAmtStart?: string;
  gamjungAmtEnd?: string;
  minAmtStart?: string;
  minAmtEnd?: string;
  gamjungAmtRateStart?: string;
  gamjungAmtRateEnd?: string;
  tojiAreaStart?: string;
  tojiAreaEnd?: string;
  bldgAreaStart?: string;
  bldgAreaEnd?: string;
  initRegYmdStart?: string;
  initRegYmdEnd?: string;
  gamjungCompanyNm?: string;
  soyujaNm?: string;
  chamujaNm?: string;
  chaeonjaNm?: string;
  /** 특수조건 코드 다중 선택(nice-crawler-codes.ts:NICE_SPECIALOBJCD_GROUPS).
   * 쿼리 파라미터 specialObjCd(콤마 구분)로 전달 — 카운트 델타로 실제
   * 필터링 동작을 검증했다(2026-08-07). */
  specialObjCd?: string[];
  /** "exclude"=선택 항목 제외, "include"=선택 항목 중 1개 이상 포함.
   * 탱크의 "선택 모두 포함"(AND) 모드는 나이스에서 확인되지 않아 미지원. */
  specialObjCdMode?: "include" | "exclude";
  maxItems: number;
};

export const DEFAULT_NICE_SEARCH_CONFIG: NiceSearchConfig = {
  objTypes: "경매",
  yongdoCd: [],
  objProgStatusCd: [],
  maxItems: 50,
};

export type NiceSavedSearch = {
  id: string;
  name: string;
  search: NiceSearchConfig;
  createdAt: string;
  updatedAt: string;
};

/** 탱크옥션의 "주소 추가"에 대응 — 검색조건으로 작업목록(objId)만
 * 수집하고 아직 실행하지 않는다. 기존 작업목록은 교체된다. */
export async function niceCrawlerCollect(search: NiceSearchConfig): Promise<{
  items: NiceCrawlerUrlEntry[];
  rawCount: number;
  excluded: number;
  total: number;
}> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/collect`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ search }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "나이스옥션 수집에 실패했습니다.");
  }
  return readJsonResponse(res);
}

/** 작업목록 편집(선택 삭제/모두 삭제/수동 추가) — 탱크옥션
 * crawlerManageUrls와 동일한 계약. */
export async function niceCrawlerManageUrls(body: {
  action: "add" | "remove" | "clear";
  objId?: string;
  label?: string;
  indices?: number[];
}): Promise<{ urls: NiceCrawlerUrlEntry[] }> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/manage-urls`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "작업목록 편집에 실패했습니다.");
  }
  return readJsonResponse(res);
}

/** 탱크옥션의 "조회 시작"에 대응 — 현재 스테이징된 작업목록(objId)을
 * 처리한다. 검색조건은 다시 넘기지 않는다(collect가 이미 만들어 둠). */
export async function niceCrawlerStart(options: {
  resaleAnalysisEnabled?: boolean;
} = {}): Promise<NiceCrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/start`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(options),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "나이스옥션 작업창 시작에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchNiceCrawlerResaleRunSummary(): Promise<NiceCrawlerResaleRunSummary | null> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/resale-run-summary`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매도분석 결과를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchNiceSavedSearches(): Promise<NiceSavedSearch[]> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/saved-searches`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "저장된 검색조건을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function saveNiceSavedSearch(input: {
  id?: string;
  name: string;
  search: NiceSearchConfig;
}): Promise<NiceSavedSearch> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/saved-searches`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "검색조건 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteNiceSavedSearch(id: string): Promise<void> {
  await apiFetch(`${API_BASE}/nice-crawler/saved-searches/delete`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ id }),
  });
}

export async function niceCrawlerStop(): Promise<NiceCrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/nice-crawler/stop`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "나이스옥션 작업창 중지에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchTankFavoriteSearches(): Promise<{
  ok: boolean;
  items: TankFavoriteSearch[];
}> {
  const res = await apiFetch(`${API_BASE}/crawler/tank-favorite-searches`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "즐겨쓰는 검색 목록을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchSavedSearches(): Promise<SavedSearchPreset[]> {
  const res = await apiFetch(`${API_BASE}/crawler/saved-searches`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "저장된 검색조건을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function saveSavedSearch(body: {
  id?: string;
  name: string;
  search: CrawlerSearchConfig;
}): Promise<SavedSearchPreset> {
  const res = await apiFetch(`${API_BASE}/crawler/saved-searches`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "검색조건 저장에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function deleteSavedSearch(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/crawler/saved-searches/delete`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ id }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "검색조건 삭제에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function countSearchResultsV3(
  search: CrawlerSearchConfig,
): Promise<{ ok: boolean; total: number }> {
  const res = await apiFetch(`${API_BASE}/crawler/count-search-v3`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ search }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "건수 조회에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function crawlerCollectUrls(
  preset: string,
  options?: {
    clear?: boolean;
    search?: Partial<CrawlerSearchConfig>;
    crawlerVersion?: CrawlerVersion;
  },
) {
  const res = await apiFetch(`${API_BASE}/crawler/collect-urls`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({
      preset,
      clear: options?.clear ?? true,
      search: options?.search,
      crawlerVersion: options?.crawlerVersion,
    }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "주소 수집에 실패했습니다.",
    );
  }
  return readJsonResponse<{
    urls: CrawlerUrlEntry[];
    message?: string;
    rawCount?: number;
    excluded?: number;
    deduped?: number;
    naverRefresh?: number;
    beforeResultTime?: number;
  }>(res);
}

export async function crawlerLoadExcel(file: File) {
  const form = new FormData();
  form.append("file", file);
  const res = await apiFetch(`${API_BASE}/crawler/load-excel`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    body: form,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "엑셀 불러오기에 실패했습니다.",
    );
  }
  return readJsonResponse<{ urls: CrawlerUrlEntry[]; imported: number }>(res);
}

export async function crawlerManageUrls(body: {
  action: "add" | "remove" | "clear";
  url?: string;
  indices?: number[];
}) {
  const res = await apiFetch(`${API_BASE}/crawler/urls`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "URL 목록 변경에 실패했습니다.",
    );
  }
  return readJsonResponse<{ urls: CrawlerUrlEntry[] }>(res);
}

export async function crawlerStart(options?: {
  urls?: string[];
  repeatAfterCollect?: boolean;
  crawlerVersion?: CrawlerVersion;
  runResaleAnalysisForExisting?: boolean;
}) {
  const res = await apiFetch(`${API_BASE}/crawler/start`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(options ?? {}),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "조회 시작에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function crawlerStop() {
  const res = await apiFetch(`${API_BASE}/crawler/stop`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "작업 중단에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function crawlerRestartWorker() {
  const res = await apiFetch(`${API_BASE}/crawler/restart-worker`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "워커 재시작에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function crawlerBackfillNaverIds() {
  const res = await apiFetch(`${API_BASE}/crawler/backfill-naver-id`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "네이버 ID 수집 시작에 실패했습니다.",
    );
  }
  return readJsonResponse<{ ok: boolean; message?: string; total?: number }>(res);
}

export async function crawlerClearLogs() {
  const res = await apiFetch(`${API_BASE}/crawler/logs/clear`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "로그 초기화에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchAuctionAnalysis(
  auctionId: string,
): Promise<AuctionAnalysisResult | null> {
  const res = await apiFetch(`${API_BASE}/ai/auctions/${auctionId}/analysis`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "코치픽 AI 분석 결과를 불러오지 못했습니다.",
    );
  }
  return parseJsonResponse<AuctionAnalysisResult>(res);
}

export async function analyzeAuction(
  auctionId: string,
  refresh = false,
): Promise<AuctionAnalysisResult> {
  const res = await apiFetch(`${API_BASE}/ai/auctions/${auctionId}/analyze`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ refresh }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "코치픽 AI 분석에 실패했습니다.",
    );
  }
  const data = await parseJsonResponse<AuctionAnalysisResult>(res);
  if (!data) {
    throw new Error("코치픽 AI 분석 응답이 비어 있습니다.");
  }
  return data;
}

export async function fetchAuctionRightsReview(
  auctionId: string,
): Promise<AuctionRightsReview | null> {
  const res = await apiFetch(`${API_BASE}/ai/auctions/${auctionId}/rights-review`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "확정 권리분석을 불러오지 못했습니다.",
    );
  }
  return parseJsonResponse<AuctionRightsReview | null>(res);
}

export async function saveAuctionRightsReview(
  auctionId: string,
  review: Partial<AuctionRightsReview>,
): Promise<AuctionRightsReview> {
  const res = await apiFetch(`${API_BASE}/ai/auctions/${auctionId}/rights-review`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(review),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "확정 권리분석 저장에 실패했습니다.",
    );
  }
  const data = await parseJsonResponse<AuctionRightsReview>(res);
  if (!data) throw new Error("확정 권리분석 저장 응답이 비어 있습니다.");
  return data;
}

export async function fetchKnowledgeItems(): Promise<AuctionKnowledgeItem[]> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "경매지식 목록을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function createKnowledgeItem(input: {
  title: string;
  category?: string;
  tags?: string;
  content: string;
  active?: boolean;
}): Promise<AuctionKnowledgeItem> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "경매지식 저장에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function structureKnowledgeInput(input: {
  category: string;
  rawText: string;
}): Promise<{ title: string; tags: string; content: string }> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge/structure`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "AI 정리에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function refineStrategyDescription(input: {
  label: string;
  rawText: string;
}): Promise<{ description: string }> {
  const res = await apiFetch(`${API_BASE}/ai/strategy/refine-description`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "AI 정리에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateKnowledgeItem(
  id: string,
  input: Partial<{
    title: string;
    category: string;
    tags: string;
    content: string;
    active: boolean;
  }>,
): Promise<AuctionKnowledgeItem> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "경매지식 수정에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function deleteKnowledgeItem(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "경매지식 삭제에 실패했습니다.",
    );
  }
}

export interface KnowledgeCategory {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
}

export async function fetchKnowledgeCategories(): Promise<KnowledgeCategory[]> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-categories`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "분류 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function createKnowledgeCategory(name: string): Promise<KnowledgeCategory> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-categories`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "분류 추가에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteKnowledgeCategory(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-categories/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "분류 삭제에 실패했습니다.");
  }
}

export async function fetchKnowledgeDrafts(
  status?: KnowledgeDraftStatus,
): Promise<KnowledgeDraftItem[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts${qs}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카페 지식 초안을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function updateKnowledgeDraft(
  id: string,
  input: Partial<{
    title: string;
    category: string;
    tags: string;
    content: string;
    status: KnowledgeDraftStatus;
  }>,
): Promise<KnowledgeDraftItem> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "초안 수정에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function structureKnowledgeDraft(
  id: string,
): Promise<KnowledgeDraftItem> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts/${id}/structure`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "AI 정리에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function structureKnowledgeDraftBatch(
  limit = 20,
): Promise<{ total: number; structured: number; skipped: number; failed: number }> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts/structure-batch`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ limit }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "AI 일괄 정리에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function approveKnowledgeDraft(id: string): Promise<unknown> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts/${id}/approve`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "승인에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function rejectKnowledgeDraft(
  id: string,
): Promise<KnowledgeDraftItem> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts/${id}/reject`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "거절 처리에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function deleteKnowledgeDraft(id: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/ai/knowledge-drafts/${id}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "초안 삭제에 실패했습니다.",
    );
  }
}

export async function fetchCafeCrawlStatus(): Promise<CafeCrawlStatus> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/status`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카페 수집 상태를 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeLogin(credentials: {
  userId: string;
  password: string;
}): Promise<{
  ok: boolean;
  message?: string;
  naverLoggedIn?: boolean;
  needsManualAuth?: boolean;
}> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/login`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({
      userId: credentials.userId,
      password: credentials.password,
    }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "네이버 로그인에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeRestartBrowser(navigate?: string): Promise<{
  ok: boolean;
  message?: string;
  naverLoggedIn?: boolean;
  currentUrl?: string;
}> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/browser/restart`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(navigate ? { navigate } : {}),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "Chrome 재시작에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeOpenLogin(): Promise<{
  ok: boolean;
  message?: string;
  naverLoggedIn?: boolean;
  profileDir?: string;
}> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/open-login`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "브라우저를 열지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeOpen(
  cafeUrl: string,
): Promise<{ ok: boolean; message?: string; naverLoggedIn?: boolean }> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/open`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ cafeUrl }),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카페 페이지를 열지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeCheckLogin(): Promise<{
  ok: boolean;
  naverLoggedIn?: boolean;
  message?: string;
}> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/check-login`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "로그인 확인에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function fetchCafeCollectedUrls(): Promise<{
  ok: boolean;
  cafeUrl?: string;
  collectedAt?: string | null;
  total?: number;
  urls?: Array<{ url: string; title?: string; articleId?: string }>;
}> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/collected-urls`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "수집된 URL 목록을 불러오지 못했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeCollectUrls(options?: {
  cafeUrl?: string;
  maxArticles?: number;
  maxPages?: number;
  userId?: string;
  password?: string;
}): Promise<{ ok: boolean; message?: string }> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/collect-urls`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(options ?? {}),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "URL 수집 시작에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeCrawlStart(options?: {
  cafeUrl?: string;
  maxArticles?: number;
  maxPages?: number;
  userId?: string;
  password?: string;
}): Promise<{ ok: boolean; message?: string }> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/start`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(options ?? {}),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카페 수집 시작에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeCrawlStop(): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/stop`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "카페 수집 중단에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

export async function cafeImportArticle(options: {
  articleUrl: string;
  cafeUrl?: string;
  userId?: string;
  password?: string;
}): Promise<{ ok: boolean; message?: string }> {
  const res = await apiFetch(`${API_BASE}/crawler/cafe/import-article`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(options),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "단일 글 수집에 실패했습니다.",
    );
  }
  return readJsonResponse(res);
}

// ─── 알림톡 관리(kakao-notify) ─────────────────────────────────────────────

export type KakaoLeadSource = "imweb" | "instagram" | "manual_sheet";
export type KakaoLeadStatus = "pending" | "sent" | "failed" | "skipped_duplicate";

export interface KakaoLead {
  id: string;
  source: KakaoLeadSource;
  sourceRefId: string;
  name: string;
  phone: string;
  email: string;
  gender: string;
  birthDate: string;
  address: string;
  adName: string;
  /** source를 세분화하는 채널명(수동시트 전용, 예: "naver폼"). 유입경로 필터에 사용. */
  channel: string;
  /** 설문형 유입 소스(수동시트 등)의 질문명→응답 JSON 문자열. 없으면 빈 문자열. */
  surveyAnswers: string;
  joinedAt: string | null;
  rawPayload: string;
  status: KakaoLeadStatus;
  excludedFromBulk: boolean;
  groupLabel: string;
  /** 랜딩페이지 방문~가입완료 시각 매칭으로 추정한 유입 캠페인 정보(참고용, 아임웹 소스만 해당) */
  utmSource: string;
  utmCampaign: string;
  utmMedium: string;
  utmContent: string;
  /** 가입완료 페이지의 "카톡방 참여하기" 버튼을 가장 최근에 클릭한 시각(재클릭 시 갱신) */
  kakaoRoomClickedAt: string | null;
  /** 카톡방 버튼을 처음 클릭한 시각(최초 1회만 기록) */
  firstKakaoRoomClickedAt: string | null;
  /** 카톡방 버튼 클릭 총 횟수(재방문 재클릭 포함) */
  kakaoRoomClickCount: number;
  createdAt: string;
  updatedAt: string;
  /** 목록 조회(fetchKakaoLeads) 시에만 포함됨: 같은 전화번호의 다른 신청 이력 존재 여부 */
  hasDuplicateApplications?: boolean;
}

export type KakaoDispatchChannel = "alimtalk" | "sms";

export interface KakaoDispatchLog {
  id: string;
  leadId: string | null;
  attemptNo: number;
  channel: KakaoDispatchChannel;
  templateCode: string;
  messageText: string | null;
  requestPayload: string;
  responsePayload: string;
  result: "success" | "failed";
  errorMessage: string | null;
  triggeredBy: "auto" | "manual_retry" | "test" | "bulk_manual" | "scheduled";
  triggeredByAdmin: string | null;
  sentAt: string;
}

export interface KakaoSyncState {
  source: KakaoLeadSource;
  lastSyncedAt: string | null;
  lastCursor: string | null;
  lastRunAt: string | null;
  lastRunStatus: "ok" | "error" | "never_run";
  lastErrorMessage: string | null;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchKakaoLeads(params: {
  source?: KakaoLeadSource;
  channel?: string;
  status?: KakaoLeadStatus;
  search?: string;
  group?: string;
  joinedFrom?: string;
  joinedTo?: string;
  duplicateOnly?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<PagedResult<KakaoLead>> {
  const query = new URLSearchParams();
  if (params.source) query.set("source", params.source);
  if (params.channel) query.set("channel", params.channel);
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  if (params.group) query.set("group", params.group);
  if (params.joinedFrom) query.set("joinedFrom", params.joinedFrom);
  if (params.joinedTo) query.set("joinedTo", params.joinedTo);
  if (params.duplicateOnly) query.set("duplicateOnly", "true");
  query.set("page", String(params.page ?? 1));
  query.set("pageSize", String(params.pageSize ?? 20));

  const res = await apiFetch(`${API_BASE}/kakao-notify/leads?${query.toString()}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "고객 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

/** 필터/검색 조건에 맞는 리드 전체의 ID만 조회한다("전체선택"용, 페이징 없음). */
export async function fetchKakaoLeadIds(params: {
  source?: KakaoLeadSource;
  channel?: string;
  status?: KakaoLeadStatus;
  search?: string;
  group?: string;
  joinedFrom?: string;
  joinedTo?: string;
  duplicateOnly?: boolean;
}): Promise<string[]> {
  const query = new URLSearchParams();
  if (params.source) query.set("source", params.source);
  if (params.channel) query.set("channel", params.channel);
  if (params.status) query.set("status", params.status);
  if (params.search) query.set("search", params.search);
  if (params.group) query.set("group", params.group);
  if (params.joinedFrom) query.set("joinedFrom", params.joinedFrom);
  if (params.joinedTo) query.set("joinedTo", params.joinedTo);
  if (params.duplicateOnly) query.set("duplicateOnly", "true");

  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/ids?${query.toString()}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "고객 ID 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoGroupLabels(): Promise<string[]> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/groups`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "그룹 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoChannels(): Promise<string[]> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/channels`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "유입매체 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function setKakaoLeadGroup(id: string, groupLabel: string): Promise<KakaoLead> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/${id}/group`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ groupLabel }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "그룹 지정에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function setKakaoLeadGroupBulk(
  ids: string[],
  groupLabel: string,
): Promise<{ updated: number }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/group-bulk`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids, groupLabel }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "일괄 그룹 지정에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoLeadDetail(
  id: string,
): Promise<{
  lead: KakaoLead;
  logs: KakaoDispatchLog[];
  otherApplications: KakaoLead[];
  landingVisit: { landingUrl: string; referrer: string } | null;
}> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/${id}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "고객 상세 정보를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function resendKakaoLead(id: string): Promise<KakaoDispatchLog> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/${id}/resend`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "재발송에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function sendKakaoTestMessage(input: {
  name: string;
  phone: string;
  channel?: KakaoDispatchChannel;
  templateCode?: string;
  templateName?: string;
  smsText?: string;
  variables?: Record<string, string>;
  source?: KakaoLeadSource;
  scheduledAt?: string;
}): Promise<KakaoDispatchLog | KakaoScheduledDispatch> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/test-send`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "테스트 발송에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoDispatchLogs(params: {
  result?: "success" | "failed";
  page?: number;
  pageSize?: number;
}): Promise<PagedResult<KakaoDispatchLog>> {
  const query = new URLSearchParams();
  if (params.result) query.set("result", params.result);
  query.set("page", String(params.page ?? 1));
  query.set("pageSize", String(params.pageSize ?? 20));

  const res = await apiFetch(`${API_BASE}/kakao-notify/dispatch-logs?${query.toString()}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "발송 이력을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoSyncState(): Promise<KakaoSyncState[]> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/sync-state`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "동기화 상태를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoSyncRunResult {
  processed: number;
  created: number;
}

export interface KakaoSyncRunAllResult {
  imweb: KakaoSyncRunResult | { error: string };
  instagram: KakaoSyncRunResult | { error: string };
}

/** 알림톡 자동발송(아임웹+인스타 신규 리드 수집 및 발송)을 동시에 실행한다. */
export async function runKakaoAutoSend(): Promise<KakaoSyncRunAllResult> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/sync/run-now`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "자동발송 실행에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function cancelKakaoAutoSend(): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/sync/cancel`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "중단 요청에 실패했습니다.");
  }
  return readJsonResponse(res);
}

/** 아임웹 또는 인스타 한쪽만 개별로 신규 리드 수집+발송을 실행한다. */
export async function runKakaoAutoSendOne(
  source: KakaoLeadSource,
): Promise<KakaoSyncRunResult> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/sync/run-now/${source}`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "자동발송 실행에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function cancelKakaoAutoSendOne(
  source: KakaoLeadSource,
): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/sync/cancel/${source}`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "중단 요청에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoSchedulerStatus(): Promise<{
  enabled: boolean;
  intervalMinutes: number;
}> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/scheduler/status`, {
    credentials: FETCH_CREDENTIALS,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "자동발송 상태를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function toggleKakaoScheduler(enabled: boolean): Promise<{ enabled: boolean }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/scheduler/toggle`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ enabled }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "자동발송 설정 변경에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateKakaoSchedulerInterval(
  intervalMinutes: number,
): Promise<{ intervalMinutes: number }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/scheduler/interval`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ intervalMinutes }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "간격 설정 변경에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoSyncRunState {
  running: boolean;
  processed: number;
  cancelRequested: boolean;
  startedAt: string | null;
}

export async function fetchKakaoAutoSendStatus(): Promise<{
  imweb: KakaoSyncRunState;
  instagram: KakaoSyncRunState;
}> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/sync/status`, {
    credentials: FETCH_CREDENTIALS,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "진행 상태를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function backfillImwebExistingMembers(): Promise<{
  processed: number;
  created: number;
}> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/imweb/backfill-existing`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "기존 회원 백필에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function backfillInstagramExistingRows(): Promise<{
  processed: number;
  created: number;
}> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/instagram/backfill-existing`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "기존 인스타 리드 백필에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteKakaoLeadsBySource(
  source: KakaoLeadSource,
): Promise<{ deleted: number }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/delete-by-source/${source}`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "고객 데이터 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteKakaoLeadsByIds(ids: string[]): Promise<{ deleted: number }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/delete`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "선택한 고객 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoBulkSendResult {
  total: number;
  success: number;
  failed: number;
  excluded: number;
}

export type KakaoScheduledDispatchStatus = "scheduled" | "sent" | "canceled" | "failed";
export type KakaoScheduledDispatchKind = "bulk" | "test";

export interface KakaoScheduledDispatch {
  id: string;
  kind: KakaoScheduledDispatchKind;
  leadIdsJson: string;
  testPhone: string;
  testName: string;
  channel: KakaoDispatchChannel;
  templateCode: string;
  templateName: string;
  smsText: string;
  variablesJson: string;
  templateNameVar: string;
  scheduledAt: string;
  status: KakaoScheduledDispatchStatus;
  targetCount: number;
  successCount: number | null;
  failedCount: number | null;
  errorMessage: string | null;
  createdByAdmin: string;
  createdAt: string;
  processedAt: string | null;
}

function isScheduledDispatch(
  result: KakaoBulkSendResult | KakaoDispatchLog | KakaoScheduledDispatch,
): result is KakaoScheduledDispatch {
  return typeof (result as KakaoScheduledDispatch).status === "string";
}

export { isScheduledDispatch };

export async function bulkSendKakaoLeads(input: {
  ids: string[];
  channel?: KakaoDispatchChannel;
  templateCode?: string;
  templateName?: string;
  smsText?: string;
  variables: Record<string, string>;
  templateNameVar?: string;
  scheduledAt?: string;
}): Promise<KakaoBulkSendResult | KakaoScheduledDispatch> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/bulk-send`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "일괄 발송에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchKakaoScheduledDispatches(params: {
  status?: KakaoScheduledDispatchStatus;
  page?: number;
  pageSize?: number;
}): Promise<PagedResult<KakaoScheduledDispatch>> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  query.set("page", String(params.page ?? 1));
  query.set("pageSize", String(params.pageSize ?? 20));

  const res = await apiFetch(`${API_BASE}/kakao-notify/scheduled-dispatches?${query.toString()}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "예약 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function cancelKakaoScheduledDispatch(
  id: string,
): Promise<KakaoScheduledDispatch> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/scheduled-dispatches/${id}/cancel`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "예약 취소에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface InstagramSheetConfig {
  spreadsheetId: string;
  sheetRange: string;
}

export async function fetchInstagramSheetConfig(): Promise<InstagramSheetConfig> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/instagram/sheet-config`, {
    credentials: FETCH_CREDENTIALS,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "구글시트 설정을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateInstagramSheetConfig(
  input: InstagramSheetConfig,
): Promise<InstagramSheetConfig> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/instagram/sheet-config`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "구글시트 설정 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface ManualSheetConfig {
  spreadsheetId: string;
  sheetRange: string;
}

export async function fetchManualSheetConfig(): Promise<ManualSheetConfig> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/manual-sheet/config`, {
    credentials: FETCH_CREDENTIALS,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "구글시트 설정을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateManualSheetConfig(
  input: ManualSheetConfig,
): Promise<ManualSheetConfig> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/manual-sheet/config`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "구글시트 설정 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function applyManualSheet(): Promise<{
  processed: number;
  created: number;
  duplicate: number;
  invalidPhone: number;
}> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/manual-sheet/apply`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "구글시트 적용에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface SolapiTemplateButton {
  buttonType?: string;
  buttonName?: string;
  linkAnd?: string;
  linkIos?: string;
  linkPc?: string;
  linkMo?: string;
}

export interface SolapiTemplate {
  templateId: string;
  name: string;
  status: string;
  content: string;
  buttons: SolapiTemplateButton[];
  emphasizeTitle: string | null;
  emphasizeSubtitle: string | null;
  extra: string | null;
}

export async function fetchKakaoTemplates(): Promise<SolapiTemplate[]> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/templates`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "템플릿 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoNotifySetting {
  key: "default";
  templateCode: string;
  templateName: string;
  variablesJson: string;
  templateNameVar: string;
  channel: KakaoDispatchChannel;
  smsText: string;
}

export async function fetchKakaoSettings(): Promise<KakaoNotifySetting> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/settings`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "알림톡 설정을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function updateKakaoSetting(input: {
  templateCode: string;
  templateName: string;
  variables: Record<string, string>;
  templateNameVar?: string;
  channel?: KakaoDispatchChannel;
  smsText?: string;
}): Promise<KakaoNotifySetting> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/settings`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "알림톡 설정 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoLeadFieldOption {
  field: string;
  label: string;
}

export async function fetchKakaoLeadFields(): Promise<KakaoLeadFieldOption[]> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/lead-fields`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "리드 필드 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoDailyStat {
  date: string;
  imweb: number;
  instagram: number;
  total: number;
}

export async function fetchKakaoDailyStats(
  params: { days: number } | { from: string; to: string },
): Promise<KakaoDailyStat[]> {
  const query = new URLSearchParams();
  if ("from" in params) {
    query.set("from", params.from);
    query.set("to", params.to);
  } else {
    query.set("days", String(params.days));
  }
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/daily-stats?${query.toString()}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "일자별 통계를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function setKakaoLeadBulkExclusion(
  id: string,
  excluded: boolean,
): Promise<KakaoLead> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/leads/${id}/bulk-exclusion`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ excluded }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "알림톡 제외 설정에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export interface KakaoAdCreative {
  id: string;
  adName: string;
  label: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  createdAt: string;
}

export async function fetchKakaoAdCreatives(): Promise<KakaoAdCreative[]> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/ad-creatives`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "유입소재 이미지 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function upsertKakaoAdCreative(input: {
  adName: string;
  label?: string;
  mediaUrl: string;
  mediaType: "image" | "video";
}): Promise<KakaoAdCreative> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/ad-creatives`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "유입소재 이미지 등록에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteKakaoAdCreative(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`${API_BASE}/kakao-notify/ad-creatives/${id}/delete`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "유입소재 이미지 삭제에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type VatAddressCoord = {
  x: string;
  y: string;
  refinedAddress: string;
  pnu: string | null;
};

/** 부가세 계산기의 "주소검색" 단계 — 카카오 우편번호에서 선택한 도로명
 * 주소를 좌표(지번, PARCEL)로 변환한다(VWorld 프록시, 백엔드가 API 키를
 * 들고 호출). structure.level4LC가 PNU(19자리 고유번호)로, 건축물대장
 * 조회에 쓴다(실측 확인, 2026-07-21). */
export async function fetchVatAddressCoord(
  address: string,
): Promise<VatAddressCoord | null> {
  const res = await apiFetch(
    `${API_BASE}/vat/address-to-coord?address=${encodeURIComponent(address)}`,
    { credentials: FETCH_CREDENTIALS, headers: withJsonHeaders() },
  );
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "주소 조회에 실패했습니다.");
  }
  const data = await readJsonResponse<{
    response?: {
      status?: string;
      result?: { point?: { x?: string; y?: string } };
      refined?: { text?: string; structure?: { level4LC?: string } };
    };
  }>(res);
  const point = data.response?.result?.point;
  if (data.response?.status !== "OK" || !point?.x || !point?.y) return null;
  return {
    x: point.x,
    y: point.y,
    refinedAddress: data.response?.refined?.text ?? address,
    pnu: data.response?.refined?.structure?.level4LC ?? null,
  };
}

export type VatLandPrice = {
  jiga: number;
  /** 고시연도(예: "2025") — VWorld 레이어가 아직 반영하지 못한 최신
   * 고시가 있을 수 있어 화면에 고시 시점을 함께 표시해 사용자가
   * 개별공시지가 조회에서 직접 비교하도록 안내한다. */
  gosiYear: string | null;
  gosiMonth: string | null;
};

/** 좌표 기준 개별공시지가(원/㎡) 조회(VWorld 프록시). */
export async function fetchVatLandPrice(
  x: string,
  y: string,
): Promise<VatLandPrice | null> {
  const res = await apiFetch(
    `${API_BASE}/vat/land-price?x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}`,
    { credentials: FETCH_CREDENTIALS, headers: withJsonHeaders() },
  );
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "공시지가 조회에 실패했습니다.");
  }
  const data = await readJsonResponse<{
    response?: {
      result?: {
        featureCollection?: {
          features?: {
            properties?: { jiga?: string; gosi_year?: string; gosi_month?: string };
          }[];
        };
      };
    };
  }>(res);
  const props =
    data.response?.result?.featureCollection?.features?.[0]?.properties;
  const jiga = props?.jiga ? Number(props.jiga) : NaN;
  if (!Number.isFinite(jiga)) return null;
  return {
    jiga,
    gosiYear: props?.gosi_year ?? null,
    gosiMonth: props?.gosi_month ?? null,
  };
}

export type VatBuildingRegister = {
  /** 연면적(㎡) — 공용부+전유부 포함, "건물 면적" 입력에 그대로 씀. */
  totalArea: number | null;
  /** 사용승인일(YYYYMMDD) 앞 4자리 — "신축연도" 입력에 씀. */
  builtYear: string | null;
  /** 구조명(예: "철근콘크리트구조") — 계산기 "구조" select와 표기가
   * 달라 그대로 매칭은 안 되지만 참고용으로 표시. */
  structureName: string | null;
  mainPurposeName: string | null;
  /** 지상층수 — mainPurposeName이 "공동주택"(아파트/연립/다세대 통칭)일
   * 때 5층 이상이면 아파트, 4층 이하면 연립·다세대로 구분하는 데 쓴다. */
  groundFloors: number | null;
  /** 관리건축물대장PK — 국토부 주택 공시가격 CSV의 연계키. 동/호 지정
   * 조회(전유부 경로)일 때만 채워진다(표제부 폴백 경로는 동이 여러 개일
   * 수 있어 특정할 수 없다). */
  housingLedgerPk: string | null;
  housingLedgerDongNm: string | null;
};

/** PNU 기준 건축물대장 표제부 자동조회(연면적·신축연도). 공공데이터포털
 * 건축물대장정보 서비스 프록시(백엔드가 API 키를 들고 호출). */
export async function fetchVatBuildingRegister(
  pnu: string,
  dong?: string,
  ho?: string,
): Promise<VatBuildingRegister | null> {
  const params = new URLSearchParams({ pnu });
  if (dong?.trim()) params.set("dong", dong.trim());
  if (ho?.trim()) params.set("ho", ho.trim());
  const res = await apiFetch(`${API_BASE}/vat/building-register?${params.toString()}`, {
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error(
      (await parseErrorMessage(res)) ?? "건축물대장 조회에 실패했습니다.",
    );
  }
  const item = await readJsonResponse<{
    totArea?: number;
    useAprDay?: string;
    strctCdNm?: string;
    mainPurpsCdNm?: string;
    grndFlrCnt?: number;
    housingLedgerPk?: string;
    housingLedgerDongNm?: string;
    // 동/호 미지정(표제부 폴백) 경로는 이 필드명 그대로 온다.
    mgmBldrgstPk?: number | string;
    dongNm?: string;
  }>(res);
  return {
    totalArea: typeof item.totArea === "number" ? item.totArea : null,
    builtYear: item.useAprDay?.trim() ? item.useAprDay.slice(0, 4) : null,
    structureName: item.strctCdNm ?? null,
    mainPurposeName: item.mainPurpsCdNm ?? null,
    groundFloors: typeof item.grndFlrCnt === "number" ? item.grndFlrCnt : null,
    housingLedgerPk:
      item.housingLedgerPk ?? (item.mgmBldrgstPk != null ? String(item.mgmBldrgstPk) : null),
    housingLedgerDongNm: item.housingLedgerDongNm ?? item.dongNm ?? null,
  };
}

/** 부가세계산기 자동계산이 조회한 물건 고유값(PNU·구조명·주용도명·
 * 지상층수)을 물건 DB에 캐싱한다 — 다음 자동계산부터는 이 값이 있으면
 * VWorld/건축물대장 API 호출을 건너뛴다(사용자 요청, 2026-07-24).
 * 실패해도 자동계산 자체는 이미 끝난 뒤이므로 조용히 무시한다(캐싱은
 * 최적화일 뿐 실패해도 기능에 영향 없음). */
export async function saveVatBuildingInfo(
  itemId: string,
  info: {
    vatPnu?: string | null;
    vatStructureName?: string | null;
    vatMainPurposeName?: string | null;
    vatGroundFloors?: number | null;
    housingLedgerPk?: string | null;
    housingLedgerDongNm?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  },
): Promise<void> {
  try {
    await apiFetch(`${API_BASE}/auctions/${itemId}/vat-building-info`, {
      method: "PATCH",
      credentials: FETCH_CREDENTIALS,
      headers: withJsonHeaders(),
      body: JSON.stringify(info),
    });
  } catch {
    // 캐싱 실패는 무시 — 다음에 또 자동계산 버튼을 누르면 API로 재조회된다.
  }
}

export type VatCalcResult = {
  landAlloc: number;
  buildingAlloc: number;
  vatLow: number;
  vatMarket: number;
  buildingStandardPrice: number;
  /** 계산에 실제 적용된 용도 라벨(예: "아파트", "오피스텔") — 화면에
   * 표시해 용도 판정이 어긋난 경우를 바로 확인할 수 있게 한다. */
  usageLabel?: string;
};

/** 부가세 계산 공식(국세청 고시 지수표 등)을 클라이언트에 노출하지 않기
 * 위해 서버(API Route)에서 계산하고 결과만 받는다(사용자 요청,
 * 2026-07-21). */
export async function fetchVatCalc(params: {
  salePrice: number;
  landArea: number;
  landPricePerM2: number;
  buildingArea: number;
  builtYear: number;
  usage?: string;
  structureName?: string | null;
  mainPurposeName?: string | null;
  groundFloors?: number | null;
}): Promise<VatCalcResult> {
  const res = await apiFetch(`${API_BASE}/vat/calc`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "부가세 계산에 실패했습니다.");
  }
  return readJsonResponse<VatCalcResult>(res);
}

export type LectureFieldLayout = {
  top: number;
  left: number;
  fontSize: number;
  color?: string;
  fontWeight?: number;
  textAlign?: "left" | "center" | "right";
  /** 형광펜 강조 표시용 배경색(예: 노란 하이라이트). 없으면 배경 없음. */
  backgroundColor?: string;
};

/** 관리자가 붙여넣기/업로드로 슬라이드에 얹는 자유위치 이미지. */
export type LectureImagePlacement = {
  id: string;
  src: string;
  top: number;
  left: number;
  width: number;
};

export type LectureSlide = {
  id: string;
  deckId: string;
  sortOrder: number;
  label: string;
  content: Record<string, string>;
  layout: Record<string, LectureFieldLayout> | null;
  images: LectureImagePlacement[] | null;
  updatedAt: string;
};

export async function fetchLectureSlides(deckId: string): Promise<LectureSlide[]> {
  const res = await apiFetch(
    `${API_BASE}/lecture-materials/slides?deckId=${encodeURIComponent(deckId)}`,
    { cache: "no-store", credentials: FETCH_CREDENTIALS },
  );
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "강의자료를 불러오지 못했습니다.");
  }
  return readJsonResponse<LectureSlide[]>(res);
}

export async function updateLectureSlide(
  id: string,
  input: {
    content?: Record<string, string>;
    layout?: Record<string, LectureFieldLayout>;
    images?: LectureImagePlacement[];
  },
): Promise<LectureSlide> {
  const res = await apiFetch(`${API_BASE}/lecture-materials/slides/${id}`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "강의자료 저장에 실패했습니다.");
  }
  return readJsonResponse<LectureSlide>(res);
}

/** 클립보드 붙여넣기(Ctrl+V) 또는 파일 선택으로 받은 이미지를 서버에 업로드하고
 *  정적 서빙 URL을 받는다. */
export async function uploadLectureImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await apiFetch(`${API_BASE}/lecture-materials/upload-image`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    body: formData,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "이미지 업로드에 실패했습니다.");
  }
  const data = await readJsonResponse<{ url: string }>(res);
  return data.url;
}

export type ResaleMatchQaItem = {
  matchId: string;
  auctionId: string;
  scoreTotal: number;
  confidenceTier: "VERY_HIGH" | "HIGH" | "MEDIUM" | "LOW";
  isDisplayed: boolean;
  isPreCompletion: boolean;
  status: "CANDIDATE" | "CONFIRMED" | "REJECTED" | "SUPERSEDED";
  reviewedBy: string | null;
  reviewedAt: string | null;
  computedAt: string;
  runnerUpScore: number | null;
  ambiguous: boolean;
  auctionNo: string;
  court: string;
  propType: string | null;
  address: string;
  /** 매칭된 실거래가 속한 시/군/구 — 경매 물건(auction)과 항상 같은 지역이라
   * (같은 lawdCd로만 매칭되므로) 실거래 쪽엔 별도로 저장돼 있지 않고
   * auction.city/district를 그대로 재사용한다. */
  city: string;
  district: string;
  paymentCompletedAt: string | null;
  salePrice: number | null;
  aptNm: string;
  /** 2024년 이후 계약만 부분적으로 채워짐(국토부 API 제약, 실측 50~75%). */
  buildingDong: string | null;
  /** 실거래의 동(읍/면)+지번 — 건물명만으로는 위치를 가늠하기 어렵다는
   * 피드백으로 전체 주소 조합에 사용(2026-08-03). */
  umdNm: string;
  jibun: string;
  floor: number;
  exclusiveArea: string;
  dealAmount: string;
  contractDate: string;
  /** 등기접수일 — 있으면 소유권 이전 등기까지 완료됐다는 뜻(신뢰도 높은 신호). */
  registeredAt: string | null;
};

export async function fetchResaleMatches(): Promise<ResaleMatchQaItem[]> {
  const res = await apiFetch(`${API_BASE}/resale-match/matches`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매도분석 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export type ResaleMatchMapItem = {
  matchId: string;
  auctionId: string;
  scoreTotal: number;
  confidenceTier: "VERY_HIGH" | "HIGH" | "MEDIUM" | "LOW";
  isDisplayed: boolean;
  status: "CANDIDATE" | "CONFIRMED" | "REJECTED" | "SUPERSEDED";
  auctionNo: string;
  propType: string | null;
  address: string;
  city: string;
  district: string;
  umdNm: string;
  jibun: string;
  salePrice: number | null;
  latitude: number | null;
  longitude: number | null;
  dealAmount: string;
  contractDate: string;
};

export async function fetchResaleMatchesForMap(): Promise<{ items: ResaleMatchMapItem[] }> {
  const res = await apiFetch(`${API_BASE}/resale-match/matches/map`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매도분석 지도 데이터를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

/** Railway(백엔드)가 VWorld API에 직접 연결하지 못해(SocketError,
 * 2026-08-04) 프론트(Vercel, 서울 리전)에서 대신 지오코딩한다. 우리 쪽
 * `/api/resale-match/geocode` 라우트를 호출 — VAT 계산기의 icn1 리전
 * 우회와 동일 패턴. */
export async function geocodeAddress(
  address: string,
): Promise<{ latitude: number | null; longitude: number | null }> {
  const res = await apiFetch(`${API_BASE}/resale-match/geocode?address=${encodeURIComponent(address)}`, {
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    return { latitude: null, longitude: null };
  }
  return readJsonResponse(res);
}

export async function saveResaleMatchCoords(
  items: Array<{ auctionId: string; latitude: number; longitude: number }>,
): Promise<{ ok: boolean; saved: number }> {
  const res = await apiFetch(`${API_BASE}/resale-match/matches/coords`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "좌표 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

// ── 재개발 구역도 ──────────────────────────────────────────────────────────

export type RedevelopmentPoint = { lat: number; lng: number };

export type RedevelopmentZone = {
  id: string;
  name: string;
  region: string;
  stage: string;
  memo: string | null;
  polygon: RedevelopmentPoint[];
  color: string | null;
  projectType: string | null;
  source: "PUBLIC_GIS" | "PUBLIC_API" | "NOTICE_PDF" | "IMAGE_EXTRACTION" | "MANUAL";
  sourceDatasetId: string | null;
  sourceKey: string | null;
  asOfDate: string | null;
  boundaryType: "EXACT" | "CONVEX_HULL_APPROX" | "POINT_ONLY" | "IMAGE_AUTO" | "MANUAL";
  lastAutoSyncedAt: string | null;
  referenceImageUrl: string | null;
  areaSqMeters: number | null;
  /** 관리자가 "관심 구역"으로 표시했는지 — 구버전 서버 응답에는 없을 수 있다. */
  isInterest?: boolean;
  /** 재개발닷컴 최신 수집에서 사라진 구역으로 표시된 시각(삭제는 안 함) — 구버전 서버 응답에는 없을 수 있다. */
  missingSince?: string | null;
  /** 새 구역인데 정밀 경계를 아직 받지 않아 거친 경계로 표시 중인 시각 — 구버전 서버 응답에는 없을 수 있다. */
  boundaryPendingAt?: string | null;
  /** 재개발닷컴 구역 지표(짧은 키, `ZoneStats` 형식) — 구역 업데이트로 갱신된 값. 없으면 저장해 둔 정적 지표를 쓴다. */
  stats?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

export type RedevelopmentMapAuction = {
  id: string;
  auctionNo: string;
  address: string;
  city: string;
  district: string;
  propType: string;
  salePrice: number | null;
  status: string;
  latitude: number;
  longitude: number;
  zoneIds: string[];
  /** 경계 오차범위 밖이지만 구역 근처(≤100m)라 "구역일 가능성"으로 보여 주는 물건(화면에서 계산). */
  near?: boolean;
  /** 목록용 추가 항목(2026-10-24) — 구버전 서버 응답에는 없을 수 있다. */
  court?: string;
  caseState?: string;
  /** 서버의 사건 종결 상태 판정 — 구역 내 진행 건수 집계용. */
  isClosedCase?: boolean;
  /** 특수조건 문구 — 대항력 임차인 뱃지 판정용. */
  specialNote?: string;
  /** 대항력 있는 임차인의 보증금(원). unknown=금액 미상 임차인이 있음. */
  opposableDeposit?: { amount: number; unknown: boolean } | null;
  /** 대항력 없는 후순위 임차인 중 보증금 미상이 있음. */
  juniorUnknown?: boolean;
  usage?: string;
  area?: string;
  builtYear?: number;
  bidDate?: string;
  appraisedValue?: number;
  minPrice?: number;
};

export type RedevelopmentZoneAuction = RedevelopmentMapAuction & { court: string };

async function redevelopmentFetch<T>(
  path: string,
  init?: RequestInit,
  fallbackError = "요청을 처리하지 못했습니다.",
): Promise<T> {
  const res = await apiFetch(`${API_BASE}/redevelopment${path}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(init?.headers),
    ...init,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? fallbackError);
  }
  return readJsonResponse<T>(res);
}

export function fetchRedevelopmentZones(): Promise<RedevelopmentZone[]> {
  return redevelopmentFetch("/zones", undefined, "재개발 구역 목록을 불러오지 못했습니다.");
}

export function createRedevelopmentZone(body: {
  name: string;
  region?: string;
  stage?: string;
  /** 사업종류(신규구역에서 직접 입력). */
  projectType?: string;
  memo?: string;
  polygon: RedevelopmentPoint[];
  color?: string;
  boundaryType?: string;
  referenceImageUrl?: string | null;
}): Promise<RedevelopmentZone> {
  return redevelopmentFetch(
    "/zones",
    { method: "POST", body: JSON.stringify(body) },
    "재개발 구역 저장에 실패했습니다.",
  );
}

export function updateRedevelopmentZone(
  id: string,
  body: {
    name?: string;
    region?: string;
    stage?: string;
    projectType?: string;
    memo?: string;
    polygon?: RedevelopmentPoint[];
    color?: string | null;
    boundaryType?: string;
    referenceImageUrl?: string | null;
  },
): Promise<RedevelopmentZone> {
  return redevelopmentFetch(
    `/zones/${id}`,
    { method: "PATCH", body: JSON.stringify(body) },
    "재개발 구역 수정에 실패했습니다.",
  );
}

/** 구역 관심 표시를 켜고 끈다(서버에서 updatedAt은 바뀌지 않음). */
export function setRedevelopmentZoneInterest(id: string, isInterest: boolean): Promise<{ id: string; isInterest: boolean }> {
  return redevelopmentFetch(
    `/zones/${id}/interest`,
    { method: "PATCH", body: JSON.stringify({ isInterest }) },
    "관심 구역 표시를 바꾸지 못했습니다.",
  );
}

/** 경계 자동 추출 실패 기록(사용자 요청, 2026-08-06: 실패하면 로그를 남기고
 * 이유를 보고할 것). 같은 이미지의 반복 실패는 서버에서 한 행으로 합친다. */
export type RedevelopmentTraceFailure = {
  id: string;
  zoneId: string | null;
  zoneName: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  reason: "NO_RED" | "NOT_ENCLOSED" | "TOO_SMALL" | "TOO_LARGE";
  summary: string;
  detail: Record<string, unknown> | null;
  occurrences: number;
  resolvedAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
};

export function fetchRedevelopmentTraceFailures(): Promise<RedevelopmentTraceFailure[]> {
  return redevelopmentFetch(
    "/trace-failures",
    undefined,
    "경계 추출 실패 기록을 불러오지 못했습니다.",
  );
}

export function recordRedevelopmentTraceFailure(body: {
  zoneId?: string | null;
  zoneName?: string;
  imageUrl: string;
  imageWidth?: number;
  imageHeight?: number;
  reason: string;
  summary?: string;
  detail?: Record<string, unknown> | null;
}): Promise<RedevelopmentTraceFailure> {
  return redevelopmentFetch(
    "/trace-failures",
    { method: "POST", body: JSON.stringify(body) },
    "경계 추출 실패 기록에 실패했습니다.",
  );
}

export function resolveRedevelopmentTraceFailure(
  id: string,
): Promise<RedevelopmentTraceFailure> {
  return redevelopmentFetch(
    `/trace-failures/${id}/resolve`,
    { method: "PATCH" },
    "처리 완료 표시에 실패했습니다.",
  );
}

export function deleteRedevelopmentTraceFailure(id: string): Promise<{ ok: boolean }> {
  return redevelopmentFetch(
    `/trace-failures/${id}`,
    { method: "DELETE" },
    "실패 기록 삭제에 실패했습니다.",
  );
}

export function deleteRedevelopmentZone(id: string): Promise<{ ok: boolean }> {
  return redevelopmentFetch(`/zones/${id}`, { method: "DELETE" }, "재개발 구역 삭제에 실패했습니다.");
}

export function fetchRedevelopmentMapData(): Promise<{
  zones: RedevelopmentZone[];
  auctions: RedevelopmentMapAuction[];
}> {
  // 브라우저·프록시 캐시가 예전 사건 상태를 재사용하지 않도록 매번 새로 조회한다.
  return redevelopmentFetch(`/map-data?_=${Date.now()}`, undefined, "재개발 지도 데이터를 불러오지 못했습니다.");
}

export type SeoulUpisRow = {
  RPT_MNG_CD: string;
  PRJC_CD: string;
  LOGVM: string;
  RPT_TYPE: string;
  LCLSF: string;
  MCLSF: string;
  SCLSF: string;
  PSTN_NM: string;
  RGN_NM: string;
  AREA_EXS: string;
  AREA_ICDC_CD: string;
  AREA_CHG: string;
  AREA_CHG_AFTR: string;
  DCSN_ANCMNT_MNG_CD: string;
};

/** 서울 열린데이터광장 upisRebuild API를 페이지 단위로 가져온다(Vercel
 * 프록시 라우트 경유 — Railway가 직접 못 부르는 문제 회피,
 * 2026-08-04). */
export async function fetchSeoulUpisPage(
  start: number,
  end: number,
): Promise<{ totalCount: number; rows: SeoulUpisRow[] }> {
  const res = await apiFetch(`${API_BASE}/redevelopment/seoul-upis?start=${start}&end=${end}`, {
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "서울시 정비사업 데이터를 불러오지 못했습니다.");
  }
  const data = (await res.json()) as { upisRebuild?: { list_total_count?: number; row?: SeoulUpisRow[] } };
  return {
    totalCount: data.upisRebuild?.list_total_count ?? 0,
    rows: data.upisRebuild?.row ?? [],
  };
}

export function bulkUpsertRedevelopmentZones(
  items: Array<{
    name: string;
    region?: string;
    stage?: string;
    projectType?: string;
    polygon: RedevelopmentPoint[];
    boundaryType: string;
    source: string;
    sourceDatasetId: string;
    sourceKey: string;
    asOfDate?: string | null;
    referenceImageUrl?: string | null;
    areaSqMeters?: number | null;
  }>,
): Promise<{ created: number; updated: number; skippedManualOverride: number; failed: number }> {
  return redevelopmentFetch(
    "/zones/bulk-upsert",
    { method: "POST", body: JSON.stringify({ items }) },
    "구역 자동 저장에 실패했습니다.",
  );
}

export type EunpyeongListItem = { key: string; title: string; category: "재개발" | "재건축" };

export type EunpyeongDetail = {
  key: string;
  title: string;
  location: string | null;
  areaSqMeters: number | null;
  fields: Record<string, string>;
  stages: Array<{ label: string; value: string }>;
  imageUrl: string | null;
};

/** 은평구청 홈페이지 "재개발/재건축 구역현황" 스크레이핑(Vercel 프록시
 * 경유, 2026-08-04 — 설계 문서 NOTICE_PDF 소스). */
export async function fetchEunpyeongList(): Promise<EunpyeongListItem[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment/eunpyeong?mode=list`, {
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "은평구청 구역 목록을 불러오지 못했습니다.");
  }
  const data = (await res.json()) as { items: EunpyeongListItem[] };
  return data.items;
}

export async function fetchEunpyeongDetail(key: string): Promise<EunpyeongDetail> {
  const res = await apiFetch(`${API_BASE}/redevelopment/eunpyeong?mode=detail&key=${encodeURIComponent(key)}`, {
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "은평구청 구역 상세를 불러오지 못했습니다.");
  }
  return res.json();
}

export type GeumcheonListItem = { id: string; title: string; category: string; location: string; status: string };

export type GeumcheonDetail = {
  id: string;
  title: string;
  category: string;
  location: string | null;
  areaSqMeters: number | null;
  status: string;
  history: string;
};

/** 금천구청 홈페이지 "정비사업 현황" 스크레이핑(Vercel 프록시 경유). */
export async function fetchGeumcheonList(): Promise<GeumcheonListItem[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment/geumcheon?mode=list`, { credentials: FETCH_CREDENTIALS });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "금천구청 구역 목록을 불러오지 못했습니다.");
  }
  return ((await res.json()) as { items: GeumcheonListItem[] }).items;
}

export async function fetchGeumcheonDetail(id: string): Promise<GeumcheonDetail> {
  const res = await apiFetch(`${API_BASE}/redevelopment/geumcheon?mode=detail&id=${encodeURIComponent(id)}`, {
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "금천구청 구역 상세를 불러오지 못했습니다.");
  }
  return res.json();
}

export function fetchRedevelopmentZoneAuctions(zoneId: string): Promise<RedevelopmentZoneAuction[]> {
  return redevelopmentFetch(
    `/zones/${zoneId}/auctions`,
    undefined,
    "구역 내 경매물건 목록을 불러오지 못했습니다.",
  );
}

export async function reviewResaleMatch(
  matchId: string,
  status: "CONFIRMED" | "REJECTED",
): Promise<void> {
  const res = await apiFetch(`${API_BASE}/resale-match/matches/${matchId}/review`, {
    method: "PATCH",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "검토 상태 저장에 실패했습니다.");
  }
}

export async function deleteResaleMatch(matchId: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/resale-match/matches/${matchId}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "삭제에 실패했습니다.");
  }
}

export async function runResaleMatchNow(): Promise<{ ok: boolean; message: string }> {
  const res = await apiFetch(`${API_BASE}/resale-match/run-now`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매도분석 실행에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export type ResaleSoldStatItem = {
  id: string;
  auctionNo: string;
  court: string;
  address: string;
  city: string;
  district: string;
  usage: string;
  salePrice: number | null;
  candidateScore: number | null;
  candidateTier: string | null;
  displayed: boolean;
};

export type ResaleSoldStats = {
  total: number;
  withCandidate: number;
  displayed: number;
  items: ResaleSoldStatItem[];
};

/** 물건작업 화면(검색 페이지)에서 이미 필터링된 물건 ID 목록을 그대로
 * 넘겨, 그중 낙찰된 물건들이 실제로 매도분석상 매도로 연결됐는지
 * 통계를 낸다. */
export async function fetchResaleSoldStats(auctionIds: string[]): Promise<ResaleSoldStats> {
  const res = await apiFetch(`${API_BASE}/resale-match/sold-stats`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ auctionIds }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매도분석 통계를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

/** 물건작업창(CrawlerWorkPanel)에서 "주소 추가"로 가져온 사건번호
 * 목록을 그대로 넘겨 매도분석한다(아직 auctionId를 모르는 시점). */
export async function fetchResaleSoldStatsByCaseNo(auctionNos: string[]): Promise<ResaleSoldStats> {
  const res = await apiFetch(`${API_BASE}/resale-match/sold-stats-by-case-no`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ auctionNos }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "매도분석 통계를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

// ---------- 강의 다시보기 (lecture-replay) ----------

export type LectureCourse = {
  id: string;
  title: string;
  description: string | null;
  isPublished: boolean;
  /** true면 UserRole "ot_student" 등급 회원이 수강권 없이도 자동 시청 가능. */
  isOtCourse: boolean;
  createdAt: string;
};

export type LectureSection = {
  id: string;
  courseId: string;
  title: string;
  sortOrder: number;
};

/** 영상 1개를 구간(챕터)으로 나눠 보여주기 위한 타임스탬프. startSeconds는
 * 해당 챕터의 시작 지점(초)이고, 다음 챕터의 startSeconds(또는 영상
 * 끝)가 사실상 종료 지점이 된다 — 별도 종료 필드는 없다. */
export type LectureVideoChapter = { title: string; startSeconds: number; endSeconds?: number };

export type LectureVideo = {
  id: string;
  sectionId: string;
  title: string;
  description: string | null;
  bunnyVideoId: string;
  durationSeconds: number | null;
  sortOrder: number;
  isPublished: boolean;
  /** true면 강의 전체가 OT강의로 지정돼 있지 않아도 OT수강생에게 이
   * 영상만 자동 공개된다. */
  isOtVideo: boolean;
  chapters: LectureVideoChapter[] | null;
  createdAt: string;
};

export type LectureAccessLink = {
  id: string;
  token: string;
  courseId: string;
  title: string;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
};

export type LecturePublicVideo = {
  id: string;
  title: string;
  description: string | null;
  durationSeconds: number | null;
  isPublished: boolean;
  chapters: LectureVideoChapter[] | null;
};

export type LecturePublicSection = {
  id: string;
  title: string;
  videos: LecturePublicVideo[];
};

export type LectureAccessInfo = {
  linkTitle: string;
  course: { id: string; title: string; description: string | null };
  sections: LecturePublicSection[];
};

/** 회원 수강권 기반 접근(`/courses/:id`)은 링크 개념이 없어 linkTitle이 없다. */
export type LectureMyCourseAccessInfo = {
  course: { id: string; title: string; description: string | null };
  sections: LecturePublicSection[];
  progress: LectureCourseProgress[];
};

export type LectureCourseProgress = {
  videoId: string;
  chapterStartSeconds: number;
  lastPositionSeconds: number;
  isCompleted: boolean;
  completedAt: string | null;
  updatedAt: string;
};

export type LectureCourseQuestion = {
  id: string;
  username: string;
  courseId: string;
  videoId: string;
  chapterStartSeconds: number;
  positionSeconds: number;
  question: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LectureCourseNote = {
  id: string;
  username: string;
  courseId: string;
  videoId: string;
  chapterStartSeconds: number;
  positionSeconds: number;
  content: string;
  createdAt: string;
  updatedAt: string;
};

async function lectureReplayFetch<T>(
  path: string,
  init?: RequestInit,
  fallbackError = "요청을 처리하지 못했습니다.",
): Promise<T> {
  const res = await apiFetch(`${API_BASE}${path}`, {
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(init?.headers),
    ...init,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? fallbackError);
  }
  return readJsonResponse<T>(res);
}

// 공개(비로그인) — /lecture/[token] 페이지에서 사용
export function fetchLectureAccessInfo(token: string): Promise<LectureAccessInfo> {
  return lectureReplayFetch(
    `/public/lecture-replay/access/${encodeURIComponent(token)}`,
    undefined,
    "접근할 수 없는 강의입니다. 링크가 만료되었거나 유효하지 않습니다.",
  );
}

export function fetchLecturePlayUrl(
  token: string,
  videoId: string,
  startSeconds?: number,
): Promise<{ embedUrl: string }> {
  // startSeconds가 0이어도(챕터가 0:00부터 시작하는 경우) t=0을 명시적으로
  // 보내야 한다 — 0을 falsy로 취급해 파라미터를 생략하면 Bunny 플레이어가
  // "이어보기(마지막 시청 위치)"로 재생을 시작해버린다(사용자 보고,
  // 2026-08-04: "경매기본지식이 00:00부터 시작을 안해").
  const qs = startSeconds != null ? `?t=${Math.round(startSeconds)}` : "";
  return lectureReplayFetch(
    `/public/lecture-replay/access/${encodeURIComponent(token)}/videos/${encodeURIComponent(videoId)}/play${qs}`,
    undefined,
    "영상을 재생할 수 없습니다.",
  );
}

// 관리자
export function fetchLectureCourses(): Promise<LectureCourse[]> {
  return lectureReplayFetch("/lecture-replay/courses", undefined, "강의 목록을 불러오지 못했습니다.");
}

export function createLectureCourse(body: {
  title: string;
  description?: string;
}): Promise<LectureCourse> {
  return lectureReplayFetch(
    "/lecture-replay/courses",
    { method: "POST", body: JSON.stringify(body) },
    "강의 생성에 실패했습니다.",
  );
}

export function updateLectureCourse(
  id: string,
  body: { title?: string; description?: string; isPublished?: boolean; isOtCourse?: boolean },
): Promise<LectureCourse> {
  return lectureReplayFetch(
    `/lecture-replay/courses/${id}`,
    { method: "PATCH", body: JSON.stringify(body) },
    "강의 수정에 실패했습니다.",
  );
}

export function deleteLectureCourse(id: string): Promise<{ ok: boolean }> {
  return lectureReplayFetch(
    `/lecture-replay/courses/${id}`,
    { method: "DELETE" },
    "강의 삭제에 실패했습니다.",
  );
}

export function fetchLectureSections(courseId: string): Promise<LectureSection[]> {
  return lectureReplayFetch(
    `/lecture-replay/sections?courseId=${encodeURIComponent(courseId)}`,
    undefined,
    "섹션 목록을 불러오지 못했습니다.",
  );
}

export function createLectureSection(courseId: string, title: string): Promise<LectureSection> {
  return lectureReplayFetch(
    "/lecture-replay/sections",
    { method: "POST", body: JSON.stringify({ courseId, title }) },
    "섹션 생성에 실패했습니다.",
  );
}

export function updateLectureSection(
  id: string,
  body: { title?: string; sortOrder?: number },
): Promise<LectureSection> {
  return lectureReplayFetch(
    `/lecture-replay/sections/${id}`,
    { method: "PATCH", body: JSON.stringify(body) },
    "섹션 수정에 실패했습니다.",
  );
}

export function deleteLectureSection(id: string): Promise<{ ok: boolean }> {
  return lectureReplayFetch(
    `/lecture-replay/sections/${id}`,
    { method: "DELETE" },
    "섹션 삭제에 실패했습니다.",
  );
}

export function fetchLectureVideos(sectionId: string): Promise<LectureVideo[]> {
  return lectureReplayFetch(
    `/lecture-replay/videos?sectionId=${encodeURIComponent(sectionId)}`,
    undefined,
    "영상 목록을 불러오지 못했습니다.",
  );
}

export function createLectureVideo(body: {
  sectionId: string;
  title: string;
  description?: string;
  bunnyVideoId: string;
  durationSeconds?: number;
  chapters?: LectureVideoChapter[];
}): Promise<LectureVideo> {
  return lectureReplayFetch(
    "/lecture-replay/videos",
    { method: "POST", body: JSON.stringify(body) },
    "영상 생성에 실패했습니다.",
  );
}

export function updateLectureVideo(
  id: string,
  body: {
    title?: string;
    description?: string;
    bunnyVideoId?: string;
    durationSeconds?: number | null;
    sortOrder?: number;
    isPublished?: boolean;
    isOtVideo?: boolean;
    chapters?: LectureVideoChapter[] | null;
  },
): Promise<LectureVideo> {
  return lectureReplayFetch(
    `/lecture-replay/videos/${id}`,
    { method: "PATCH", body: JSON.stringify(body) },
    "영상 수정에 실패했습니다.",
  );
}

export function deleteLectureVideo(id: string): Promise<{ ok: boolean }> {
  return lectureReplayFetch(
    `/lecture-replay/videos/${id}`,
    { method: "DELETE" },
    "영상 삭제에 실패했습니다.",
  );
}

export function fetchLectureLinks(courseId?: string): Promise<LectureAccessLink[]> {
  const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  return lectureReplayFetch(`/lecture-replay/links${qs}`, undefined, "링크 목록을 불러오지 못했습니다.");
}

export function createLectureLink(body: {
  courseId: string;
  title: string;
  expiresAt?: string | null;
}): Promise<LectureAccessLink> {
  return lectureReplayFetch(
    "/lecture-replay/links",
    { method: "POST", body: JSON.stringify(body) },
    "링크 생성에 실패했습니다.",
  );
}

export function updateLectureLink(
  id: string,
  body: { isActive?: boolean; expiresAt?: string | null },
): Promise<LectureAccessLink> {
  return lectureReplayFetch(
    `/lecture-replay/links/${id}`,
    { method: "PATCH", body: JSON.stringify(body) },
    "링크 수정에 실패했습니다.",
  );
}

export function deleteLectureLink(id: string): Promise<{ ok: boolean }> {
  return lectureReplayFetch(
    `/lecture-replay/links/${id}`,
    { method: "DELETE" },
    "링크 삭제에 실패했습니다.",
  );
}

// ---------- 강의 다시보기: 회원 수강권(enrollment) ----------

export type LectureEnrollmentEffectiveStatus = "ACTIVE" | "NOT_STARTED" | "EXPIRED" | "REVOKED";

export type LectureEnrollmentAdminItem = {
  id: string;
  username: string;
  userName: string | null;
  userPhone: string | null;
  courseId: string;
  startsAt: string;
  expiresAt: string;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  effectiveStatus: LectureEnrollmentEffectiveStatus;
  createdAt: string;
};

export type LectureMyCourse = {
  enrollmentId: string;
  courseId: string;
  courseTitle: string;
  courseDescription: string | null;
  startsAt: string;
  expiresAt: string;
  remainingDays: number;
  effectiveStatus: LectureEnrollmentEffectiveStatus;
  /** true면 개별 수강권이 아니라 관리자/OT수강생 자동접근으로 표시된
   * 항목 — 기간이 의미 없는 값(무제한)이라 화면에 표시하지 않는다. */
  isAuto: boolean;
  totalLessons: number;
  completedLessons: number;
  progressPercent: number;
  lastWatchedAt: string | null;
  lastVideoId: string | null;
  lastChapterStartSeconds: number | null;
  lastLessonTitle: string | null;
};

export type LectureUserSearchResult = {
  id: string;
  username: string;
  name: string;
  phone: string | null;
  role: string;
};

// 회원용 — 로그인 쿠키 기반, 자신의 수강권만 조회됨
export function fetchMyCourses(): Promise<LectureMyCourse[]> {
  return lectureReplayFetch("/courses", undefined, "내 강의 목록을 불러오지 못했습니다.");
}

export function fetchMyCourseAccessInfo(courseId: string): Promise<LectureMyCourseAccessInfo> {
  return lectureReplayFetch(
    `/courses/${encodeURIComponent(courseId)}`,
    undefined,
    "수강 권한이 없는 강의입니다.",
  );
}

export function fetchMyCoursePlayUrl(
  courseId: string,
  videoId: string,
  startSeconds?: number,
): Promise<{ embedUrl: string }> {
  // startSeconds가 0이어도(챕터가 0:00부터 시작하는 경우) t=0을 명시적으로
  // 보내야 한다 — 0을 falsy로 취급해 파라미터를 생략하면 Bunny 플레이어가
  // "이어보기(마지막 시청 위치)"로 재생을 시작해버린다(사용자 보고,
  // 2026-08-04: "경매기본지식이 00:00부터 시작을 안해").
  const qs = startSeconds != null ? `?t=${Math.round(startSeconds)}` : "";
  return lectureReplayFetch(
    `/courses/${encodeURIComponent(courseId)}/videos/${encodeURIComponent(videoId)}/play${qs}`,
    undefined,
    "영상을 재생할 수 없습니다.",
  );
}

export function saveMyCourseProgress(
  courseId: string,
  videoId: string,
  body: { chapterStartSeconds?: number; lastPositionSeconds?: number; isCompleted?: boolean },
): Promise<LectureCourseProgress> {
  return lectureReplayFetch(
    `/courses/${encodeURIComponent(courseId)}/videos/${encodeURIComponent(videoId)}/progress`,
    { method: "POST", body: JSON.stringify(body) },
    "학습 진도를 저장하지 못했습니다.",
  );
}

export function fetchMyCourseQuestions(courseId: string, videoId?: string): Promise<LectureCourseQuestion[]> {
  const qs = videoId ? `?videoId=${encodeURIComponent(videoId)}` : "";
  return lectureReplayFetch(`/courses/${encodeURIComponent(courseId)}/questions${qs}`, undefined, "질문을 불러오지 못했습니다.");
}

export function createMyCourseQuestion(courseId: string, body: { videoId: string; chapterStartSeconds?: number; positionSeconds?: number; question: string }): Promise<LectureCourseQuestion> {
  return lectureReplayFetch(`/courses/${encodeURIComponent(courseId)}/questions`, { method: "POST", body: JSON.stringify(body) }, "질문을 등록하지 못했습니다.");
}

export function fetchMyCourseNotes(courseId: string, videoId?: string): Promise<LectureCourseNote[]> {
  const qs = videoId ? `?videoId=${encodeURIComponent(videoId)}` : "";
  return lectureReplayFetch(`/courses/${encodeURIComponent(courseId)}/notes${qs}`, undefined, "노트를 불러오지 못했습니다.");
}

export function createMyCourseNote(courseId: string, body: { videoId: string; chapterStartSeconds?: number; positionSeconds?: number; content: string }): Promise<LectureCourseNote> {
  return lectureReplayFetch(`/courses/${encodeURIComponent(courseId)}/notes`, { method: "POST", body: JSON.stringify(body) }, "노트를 저장하지 못했습니다.");
}

export function deleteMyCourseNote(courseId: string, noteId: string): Promise<{ ok: boolean }> {
  return lectureReplayFetch(`/courses/${encodeURIComponent(courseId)}/notes/${encodeURIComponent(noteId)}`, { method: "DELETE" }, "노트를 삭제하지 못했습니다.");
}

// ---------- 강의자료(주차별 파일) — 사용자 요청, 2026-08-08 ----------

export type LectureSectionMaterial = {
  id: string;
  sectionId: string;
  title: string;
  url: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

// 관리자
export function fetchLectureMaterials(sectionId: string): Promise<LectureSectionMaterial[]> {
  return lectureReplayFetch(
    `/lecture-replay/materials?sectionId=${encodeURIComponent(sectionId)}`,
    undefined,
    "강의자료 목록을 불러오지 못했습니다.",
  );
}

export function createLectureMaterial(
  sectionId: string,
  title: string,
  url: string,
): Promise<LectureSectionMaterial> {
  return lectureReplayFetch(
    `/lecture-replay/materials`,
    { method: "POST", body: JSON.stringify({ sectionId, title, url }) },
    "강의자료 등록에 실패했습니다.",
  );
}

export function deleteLectureMaterial(id: string): Promise<{ ok: boolean }> {
  return lectureReplayFetch(
    `/lecture-replay/materials/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "강의자료 삭제에 실패했습니다.",
  );
}

// ---------- 강의 Q&A(수강생 질문) 관리자 화면 — 사용자 요청, 2026-08-23 ----------

export type LectureQuestionAdminView = {
  id: string;
  username: string;
  courseId: string;
  courseTitle: string;
  videoId: string;
  videoTitle: string;
  question: string;
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
};

export function fetchAllLectureQuestions(): Promise<LectureQuestionAdminView[]> {
  return lectureReplayFetch(`/lecture-replay/questions`, undefined, "질문 목록을 불러오지 못했습니다.");
}

export function answerLectureQuestion(id: string, answer: string): Promise<LectureQuestionAdminView> {
  return lectureReplayFetch(
    `/lecture-replay/questions/${encodeURIComponent(id)}/answer`,
    { method: "PATCH", body: JSON.stringify({ answer }) },
    "답변 등록에 실패했습니다.",
  );
}

// 회원(수강생)
export function fetchMyCourseMaterials(courseId: string, sectionId: string): Promise<LectureSectionMaterial[]> {
  return lectureReplayFetch(
    `/courses/${encodeURIComponent(courseId)}/sections/${encodeURIComponent(sectionId)}/materials`,
    undefined,
    "강의자료 목록을 불러오지 못했습니다.",
  );
}

// 관리자용
export function searchLectureUsers(q: string): Promise<LectureUserSearchResult[]> {
  return lectureReplayFetch(
    `/users/search?q=${encodeURIComponent(q)}`,
    undefined,
    "회원 검색에 실패했습니다.",
  );
}

export function fetchLectureEnrollments(courseId?: string): Promise<LectureEnrollmentAdminItem[]> {
  const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  return lectureReplayFetch(
    `/lecture-replay/enrollments${qs}`,
    undefined,
    "수강권 목록을 불러오지 못했습니다.",
  );
}

export function grantLectureEnrollment(body: {
  username: string;
  courseId: string;
  startsAt?: string;
  expiresAt?: string;
}): Promise<LectureEnrollmentAdminItem> {
  return lectureReplayFetch(
    "/lecture-replay/enrollments",
    { method: "POST", body: JSON.stringify(body) },
    "수강권 부여에 실패했습니다.",
  );
}

export function grantLectureEnrollmentQuick90(body: {
  username: string;
  courseId: string;
}): Promise<LectureEnrollmentAdminItem> {
  return lectureReplayFetch(
    "/lecture-replay/enrollments/quick-90",
    { method: "POST", body: JSON.stringify(body) },
    "수강권 부여에 실패했습니다.",
  );
}

export function updateLectureEnrollment(
  id: string,
  body: { startsAt?: string; expiresAt?: string; status?: "ACTIVE" | "EXPIRED" | "REVOKED" },
): Promise<LectureEnrollmentAdminItem> {
  return lectureReplayFetch(
    `/lecture-replay/enrollments/${id}`,
    { method: "PATCH", body: JSON.stringify(body) },
    "수강권 수정에 실패했습니다.",
  );
}

export function revokeLectureEnrollment(id: string): Promise<LectureEnrollmentAdminItem> {
  return lectureReplayFetch(
    `/lecture-replay/enrollments/${id}/revoke`,
    { method: "POST" },
    "수강권 회수에 실패했습니다.",
  );
}

export interface AuctionAssignment { id: string; username: string; auctionId: string; auctionNo: string; address: string; marketResearch: string; phoneResearch: string; phoneBuyer: string; phoneSeller: string; phoneBidder: string; phoneFinal: string; safetyResearch1: string; safetyResearch1CaseNo: string; safetyResearch1MarketPrice: number; safetyResearch1BidPrice: number; safetyResearch2: string; safetyResearch2CaseNo: string; safetyResearch2MarketPrice: number; safetyResearch2BidPrice: number; safetyResearch3: string; safetyResearch3CaseNo: string; safetyResearch3MarketPrice: number; safetyResearch3BidPrice: number; finalSafetyMargin: string; finalMarketPrice: number; targetBidPrice: number; requiredEquity: number; finalProfit: number; memo: string; status: string; coachFeedback: string; createdAt: string; updatedAt: string; }
export interface ServiceReport { id: string; username: string; type: string; title: string; description: string; reproduction: string; expectedResult: string; actualResult: string; pageUrl: string; status: string; adminReply: string; createdAt: string; updatedAt: string; }
async function learningBoardFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(`${API_BASE}${path}`, { ...init, credentials: FETCH_CREDENTIALS, headers: withJsonHeaders(init?.headers) });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? `요청에 실패했습니다. (${res.status})`);
  return readJsonResponse<T>(res);
}
export const fetchAssignments = () => learningBoardFetch<AuctionAssignment[]>("/learning-board/assignments");
/** 물건 상세 "과제제출" 버튼에서 이 물건에 이미 제출한 과제가 있는지
 * 확인 — 있으면 폼을 채워 재제출 시 수정으로 처리한다(사용자 요청,
 * 2026-08-07). 없으면 null. */
export const fetchAssignmentByAuction = (auctionId: string) =>
  learningBoardFetch<AuctionAssignment | null>(`/learning-board/assignments/by-auction/${encodeURIComponent(auctionId)}`);
/** auctionId를 넣어 호출하면 백엔드가 같은 물건에 대한 기존 제출을
 * 찾아 덮어쓴다(upsert) — 신규/재제출 구분 없이 이 함수 하나로 처리. */
export const createAssignment = (body: Partial<AuctionAssignment>) => learningBoardFetch<AuctionAssignment>("/learning-board/assignments", { method: "POST", body: JSON.stringify(body) });
export const updateAssignment = (id: string, body: Partial<AuctionAssignment>) => learningBoardFetch<AuctionAssignment>(`/learning-board/assignments/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
export const deleteAssignment = (id: string) => learningBoardFetch<{ ok: boolean }>(`/learning-board/assignments/${encodeURIComponent(id)}`, { method: "DELETE" });
/** 코치(관리자) 전용 — 전체 수강생 과제 제출 현황(사용자 요청, 2026-08-07). */
export const fetchCoachAssignments = () => learningBoardFetch<AuctionAssignment[]>("/learning-board/assignments/coach");
export const updateCoachAssignment = (id: string, body: { coachFeedback?: string; status?: string }) =>
  learningBoardFetch<AuctionAssignment>(`/learning-board/assignments/${encodeURIComponent(id)}/coach`, { method: "PATCH", body: JSON.stringify(body) });
/** 코치(관리자) 전용 — 물건 상세(수익계산기) 화면에서 특정 수강생이
 * 제출한 과제를 조회한다(사용자 요청, 2026-08-07: "과제 물건번호를
 * 누르면 입찰계획으로 넘어가고 거기에 수강생이 과제로 제출한 정보가
 * 보이게 하는건 어떨까?"). */
export const fetchCoachAssignmentByAuction = (username: string, auctionId: string) =>
  learningBoardFetch<AuctionAssignment | null>(
    `/learning-board/assignments/coach/${encodeURIComponent(username)}/${encodeURIComponent(auctionId)}`,
  );
export const fetchServiceReports = () => learningBoardFetch<ServiceReport[]>("/learning-board/reports");
export const createServiceReport = (body: Partial<ServiceReport>) => learningBoardFetch<ServiceReport>("/learning-board/reports", { method: "POST", body: JSON.stringify(body) });

// ── 강의실 메인(/courses) 소개 페이지 이미지 슬롯 ──────────────────────────
export interface LandingImage {
  key: string;
  label: string;
  recommendedSize: string;
  imageUrl: string;
  isCustom: boolean;
}

/** 소개 페이지 렌더링용 — 로그인 여부와 무관하게 조회 가능. */
export async function fetchLandingImages(): Promise<LandingImage[]> {
  const res = await apiFetch(`${API_BASE}/landing-images`, { credentials: FETCH_CREDENTIALS, cache: "no-store" });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "이미지를 불러오지 못했습니다.");
  return readJsonResponse<LandingImage[]>(res);
}

/** 관리자 페이지에서 URL을 직접 입력해 슬롯 이미지를 바꿀 때 사용. */
export async function updateLandingImage(key: string, imageUrl: string): Promise<LandingImage> {
  const res = await apiFetch(`${API_BASE}/landing-images/${encodeURIComponent(key)}`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ imageUrl }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "이미지 변경에 실패했습니다.");
  return readJsonResponse<LandingImage>(res);
}

/** 커스텀 이미지를 지우고 기본(참고) 이미지로 되돌린다. */
export async function resetLandingImage(key: string): Promise<LandingImage> {
  const res = await apiFetch(`${API_BASE}/landing-images/${encodeURIComponent(key)}`, {
    method: "DELETE",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "초기화에 실패했습니다.");
  return readJsonResponse<LandingImage>(res);
}

/** 관리자 페이지에서 파일을 직접 업로드할 때 사용 — 업로드된 파일의 URL을
 * 반환하며, 이 URL을 updateLandingImage에 넘겨 슬롯에 반영해야 한다. */
export async function uploadLandingImageFile(file: File): Promise<{ url: string }> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await apiFetch(`${API_BASE}/landing-images/upload-image`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    body: formData,
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "이미지 업로드에 실패했습니다.");
  return readJsonResponse<{ url: string }>(res);
}

// ---------- 부동산수집(한방/karhanbang.com 중개업소, 2026-08-10) ----------

export type RealtorRegionOption = { code: string; name: string };

export type RealtorOffice = {
  id: string;
  memNo: string;
  sidoCode: string;
  sidoName: string;
  gugunCode: string;
  gugunName: string;
  dongCode: string;
  dongName: string;
  name: string;
  managerName: string;
  address: string;
  landline: string;
  mobilePrimary: string;
  mobileAll: string;
  detailUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type RealtorCollectStatus = {
  running: boolean;
  phase: "idle" | "listing" | "awaiting_confirmation" | "collecting";
  logs: string[];
  total: number;
  done: number;
  saved: number;
  sidoName: string;
  gugunName: string;
  dongName: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
};

export function fetchRealtorSidoList(): Promise<RealtorRegionOption[]> {
  return lectureReplayFetch(
    `/realtor-collect/sido`,
    undefined,
    "시/도 목록을 불러오지 못했습니다.",
  );
}

export function fetchRealtorSubOptions(
  flag: "S" | "G",
  sidoCode: string,
  gugunCode?: string,
): Promise<RealtorRegionOption[]> {
  const q = new URLSearchParams({ flag, sidoCode });
  if (gugunCode) q.set("gugunCode", gugunCode);
  return lectureReplayFetch(
    `/realtor-collect/sub-options?${q.toString()}`,
    undefined,
    "지역 목록을 불러오지 못했습니다.",
  );
}

/** "수집된 중개업소 보기" 필터용 — DB에 이미 저장된 지역만 반환한다(karhanbang.com 호출 없음,
 * 사용자 지적, 2026-09-28: "우리가 가져왔던 데이터를 보는건데 왜 한방 API를 접속하지?"). */
export type RealtorAvailableRegions = {
  sidos: RealtorRegionOption[];
  guguns: { sidoCode: string; code: string; name: string }[];
  dongs: { sidoCode: string; gugunCode: string; code: string; name: string }[];
};
export function fetchRealtorAvailableRegions(): Promise<RealtorAvailableRegions> {
  return lectureReplayFetch(
    `/realtor-collect/regions`,
    undefined,
    "저장된 지역 목록을 불러오지 못했습니다.",
  );
}

export function fetchRealtorCollectStatus(): Promise<RealtorCollectStatus> {
  return lectureReplayFetch(
    `/realtor-collect/status`,
    { cache: "no-store" },
    "수집 상태를 불러오지 못했습니다.",
  );
}

export function startRealtorCollect(input: {
  sidoCode: string;
  gugunCode: string;
  dongCode: string;
  sidoName: string;
  gugunName: string;
  dongName: string;
}): Promise<{ ok: boolean }> {
  const q = new URLSearchParams(input);
  return lectureReplayFetch(
    `/realtor-collect/start?${q.toString()}`,
    { method: "POST" },
    "수집 시작에 실패했습니다.",
  );
}

export function stopRealtorCollect(): Promise<{ ok: boolean }> {
  return lectureReplayFetch(`/realtor-collect/stop`, { method: "POST" }, "중단 요청에 실패했습니다.");
}

/** 목록 건수 확인 후 상세(전화번호) 수집을 진행하기로 확정한다
 * (사용자 요청, 2026-08-11). */
export function confirmRealtorCollect(): Promise<{ ok: boolean }> {
  return lectureReplayFetch(`/realtor-collect/confirm`, { method: "POST" }, "확인 요청에 실패했습니다.");
}

export function fetchRealtorOffices(filters: {
  sidoCodes?: string[];
  gugunCodes?: string[];
  dongCodes?: string[];
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ items: RealtorOffice[]; total: number; page: number; pageSize: number }> {
  const q = new URLSearchParams();
  if (filters.sidoCodes?.length) q.set("sidoCode", filters.sidoCodes.join(","));
  if (filters.gugunCodes?.length) q.set("gugunCode", filters.gugunCodes.join(","));
  if (filters.dongCodes?.length) q.set("dongCode", filters.dongCodes.join(","));
  if (filters.search) q.set("search", filters.search);
  if (filters.page) q.set("page", String(filters.page));
  if (filters.pageSize) q.set("pageSize", String(filters.pageSize));
  const qs = q.toString();
  return lectureReplayFetch(
    `/realtor-collect${qs ? `?${qs}` : ""}`,
    { cache: "no-store" },
    "중개업소 목록을 불러오지 못했습니다.",
  );
}

export function realtorExportExcelUrl(filters: {
  sidoCodes?: string[];
  gugunCodes?: string[];
  dongCodes?: string[];
  search?: string;
}): string {
  const q = new URLSearchParams();
  if (filters.sidoCodes?.length) q.set("sidoCode", filters.sidoCodes.join(","));
  if (filters.gugunCodes?.length) q.set("gugunCode", filters.gugunCodes.join(","));
  if (filters.dongCodes?.length) q.set("dongCode", filters.dongCodes.join(","));
  if (filters.search) q.set("search", filters.search);
  const qs = q.toString();
  return `${API_BASE}/realtor-collect/export${qs ? `?${qs}` : ""}`;
}

// ── 경매 컨설팅 계약서 생성(PDF) — 관리자 전용 ───────────────────────────────
export interface ConsultingContractFields {
  clientName: string;
  clientBirth: string;
  clientAddress: string;
  clientPhone: string;
  contractDate: string;
  retainerFee: string;
  feeRate: string;
  companyName: string;
  companyCeo: string;
  companyAddress: string;
  companyPhone: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
}

export function contractConsultingPdfUrl(fields: Partial<ConsultingContractFields>): string {
  const q = new URLSearchParams();
  Object.entries(fields).forEach(([key, value]) => {
    if (value) q.set(key, value);
  });
  const qs = q.toString();
  return `${API_BASE}/contract/consulting-pdf${qs ? `?${qs}` : ""}`;
}

// ── 무료 웨비나(카카오 로그인) 신청자 — 관리자 전용 조회 ─────────────────────
export interface WebinarKakaoLead {
  id: string;
  kakaoId: string;
  nickname: string;
  email: string;
  phone: string;
  profileImageUrl: string;
  createdAt: string;
}

export async function fetchWebinarLeads(): Promise<WebinarKakaoLead[]> {
  const res = await apiFetch(`${API_BASE}/webinar-auth/kakao/leads`, {
    credentials: FETCH_CREDENTIALS,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "웨비나 신청자 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse<WebinarKakaoLead[]>(res);
}

/** 카카오 OAuth 콜백에서 받은 인가 코드를 서버로 넘겨 무료 웨비나 신청을 완료한다. */
export async function submitKakaoWebinarLogin(code: string): Promise<{ nickname?: string }> {
  const res = await apiFetch(`${API_BASE}/webinar-auth/kakao/callback`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ code }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "신청 처리에 실패했습니다.");
  }
  return readJsonResponse(res);
}

// ── 무료 웨비나 ID/PW 회원가입 ────────────────────────────────────────────
export interface WebinarEmailLead {
  id: string;
  email: string;
  name: string;
  gender: string;
  phone: string;
  homepage: string;
  address: string;
  addressDetail: string;
  recommendCode: string;
  createdAt: string;
}

export interface JoinWebinarEmailInput {
  email: string;
  password: string;
  passwordConfirm: string;
  name: string;
  gender?: string;
  phone: string;
  homepage?: string;
  address?: string;
  addressDetail?: string;
  recommendCode?: string;
}

export async function joinWebinarByEmail(input: JoinWebinarEmailInput): Promise<{ name: string; email: string }> {
  const res = await apiFetch(`${API_BASE}/webinar-auth/email/join`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "회원가입에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchWebinarEmailLeads(): Promise<WebinarEmailLead[]> {
  const res = await apiFetch(`${API_BASE}/webinar-auth/email/leads`, {
    credentials: FETCH_CREDENTIALS,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "웨비나 신청자 목록을 불러오지 못했습니다.");
  }
  return readJsonResponse<WebinarEmailLead[]>(res);
}

// ── 대법원 법원경매정보 작업창(courtauction-crawler) — 사용자 요청, 2026-09-03 ──
// 탱크옥션/나이스 작업창과 완전히 독립된 병렬 시스템. 목록 API 한 번으로
// 핵심 필드 대부분을 이미 받아오므로(2026-09-03 실측) "조회 시작" 단계에
// 별도 상세조회가 없다 — nice-crawler의 objId 목록과 달리 raw 전체를
// 작업목록에 담아 보관한다.

export type CourtAuctionCrawlerPhase = "idle" | "importing" | "stopped" | "error";

export type CourtAuctionUrlEntry = { docid: string; label: string; raw: Record<string, unknown> };

export type CourtAuctionCrawlerStatus = {
  id: string;
  running: boolean;
  phase: CourtAuctionCrawlerPhase;
  matched: number;
  completed: number;
  created: number;
  updated: number;
  skipped: number;
  lastMessage: string | null;
  error: string | null;
  urls: string | null;
  updatedAt: string;
};

/** status.urls(JSON 문자열)를 파싱한다 — 비어있거나 파싱 실패 시 []. */
export function parseCourtAuctionUrls(status: CourtAuctionCrawlerStatus | null): CourtAuctionUrlEntry[] {
  if (!status?.urls) return [];
  try {
    const parsed = JSON.parse(status.urls);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type CourtAuctionCrawlerLogEntry = {
  id: string;
  at: string;
  level: "info" | "warn" | "error";
  message: string;
};

export async function fetchCourtAuctionCrawlerStatus(): Promise<CourtAuctionCrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/status`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "대법원 작업창 상태를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchCourtAuctionCrawlerLogs(limit = 200): Promise<CourtAuctionCrawlerLogEntry[]> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/logs?limit=${limit}`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "대법원 작업창 로그를 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function courtAuctionCrawlerClearLogs(): Promise<void> {
  await apiFetch(`${API_BASE}/courtauction-crawler/logs/clear`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
}

export type CourtAuctionSearchConfig = {
  cortOfcCd: string;
  bidBgngYmd: string;
  bidEndYmd: string;
  lclDspslGdsLstUsgCd?: string;
  mclDspslGdsLstUsgCd?: string;
  sclDspslGdsLstUsgCd?: string;
  maxItems: number;
};

export const DEFAULT_COURTAUCTION_SEARCH_CONFIG: CourtAuctionSearchConfig = {
  cortOfcCd: "",
  bidBgngYmd: "",
  bidEndYmd: "",
  lclDspslGdsLstUsgCd: "",
  mclDspslGdsLstUsgCd: "",
  sclDspslGdsLstUsgCd: "",
  maxItems: 40,
};

export type CourtAuctionSavedSearch = {
  id: string;
  name: string;
  search: CourtAuctionSearchConfig;
  createdAt: string;
  updatedAt: string;
};

/** 탱크옥션 "주소 추가"에 대응 — 검색조건으로 작업목록을 수집한다(목록
 * API 전체 필드를 그대로 담아옴). 기존 작업목록은 교체된다. */
export async function courtAuctionCrawlerCollect(
  search: CourtAuctionSearchConfig,
): Promise<{ items: CourtAuctionUrlEntry[]; total: number }> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/collect`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ search }),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "대법원 수집에 실패했습니다.");
  }
  return readJsonResponse(res);
}

/** 작업목록 편집(선택 삭제/모두 삭제). */
export async function courtAuctionCrawlerManageUrls(body: {
  action: "remove" | "clear";
  indices?: number[];
}): Promise<{ urls: CourtAuctionUrlEntry[] }> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/manage-urls`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "작업목록 편집에 실패했습니다.");
  }
  return readJsonResponse(res);
}

/** 탱크옥션 "조회 시작"에 대응 — 스테이징된 작업목록을 저장한다(추가
 * 사이트 요청 없이 서버에서 바로 처리, 2026-09-03 참고). */
export async function courtAuctionCrawlerStart(): Promise<CourtAuctionCrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/start`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "대법원 작업창 시작에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function courtAuctionCrawlerStop(): Promise<CourtAuctionCrawlerStatus> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/stop`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "대법원 작업창 중지에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function fetchCourtAuctionSavedSearches(): Promise<CourtAuctionSavedSearch[]> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/saved-searches`, {
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "저장된 검색조건을 불러오지 못했습니다.");
  }
  return readJsonResponse(res);
}

export async function saveCourtAuctionSavedSearch(input: {
  id?: string;
  name: string;
  search: CourtAuctionSearchConfig;
}): Promise<CourtAuctionSavedSearch> {
  const res = await apiFetch(`${API_BASE}/courtauction-crawler/saved-searches`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error((await parseErrorMessage(res)) ?? "검색조건 저장에 실패했습니다.");
  }
  return readJsonResponse(res);
}

export async function deleteCourtAuctionSavedSearch(id: string): Promise<void> {
  await apiFetch(`${API_BASE}/courtauction-crawler/saved-searches/delete`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ id }),
  });
}

// ── 재개발 구역 매물 조사(네이버 매매 매물 + 국토부 실거래, 사용자 요청 2026-10-24) ──────────────────────

export type ResearchRunStatus = "idle" | "running" | "done" | "error" | "interrupted";

export type ResearchRun = {
  zoneId: string;
  status: ResearchRunStatus;
  phase: string;
  error: string | null;
  naverFetched: number;
  naverSaved: number;
  naverDetailDone: number;
  /** 상세를 아직 못 가져온 매물 수 — 0보다 크면 "이어서 수집"으로 다시 실행한다. */
  naverDetailRemaining: number;
  tradesFetched: number;
  tradesSaved: number;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
};

export type OfficialPriceRow = { ho: string; dong: string; area: number | null; manwon: number; floor: number | null; used: boolean };

export type OfficialPriceEstimate = {
  /** 만원. 공시가격 DB에서 지번·면적·층으로 추정(호수까지 맞으면 basis="ho"). */
  manwon: number | null;
  candidates: number;
  basis: "ho" | "floor+area" | "band+area" | "near+area" | "area" | "none";
  /** 이 건물의 공시가격 총 호수(면적 필터 전) — 0이면 건물 자체가 공시가격 DB에 없다. */
  buildingRowCount?: number;
  /** 추정 근거 후보(면적이 맞는 호, 최대 12개). used=true가 실제 추정에 쓰인 것. */
  rows?: OfficialPriceRow[];
};

export type ResearchListing = {
  id: string;
  /** 최근 조사 목록에서 목록에서 안 보인 매물(내려갔거나 거래됨). */
  gone?: boolean;
  articleNo: string;
  articleName: string | null;
  typeName: string | null;
  tradeType: string | null;
  priceText: string | null;
  priceManwon: number | null;
  supplyArea: number | null;
  exclusiveArea: number | null;
  roomCount: number | null;
  floorInfo: string | null;
  floor: number | null;
  direction: string | null;
  confirmedAt: string | null;
  feature: string | null;
  realtor: string | null;
  realtorPhone: string | null;
  /** 중개사 소재지(네이버 매물 상세의 articleRealtor.address). */
  realtorAddress: string | null;
  lat: number | null;
  lng: number | null;
  distanceToZoneM: number | null;
  address: string | null;
  jibun: string | null;
  buildingYear: number | null;
  useApprovalDate: string | null;
  ageTag: string | null;
  adminCostManwon: number | null;
  adminCostMemo: string | null;
  moveInText: string | null;
  featureDesc: string | null;
  introText: string | null;
  photoUrls: string[];
  hasDetail: boolean;
  /** 네이버 "단지정보" — 정확한 지번 주소·도로명·건물 정보(같은 단지는 한 번만 조회해 재사용). */
  /** 대지지분 추정(㎡) — 같은 지번 실거래의 대지권면적÷전용면적 비율 × 전용면적. 같은 건물 실거래가 없으면 null(네이버는 대지지분을 주지 않음). */
  landShareEstimate: number | null;
  /** trade = 같은 지번 실거래 대지권면적 비율, ledger = 건축물대장 대지면적을 전용면적 비율로 나눈 값 */
  landShareBasis: "trade" | "ledger" | null;
  complexName: string | null;
  complexNumber: number | null;
  roadAddress: string | null;
  totalHouseholdNumber: number | null;
  constructionCompany: string | null;
  floorAreaRatio: number | null;
  buildingCoverageRatio: number | null;
  elevatorCount: number | null;
  totalParkingCount: number | null;
  approvalElapsedYear: number | null;
  pnu: string | null;
  /** 현재 전세 보증금(만원) — 매매가 − 이 값 = 실제 갭. */
  warrantPriceManwon: number | null;
  bathroomCount: number | null;
  householdCount: number | null;
  parkingCount: number | null;
  subwayWalkMin: number | null;
  lawUsage: string | null;
  heatMethod: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  officialPrice: OfficialPriceEstimate;
};

export type ResearchTrade = {
  id: string;
  umdNm: string;
  jibun: string;
  buildingName: string;
  floor: number;
  exclusiveArea: number;
  landArea: number | null;
  buildYear: number | null;
  dealAmountManwon: number;
  contractDate: string;
  registeredAt: string | null;
  dealingType: string | null;
  buyerType: string | null;
  sellerType: string | null;
  houseType: string | null;
  isCancelled: boolean;
  cancelledAt: string | null;
  distanceToZoneM: number | null;
  officialPrice: OfficialPriceEstimate;
};

export type ResearchTarget = {
  id: string;
  auctionNo: string;
  address: string;
  propType: string;
  exclusiveArea: number | null;
  /** 경매코치에 저장된 대지권(㎡). */
  landShare: number | null;
  builtYear: number | null;
  /** 경매 원본 상세에서 추출한 방 수. 없으면 비교군의 방 수는 조건에 쓰지 않는다. */
  roomCount: number | null;
  floor: number | null;
  ho: string | null;
  appraisedValue: number;
  minPrice: number;
  /** 입찰일(낙찰 물건은 낙찰일). */
  bidDate?: string;
  /** 낙찰가(원). 없거나 0이면 아직 낙찰 전. */
  salePrice?: number | null;
  jibun: string | null;
  officialPrice: OfficialPriceEstimate;
};

/** 구역 조사 때 재개발 블로그에서 찾은 정보 — 동의율(글 작성일 최신 우선)과 자치구 공문 타임라인. */
export type ZoneBlogNote = {
  id: string; blogId: string; logNo: string; postTitle: string; postedAt: string; url: string;
  kind: "consent" | "timeline" | "article" | "insight"; text: string; yesPct: number | null; noPct: number | null; qualifier: string | null; docDate: string | null;
};
export type ZoneBlogInfo = { fetchedAt: string | null; consent: ZoneBlogNote | null; consentHistory: ZoneBlogNote[]; timeline: ZoneBlogNote[]; articles?: ZoneBlogNote[]; insights?: ZoneBlogNote[]; diagnostics?: { searched: number; attempted: number; opened: number; failed: number; consent: number; timeline: number } | null };

export type AuctionResearch = {
  blog?: ZoneBlogInfo;
  target: ResearchTarget | null;
  zone: { id: string; name: string; region: string; stage: string; projectType: string | null } | null;
  message?: string;
  run?: ResearchRun;
  toleranceM?: number;
  listings?: ResearchListing[];
  trades?: ResearchTrade[];
  otherZones?: Array<{ id: string; name: string; distanceM: number }>;
};

export type ResearchMapPoints = {
  listings: Array<{
    id: string; zoneId: string; lat: number; lng: number; priceManwon: number; area: number | null; distanceM: number | null; articleNo: string;
    articleName?: string | null; floorInfo?: string | null; supplyArea?: number | null; roomCount?: number | null; direction?: string | null;
    realtor?: string | null; realtorPhone?: string | null; confirmedAt?: string | null; address?: string | null; jibun?: string | null; buildingYear?: number | null;
    officialManwon?: number | null; officialBasis?: string;
  }>;
  trades: Array<{
    id: string; zoneId: string; lat: number; lng: number; priceManwon: number; area: number; date: string; distanceM: number | null;
    floor?: number; buildingName?: string; umdNm?: string; jibun?: string; buildYear?: number | null; dealingType?: string | null; houseType?: string | null; landArea?: number | null;
    officialManwon?: number | null; officialBasis?: string;
  }>;
};

/** 조사로 저장된 호가·실거래 점 — 지도 가격 라벨용. */
export async function fetchResearchMapPoints(): Promise<ResearchMapPoints> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/map-points`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "지도용 조사 데이터를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchAuctionResearch(auctionId: string, toleranceM: number): Promise<AuctionResearch> {
  const res = await apiFetch(
    `${API_BASE}/redevelopment-research/auctions/${encodeURIComponent(auctionId)}?toleranceM=${toleranceM}`,
    { cache: "no-store", credentials: FETCH_CREDENTIALS },
  );
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "조사 결과를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

/** 구역 라벨 클릭용 — 경매물건 기준 결과와 같은 모양(target=null). */
export type JaegebalSyncResult = {
  code: string;
  name?: string;
  fetched?: number;
  created?: number;
  updated?: number;
  unchanged?: number;
  skippedManual?: number;
  markedMissing?: number;
  restored?: number;
  warning?: string;
  error?: string;
};

export type JaegebalSyncStatus = {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  codes: string[];
  results: JaegebalSyncResult[];
  /** 사이트 보안 확인에 걸려 중단됨 — 자동으로 다시 시도하지 않는다. */
  blocked: string | null;
  /** 지금 하는 일(예: "경계 포함 전체 받는 중 — 타일 3/12"). 구버전 서버 응답에는 없다. */
  phase?: string | null;
  /** 구 4개 이상/전체라 느린 순차 간격(요청 60초·구 사이 120초)으로 실행 중인지(구버전 서버 응답에는 없을 수 있다). */
  all?: boolean;
  /** 실행 주체: 관리자가 지금 실행(manual) / 자동 업데이트 설정(auto) — 구버전 서버 응답에는 없을 수 있다. */
  trigger?: "manual" | "auto";
  /** 나눠서 실행 중인 타일 범위(1부터). */
  tileRange?: { from: number; to: number; total?: number } | null;
  changes: Array<{ key: string; name: string; field: "stage" | "projectType" | "new" | "missing" | "restored" | "stats"; from?: string | null; to?: string | null }>;
};

/** 재개발닷컴 구역을 지정한 구(최대 3개)만 가져와 반영하도록 서버에 요청한다(백그라운드, 관리자). */
export async function startJaegebalSync(codes: string[], tileRange?: { from: number; to: number }): Promise<JaegebalSyncStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync`, {
    method: "POST",
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(tileRange ? { codes, tileFrom: tileRange.from, tileTo: tileRange.to } : { codes }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역도 업데이트를 시작하지 못했습니다.");
  return readJsonResponse(res);
}

/** 자동 업데이트 설정 — 켜면 대상 구를 주기(일)마다 한국시간 새벽에 서버가 자동 업데이트한다(기본 꺼짐·14일). */
export type JaegebalAutoSettings = {
  enabled: boolean;
  intervalDays: number;
  /** 실행 시각(한국시간) 시·분 — 구버전 서버 응답에는 없을 수 있다(기본 03:00). */
  runHour?: number;
  runMinute?: number;
  codes: string[];
  lastRunAt: string | null;
  nextRunAt: string | null;
};

export async function fetchJaegebalAutoSettings(): Promise<JaegebalAutoSettings> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/auto`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "자동 업데이트 설정을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

/** 일부만 보내도 된다(켜기/끄기, 주기, 실행 시각, 대상 구). */
export async function saveJaegebalAutoSettings(body: { enabled?: boolean; intervalDays?: number; runHour?: number; runMinute?: number; codes?: string[] }): Promise<JaegebalAutoSettings> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/auto`, {
    method: "PATCH", // 서버 CORS가 PUT을 허용하지 않아(GET·POST·PATCH·DELETE만) PATCH를 쓴다
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "자동 업데이트 설정을 저장하지 못했습니다.");
  return readJsonResponse(res);
}

/** "구역도 업데이트" 탭 상단 요약(가벼운 집계). */
export type JaegebalZoneSummary = {
  zoneCount: number;
  missingCount: number;
  lastUpdatedAt: string | null;
  lastRunAt: string | null;
};

export async function fetchJaegebalZoneSummary(): Promise<JaegebalZoneSummary> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/summary`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 요약을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalSyncStatus(): Promise<JaegebalSyncStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/status`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역도 업데이트 상태를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

/** 나눠서 실행의 이어하기 위치(다음 시작 타일 번호). */
export type JaegebalTileProgress = { next: number; lastTo: number | null; total: number | null };
export async function fetchJaegebalTileProgress(): Promise<JaegebalTileProgress> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/tile-progress`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "진행 위치를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

/** 타일 원본 수집(1~21번) — 관리자가 넣은 device-id로 서버가 호출해 DB에 저장. */
export type JaegebalTileRawStatus = {
  running: boolean;
  from: number | null;
  to: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  results: Array<{ tile: number; status?: number; count?: number; error?: string }>;
  blocked: string | null;
};
export type JaegebalTileRawRow = { tileNo: number; deviceId: string | null; fetchedAt: string; status: number | null; itemCount: number | null };
export type JaegebalTileRawDetail = JaegebalTileRawRow & { raw: Array<Record<string, unknown>> | null };

/** 경계 대기(거친 경계) 새 구역 — 관리자가 골라 정밀 경계를 받는다. */
export type JaegebalPendingBoundary = { id: string; sourceKey: string; name: string; region: string; stage: string; pendingAt: string; points: number };
export type JaegebalBoundaryFetchStatus = {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  simplify: string | null;
  results: Array<{ name: string; points?: number; updated?: number; error?: string }>;
  blocked: string | null;
};

/** 재개발닷컴 호출에 쓰는 디바이스 아이디 — 전체·자동 업데이트와 새 구역 경계 받기가 같은 값을 쓴다. */
export type JaegebalDeviceSettings = { deviceId: string; defaultDeviceId: string; custom: boolean };

export async function fetchJaegebalDeviceSettings(): Promise<JaegebalDeviceSettings> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/device-id`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "디바이스 아이디를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function saveJaegebalDeviceId(deviceId: string): Promise<JaegebalDeviceSettings> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/device-id`, {
    method: "PATCH",
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ deviceId }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "디바이스 아이디를 저장하지 못했습니다.");
  return readJsonResponse(res);
}

export type JaegebalEgressInfo = { ip: string | null; ipError: string | null; deploymentId: string | null; startedAt: string; redeployConfigured: boolean };

export async function fetchJaegebalEgress(): Promise<JaegebalEgressInfo> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/egress`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "서버 IP를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function redeployJaegebalServer(): Promise<{ requested: boolean; previousDeploymentId: string | null }> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/redeploy`, { method: "POST", cache: "no-store", credentials: FETCH_CREDENTIALS, headers: withJsonHeaders(), body: "{}" });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "재배포를 요청하지 못했습니다.");
  return readJsonResponse(res);
}

export type AuctionCoordBackfillStatus = { running: boolean; total: number; done: number; saved: number; startedAt: string | null; finishedAt: string | null; error: string | null };

/** 좌표 없는 경매물건의 좌표를 서버가 채운다(구역 근처만 저장). outsideOnly=true면 서울 빌라는 빼고 경기·인천만. */
export async function startAuctionCoordBackfill(outsideOnly: boolean): Promise<AuctionCoordBackfillStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/auction-coords/backfill`, {
    method: "POST",
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ outsideOnly }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "좌표 채우기를 시작하지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchAuctionCoordBackfillStatus(): Promise<AuctionCoordBackfillStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/auction-coords/status`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "좌표 채우기 상태를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalPendingBoundaries(): Promise<JaegebalPendingBoundary[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/pending-boundaries`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "경계 대기 목록을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function startJaegebalBoundaryFetch(sourceKeys: string[], simplify: string): Promise<JaegebalBoundaryFetchStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/pending-boundaries/fetch`, {
    method: "POST",
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ sourceKeys, simplify }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "경계 받기를 시작하지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalBoundaryFetchStatus(): Promise<JaegebalBoundaryFetchStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/pending-boundaries/status`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "경계 받기 상태를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function startJaegebalTileRaw(deviceId: string, from: number, to: number): Promise<JaegebalTileRawStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-tiles/run`, {
    method: "POST",
    cache: "no-store",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ deviceId, from, to }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "타일 수집을 시작하지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalTileRawStatus(): Promise<JaegebalTileRawStatus> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-tiles/status`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "타일 수집 상태를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalTileRawList(): Promise<{ total: number; tiles: JaegebalTileRawRow[] }> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-tiles`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "저장된 타일을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalTileRawDetail(no: number): Promise<JaegebalTileRawDetail> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-tiles/${no}`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "타일 결과를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export type ZoneChangeType = "new" | "stage" | "projectType" | "missing" | "restored" | "stats";

/** 재개발닷컴 구역 업데이트 1회 실행 기록(변경이 없던 실행 포함). */
export type JaegebalSyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  /** running | done | blocked(보안 확인으로 중단) | failed | interrupted(서버 재시작으로 중단) */
  state: string;
  /** manual(지금 실행) | auto(자동 업데이트) — 구버전 서버 응답에는 없을 수 있다. */
  triggeredBy?: string;
  codes: string[];
  results: JaegebalSyncResult[];
  blocked: string | null;
  newCount: number;
  stageCount: number;
  typeCount: number;
  missingCount: number;
  restoredCount: number;
  /** 주요 지표 변경 구역 수 — 구버전 서버 응답에는 없을 수 있다. */
  statsCount?: number;
};

export type JaegebalZoneChange = {
  id: string;
  runId: string;
  changedAt: string;
  zoneKey: string;
  zoneName: string;
  region: string;
  changeType: ZoneChangeType;
  fromValue: string | null;
  toValue: string | null;
};

export async function fetchJaegebalSyncRuns(limit = 100): Promise<JaegebalSyncRun[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/runs?limit=${limit}`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 업데이트 이력을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalSyncRun(id: string): Promise<{ run: JaegebalSyncRun; changes: JaegebalZoneChange[] }> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/runs/${encodeURIComponent(id)}`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "업데이트 변경 내역을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchJaegebalZoneHistory(zoneKey: string): Promise<JaegebalZoneChange[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/jaegebal-sync/zones/${encodeURIComponent(zoneKey)}/history`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 변경 이력을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function fetchZoneResearch(zoneId: string, toleranceM: number): Promise<AuctionResearch> {
  const res = await apiFetch(
    `${API_BASE}/redevelopment-research/zones/${encodeURIComponent(zoneId)}/results?toleranceM=${toleranceM}`,
    { cache: "no-store", credentials: FETCH_CREDENTIALS },
  );
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 조사 결과를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export type AuctionOfficialPriceBatchItem = {
  id: string;
  exclusiveArea: number | null;
  landShare: number | null;
  floor: number | null;
  ho: string | null;
  officialPrice: OfficialPriceEstimate;
};

/** 구역 안 경매물건 여러 건의 공시가만 가볍게 일괄 조회(네이버/국토부 호출 없음, 사용자 요청 2026-10-25). */
export async function fetchAuctionsOfficialPriceBatch(ids: string[]): Promise<AuctionOfficialPriceBatchItem[]> {
  if (ids.length === 0) return [];
  const res = await apiFetch(`${API_BASE}/redevelopment-research/auctions/official-price-batch`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "경매물건 공시가를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

/** 블로그만 다시 조사(가벼움). */
/** 재개발닷컴 상세 페이지에서 읽은 권리산정기준일(rb: 기준일, rz: 일부 구역 기준일, rf: 확인 시각). */
export type ZoneRightDate = {
  rb: string | null;
  rz: Array<{ d: string; n?: string | null }>;
  rf: string;
  /** 진행 현황(단계별 완료·경과일·최근 고시) — 구버전 서버 응답에는 없을 수 있다. */
  pg?: Array<{ n: string; done: boolean; d: string | null }>;
  ps?: { cur: number | null; med: number | null } | null;
  gn?: Array<{ d: string | null; t: string; s: string | null; k: string | null }>;
  dt?: Record<string, unknown>;
};

export async function saveZoneRightDate(zoneId: string, body: { developId: string; rb: string | null; rz: Array<{ d: string; n?: string | null }> }): Promise<ZoneRightDate> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/zones/${encodeURIComponent(zoneId)}/right-date`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "권리산정기준일을 저장하지 못했습니다.");
  return readJsonResponse(res);
}

/** 서버가 재개발닷컴 상세 페이지에서 권리산정기준일을 직접 읽어 저장한다. */
export async function fetchZoneRightDate(zoneId: string): Promise<ZoneRightDate> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/zones/${encodeURIComponent(zoneId)}/right-date/fetch`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "권리산정기준일을 확인하지 못했습니다.");
  return readJsonResponse(res);
}

export async function refreshZoneBlog(zoneId: string): Promise<ZoneBlogInfo> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/zones/${encodeURIComponent(zoneId)}/blog-refresh`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "블로그 조사를 하지 못했습니다.");
  return readJsonResponse(res);
}

/** 빠른 조사로 모은 매물 하나의 상세·단지 정보를 지금 가져와 채운다(네이버 최대 3회). */
export async function fetchListingDetailNow(zoneId: string, articleNo: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(
    `${API_BASE}/redevelopment-research/zones/${encodeURIComponent(zoneId)}/listings/${encodeURIComponent(articleNo)}/detail`,
    { method: "POST", credentials: FETCH_CREDENTIALS, headers: withJsonHeaders(), body: JSON.stringify({}) },
  );
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "상세 조사에 실패했습니다.");
  return readJsonResponse(res);
}

/** 임차인·점유 현황이 비어 있는 물건 상세를 열었을 때 그 물건만 자동 조회를 요청한다(컨설팅수강생 이상, 서버가 쿨다운·한도를 관리). */
export async function requestTenantRefresh(auctionId: string): Promise<{ started: boolean; reason?: string }> {
  const res = await apiFetch(`${API_BASE}/crawler/refresh-tenant`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ auctionId }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "임차현황 조회를 요청하지 못했습니다.");
  return readJsonResponse(res);
}

export type ZoneRunSummary = {
  zoneId: string;
  status: ResearchRunStatus;
  phase: string;
  naverSaved: number;
  tradesSaved: number;
  finishedAt: string | null;
  startedAt: string | null;
};

export type ZoneConsentSummary = { zoneId: string; yesPct: number | null; noPct: number | null; qualifier: string | null; postedAt: string };

export async function fetchZoneConsentSummaries(): Promise<ZoneConsentSummary[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/zones-blog-consents`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 동의율을 불러오지 못했습니다.");
  return readJsonResponse(res);
}

/** 조사 이력이 있는 구역들의 최근 조사 상태(구역 목록 배지용). */
export async function fetchZoneRuns(): Promise<ZoneRunSummary[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/zones-runs`, { cache: "no-store", credentials: FETCH_CREDENTIALS });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 조사 상태를 불러오지 못했습니다.");
  return readJsonResponse(res);
}

export async function startZoneResearch(zoneId: string, tradeLimit?: number, fast?: boolean, toleranceM?: number): Promise<{ zoneId: string; run: ResearchRun }> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/zones/${encodeURIComponent(zoneId)}/start`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ tradeLimit, fast, toleranceM }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "구역 조사를 시작하지 못했습니다.");
  return readJsonResponse(res);
}

export async function startAuctionResearch(
  auctionId: string,
  toleranceM: number,
  tradeLimit?: number,
  fast?: boolean,
): Promise<{ zoneId: string; zoneName: string; run: ResearchRun }> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/auctions/${encodeURIComponent(auctionId)}/start`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ toleranceM, tradeLimit, fast }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "조사를 시작하지 못했습니다.");
  return readJsonResponse(res);
}

/** "내 물건"의 재개발 물건 예상 매도가 재료(관리자 전용, 저장된 조사 자료만 사용). */
export async function fetchExpectedSales(ids: string[], ratePct: number): Promise<import("@/lib/expected-sale").ExpectedSaleRow[]> {
  const res = await apiFetch(`${API_BASE}/redevelopment-research/auctions/expected-sale-batch`, {
    method: "POST",
    credentials: FETCH_CREDENTIALS,
    headers: withJsonHeaders(),
    body: JSON.stringify({ ids, ratePct }),
  });
  if (!res.ok) throw new Error((await parseErrorMessage(res)) ?? "예상 매도가를 불러오지 못했습니다.");
  return readJsonResponse(res);
}
