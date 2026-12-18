"use client";

import { offAuctionState, type OffAuctionState } from "@/lib/auction-off-state";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { addRecentAuction } from "@/lib/recent-auctions";
import { createPortal } from "react-dom";
import { X, ExternalLink, MapPin, Calendar, Building2, Eye, History, Save, Trash2, Heart, ThumbsDown, Brain, Clock, FileText, Home, ChevronLeft, ChevronRight, ChevronDown, WalletCards, TrendingDown, ShieldCheck, CircleAlert, Copy, Check } from "lucide-react";
import type { AuctionAnalysisResult, AuctionItem, UpdateAuctionPayload, UserRole } from "@/types/auction";
import { dedupeStrategyTagsByLabel } from "@/types/auction";
import {
  AUCTION_FIELD_GROUPS,
  toFormState,
  toPayload,
} from "@/lib/auction-form";
import { AuctionFieldInput } from "@/components/AuctionFieldInput";
import {
  createFavoriteCategory,
  deleteAuction,
  updateAuction,
  fetchFavoriteCategories,
  fetchSiteSettings,
  fetchAuctionsByIds,
  crawlerStart,
  requestTenantRefresh,
  fetchCrawlerStatus,
  fetchAuctionReferenceLinks,
  fetchVatAddressCoord,
  saveVatBuildingInfo,
  type AuctionReferenceLink,
} from "@/lib/api";
import { UpdatedBadge } from "@/components/UpdatedBadge";
import { CaseStateBadge } from "@/components/CaseStateBadge";
import { NaverComplexLink, naverComplexUrl } from "@/components/NaverComplexLink";
import { hasNaverPrice } from "@/lib/naver-price";
import { AuctionAnalysisPanel } from "@/components/AuctionAnalysisPanel";
import { TenantStatusPanel } from "@/components/TenantStatusPanel";
import { displayTenantDetail } from "@/lib/tenant-status";
import { getFailureRateRatio } from "@/lib/failure-rate";
import { formatWonShort, parseIncomeToWon } from "@/lib/investment-money";
import { housingLoanLabel } from "@/lib/loan-policy-label";
import { ProfitCalculatorPanel } from "@/components/ProfitCalculatorPanel";
import { rightsPresentation } from "@/lib/rights-presentation";

const LIST_TEXT = "text-[15px] leading-snug";
const LABEL_TEXT = "text-[14px] leading-snug";
const SECTION_TEXT = "text-[16px] leading-snug";

const fmt = (n: number) => n.toLocaleString("ko-KR");
const fmtEok = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 100000000) {
    const body = `${(abs / 100000000).toFixed(2)}억`;
    return n < 0 ? `-${body}` : body;
  }
  if (abs >= 10000) {
    const body = `${(abs / 10000).toFixed(0)}만`;
    return n < 0 ? `-${body}` : body;
  }
  return fmt(n);
};

const fmtDiffAmount = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 100000000) {
    const body = `${(abs / 100000000).toFixed(1)}억`;
    return n < 0 ? `-${body}` : `+${body}`;
  }
  if (abs >= 10000) {
    const body = `${(abs / 10000).toFixed(0)}만`;
    return n < 0 ? `-${body}` : `+${body}`;
  }
  const sign = n >= 0 ? "+" : "";
  return `${sign}${fmt(n)}`;
};

const diff = (a: number, b: number) => {
  const d = a - b;
  return { val: fmtDiffAmount(d), positive: d >= 0, amount: d };
};

function parseBidDate(value: string | null | undefined): Date | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const match = raw.match(/((?:19|20)\d{2})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function bidDateSummary(value: string | null | undefined, caseState: string | null | undefined) {
  const state = String(caseState ?? "").trim();
  if (/(취하|정지|종결|낙찰|매각|배당)/.test(state)) {
    return { value: state, detail: "현재 사건 진행 상태" };
  }

  const date = parseBidDate(value);
  if (!date) return { value: "확인 필요", detail: "입찰일 정보 없음" };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((date.getTime() - today.getTime()) / 86_400_000);
  const dateLabel = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
  if (days > 0) return { value: `${days}일 남음`, detail: dateLabel };
  if (days === 0) return { value: "오늘 입찰", detail: dateLabel };
  return { value: "기일 경과", detail: dateLabel };
}

function rightsSummary(result: AuctionAnalysisResult | null, loading: boolean) {
  if (loading) {
    return {
      value: "확인 중",
      detail: "저장된 분석을 불러오는 중",
      tone: "neutral" as const,
    };
  }
  const presentation = rightsPresentation(result);
  return {
    value: presentation.label,
    detail: presentation.detail,
    tone: presentation.tone,
  };
}

function InvestmentSummaryCard({
  label,
  value,
  detail,
  missingReason,
  icon,
  accent = "default",
}: {
  label: string;
  value: string;
  detail?: string;
  missingReason?: string;
  icon: ReactNode;
  accent?: "default" | "primary" | "warning" | "positive" | "danger";
}) {
  const accentClass =
    accent === "primary"
      ? "text-primary"
      : accent === "positive"
        ? "text-emerald-800"
        : accent === "danger"
          ? "text-red-800"
      : accent === "warning"
        ? "text-amber-700"
        : "text-foreground";
  const cardClass =
    accent === "positive"
      ? "border-emerald-200 bg-emerald-50/80"
      : accent === "danger"
        ? "border-red-200 bg-red-50/80"
        : accent === "warning"
          ? "border-amber-200 bg-amber-50/70"
          : "border-slate-200 bg-slate-50/70";
  return (
    <div className={`min-w-0 rounded-xl border px-4 py-3.5 ${cardClass}`}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className={`mt-2 text-base font-bold leading-snug ${accentClass}`}>{value}</p>
      {detail && (
        <p className="mt-1 text-xs leading-snug text-muted-foreground line-clamp-2" title={detail}>
          {detail}
        </p>
      )}
      {missingReason && (
        <p className="mt-1.5 text-[0.65rem] leading-snug text-amber-700">
          관리자 확인: {missingReason}
        </p>
      )}
    </div>
  );
}

const DETAIL_HIDDEN_FIELDS = new Set<keyof UpdateAuctionPayload>([
  "memo",
  "views",
  "link",
  "auctionNo",
  "address",
  "appraisedValue",
  "minPrice",
  "naverPrice",
  "salePrice",
  "tradingCount",
  "specialNote",
]);

function detailVisibleFields(group: (typeof AUCTION_FIELD_GROUPS)[number]) {
  return group.fields.filter((field) => !DETAIL_HIDDEN_FIELDS.has(field.key));
}

/** "등기·임차인 정보"(건물 등기 권리내역/임차인·점유 현황 등) 그룹을 볼 수
 * 있는 등급 — 수강생(student)과 그 이하 등급(member/ot_student)은 못 보게
 * 해달라는 요청(사용자 요청, 2026-08-08). 컨설팅수강생 이상만 허용. */
const REGISTRY_TENANT_VISIBLE_ROLES = new Set<UserRole>(["consulting_student", "consultant", "admin"]);
const REGISTRY_TENANT_GROUP_TITLE = "임차인·등기 정보";

const TENANT_AUTO_KEY = "tenant-auto-refresh-at";
const TENANT_AUTO_TTL_MS = 6 * 60 * 60 * 1000;

/** 관리자가 현황이 비어 있는 물건 상세를 열 때 자동 조회는 같은 물건에 대해 6시간에 한 번만(법원이 아직 안 올린 경우 탱크옥션을 계속 두드리지 않도록). */
function readTenantAutoTried(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(TENANT_AUTO_KEY) ?? "{}") as Record<string, number>;
    const now = Date.now();
    return Object.fromEntries(Object.entries(raw).filter(([, at]) => now - at < TENANT_AUTO_TTL_MS));
  } catch {
    return {};
  }
}

function shouldAutoRefreshTenant(id: string): boolean {
  return readTenantAutoTried()[id] == null;
}

function markTenantAutoTried(id: string, on: boolean) {
  try {
    const m = readTenantAutoTried();
    if (on) m[id] = Date.now();
    else delete m[id];
    localStorage.setItem(TENANT_AUTO_KEY, JSON.stringify(m));
  } catch {
    // 저장 불가 환경이면 그냥 넘어간다.
  }
}

/** 입찰일이 지났는데 아직 "변경"(다음 기일 미정)인 물건 — 상세를 열면 한 번 다시 조회해 상태가 바뀌었는지 확인한다. */
function isChangedStale(item: { caseState?: string | null; bidDate?: string | null }): boolean {
  if ((item.caseState ?? "").trim() !== "변경") return false;
  const k = new Date(Date.now() + 9 * 3600_000);
  const today = `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, "0")}.${String(k.getUTCDate()).padStart(2, "0")}`;
  return (item.bidDate ?? "").replace(/-/g, ".") < today;
}

/** 임차인·점유 현황이 아직 안 올라온 상태(빈 값·"값없음"). "조사된 임차내역 없음"은 법원이 조사한 결과라 해당하지 않는다. */
function isTenantDetailPending(value: unknown): boolean {
  const text = String(value ?? "").trim();
  return text === "" || text === "-" || text === "없음" || text === "값없음";
}

function hasDisplayValue(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "number") return Number.isFinite(value) && value > 0;
  if (typeof value === "boolean") return value;
  const text = String(value).trim();
  return text !== "" && text !== "-" && text !== "정보없음";
}

/** 일반 사용자 화면에서는 빈 참고정보를 숨긴다. 관리자 편집 화면은 값을
 * 입력할 수 있어야 하므로 기존처럼 모든 필드를 유지한다. */
function shouldShowUserDetailField(
  key: keyof UpdateAuctionPayload,
  item: AuctionItem,
): boolean {
  if (key === "isRedevelopment") return item.isRedevelopment === true;
  if (key === "recordTime") return hasDisplayValue(item.recordTime);
  if (key === "unpaidFeeAmount") return (item.unpaidFeeAmount ?? 0) > 0;
  if (key === "unpaidFeeNote") return hasDisplayValue(item.unpaidFeeNote);
  if (key === "tenantDetail") return hasDisplayValue(item.tenantDetail);
  if (key === "buildingRegistry") return hasDisplayValue(item.buildingRegistry);
  if (key === "priceDetail") {
    return hasNaverPrice(item.naverPrice) && hasDisplayValue(item.priceDetail);
  }
  return hasDisplayValue(item[key as keyof AuctionItem]);
}

const EXPANDABLE_DETAIL_KEYS = new Set<keyof UpdateAuctionPayload>([
  "buildingRegistry",
  "education",
  "priceDetail",
  "tradingDetail",
  "bidInfo",
]);

function isExpandableDetailField(key: keyof UpdateAuctionPayload) {
  return EXPANDABLE_DETAIL_KEYS.has(key);
}

function buildingRegistryClassName(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return trimmed !== "이상없음" ? "text-red-500 font-semibold" : "text-emerald-600";
}

/** 취하·변경 등 사건상태를 눈에 띄게 표시 — "취하"는 사건 자체가 종결되어
 * 더 이상 진행되지 않음을, "변경"은 매각기일이 다시 잡힐 수 있음을 뜻한다. */
type HeaderEditKey =
  | "auctionNo"
  | "address"
  | "area"
  | "builtYear"
  | "totalUnits"
  | "officialLandPrice"
  | "bidDate"
  | "specialNote";

type PriceEditKey =
  | "appraisedValue"
  | "minPrice"
  | "naverPrice"
  | "salePrice"
  | "tradingCount";

const priceEditableButtonClass =
  "text-left w-full min-w-0 rounded-sm -mx-0.5 px-0.5 hover:bg-black/5 transition-colors cursor-text";

function formatTotalUnitsLabel(value: string | number | null | undefined): string {
  const n = Number(String(value ?? "").replace(/,/g, "").trim());
  if (!Number.isFinite(n) || n <= 0) return "-";
  return `${n.toLocaleString("ko-KR")}세대`;
}

function formatOfficialLandPriceLabel(value: string | number | null | undefined): string {
  const n = Number(String(value ?? "").replace(/,/g, "").trim());
  if (!Number.isFinite(n) || n <= 0) return "공시가 -";
  return `공시가 ${fmtEok(n)}`;
}

function parseAreaNumber(area: string | null | undefined): string {
  const raw = String(area ?? "").trim();
  if (!raw) return "";
  const match = raw.match(/[\d.]+/);
  return match?.[0] ?? raw;
}

function AreaLabel({ area }: { area: string | null | undefined }) {
  const num = parseAreaNumber(area);
  if (!num) return <>-</>;
  return (
    <>
      {num}m<sup className="text-[0.75em] align-super">2</sup>
    </>
  );
}

function DataRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-[0.68rem] text-muted-foreground mb-0.5">{label}</p>
      <p className="text-[0.82rem] font-medium text-foreground">{value}</p>
    </div>
  );
}

function HeaderSpecialNote({
  value,
  editable,
  active,
  onActivate,
  onDeactivate,
  onChange,
  onDark = true,
}: {
  value: string;
  editable: boolean;
  active: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  onChange: (value: string) => void;
  onDark?: boolean;
}) {
  const rawText = String(value ?? "").trim();
  const text = rawText === "없음" ? "" : rawText;
  if (!editable && !text) return null;

  const textColor = onDark ? "text-red-200" : "text-red-600";
  const placeholderColor = onDark ? "text-white/50" : "text-muted-foreground/60";

  if (active) {
    return (
      <input
        type="text"
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onDeactivate}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            onDeactivate();
          }
        }}
        placeholder="특이사항"
        className={`${headerFieldCompactClass} ${onDark ? "text-red-100" : "text-red-600"} max-w-[14rem]`}
      />
    );
  }

  if (editable) {
    return (
      <button
        type="button"
        onClick={onActivate}
        className={`${headerEditableButtonClass} ${LABEL_TEXT} font-medium truncate max-w-[14rem] ${
          text ? textColor : placeholderColor
        }`}
        title={text ? text : "클릭하여 특이사항 입력"}
      >
        {text || "특이사항"}
      </button>
    );
  }

  return (
    <span
      className={`${LABEL_TEXT} font-medium ${textColor} truncate max-w-[14rem]`}
      title={text}
    >
      {text}
    </span>
  );
}

function TenantInfoField({
  value,
  editable,
  onChange,
}: {
  value: string;
  editable: boolean;
  onChange?: (value: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const text = String(value ?? "").trim();
  const display = text || "-";
  const isLong = text.length > 28 || text.includes("\n");

  const collapse = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setExpanded(false);
  };

  const expand = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setExpanded(true);
  };

  if (expanded) {
    return (
      <div
        className="min-w-0 rounded-sm border border-border/60 bg-secondary/15 p-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-end mb-1.5">
          <button
            type="button"
            onClick={collapse}
            className={`${LABEL_TEXT} font-medium text-primary hover:underline`}
          >
            접기
          </button>
        </div>
        {editable ? (
          <textarea
            rows={4}
            autoFocus
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${LIST_TEXT} bg-input-background border border-border rounded-sm px-3 py-2 text-foreground resize-y focus:outline-none focus:ring-2 focus:ring-primary/20`}
          />
        ) : (
          <p className={`${LIST_TEXT} text-foreground whitespace-pre-wrap break-words m-0`}>
            {display}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 min-w-0 ${editable ? "cursor-pointer hover:bg-secondary/40 rounded-sm px-1 -mx-1" : ""}`}
      onClick={
        editable || isLong
          ? (e) => {
              e.stopPropagation();
              setExpanded(true);
            }
          : undefined
      }
      role={editable || isLong ? "button" : undefined}
      tabIndex={editable || isLong ? 0 : undefined}
      onKeyDown={
        editable || isLong
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                setExpanded(true);
              }
            }
          : undefined
      }
    >
      <p
        className={`${LIST_TEXT} truncate flex-1 min-w-0 m-0 ${
          text ? "text-foreground" : "text-muted-foreground"
        }`}
        title={text || undefined}
      >
        {display}
      </p>
      {(editable || isLong) && (
        <button
          type="button"
          onClick={expand}
          className={`${LABEL_TEXT} shrink-0 font-medium text-primary hover:underline`}
        >
          더보기
        </button>
      )}
    </div>
  );
}

function ExpandableDetailField({
  label,
  value,
  editable = false,
  onChange,
  valueClassName = "",
}: {
  label: string;
  value: string;
  editable?: boolean;
  onChange?: (value: string) => void;
  valueClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const text = String(value ?? "").trim();
  const display = text || "-";
  const canExpand = Boolean(text) || editable;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  const openPanel = (e: MouseEvent) => {
    e.stopPropagation();
    setOpen(true);
  };

  const inlineFieldClass =
    "w-full bg-input-background border border-border rounded-sm px-3 py-2 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

  return (
    <>
      <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
        {editable ? (
          <textarea
            rows={4}
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            className={`${inlineFieldClass} ${LIST_TEXT} leading-relaxed resize-y min-h-[6rem] max-h-40 overflow-y-auto`}
          />
        ) : (
          <div
            className={`text-[0.82rem] leading-relaxed max-h-40 overflow-y-auto rounded-xl border border-border bg-card px-4 py-3 whitespace-pre-wrap break-words ${valueClassName} ${
              text ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            {display}
          </div>
        )}
        {canExpand && (
          <div className="mt-1.5 flex justify-end">
            <button
              type="button"
              onClick={openPanel}
              className={`${LABEL_TEXT} font-medium text-primary hover:underline`}
            >
              더 크게 보기
            </button>
          </div>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-8 bg-black/60"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
        >
          <div
            className="relative flex flex-col w-full max-w-3xl max-h-[min(85vh,720px)] bg-background border border-border rounded-lg shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-border bg-secondary/20">
              <h4 className={`${SECTION_TEXT} font-semibold text-foreground`}>{label}</h4>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-sm hover:bg-secondary transition-colors"
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {editable ? (
                <textarea
                  autoFocus
                  rows={16}
                  value={value}
                  onChange={(e) => onChange?.(e.target.value)}
                  className={`w-full min-h-[280px] ${LIST_TEXT} leading-relaxed bg-input-background border border-border rounded-sm px-4 py-3 text-foreground resize-y focus:outline-none focus:ring-2 focus:ring-primary/20`}
                />
              ) : (
                <p
                  className={`${SECTION_TEXT} leading-relaxed text-foreground whitespace-pre-wrap break-words m-0 ${valueClassName}`}
                >
                  {display}
                </p>
              )}
            </div>
            <div className="px-5 py-3 border-t border-border bg-secondary/20 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`px-4 py-2 ${LIST_TEXT} font-medium border border-border rounded-sm hover:bg-secondary transition-colors`}
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

type BidHistoryRow = { text: string; sub?: string };

/** 저장된 진행 내역 줄을 탱크옥션 화면처럼 정리한다 — 차수는 기일(유찰·진행·매각)에만 1부터 순서대로 붙이고,
 * 같은 날의 진행·매각은 한 줄(최저가 + 낙찰 결과)로 합치며, 매각결정기일·허가·지급기한 등은 차수 없이 보여 준다.
 * (원본의 "N차"는 행 순번이라 첫 줄이 비고 낙찰 뒤 줄에도 번호가 붙었다.) */
function normalizeBidHistory(value: string, appraisedValue?: number | null): BidHistoryRow[] {
  const lines = String(value ?? "").split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
  const parsed = lines.map((line) => {
    const m = line.match(/^(?:\d+차\s+)?((?:19|20)\d{2}[-.]\d{1,2}[-.]\d{1,2})\s+(\S+)\s*(.*)$/);
    return m ? { date: m[1], state: m[2], rest: m[3].trim(), line } : { date: "", state: "", rest: "", line };
  });
  const out: BidHistoryRow[] = [];
  let round = 0;
  // 최저가 뒤에 감정가 대비 비율(유찰율 기준)을 붙인다
  const withRatio = (amount: string | undefined) => {
    if (!amount) return amount;
    const won = Number(amount.replace(/\D/g, ""));
    if (!appraisedValue || !(won > 0)) return amount;
    return `${amount} (${parseFloat(((won / appraisedValue) * 100).toFixed(1))}%)`;
  };
  for (let i = 0; i < parsed.length; i += 1) {
    const row = parsed[i];
    if (!row.date) {
      out.push({ text: row.line });
    } else if (row.state === "유찰" || row.state === "진행") {
      round += 1;
      const next = parsed[i + 1];
      if (row.state === "진행" && next && next.date === row.date && next.state === "매각") {
        const price = withRatio(row.rest.match(/[\d,]+원/)?.[0]);
        const saleAmount = next.rest.match(/^[\d,]+원/)?.[0];
        const extras = next.rest.match(/\(([^)]*)\)/)?.[1]?.split(/,\s+/).filter(Boolean) ?? [];
        const saleWon = Number((saleAmount ?? "").replace(/\D/g, ""));
        const pct = appraisedValue && saleWon > 0 ? ` (${((saleWon / appraisedValue) * 100).toFixed(2)}%)` : "";
        out.push({
          text: `${round}차 ${row.date} 매각${price ? ` · 최저가 ${price}` : ""}`,
          sub: `낙찰가 ${saleAmount ?? "-"}${pct}${extras.length ? ` · ${extras.join(" · ")}` : ""}`,
        });
        i += 1;
      } else {
        out.push({ text: `${round}차 ${row.date} ${row.state}${row.rest ? ` ${row.rest.replace(/^[\d,]+원/, (a) => withRatio(a) ?? a)}` : ""}` });
      }
    } else if (row.state === "매각") {
      round += 1;
      out.push({ text: `${round}차 ${row.line.replace(/^\d+차\s+/, "")}` });
    } else {
      out.push({ text: row.line.replace(/^\d+차\s+/, "") });
    }
  }
  return out;
}

function BidHistoryTimeline({ value, nextBidDate, offState, appraisedValue }: { value: string; nextBidDate?: string | null; offState?: OffAuctionState | null; appraisedValue?: number | null }) {
  const rows = normalizeBidHistory(value, appraisedValue);
  const dateKey = (text: string | null | undefined) => {
    const match = String(text ?? "").match(/((?:19|20)\d{2})\D+(\d{1,2})\D+(\d{1,2})/);
    return match ? `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}` : null;
  };
  const nextDate = dateKey(nextBidDate);
  const matches = nextDate ? rows.map((row, index) => ({ row: row.text, index })).filter(({ row }) => dateKey(row) === nextDate && !/유찰|낙찰|매각|취하|취소|변경|정지/.test(row)) : [];
  // 취하·변경 등으로 진행에서 빠진 사건은 "진행"으로 남은 차수를 현재 차수로 보이지 않게 하고 상태를 덧씌운다
  // (사건상태만 먼저 갱신되고 진행 내역은 상세를 다시 수집하기 전까지 이전 내용이다).
  const currentIndex = !offState && matches.length === 1 ? matches[0].index : -1;
  const offIndex = offState && matches.length > 0 ? matches[matches.length - 1].index : -1;
  const offTone = offState?.ended
    ? { dot: "border-red-600 bg-red-100", box: "border border-red-300 bg-red-50 text-red-800", badge: "bg-red-700" }
    : { dot: "border-blue-600 bg-blue-100", box: "border border-blue-300 bg-blue-50 text-blue-800", badge: "bg-blue-600" };
  if (rows.length === 0) {
    return <p className="text-[0.82rem] text-muted-foreground">입찰 진행 내역이 없습니다.</p>;
  }
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <div className="relative space-y-0">
        {rows.map((row, index) => {
          const isLast = index === rows.length - 1;
          const isUpcoming = index === currentIndex;
          const isOff = index === offIndex;
          const text = isOff && offState ? row.text.replace("진행", offState.label) : row.text;
          return (
            <div key={`${row.text}-${index}`} className="relative flex gap-3 pb-3 last:pb-0">
              {!isLast && <span className="absolute left-[7px] top-4 bottom-0 w-px bg-border" />}
              <span className={`relative mt-1 h-[15px] w-[15px] shrink-0 rounded-full border-[3px] ${isOff ? offTone.dot : isUpcoming ? "border-orange-600 bg-orange-100" : "border-slate-300 bg-white"}`} />
              <div className={`min-w-0 flex-1 rounded-lg px-3 py-2 ${isOff ? offTone.box : isUpcoming ? "border border-orange-300 bg-orange-50 text-orange-800" : "bg-secondary/35 text-foreground"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`${isUpcoming || isOff ? "text-sm font-bold" : "text-[0.78rem] font-semibold"} leading-relaxed`}>{text}</span>
                  {isOff && offState && <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-bold text-white ${offTone.badge}`}>{offState.note}</span>}
                  {isUpcoming && <span className="ml-auto shrink-0 rounded-full bg-orange-600 px-2 py-0.5 text-[0.65rem] font-bold text-white">현재 차수</span>}
                </div>
                {row.sub && <p className="mt-0.5 text-[0.78rem] font-bold leading-relaxed text-red-600">{row.sub}</p>}
              </div>
            </div>
          );
        })}
      </div>
      {offState && offIndex < 0 && (
        <p className={`mt-2 rounded-lg px-3 py-2 text-sm font-bold ${offTone.box}`}>현재 상태: {offState.note}</p>
      )}
    </div>
  );
}

function detailTableShellClass() {
  return "rounded-xl border border-border bg-card overflow-hidden";
}

const detailTableHeadCellClass =
  "px-3 py-2 text-left text-[0.68rem] font-medium text-muted-foreground whitespace-nowrap";
const detailTableBodyCellClass =
  "px-3 py-2 text-[0.78rem] text-foreground whitespace-nowrap";

type ListingPriceRow = {
  dong: string;
  priceText: string;
  area: string;
  floorText: string;
  date: string;
  note: string;
};

const IGNORED_LISTING_LINES = new Set([
  "관심매물",
  "매물목록 펼치기",
  "매물 보러가기",
]);

function parseSingleLineListingRow(line: string): ListingPriceRow | null {
  const match = line.match(
    /^(\S+동)\s+(매매\S*)\s+(([\d.]+㎡)?\s*\([^)]*\))\s+(\S+\/\S+)\s+([\d.]{8,10})\s*(.*)$/,
  );
  if (!match) return null;
  const [, dong, priceText, area, , floorText, date, note] = match;
  return { dong, priceText, area: area.trim(), floorText, date, note: note.trim() };
}

function parseListingCardBlock(blockLines: string[]): ListingPriceRow | null {
  const lines = blockLines.filter((l) => !IGNORED_LISTING_LINES.has(l));
  if (lines.length === 0) return null;

  const dongLine = lines.find((l) => /\S+동$/.test(l));
  const priceLine = lines.find((l) => l.startsWith("매매"));
  const specLine = lines.find((l) => /층/.test(l) && /㎡/.test(l));
  if (!dongLine || !priceLine || !specLine) return null;

  const dongMatch = dongLine.match(/(\S+동)$/);
  const dong = dongMatch ? dongMatch[1] : dongLine;
  const priceText = priceLine.replace(/\s+/g, "");

  const specMatch = specLine.match(/([\d.]+㎡\s*\([^)]*\))(\S+)층(\S*)/);
  const area = specMatch ? specMatch[1].trim() : specLine;
  const floorText = specMatch ? specMatch[2] : "-";
  const direction = specMatch ? specMatch[3] : "";

  const quoteIdx = lines.indexOf('"');
  let note = "";
  if (quoteIdx !== -1) {
    const closeIdx = lines.indexOf('"', quoteIdx + 1);
    if (closeIdx !== -1) {
      note = lines.slice(quoteIdx + 1, closeIdx).join(" ");
    }
  }
  if (!note && direction) note = direction;

  const dateLine = lines.find((l) => /^(집주인)?확인매물\s/.test(l));
  const dateMatch = dateLine?.match(/([\d.]{8,10})/);
  const date = dateMatch ? dateMatch[1] : "";

  return { dong, priceText, area, floorText, date, note };
}

function parseListingPriceDetail(raw: string): ListingPriceRow[] {
  const allLines = raw.split("\n").map((l) => l.trim());

  const looksLikeCardFormat = allLines.some((l) => l.startsWith("매매 "));
  if (looksLikeCardFormat) {
    const nonEmpty = allLines.filter(Boolean);
    const rows: ListingPriceRow[] = [];
    let block: string[] = [];

    for (const line of nonEmpty) {
      const isNewDongHeader = /\S+동$/.test(line) && !line.startsWith('"');
      if (isNewDongHeader && block.some((l) => l.startsWith("매매"))) {
        const row = parseListingCardBlock(block);
        if (row) rows.push(row);
        block = [];
      }
      block.push(line);
    }
    if (block.length > 0) {
      const row = parseListingCardBlock(block);
      if (row) rows.push(row);
    }

    return rows;
  }

  const lines = allLines.filter(Boolean);
  const rows: ListingPriceRow[] = [];
  let lastRow: ListingPriceRow | null = null;
  let inQuoteBlock = false;

  for (const line of lines) {
    if (line === '"') {
      inQuoteBlock = !inQuoteBlock;
      continue;
    }

    const row = parseSingleLineListingRow(line);
    if (row) {
      inQuoteBlock = false;
      lastRow = row;
      rows.push(lastRow);
      continue;
    }

    if (inQuoteBlock && lastRow) {
      const prev: ListingPriceRow = lastRow;
      lastRow = { ...prev, note: prev.note ? `${prev.note} ${line}` : line };
      rows[rows.length - 1] = lastRow;
    }
  }

  return rows;
}

function ListingPriceTable({ value }: { value: string }) {
  const text = String(value ?? "").trim();
  if (!text || text === "-") {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-3 text-[0.82rem] text-muted-foreground">
        -
      </div>
    );
  }

  const rows = parseListingPriceDetail(text);
  if (rows.length === 0) {
    return (
      <div className="text-[0.82rem] leading-relaxed max-h-40 overflow-y-auto rounded-xl border border-border bg-card px-4 py-3 whitespace-pre-wrap break-words text-foreground">
        {text}
      </div>
    );
  }

  return (
    <div className={detailTableShellClass()}>
      <div className="overflow-x-auto max-h-48 overflow-y-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-card border-b border-border shadow-[0_1px_0_0_var(--border)]">
            <tr>
              <th className={detailTableHeadCellClass}>동</th>
              <th className={detailTableHeadCellClass}>호가</th>
              <th className={detailTableHeadCellClass}>면적</th>
              <th className={detailTableHeadCellClass}>층</th>
              <th className={detailTableHeadCellClass}>등록일</th>
              <th className={detailTableHeadCellClass}>비고</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t border-border/60">
                <td className={detailTableBodyCellClass}>{row.dong}</td>
                <td className={`${detailTableBodyCellClass} font-semibold`}>{row.priceText}</td>
                <td className={detailTableBodyCellClass}>{row.area}</td>
                <td className={detailTableBodyCellClass}>{row.floorText}</td>
                <td className={detailTableBodyCellClass}>{row.date}</td>
                <td className={`${detailTableBodyCellClass} whitespace-normal text-muted-foreground`}>
                  {row.note || "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type TransactionRow = {
  year: string;
  contractDate: string;
  registryDate: string;
  floorText: string;
  priceText: string;
};

type TransactionGroup = { areaLabel: string; rows: TransactionRow[] };

function parseTransactionGroup(raw: string): TransactionGroup {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  let areaLabel = "";
  let currentYear = "";
  const rows: TransactionRow[] = [];

  for (const line of lines) {
    const areaMatch = line.match(/^\[(.+)\]$/);
    if (areaMatch) {
      areaLabel = areaMatch[1];
      continue;
    }
    const yearMatch = line.match(/^(\d{4})년\s*계약(\s*매매\s*실거래가\s*표)?$/);
    if (yearMatch) {
      currentYear = yearMatch[1];
      continue;
    }
    if (line.startsWith("계약일") || line.includes("등기일")) continue;

    const rowMatch = line.match(
      /^([\d.]{4,6})\.?\s+(\S+)\s+(\S+층)\s+(.+)$/,
    );
    if (rowMatch) {
      const [, contractDate, registryDate, floorText, priceText] = rowMatch;
      if (registryDate === "계약취소") continue;
      rows.push({
        year: currentYear,
        contractDate,
        registryDate,
        floorText,
        priceText: priceText.trim(),
      });
    }
  }

  const seen = new Set<string>();
  const dedupedRows = rows.filter((row) => {
    const key = `${row.year}|${row.contractDate}|${row.registryDate}|${row.floorText}|${row.priceText}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const sortedRows = dedupedRows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const yearDiff = Number(b.row.year) - Number(a.row.year);
      if (yearDiff !== 0) return yearDiff;
      return a.index - b.index;
    })
    .map(({ row }) => row);

  return { areaLabel, rows: sortedRows };
}

function parseTransactionDetail(raw: string): TransactionGroup[] {
  return raw
    .split(/\n-{2,}\n/)
    .map((chunk) => parseTransactionGroup(chunk))
    .filter((group) => group.rows.length > 0);
}

function TransactionDetailTable({ value }: { value: string }) {
  const text = String(value ?? "").trim();
  if (!text || text === "-") {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-3 text-[0.82rem] text-muted-foreground">
        -
      </div>
    );
  }

  const groups = parseTransactionDetail(text);
  if (groups.length === 0) {
    return (
      <div className="text-[0.82rem] leading-relaxed max-h-40 overflow-y-auto rounded-xl border border-border bg-card px-4 py-3 whitespace-pre-wrap break-words text-foreground">
        {text}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((group, gi) => (
        <div key={gi} className={detailTableShellClass()}>
          {group.areaLabel && (
            <div className="px-3 py-1.5 text-[0.68rem] text-muted-foreground bg-secondary/20 border-b border-border/60">
              {group.areaLabel}
            </div>
          )}
          <div className="overflow-x-auto max-h-48 overflow-y-auto">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 bg-card border-b border-border shadow-[0_1px_0_0_var(--border)]">
                <tr>
                  <th className={detailTableHeadCellClass}>계약연도</th>
                  <th className={detailTableHeadCellClass}>계약일</th>
                  <th className={detailTableHeadCellClass}>등기일</th>
                  <th className={detailTableHeadCellClass}>층</th>
                  <th className={detailTableHeadCellClass}>가격</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row, i) => (
                  <tr key={i} className="border-t border-border/60">
                    <td className={detailTableBodyCellClass}>{row.year}</td>
                    <td className={detailTableBodyCellClass}>{row.contractDate}</td>
                    <td className={detailTableBodyCellClass}>{row.registryDate}</td>
                    <td className={detailTableBodyCellClass}>{row.floorText}</td>
                    <td className={`${detailTableBodyCellClass} font-semibold`}>{row.priceText}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

type EducationRow = {
  level: string;
  name: string;
  distance: string;
};

const EDUCATION_LEVELS = ["유치원", "초등학교", "중학교", "고등학교", "대학교"];
const EDUCATION_LEVEL_PATTERN = EDUCATION_LEVELS.join("|");

function parseEducationDetail(raw: string): EducationRow[] {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const parseSchoolItem = (item: string, level: string): EducationRow => {
    const match = item.match(/^(.+?)\s*\(([^)]+)\)$/);
    return match
      ? { level, name: match[1].trim(), distance: match[2].trim() }
      : { level, name: item, distance: "" };
  };

  const isLabeledFormat = lines.some((l) =>
    new RegExp(`^(${EDUCATION_LEVEL_PATTERN}):`).test(l),
  );
  if (isLabeledFormat) {
    const rows: EducationRow[] = [];
    for (const line of lines) {
      const match = line.match(new RegExp(`^(${EDUCATION_LEVEL_PATTERN}):\\s*(.+)$`));
      if (!match) continue;
      const [, level, rest] = match;
      rest
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((item) => rows.push(parseSchoolItem(item, level)));
    }
    return rows;
  }

  const countMatches = [
    ...lines[0].matchAll(new RegExp(`(${EDUCATION_LEVEL_PATTERN})\\s*\\((\\d+)\\)`, "g")),
  ];
  if (countMatches.length === 0) return [];

  const schoolLines = lines.slice(1);
  const rows: EducationRow[] = [];
  let cursor = 0;
  for (const m of countMatches) {
    const level = m[1];
    const count = Number(m[2]);
    for (let i = 0; i < count; i++) {
      const line = schoolLines[cursor];
      if (!line) break;
      rows.push(parseSchoolItem(line, level));
      cursor++;
    }
  }
  return rows;
}

function EducationTable({ value }: { value: string }) {
  const text = String(value ?? "").trim();
  if (!text || text === "-") {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-3 text-[0.82rem] text-muted-foreground">
        -
      </div>
    );
  }

  const rows = parseEducationDetail(text);
  if (rows.length === 0) {
    return (
      <div className="text-[0.82rem] leading-relaxed max-h-40 overflow-y-auto rounded-xl border border-border bg-card px-4 py-3 whitespace-pre-wrap break-words text-foreground">
        {text}
      </div>
    );
  }

  return (
    <div className={detailTableShellClass()}>
      <div className="overflow-x-auto max-h-48 overflow-y-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-card border-b border-border shadow-[0_1px_0_0_var(--border)]">
            <tr>
              <th className={detailTableHeadCellClass}>구분</th>
              <th className={detailTableHeadCellClass}>학교명</th>
              <th className={detailTableHeadCellClass}>거리</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t border-border/60">
                <td className={detailTableBodyCellClass}>{row.level}</td>
                <td className={detailTableBodyCellClass}>{row.name}</td>
                <td className={`${detailTableBodyCellClass} text-muted-foreground`}>
                  {row.distance || "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export type RegistryRow = {
  section: string;
  seq: string;
  date: string;
  rightType: string;
  holder: string;
  amount: string;
  isClaimAmount: boolean;
  note: string;
  cancelled: boolean;
  isBaseline: boolean;
};

// 헤더 뒤에 날짜만 오고 줄이 끝나는 형태("갑(1) 2023-03-31")와, 같은 줄에 곧바로
// 권리종류·권리자 등 본문이 이어붙는 형태("갑(1) 2023-03-31 소유권보존 ...") 둘 다
// 지원한다 — 크롤러 원본이 물건마다 줄바꿈 유무가 달라(2026-07-20 실측: "2025타경4041"
// 은 본문이 헤더와 한 줄에 붙어 있어 종전 정규식(줄 끝 고정)이 통째로 못 읽었음).
const REGISTRY_HEADER_RE = /^([갑을])\((\d+)\)\s+(\d{4}-\d{2}-\d{2})\s*(.*)$/;

export function parseRegistryDetail(raw: string): RegistryRow[] {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: RegistryRow[] = [];
  let block: string[] = [];

  const flush = () => {
    if (block.length === 0) return;
    const headerMatch = block[0].match(REGISTRY_HEADER_RE);
    if (!headerMatch) {
      block = [];
      return;
    }
    const [, section, seq, date, restOfFirstLine] = headerMatch;
    const bodyText = [restOfFirstLine, ...block.slice(1)]
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    const cancelled = /(^|\s)소멸(\s|$)/.test(bodyText);
    const bodyNoCancel = bodyText.replace(/(^|\s)소멸(\s|$)/, " ").trim();

    const rightTypeMatch = bodyNoCancel.match(/^(\S+)\s*/);
    const rightType = rightTypeMatch ? rightTypeMatch[1] : bodyNoCancel;
    let rest = bodyNoCancel.slice(rightType.length).trim();

    let holder = "";
    let amount = "";
    let note = "";
    let isClaimAmount = false;

    const isTransferType = rightType === "소유권이전" || rightType.includes("지분전부이전");
    if (isTransferType) {
      const dealMatch = rest.match(/(거래가액:[\d,]+원)/);
      if (dealMatch) {
        holder = rest.slice(0, dealMatch.index).trim();
        note = dealMatch[1];
      } else {
        holder = rest;
      }
    } else {
      isClaimAmount = /청구금액/.test(rest);
      rest = rest.replace(/청구금액\s*/, "");
      // 괄호 안 숫자(사건번호 "(2025타경4041)" 등)는 채권금액이 아니므로 매칭에서
      // 제외한다 — 괄호 구간을 같은 길이의 안전 문자로 임시 마스킹해 인덱스를
      // 유지한 채 찾고, 실제 표시(holder/note)는 원본 rest에서 그대로 자른다.
      const masked = rest.replace(/\([^)]*\)/g, (m) => "#".repeat(m.length));
      const amountMatch = masked.match(/([\d,]{4,})/);
      amount = amountMatch ? amountMatch[0] : "";
      if (amountMatch && amountMatch.index != null) {
        holder = rest.slice(0, amountMatch.index).trim();
        note = rest.slice(amountMatch.index + amountMatch[0].length).trim();
      } else {
        holder = rest;
        note = "";
      }
    }

    // note에서만 찾으면, 채권금액이 없는 행(예: 압류)은 "(말소기준등기)"
    // 괄호가 amount 분리 로직을 못 타서 note가 아니라 holder 쪽에 그대로
    // 남아 하이라이트를 놓친다(실측: "2025타경512175" 남동세무서장 압류
    // 행, 2026-08-01). rest(분리 전 원문) 전체에서 검사해 위치와 무관하게
    // 항상 잡히게 한다.
    const isBaseline = /말소기준등기/.test(rest) || /말소기준등기/.test(note);
    rows.push({ section, seq, date, rightType, holder, amount, isClaimAmount, note, cancelled, isBaseline });
    block = [];
  };

  for (const line of lines) {
    if (REGISTRY_HEADER_RE.test(line) && block.length > 0) flush();
    block.push(line);
  }
  flush();

  return rows;
}

function RegistryTable({ value }: { value: string }) {
  const text = String(value ?? "").trim();
  if (!text || text === "-" || text === "이상없음") {
    return (
      <div className="rounded-xl border border-border bg-card px-4 py-3 text-[0.82rem] text-emerald-600">
        이상없음
      </div>
    );
  }

  const rows = parseRegistryDetail(text);
  if (rows.length === 0) {
    return (
      <div className="text-[0.82rem] leading-relaxed max-h-40 overflow-y-auto rounded-xl border border-border bg-card px-4 py-3 whitespace-pre-wrap break-words text-red-500 font-semibold">
        {text}
      </div>
    );
  }

  const totalAmount = rows.reduce((sum, row) => {
    if (row.isClaimAmount) return sum;
    const n = Number(row.amount.replace(/,/g, ""));
    return Number.isFinite(n) ? sum + n : sum;
  }, 0);
  const totalClaimAmount = rows.reduce((sum, row) => {
    if (!row.isClaimAmount) return sum;
    const n = Number(row.amount.replace(/,/g, ""));
    return Number.isFinite(n) ? sum + n : sum;
  }, 0);
  const baseline = rows.find((row) => row.isBaseline);
  const isPresumedExtinguished = (row: RegistryRow) => {
    if (row.cancelled || row.isBaseline) return true;
    if (!baseline) return false;
    // 등기 접수일은 YYYY-MM-DD 형식이므로 문자열 비교로 날짜 순서를 판정할 수 있다.
    // 말소기준권리와 그 이후의 담보·집행 권리는 매각으로 소멸하는 것이 원칙이다.
    return row.date >= baseline.date && /근저당|저당|가압류|압류|경매/.test(row.rightType);
  };
  const activeRiskRows = rows.filter(
    (row) =>
      !isPresumedExtinguished(row) &&
      /근저당|저당|가압류|압류|전세권|임차권|경매/.test(row.rightType),
  );
  const presumedExtinguishedRows = rows.filter(
    (row) => !row.cancelled && isPresumedExtinguished(row),
  );

  return (
    <div className={detailTableShellClass()}>
      <div className="grid grid-cols-1 gap-2 border-b border-border/60 bg-secondary/20 p-3 sm:grid-cols-3">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-[0.62rem] font-semibold text-amber-700">말소기준권리</p>
          <p className="mt-0.5 text-[0.76rem] font-bold text-amber-900">{baseline ? `${baseline.date} · ${baseline.rightType}` : "확인 필요"}</p>
          {baseline?.holder && <p className="mt-0.5 truncate text-[0.65rem] text-amber-800/70">{baseline.holder}</p>}
        </div>
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <p className="text-[0.62rem] text-muted-foreground">등기 채권액 합계</p>
          <p className="mt-0.5 text-[0.76rem] font-bold text-foreground">{totalAmount > 0 ? `${totalAmount.toLocaleString("ko-KR")}원` : "금액 미확인"}</p>
          <p className="mt-0.5 text-[0.65rem] text-muted-foreground">
            {totalClaimAmount > 0
              ? `경매 청구금액 ${totalClaimAmount.toLocaleString("ko-KR")}원 별도`
              : "확인된 경매 청구금액 없음"}
          </p>
        </div>
        <div className={`rounded-lg border px-3 py-2 ${activeRiskRows.length > 0 ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
          <p className={`text-[0.62rem] font-semibold ${activeRiskRows.length > 0 ? "text-red-700" : "text-emerald-700"}`}>인수 가능성 확인</p>
          <p className={`mt-0.5 text-[0.76rem] font-bold ${activeRiskRows.length > 0 ? "text-red-800" : "text-emerald-800"}`}>{activeRiskRows.length > 0 ? `${activeRiskRows.length}건 확인 필요` : "확인된 위험 없음"}</p>
          <p className="mt-0.5 truncate text-[0.65rem] text-muted-foreground">
            {activeRiskRows.slice(0, 2).map((row) => row.rightType).join(" · ") ||
              (presumedExtinguishedRows.length > 0 ? `매각으로 소멸 예상 ${presumedExtinguishedRows.length}건` : "표시된 소멸 상태 기준")}
          </p>
        </div>
      </div>
      <div className="border-b border-border/60 bg-amber-50/50 px-3 py-2 text-[0.64rem] leading-relaxed text-amber-800">
        소멸 예상은 말소기준권리와 접수일을 기준으로 한 안내입니다. 경매 청구금액은 등기 채권과 중복될 수 있어 합계에 더하지 않습니다. 최종 인수 여부는 매각물건명세서와 등기사항증명서를 확인해 주세요.
      </div>
      <div className="overflow-x-auto max-h-56 overflow-y-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-card border-b border-border shadow-[0_1px_0_0_var(--border)]">
            <tr>
              <th className={detailTableHeadCellClass}>순서</th>
              <th className={detailTableHeadCellClass}>접수일</th>
              <th className={detailTableHeadCellClass}>권리종류</th>
              <th className={detailTableHeadCellClass}>권리자</th>
              <th className={`${detailTableHeadCellClass} text-right`}>채권금액</th>
              <th className={detailTableHeadCellClass}>비고</th>
              <th className={detailTableHeadCellClass}>소멸</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={i}
                className={`border-t border-border/60 ${
                  row.isBaseline ? "bg-amber-50 dark:bg-amber-950/30" : ""
                }`}
              >
                <td className={detailTableBodyCellClass}>
                  {row.section}({row.seq})
                </td>
                <td className={detailTableBodyCellClass}>{row.date}</td>
                <td className={detailTableBodyCellClass}>
                  <span className={row.isBaseline ? "font-semibold text-amber-700 dark:text-amber-400" : ""}>
                    {row.rightType}
                  </span>
                  {row.isBaseline && (
                    <span className="ml-1 inline-flex px-1.5 py-0.5 text-[0.6rem] font-semibold rounded-sm border border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                      말소기준
                    </span>
                  )}
                </td>
                <td className={detailTableBodyCellClass}>{row.holder || "-"}</td>
                <td className={`${detailTableBodyCellClass} text-right font-semibold`}>
                  {row.isClaimAmount ? (
                    <span className="inline-flex flex-col items-end leading-tight">
                      <span className="text-[0.6rem] font-normal text-muted-foreground">청구금액</span>
                      <span>{row.amount}</span>
                    </span>
                  ) : (
                    row.amount ||
                    (/근저당|가압류/.test(row.rightType) ? (
                      <span className="text-[0.68rem] font-normal text-amber-700">
                        미수집
                      </span>
                    ) : (
                      ""
                    ))
                  )}
                </td>
                <td className={`${detailTableBodyCellClass} whitespace-normal text-muted-foreground`}>
                  {row.note || ""}
                </td>
                <td className={detailTableBodyCellClass}>
                  {row.cancelled ? (
                    <span className="text-primary">소멸</span>
                  ) : isPresumedExtinguished(row) ? (
                    <span className="font-medium text-emerald-700">소멸 예상</span>
                  ) : /근저당|저당|가압류|압류|전세권|임차권|경매/.test(row.rightType) ? (
                    <span className="font-medium text-red-600">확인 필요</span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const headerFieldClass =
  "w-full bg-white/10 border border-white/25 rounded-sm px-3 py-1.5 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/30";

const headerFieldCompactClass =
  "bg-white/10 border border-white/25 rounded-sm px-2 py-0.5 text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-white/30 min-w-[4rem]";

const headerEditableButtonClass =
  "text-left rounded-sm px-1 -mx-1 hover:bg-white/10 transition-colors cursor-text";

function HeaderInlineInput({
  active,
  onActivate,
  onDeactivate,
  value,
  onChange,
  display,
  placeholder,
  title,
  className = "",
  compact = false,
}: {
  active: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  value: string;
  onChange: (value: string) => void;
  display: ReactNode;
  placeholder: string;
  title: string;
  className?: string;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [active]);

  if (active) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onDeactivate}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            onDeactivate();
          }
        }}
        placeholder={placeholder}
        className={compact ? `${headerFieldCompactClass} ${className}` : `${headerFieldClass} ${className}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={onActivate}
      className={`${headerEditableButtonClass} ${className}`}
      title={title}
    >
      {display}
    </button>
  );
}

const BID_THRESHOLD = 20_000_000;

function newCaseAppraisedSuffix(amount: number): string {
  return amount >= BID_THRESHOLD ? "(신건입찰가능)" : "(신건입찰불가)";
}

function minPriceBidSuffix(amount: number): string {
  return amount >= BID_THRESHOLD ? "(입찰가능)" : "(입찰불가)";
}

function parsePreviewNumber(value: string | number | null | undefined): number {
  const n = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function formatAreaWithPyeong(value: string): string {
  const text = value.trim();
  if (!text) return "-";
  const match = text.match(/^([\d,]+(?:\.\d+)?)\s*(?:㎡|m²|m2)?$/i);
  if (!match) return text;
  const squareMeters = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(squareMeters)) return text;
  return `${match[1]}㎡ (${(squareMeters / 3.305785).toFixed(1)}평)`;
}

function formatFieldValue(
  key: keyof UpdateAuctionPayload,
  item: AuctionItem,
  isAdmin: boolean,
): string {
  if (key === "naverPrice") {
    return hasNaverPrice(item.naverPrice) ? fmtEok(item.naverPrice) : "-";
  }
  if (key === "priceDetail") {
    if (!hasNaverPrice(item.naverPrice)) return "-";
    const detail = String(item.priceDetail ?? "").trim();
    return detail || "-";
  }
  if (key === "landShare") {
    const landShare = String(item.landShare ?? "").trim();
    if (!landShare) return "-";
    const sharedArea = isAdmin ? String(item.sharedArea ?? "").trim() : "";
    const formatted = formatAreaWithPyeong(landShare);
    return sharedArea ? `${formatted} (공용 ${sharedArea}㎡)` : formatted;
  }

  const value = item[key as keyof AuctionItem];
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "number") {
    if (key === "totalUnits") return `${fmt(value)}세대`;
    if (key === "builtYear") return `${value}년`;
    if (key === "views") return fmt(value);
    return fmtEok(value);
  }
  if (key === "area") {
    const text = String(value).trim();
    return formatAreaWithPyeong(text);
  }
  return String(value);
}

const PRICE_SUMMARY_ROW_HEIGHT = "h-[4.5rem]";

const PRICE_CARD_SHELL =
  `bg-secondary/40 border border-border rounded-sm px-4 py-3 w-full ${PRICE_SUMMARY_ROW_HEIGHT} flex flex-col justify-between overflow-hidden`;

function priceValueClass(
  value: string,
  accent?: "orange" | "green" | "primary",
): string {
  if (value === "-") return `${SECTION_TEXT} font-bold font-mono leading-snug text-muted-foreground/40`;
  const accentClass =
    accent === "orange"
      ? "text-orange-600"
      : accent === "green"
        ? "text-emerald-600"
        : accent === "primary"
          ? "text-primary"
          : "text-foreground";
  return `${SECTION_TEXT} font-bold font-mono leading-snug ${accentClass}`;
}

function PriceCard({
  label,
  value,
  accent,
  className = "",
  labelAction,
  valueAction,
  valueSlot,
}: {
  label: string;
  value: string;
  accent?: "orange" | "green" | "primary";
  className?: string;
  labelAction?: ReactNode;
  valueAction?: ReactNode;
  valueSlot?: ReactNode;
}) {
  const valueClass = priceValueClass(value, accent);

  return (
    <div className={`${PRICE_CARD_SHELL} ${className}`}>
      {labelAction ? (
        <div
          className={`${LABEL_TEXT} text-muted-foreground flex items-center justify-between gap-2 min-h-[22px]`}
        >
          <span className="truncate">{label}</span>
          <span className="shrink-0">{labelAction}</span>
        </div>
      ) : (
        <p className={`${LABEL_TEXT} text-muted-foreground min-h-[22px]`}>{label}</p>
      )}
      {valueSlot ?? (valueAction ? (
        <div className="flex items-center justify-between gap-2 min-w-0">
          <p className={`${valueClass} truncate`}>{value}</p>
          <span className="shrink-0">{valueAction}</span>
        </div>
      ) : (
        <p className={valueClass}>{value}</p>
      ))}
    </div>
  );
}

const SECONDARY_CARD_SHELL =
  `bg-card border border-border rounded-sm px-4 py-3 w-full ${PRICE_SUMMARY_ROW_HEIGHT} flex flex-col justify-between overflow-hidden`;

function DiffBadge({
  label,
  value,
  positive,
  suffix,
  suffixEligible,
  className = "",
}: {
  label: string;
  value: string;
  positive: boolean;
  suffix?: string;
  suffixEligible?: boolean;
  className?: string;
}) {
  return (
    <div className={`${SECONDARY_CARD_SHELL} ${className}`}>
      <p className={`${LABEL_TEXT} text-muted-foreground truncate`}>{label}</p>
      <div className="flex items-baseline min-w-0">
        <span
          className={`${LIST_TEXT} font-mono font-semibold truncate min-w-0 ${
            value === "-"
              ? "text-muted-foreground/40"
              : positive
                ? "text-emerald-600"
                : "text-red-500"
          }`}
        >
          {value}
        </span>
        {suffix ? (
          <span
            className={`shrink-0 text-[13px] font-medium ${
              suffixEligible ? "text-emerald-600" : "text-orange-600"
            }`}
          >
            {suffix}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const TRADING_COUNT_VALUE = "text-[13px] leading-tight font-mono font-semibold";

function PriceInlineInput({
  active,
  onActivate,
  onDeactivate,
  value,
  onChange,
  display,
  title,
  accent,
  variant = "price",
}: {
  active: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  value: string;
  onChange: (value: string) => void;
  display: string;
  title: string;
  accent?: "orange" | "green" | "primary";
  variant?: "price" | "trading";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const valueClass =
    variant === "trading"
      ? `${TRADING_COUNT_VALUE} ${display === "-" ? "text-muted-foreground/40" : "text-primary"}`
      : priceValueClass(display, accent);

  useEffect(() => {
    if (!active) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [active]);

  if (active) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode={variant === "price" ? "numeric" : "text"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onDeactivate}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            onDeactivate();
          }
        }}
        className={`w-full min-w-0 bg-input-background border border-border rounded-sm px-1.5 py-0.5 shadow-none focus:outline-none focus:ring-2 focus:ring-primary/20 ${valueClass}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={onActivate}
      className={`${priceEditableButtonClass} ${valueClass} truncate block`}
      title={title}
    >
      {display}
    </button>
  );
}

function formatTradingCountDisplay(value: string): string {
  const parts = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => {
      const match = part.match(/(\d+)\s*건$/);
      return !match || Number(match[1]) > 0;
    });
  return parts.length > 0 ? parts.join(", ") : "-";
}

/** "최근 3개년"은 데이터가 있는 아무 3개 연도가 아니라 올해를 포함한
 * 직전 2년(예: 2026년 기준 2024·2025·2026)으로 고정한다 — 예전에는
 * 0건인 최근 연도를 걸러내고 그보다 오래된 연도까지 끌어와 "최근
 * 3개년"이라면서 실제로는 2021·2022·2025처럼 뒤죽박죽 연도가 나왔다
 * (사용자 리포트, 2026-08-05). 데이터가 없는 연도도 0건으로 채워
 * 항상 3개 막대가 나오게 한다. */
function parseTradingCountSeries(value: string, currentYear = new Date().getFullYear()): Array<{ year: number; count: number }> {
  const countByYear = new Map<number, number>();
  for (const match of value.matchAll(/(20\d{2})\s*(\d+)\s*건/g)) {
    const year = Number(match[1]);
    const count = Number(match[2]);
    if (Number.isFinite(year) && Number.isFinite(count)) countByYear.set(year, count);
  }
  if (countByYear.size === 0) return [];
  return [currentYear - 2, currentYear - 1, currentYear].map((year) => ({
    year,
    count: countByYear.get(year) ?? 0,
  }));
}

function TradingCountBadge({
  label,
  value,
  valueSlot,
}: {
  label: string;
  value: string;
  valueSlot?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={SECONDARY_CARD_SHELL}>
      <p className={`${LABEL_TEXT} text-muted-foreground truncate`}>{label}</p>
      {valueSlot ?? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          disabled={value === "-"}
          className={`${TRADING_COUNT_VALUE} text-left w-full ${
            expanded ? "whitespace-normal break-words" : "truncate"
          } ${value === "-" ? "text-muted-foreground/40 cursor-default" : "text-primary cursor-pointer"}`}
          title={value === "-" ? undefined : value}
        >
          {value}
        </button>
      )}
    </div>
  );
}

type DiffDisplay = {
  label: string;
  value: string;
  positive: boolean;
  suffix?: string;
  suffixEligible?: boolean;
};

function PriceColumn({
  priceLabel,
  priceValue,
  accent,
  diff,
  labelAction,
  valueAction,
  valueSlot,
  secondary,
}: {
  priceLabel: string;
  priceValue: string;
  accent?: "orange" | "green" | "primary";
  diff?: DiffDisplay | null;
  labelAction?: ReactNode;
  valueAction?: ReactNode;
  valueSlot?: ReactNode;
  secondary?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 min-w-0 w-full">
      <PriceCard
        label={priceLabel}
        value={priceValue}
        accent={accent}
        labelAction={labelAction}
        valueAction={valueAction}
        valueSlot={valueSlot}
      />
      {secondary}
      {diff ? (
        <DiffBadge
          label={diff.label}
          value={diff.value}
          positive={diff.positive}
          suffix={diff.suffix}
          suffixEligible={diff.suffixEligible}
        />
      ) : null}
    </div>
  );
}

export function AuctionDetailModal({
  item: itemProp,
  onClose,
  onViewHistory,
  editable = false,
  onSaved,
  onDeleted,
  isFavorite = false,
  favoriteBusy = false,
  favoriteMemo = null,
  favoriteCategory = null,
  initialTab = "info",
  onToggleFavorite,
  onAiAnalysisClick,
  onDislike,
  onToggleDislike,
  isDisliked = false,
  dislikeReason = null,
  onReviewed,
  loanRatio = null,
  appraisalRatio = null,
  loanPolicyLabel = null,
  requiredEquity: requiredEquityOverride = null,
  hasBidPlan = null,
  regulatedArea = null,
  incomeLoanLimit = null,
  existingLoanWon = null,
  firstTimeBuyer = false,
  housingCount = null,
  annualNetIncome = null,
  creditScore = null,
  isAdmin = false,
  aiAnalysisLimit,
  aiAnalysisUsed,
  onAiAnalysisUsed,
  coachViewUsername = null,
  viewerRole = null,
  initialShowAssignmentEditor = false,
  extraTab = null,
  floating = false,
}: {
  /** 호출부가 추가로 끼워 넣는 탭(예: 관리자 "재개발물건"의 조사 패널). 있으면 탭 줄 맨 뒤에 나온다. */
  extraTab?: { label: string; content: ReactNode } | null;
  /** 비교 창도 일반 상세창과 같은 레이아웃 크기를 유지하되 더 앞에 표시한다. */
  floating?: boolean;
  item: AuctionItem | null;
  onClose: () => void;
  onViewHistory?: (item: AuctionItem) => void;
  editable?: boolean;
  onSaved?: (item: AuctionItem) => void;
  onDeleted?: (id: string) => void;
  isFavorite?: boolean;
  favoriteBusy?: boolean;
  /** 이 물건의 관심등록 메모(있으면 상세 상단에 표시). */
  favoriteMemo?: string | null;
  /** 이 물건의 현재 관심등록 카테고리(카테고리 변경 팝업 초기 선택값). */
  favoriteCategory?: string | null;
  /** 모달을 열 때 기본으로 보여줄 탭(예: "내 물건"에서 입찰계획을
   * 클릭하면 바로 입찰계획 탭으로). */
  initialTab?: "info" | "ai" | "profit" | "extra";
  onToggleFavorite?: (next: boolean, category?: string | null, memo?: string | null) => Promise<void>;
  onAiAnalysisClick?: (item: AuctionItem) => void;
  onDislike?: (item: AuctionItem) => void;
  /** 싫어요(사유 포함) — 있으면 헤더에 싫어요 버튼이 나온다. next=true면 등록·사유 수정, false면 해제. */
  onToggleDislike?: (next: boolean, reason?: string | null) => Promise<void>;
  isDisliked?: boolean;
  dislikeReason?: string | null;
  onReviewed?: (item: AuctionItem) => void;
  loanRatio?: number | null;
  appraisalRatio?: number | null;
  loanPolicyLabel?: string | null;
  requiredEquity?: number | null;
  /** 이 물건에 실제로 저장된 입찰계획이 있는지(있으면 탭의 "입력 필요"
   * 배지를 숨긴다). 넘기지 않으면 기존처럼 requiredEquity 유무로
   * 대체 판단한다(호출부가 아직 입찰계획 목록을 안 들고 있는 경우). */
  hasBidPlan?: boolean | null;
  regulatedArea?: boolean | null;
  incomeLoanLimit?: number | null;
  existingLoanWon?: number | null;
  firstTimeBuyer?: boolean;
  housingCount?: number | null;
  annualNetIncome?: string | null;
  creditScore?: string | null;
  isAdmin?: boolean;
  aiAnalysisLimit?: number;
  aiAnalysisUsed?: number;
  onAiAnalysisUsed?: () => void;
  /** 코치(관리자)가 과제 검토 목록에서 물건번호를 눌러 들어온 경우 이
   * 수강생의 아이디 — ProfitCalculatorPanel에 그대로 전달해 본인이
   * 아니라 이 수강생의 입찰계획·제출 과제를 읽기 전용으로 보여준다
   * (사용자 요청, 2026-08-07). */
  coachViewUsername?: string | null;
  /** 보고 있는 회원의 등급 — 수강생(student) 이하는 "등기·임차인 정보"
   * 섹션을 볼 수 없다(사용자 요청, 2026-08-08). */
  viewerRole?: UserRole | null;
  /** "내 물건 > 과제제출"의 "물건 상세에서 수정"으로 들어온 경우 true —
   * ProfitCalculatorPanel의 과제제출 편집 패널을 진입 즉시 펼쳐 보여준다
   * (사용자 요청, 2026-08-15). */
  initialShowAssignmentEditor?: boolean;
}) {
  // 호스트가 onSaved로 새 item을 내려주지 않아도(예: 재개발물건 탭) 업데이트 버튼(호가·임차현황)의 결과가 바로 보이도록
  // 방금 다시 불러온 최신 item을 따로 들고 있는다. 호스트가 새 item을 내려주면 그쪽을 따른다.
  const [itemOverride, setItemOverride] = useState<AuctionItem | null>(null);
  useEffect(() => {
    setItemOverride(null);
  }, [itemProp]);
  const item = itemOverride && itemProp && itemOverride.id === itemProp.id ? itemOverride : itemProp;
  const tenantRefreshRef = useRef<((auto: boolean) => Promise<void>) | null>(null);
  // 임차인·점유 현황이 없는 물건 상세를 열면(누구든, 서버가 컨설팅수강생 이상만 허용) 자동으로 한 번 조회한다. 값이 올라와 있으면 채워지고, 없으면 그대로 둔다.
  useEffect(() => {
    if (!item?.id || !(isTenantDetailPending(item.tenantDetail) || isChangedStale(item)) || !item.link?.trim()) return;
    if (!shouldAutoRefreshTenant(item.id)) return;
    const timer = setTimeout(() => void tenantRefreshRef.current?.(true), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);
  // "등기·임차인 정보" 섹션을 수강생 이하 등급에게 숨길지는 관리자가
  // 토글로 켜고 끌 수 있다(사용자 요청, 2026-08-08). 기본값(true)은
  // 기존 하드코딩 동작과 동일 — 설정 조회가 끝나기 전까지는 안전한
  // 기본값(숨김)으로 렌더링해 잠깐이라도 보였다 사라지는 깜빡임을
  // 방지한다.
  const [hideRegistryTenantForStudents, setHideRegistryTenantForStudents] = useState(true);
  useEffect(() => {
    fetchSiteSettings()
      .then((settings) => setHideRegistryTenantForStudents(settings.hideRegistryTenantForStudents))
      .catch(() => {
        // 설정 조회 실패 — 안전한 기본값(숨김) 유지.
      });
  }, []);

  const [form, setForm] = useState<UpdateAuctionPayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [favoriteSaving, setFavoriteSaving] = useState(false);
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);
  const [favoriteCategories, setFavoriteCategories] = useState<string[]>([]);
  const [favoriteCategoriesLoading, setFavoriteCategoriesLoading] = useState(false);
  const [newFavoriteCategory, setNewFavoriteCategory] = useState("");
  const [favoriteMemoDraft, setFavoriteMemoDraft] = useState("");
  const [favoriteCategoryDraft, setFavoriteCategoryDraft] = useState<string | null>(null);
  // 모달 바깥에서 드래그를 시작/종료했는지 판별하기 위한 ref들 —
  // 컴포넌트 하단의 `if (!item...) return null` 조기 반환보다 먼저
  // 선언해야 한다(hooks는 조건부로 호출될 수 없음). 이전에 return 문
  // 뒤에 둬서 item이 null→값 있음으로 바뀔 때 훅 호출 순서가 달라져
  // "Application error: a client-side exception" 크래시가 났었다
  // (사용자 리포트, 2026-08-04).
  const backdropMouseDownRef = useRef(false);
  useEffect(() => {
    if (itemProp?.id) addRecentAuction(itemProp.id);
  }, [itemProp?.id]);
  const contentRef = useRef<HTMLDivElement>(null);
  const pickerMouseDownRef = useRef(false);
  const pickerContentRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [tenantRefreshBusy, setTenantRefreshBusy] = useState(false);
  const [tenantRefreshMessage, setTenantRefreshMessage] = useState("");
  const [dislikeDialogOpen, setDislikeDialogOpen] = useState(false);
  const [dislikeDraft, setDislikeDraft] = useState("");
  const [dislikeBusy, setDislikeBusy] = useState(false);
  const [dislikeError, setDislikeError] = useState("");
  const [naverRefreshBusy, setNaverRefreshBusy] = useState(false);
  const [naverRefreshMessage, setNaverRefreshMessage] = useState("");
  const [referenceLinks, setReferenceLinks] = useState<AuctionReferenceLink[]>([]);
  const [editingHeader, setEditingHeader] = useState<HeaderEditKey | null>(null);
  const [editingPrice, setEditingPrice] = useState<PriceEditKey | null>(null);
  // 전체 편집모드(editable)가 아닌 화면(예: 홈 "추천 물건" 미리보기)에서도
  // 관리자는 메모만큼은 바로 수정할 수 있어야 한다(사용자 요청,
  // 2026-08-01) — 전체 폼을 편집모드로 바꾸지 않고 메모 칸만 인라인으로
  // 수정 가능하게 별도 토글을 둔다.
  const [memoInlineEditing, setMemoInlineEditing] = useState(false);
  const [memoInlineSaving, setMemoInlineSaving] = useState(false);
  const [addressCopied, setAddressCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<"info" | "ai" | "profit" | "extra">("info");
  const [cachedAnalysis, setCachedAnalysis] = useState<AuctionAnalysisResult | null>(null);
  const auctionNoInputRef = useRef<HTMLInputElement>(null);
  const addressInputRef = useRef<HTMLTextAreaElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const modalHistoryTokenRef = useRef(`auction-detail-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const historyCleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopEditingHeader = () => setEditingHeader(null);
  const stopEditingPrice = () => setEditingPrice(null);

  const activateHeaderEdit = (key: HeaderEditKey) => {
    setEditingPrice(null);
    setEditingHeader(key);
  };

  const activatePriceEdit = (key: PriceEditKey) => {
    setEditingHeader(null);
    setEditingPrice(key);
  };

  useEffect(() => {
    if (!item) return;
    setForm(toFormState(item));
    setError("");
    setEditingHeader(null);
    setEditingPrice(null);
    setActiveTab(initialTab);
    setCachedAnalysis(null);
    setNaverRefreshMessage("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  // 물건 상세 우측 "외부 참고링크"(부동산플래닛/네이버부동산/
  // 네이버지도/다음지도, 사용자 요청 2026-08-10: "탱크옥션처럼 우측에
  // 배치해서 물건별로" → "모든 용도에 해당하는 네이버지도 다음지도도
  // 넣어줘"). 네이버지도/다음지도는 주소 텍스트 검색이라 좌표 없이도
  // 백엔드가 항상 즉시 내려준다. 부동산플래닛/네이버부동산은 좌표
  // (VWorld 지오코딩)가 캐싱돼 있어야만 포함되는데, 백엔드(Railway,
  // 해외 리전)는 VWorld API에 직접 연결하지 못해(기존 부가세계산기/
  // 매도분석 지도와 동일 이슈) 캐싱 전에는 빠져 있다 — 그 경우
  // "부동산플래닛" 라벨이 없는지로 판단해 프론트가 Vercel(서울 리전)
  // 라우트로 직접 지오코딩한 뒤 기존 목록에 이어붙이고 캐싱해준다.
  useEffect(() => {
    if (!item?.id) {
      setReferenceLinks([]);
      return;
    }
    let cancelled = false;
    fetchAuctionReferenceLinks(item.id)
      .then(async (links) => {
        if (cancelled) return;
        setReferenceLinks(links);
        if (links.some((l) => l.label === "부동산플래닛") || !item.address?.trim()) return;

        const coord = await fetchVatAddressCoord(item.address).catch(() => null);
        if (cancelled || !coord) return;
        const lat = Number(coord.y);
        const lng = Number(coord.x);
        const usage = item.usage ?? "";
        const { path, filter } = /빌라|연립|다세대|다가구|도시형생활주택/.test(usage)
          ? { path: "houses", filter: "VL:JWJT:DDDGG:SGJT:HOJT" }
          : /아파트|오피스텔/.test(usage)
            ? { path: "complexes", filter: "APT:OPST" }
            : { path: "offices", filter: "SG:SMS:GJCG:GM:TJ:APTHGJ" };
        setReferenceLinks((prev) => [
          ...prev,
          {
            label: "부동산플래닛",
            url: `https://www.bdsplanet.com/map/realprice_map.ytp?s_area_lat=${lat}&s_area_lng=${lng}&s_area_zoom=19&use=true&utm_campaign=share`,
          },
          {
            label: "네이버부동산",
            url: `https://new.land.naver.com/${path}?ms=${lat},${lng},16&a=${filter}&e=RETAIL`,
          },
        ]);
        void saveVatBuildingInfo(item.id, { latitude: lat, longitude: lng });
      })
      .catch(() => {
        if (!cancelled) setReferenceLinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [item?.id, item?.address]);

  // Push a history entry when the modal opens so mobile "back" closes the
  // modal instead of navigating past the list page that opened it.
  useEffect(() => {
    if (!item) return;
    if (historyCleanupTimerRef.current) {
      clearTimeout(historyCleanupTimerRef.current);
      historyCleanupTimerRef.current = null;
    }
    const token = modalHistoryTokenRef.current;
    if (window.history.state?.auctionDetailModal !== token) {
      window.history.pushState({ ...window.history.state, auctionDetailModal: token }, "");
    }

    const onPopState = () => {
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      window.removeEventListener("popstate", onPopState);
      // React 개발 모드의 effect 재실행에서는 정리를 취소해 뒤로 가기 이벤트가 새 팝업을 닫지 않게 한다.
      historyCleanupTimerRef.current = setTimeout(() => {
        if (window.history.state?.auctionDetailModal === token) window.history.back();
        historyCleanupTimerRef.current = null;
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  useEffect(() => {
    if (editingHeader === "auctionNo") {
      auctionNoInputRef.current?.focus();
      auctionNoInputRef.current?.select();
    }
    if (editingHeader === "address") {
      addressInputRef.current?.focus();
      addressInputRef.current?.select();
    }
  }, [editingHeader]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [item, onClose]);

  const preview = useMemo(() => {
    if (!item || !form) return null;
    return { ...item, ...toPayload(form) };
  }, [item, form]);

  if (!item || !form || !preview) return null;

  const naverPrice = parsePreviewNumber(form.naverPrice);
  const minPrice = parsePreviewNumber(form.minPrice);
  const appraisedValue = parsePreviewNumber(form.appraisedValue);
  const failureRate = getFailureRateRatio(minPrice, appraisedValue);
  const isNewCase = failureRate === 100;
  const requiredEquity =
    requiredEquityOverride ??
    (loanRatio != null ? Math.ceil(minPrice * (1 - loanRatio)) : null);
  const salePriceRaw = form.salePrice;
  const salePrice =
    salePriceRaw == null || String(salePriceRaw).trim() === ""
      ? null
      : parsePreviewNumber(salePriceRaw);
  const naverId = String(form.naverId ?? item.naverId ?? "").trim();
  const hasNaver = hasNaverPrice(naverPrice);
  const naverPriceFloorLabel =
    item.naverPriceFloorLabel ?? (item.naverPriceFloor != null ? `${item.naverPriceFloor}층` : null);
  const naverPriceDisplay = hasNaver
    ? `${fmtEok(naverPrice)}${naverPriceFloorLabel ? ` (${naverPriceFloorLabel})` : ""}`
    : "-";

  const d1 =
    hasNaver && salePrice != null ? diff(naverPrice, salePrice) : null;
  const d2 = hasNaver ? diff(naverPrice, minPrice) : null;
  const d3 = hasNaver ? diff(naverPrice, appraisedValue) : null;
  const tradingSeries = parseTradingCountSeries(String(preview.tradingCount ?? ""));
  const tradingTotal = tradingSeries.reduce((sum, item) => sum + item.count, 0);
  const maxTradingCount = Math.max(1, ...tradingSeries.map((item) => item.count));
  const missingDiff = {
    value: "-",
    positive: true,
    suffixEligible: false as const,
  };
  const priceMargin =
    hasNaver && minPrice > 0
      ? {
          value:
            naverPrice >= minPrice
              ? `호가보다 ${fmtEok(naverPrice - minPrice)} 낮음`
              : `호가보다 ${fmtEok(minPrice - naverPrice)} 높음`,
          detail: `네이버 호가 ${naverPriceDisplay} · 최저가 ${fmtEok(minPrice)}`,
        }
      : {
          value: "확인 필요",
          detail: !hasNaver ? "네이버 호가 정보 없음" : "최저가 정보 없음",
        };
  const equitySummary =
    requiredEquity != null && requiredEquity >= 0
      ? {
          value: formatWonShort(requiredEquity),
          detail: loanPolicyLabel
            ? housingLoanLabel(loanPolicyLabel, firstTimeBuyer)
            : "회원 조건을 반영한 예상 금액",
        }
      : {
          value: "확인 필요",
          detail: "적용 가능한 대출정책 정보 없음",
        };
  const rights = rightsSummary(cachedAnalysis, false);
  const bidSchedule = bidDateSummary(form.bidDate, preview.caseState);
  /** 낙찰 전에 취하·변경 등으로 빠진 사건 — 입찰일·진행 내역을 진행 중처럼 보이지 않게 한다. */
  const offState = (salePrice ?? 0) > 0 ? null : offAuctionState(preview.caseState);

  const setField = (key: keyof UpdateAuctionPayload, value: string) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const rawPriceFormValue = (key: PriceEditKey): string => {
    const v = form[key];
    if (v == null) return "";
    return String(v);
  };

  const renderPriceField = (
    key: PriceEditKey,
    display: string,
    options?: {
      accent?: "orange" | "green" | "primary";
      title?: string;
      variant?: "price" | "trading";
    },
  ) => (
    <PriceInlineInput
      active={editingPrice === key}
      onActivate={() => activatePriceEdit(key)}
      onDeactivate={stopEditingPrice}
      value={rawPriceFormValue(key)}
      onChange={(v) => setField(key, v)}
      display={display}
      title={options?.title ?? "클릭하여 수정"}
      accent={options?.accent}
      variant={options?.variant}
    />
  );

  // 저장 성공 여부를 알려줘야(반환값) 호출하는 쪽(메모 인라인 편집 등)이 실패 시 편집 모드를 계속 열어 둘 수 있다
  // — 전에는 실패해도 항상 성공한 것처럼 편집창을 닫아버려서, 저장이 안 됐는데도 사용자 눈에는 "메모가 사라짐"으로 보였다.
  const handleSave = async (): Promise<boolean> => {
    setSaving(true);
    setError("");
    try {
      const saved = await updateAuction(item.id, toPayload(form));
      setForm(toFormState(saved));
      onSaved?.(saved);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장에 실패했습니다.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  /** 이 물건 하나만 다시 크롤링해서 네이버 호가를 최신화한다(관리자 전용,
   * 사용자 요청 2026-08-09: "해당 물건에 대한 호가 크롤링을 다시해서
   * 최신정보로 호가를 업데이트해서 물건 가져올때처럼 로직에 적용"). 물건을
   * 처음 수집할 때와 동일하게 /crawler/start(v3)를 이 물건의 link 하나만
   * 대상으로 호출한다 — 층수 매칭 등 기존 매핑 로직을 그대로 재사용하기
   * 위해 별도 경량 API를 새로 만들지 않았다. v3 크롤러는 Railway 서버가
   * 자체적으로 Python 워커를 띄워 백그라운드로 처리하므로(관리자 PC를
   * 켜둘 필요 없음), 완료될 때까지 상태를 몇 초 간격으로 폴링한 뒤 최신
   * 물건 데이터를 다시 불러온다. */
  const handleRefreshNaverPrice = async () => {
    if (!preview.link?.trim()) {
      setNaverRefreshMessage("이 물건에 원본 링크가 없어 재크롤링할 수 없습니다.");
      return;
    }
    setNaverRefreshBusy(true);
    setNaverRefreshMessage("호가 크롤링을 요청했습니다...");
    try {
      await crawlerStart({ urls: [preview.link], crawlerVersion: "v3" });
      let settled = false;
      for (let i = 0; i < 30; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          const status = await fetchCrawlerStatus();
          if (status.phase !== "crawling" && status.phase !== "starting" && status.phase !== "collecting") {
            settled = true;
            break;
          }
        } catch {
          // 상태 조회 실패는 무시하고 계속 폴링
        }
      }
      const [updated] = await fetchAuctionsByIds([item.id]);
      if (updated) {
        setForm(toFormState(updated));
        setItemOverride(updated);
        onSaved?.(updated);
      }
      setNaverRefreshMessage(settled ? "완료: 최신 호가로 업데이트했습니다." : "완료까지 오래 걸리고 있습니다. 잠시 후 다시 확인해 주세요.");
    } catch (err) {
      setNaverRefreshMessage(err instanceof Error ? err.message : "호가 업데이트에 실패했습니다.");
    } finally {
      setNaverRefreshBusy(false);
    }
  };

  // 임차인·점유 현황이 아직 없는 물건을 이 물건만 다시 크롤링해 채운다(관리자 전용).
  const handleRefreshTenant = async (auto = false) => {
    if (!preview.link?.trim()) {
      if (!auto) setTenantRefreshMessage("이 물건에 원본 링크가 없어 재크롤링할 수 없습니다.");
      return;
    }
    if (auto) {
      // 자동 조회(누구나): 서버가 대신 크롤링을 시작하고, 여기서는 그 물건이 채워질 때까지만 지켜본다. 결과 문구는 관리자에게만 보인다.
      markTenantAutoTried(item.id, true);
      if (isAdmin) setTenantRefreshMessage("임차인·점유 현황 확인 중...");
      try {
        const res = await requestTenantRefresh(item.id);
        if (!res.started) {
          if (res.reason === "busy") markTenantAutoTried(item.id, false);
          setTenantRefreshMessage("");
          return;
        }
        const before = `${item.caseState ?? ""}|${item.bidDate ?? ""}|${item.tenantDetail ?? ""}|${item.updatedAt ?? ""}`;
        for (let i = 0; i < 15; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 4000));
          const [updated] = await fetchAuctionsByIds([item.id]);
          const after = updated ? `${updated.caseState ?? ""}|${updated.bidDate ?? ""}|${updated.tenantDetail ?? ""}|${updated.updatedAt ?? ""}` : before;
          if (updated && (after !== before || (isTenantDetailPending(item.tenantDetail) && !isTenantDetailPending(updated.tenantDetail)))) {
            setForm(toFormState(updated));
            setItemOverride(updated);
            onSaved?.(updated);
            break;
          }
        }
      } catch {
        // 권한이 없거나 서버가 거절해도 조용히 넘어간다(같은 물건은 6시간 동안 다시 시도하지 않는다).
      } finally {
        setTenantRefreshMessage("");
      }
      return;
    }
    setTenantRefreshBusy(true);
    setTenantRefreshMessage("임차인·점유 현황 조회를 요청했습니다...");
    try {
      await crawlerStart({ urls: [preview.link], crawlerVersion: "v3" });
      let settled = false;
      for (let i = 0; i < 30; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          const status = await fetchCrawlerStatus();
          if (status.phase !== "crawling" && status.phase !== "starting" && status.phase !== "collecting") {
            settled = true;
            break;
          }
        } catch {
          // 상태 조회 실패는 무시하고 계속 폴링
        }
      }
      const [updated] = await fetchAuctionsByIds([item.id]);
      if (updated) {
        setForm(toFormState(updated));
        setItemOverride(updated);
        onSaved?.(updated);
      }
      const filled = updated ? !isTenantDetailPending(updated.tenantDetail) : false;
      if (auto) {
        // 자동 조회: 값이 올라왔으면 화면이 바로 채워지고, 없으면 조용히 그대로 둔다.
        setTenantRefreshMessage("");
      } else {
        setTenantRefreshMessage(
          filled
            ? "완료: 임차인·점유 현황을 업데이트했습니다."
            : settled
              ? "조회는 끝났지만 아직 임차인·점유 현황이 올라오지 않았습니다."
              : "완료까지 오래 걸리고 있습니다. 잠시 후 다시 확인해 주세요.",
        );
      }
    } catch (err) {
      if (auto) {
        // 다른 조회가 진행 중이거나 크롤러가 꺼져 있으면 조용히 포기하고, 다음에 열 때 다시 시도하도록 표시를 지운다.
        markTenantAutoTried(item.id, false);
        setTenantRefreshMessage("");
      } else {
        setTenantRefreshMessage(err instanceof Error ? err.message : "임차인·점유 현황 업데이트에 실패했습니다.");
      }
    } finally {
      setTenantRefreshBusy(false);
    }
  };
  tenantRefreshRef.current = handleRefreshTenant;

  const handleDelete = async () => {
    const label = item.auctionNo || item.address || "이 물건";
    if (!window.confirm(`${label}을(를) 삭제할까요?`)) return;

    setDeleting(true);
    setError("");
    try {
      await deleteAuction(item.id);
      onDeleted?.(item.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제에 실패했습니다.");
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (!onToggleFavorite) return;
    // 신규 등록과 기존 관심물건의 카테고리 변경에 같은 선택창을 사용한다.
    // 관심 상태에서 버튼을 눌렀다고 즉시 해제하지 않고 분류를 다시 고를 수
    // 있게 하며, 해제는 선택창 안의 별도 동작으로 제공한다.
    setFavoritePickerOpen(true);
    setNewFavoriteCategory("");
    // 관리자는 물건 메모와 관심 메모가 하나다.
    setFavoriteMemoDraft(isAdmin ? String(form?.memo ?? "") : favoriteMemo ?? "");
    setFavoriteCategoryDraft(favoriteCategory ?? null);
    setFavoriteCategoriesLoading(true);
    try {
      setFavoriteCategories(await fetchFavoriteCategories());
    } catch {
      setFavoriteCategories([]);
    } finally {
      setFavoriteCategoriesLoading(false);
    }
  };

  const removeFavoriteFromPicker = async () => {
    if (!onToggleFavorite) return;
    setFavoriteSaving(true);
    setError("");
    try {
      await onToggleFavorite(false);
      setFavoritePickerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "관심물건 처리에 실패했습니다.");
    } finally {
      setFavoriteSaving(false);
    }
  };

  const confirmAddFavorite = async () => {
    if (!onToggleFavorite) return;
    setFavoriteSaving(true);
    setError("");
    try {
      if (isAdmin) {
        // 고치지 않았으면 null로 보내 저장된 메모를 건드리지 않는다.
        const next = favoriteMemoDraft.trim();
        const changed = next !== String(form?.memo ?? "").trim();
        await onToggleFavorite(true, favoriteCategoryDraft, changed ? next : null);
        if (changed && item) {
          setField("memo", next);
          onSaved?.({ ...item, memo: next });
        }
      } else {
        await onToggleFavorite(true, favoriteCategoryDraft, favoriteMemoDraft.trim() || null);
      }
      setFavoritePickerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "관심물건 처리에 실패했습니다.");
    } finally {
      setFavoriteSaving(false);
    }
  };

  const addFavoriteCategory = async () => {
    const name = newFavoriteCategory.trim();
    if (!name) return;
    setFavoriteSaving(true);
    setError("");
    try {
      const created = await createFavoriteCategory(name);
      setFavoriteCategories((prev) => Array.from(new Set([...prev, created])).sort((a, b) => a.localeCompare(b, "ko")));
      setNewFavoriteCategory("");
      setFavoriteCategoryDraft(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "카테고리를 추가하지 못했습니다.");
    } finally {
      setFavoriteSaving(false);
    }
  };

  const favoriteDisabled = favoriteBusy || favoriteSaving;

  return (
    <div
      className={floating ? "fixed inset-0 z-[120] flex items-start justify-center p-0 sm:p-6 overflow-y-auto sm:items-center sm:overflow-hidden" : "fixed inset-0 z-[100] flex items-start justify-center p-0 sm:p-6 overflow-y-auto sm:items-center sm:overflow-hidden"}
      onMouseDown={(e) => {
        backdropMouseDownRef.current = !contentRef.current?.contains(e.target as Node);
      }}
      onMouseUp={(e) => {
        if (backdropMouseDownRef.current && !contentRef.current?.contains(e.target as Node)) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      {!floating && <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" />}

      <div
        ref={contentRef}
        className={`relative flex min-h-screen w-full flex-col ${editable ? "max-w-4xl" : "max-w-[1320px]"} sm:h-[calc(100dvh-3rem)] sm:min-h-0 bg-card border-0 sm:border border-border rounded-none sm:rounded-xl shadow-2xl overflow-hidden`}
        style={{ fontFamily: "'Noto Sans KR', sans-serif" }}
      >
        <div className="hidden sm:flex sm:sticky sm:top-0 z-10 h-14 bg-white border-b border-border px-4 sm:px-5 items-center gap-4">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ChevronLeft size={16} />
            <span>목록으로</span>
          </button>
          <div className="w-px h-5 bg-border shrink-0" />
          <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0 flex-1">
            <span className="hover:text-foreground cursor-pointer shrink-0">물건검색</span>
            <ChevronRight size={12} className="shrink-0" />
            <span className="font-mono font-medium text-foreground truncate">
              {(editable ? form.auctionNo : preview.auctionNo) || "경매번호 없음"}
            </span>
            {preview.court && (
              <span className="text-muted-foreground shrink-0">({preview.court})</span>
            )}
            <CaseStateBadge caseState={preview.caseState} />
            {preview.isUpdated && <UpdatedBadge />}
            {isAdmin && item && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-sm font-bold text-sky-800" title="수집 시점의 누적 조회수(관리자 전용)">
                <Eye size={15} />조회 {(item.views ?? 0).toLocaleString("ko-KR")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!editable && onToggleFavorite && (
              <button
                type="button"
                onClick={handleToggleFavorite}
                disabled={favoriteDisabled}
                aria-label={isFavorite ? "관심물건 카테고리/메모 변경" : "관심등록"}
                title={isFavorite ? "관심물건 카테고리/메모 변경" : "관심등록"}
                className={
                  isFavorite
                    ? "h-8 w-8 flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
                    : "h-8 px-3 flex items-center gap-1.5 rounded-lg text-xs border border-border text-muted-foreground hover:bg-secondary transition-colors disabled:opacity-50"
                }
              >
                <Heart size={isFavorite ? 18 : 14} className={isFavorite ? "fill-current" : ""} />
                {!isFavorite && <span>관심등록</span>}
              </button>
            )}
            {!editable && onToggleDislike && (
              <button
                type="button"
                onClick={() => {
                  setDislikeDraft(dislikeReason ?? "");
                  setDislikeError("");
                  setDislikeDialogOpen(true);
                }}
                aria-label={isDisliked ? "싫어요 사유 수정·해제" : "싫어요"}
                title={isDisliked ? `싫어요${dislikeReason ? `: ${dislikeReason}` : ""}` : "싫어요 (사유 입력)"}
                className={
                  isDisliked
                    ? "h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-xs border border-slate-700 bg-slate-700 text-white hover:bg-slate-600 transition-colors"
                    : "h-8 px-3 flex items-center gap-1.5 rounded-lg text-xs border border-border text-muted-foreground hover:bg-secondary transition-colors"
                }
              >
                <ThumbsDown size={14} className={isDisliked ? "fill-current" : ""} />
                <span>{isDisliked ? "싫어요" : "싫어요"}</span>
              </button>
            )}
            {dislikeDialogOpen && onToggleDislike && typeof document !== "undefined" && createPortal(
              <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/40 p-4" onMouseDown={() => setDislikeDialogOpen(false)}>
                <div className="w-full max-w-md rounded-xl bg-card p-5 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
                  <p className="text-sm font-bold text-foreground">싫어요 {isDisliked ? "사유 수정" : "등록"}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.auctionNo} · 왜 싫은지 적어 두면 목록에서 함께 보입니다.</p>
                  <textarea
                    value={dislikeDraft}
                    onChange={(e) => setDislikeDraft(e.target.value)}
                    rows={4}
                    placeholder="사유 (예: 선순위 임차인 대항력, 가격 메리트 없음, 위치 불리 등)"
                    className="mt-3 w-full resize-none rounded-lg border border-border bg-background p-2.5 text-sm outline-none focus:border-primary"
                    autoFocus
                  />
                  {dislikeError && <p className="mt-2 text-xs text-red-600">{dislikeError}</p>}
                  <div className="mt-3 flex items-center justify-end gap-2">
                    {isDisliked && (
                      <button
                        type="button"
                        disabled={dislikeBusy}
                        onClick={async () => {
                          setDislikeBusy(true);
                          setDislikeError("");
                          try {
                            await onToggleDislike(false);
                            setDislikeDialogOpen(false);
                          } catch (err) {
                            setDislikeError(err instanceof Error ? err.message : "싫어요 해제에 실패했습니다.");
                          } finally {
                            setDislikeBusy(false);
                          }
                        }}
                        className="mr-auto rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-secondary disabled:opacity-50"
                      >
                        싫어요 해제
                      </button>
                    )}
                    <button type="button" onClick={() => setDislikeDialogOpen(false)} className="rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-secondary">
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={dislikeBusy}
                      onClick={async () => {
                        setDislikeBusy(true);
                        setDislikeError("");
                        try {
                          await onToggleDislike(true, dislikeDraft);
                          setDislikeDialogOpen(false);
                        } catch (err) {
                          setDislikeError(err instanceof Error ? err.message : "싫어요 등록에 실패했습니다.");
                        } finally {
                          setDislikeBusy(false);
                        }
                      }}
                      className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-50"
                    >
                      {isDisliked ? "사유 저장" : "싫어요 등록"}
                    </button>
                  </div>
                </div>
              </div>,
              document.body,
            )}
            {!editable && preview.link && (
              <a
                href={preview.link}
                target="_blank"
                rel="noreferrer"
                className="h-8 px-3 flex items-center gap-1.5 rounded-lg text-xs text-muted-foreground hover:bg-secondary border border-border transition-colors"
              >
                <ExternalLink size={14} />
                <span>경매지정보</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-sm hover:bg-secondary transition-colors shrink-0"
              aria-label="닫기"
            >
              <X size={18} className="text-muted-foreground" />
            </button>
          </div>
        </div>

        {!editable && ((!isAdmin && isFavorite && favoriteMemo) || isDisliked) && (
          <div className="border-b border-primary/15 bg-primary/[0.06] px-4 py-2.5 sm:px-5 space-y-1.5">
            {!isAdmin && isFavorite && favoriteMemo && (
              <div className="flex items-start gap-2">
                <Heart size={14} className="mt-0.5 shrink-0 fill-current text-primary" />
                <p className="text-xs text-foreground whitespace-pre-wrap break-words">
                  <span className="font-semibold text-primary">메모</span> · {favoriteMemo}
                </p>
              </div>
            )}
            {isDisliked && (
              <div className="flex items-start gap-2">
                <ThumbsDown size={14} className="mt-0.5 shrink-0 fill-current text-rose-500" />
                <p className="text-xs text-foreground whitespace-pre-wrap break-words">
                  <span className="font-semibold text-rose-600">싫어요</span>
                  {dislikeReason ? ` · ${dislikeReason}` : ""}
                </p>
              </div>
            )}
          </div>
        )}

        <div
          className={`flex-1 min-h-0 max-h-[100vh] overflow-y-auto sm:max-h-none ${editable ? "" : "sm:flex sm:items-start"}`}
          style={{ backgroundColor: "#f4f6f9" }}
        >
        <div className="flex-1 min-w-0">
          {/* 메모·매도분석 신호는 물건 유형 줄 위쪽에 항상 보여 준다(사용자 요청 2026-10-31). */}
          {!editable && (preview.memo?.trim() || isAdmin || preview.resaleMatchTier) && (
            <div className="bg-card px-5 pt-4">
            {(preview.memo?.trim() || isAdmin) && (
              <div className="mb-3 rounded-sm border border-amber-200/80 bg-amber-50/50 px-4 py-3">
                {editable ? (
                  <textarea
                    rows={3}
                    value={String(form.memo ?? "")}
                    onChange={(e) => setField("memo", e.target.value)}
                    placeholder="메모 입력"
                    className={`w-full ${LIST_TEXT} bg-input-background border border-border rounded-sm px-3 py-2 text-foreground resize-y focus:outline-none focus:ring-2 focus:ring-primary/20`}
                  />
                ) : isAdmin && memoInlineEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      autoFocus
                      value={String(form.memo ?? "")}
                      onChange={(e) => setField("memo", e.target.value)}
                      placeholder="메모 입력"
                      className={`w-full ${LIST_TEXT} bg-input-background border border-border rounded-sm px-3 py-2 text-foreground resize-y focus:outline-none focus:ring-2 focus:ring-primary/20`}
                    />
                    {error && (
                      <p className="text-xs text-destructive">저장 실패: {error}</p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={memoInlineSaving}
                        onClick={async () => {
                          setMemoInlineSaving(true);
                          try {
                            const ok = await handleSave();
                            if (ok) setMemoInlineEditing(false);
                          } finally {
                            setMemoInlineSaving(false);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-semibold rounded-sm bg-primary text-primary-foreground disabled:opacity-50"
                      >
                        {memoInlineSaving ? "저장 중..." : "저장"}
                      </button>
                      <button
                        type="button"
                        disabled={memoInlineSaving}
                        onClick={() => {
                          setField("memo", preview.memo ?? "");
                          setMemoInlineEditing(false);
                        }}
                        className="px-3 py-1.5 text-xs font-medium border border-border rounded-sm hover:bg-secondary disabled:opacity-50"
                      >
                        취소
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={`${LIST_TEXT} text-foreground whitespace-pre-wrap break-words`}>
                        {preview.memo?.trim() ? preview.memo : isDisliked ? "" : "메모 없음"}
                      </p>
                      {isDisliked && (
                        <p className={`${LIST_TEXT} ${preview.memo?.trim() ? "mt-2 border-t border-amber-300/60 pt-2" : ""} flex items-start gap-1.5 whitespace-pre-wrap break-words text-rose-600`}>
                          <ThumbsDown size={14} className="mt-0.5 shrink-0 fill-current" />
                          <span>
                            <span className="font-semibold">싫어요</span>
                            {dislikeReason ? ` — ${dislikeReason}` : ""}
                          </span>
                        </p>
                      )}
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setMemoInlineEditing(true)}
                        className="shrink-0 text-xs font-medium text-primary hover:underline"
                      >
                        수정
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {preview.resaleMatchTier && (
              <div className="mb-3 rounded-sm border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="text-xs font-bold text-emerald-800">
                  매도분석: 매도(재판매) 추정됨 — 등급 {preview.resaleMatchTier}
                  {preview.resaleMatchScore != null ? ` (점수 ${preview.resaleMatchScore})` : ""}
                </p>
                <p className="text-[0.68rem] text-emerald-800/70 mt-0.5">
                  국토부 실거래가와 대조해 낙찰자가 이 물건을 되판 것으로 추정됩니다. 관리자에게만
                  표시되는 내부 검증 중인 신호입니다.
                </p>
              </div>
            )}
            </div>
          )}
          <div className="hidden flex-col items-start gap-2 bg-card px-5 pt-5 sm:flex">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                {preview.usage || preview.propType}
              </span>
              {!editable && preview.specialNote?.trim() && preview.specialNote.trim() !== "없음" && (
                <span className="text-sm font-semibold text-red-600">{preview.specialNote.trim()}</span>
              )}
              {isNewCase && (
                <span className="rounded-lg bg-blue-500 px-2 py-1 text-xs font-semibold text-white">
                  신건
                </span>
              )}
            </div>
            <span className="text-2xl font-bold leading-tight tracking-tight text-foreground">
              {(editable ? form.auctionNo : preview.auctionNo) || "경매번호 없음"}
            </span>
          </div>

          <div className="flex sm:hidden items-center justify-between gap-2 bg-primary text-primary-foreground px-4 py-3">
            <p className="flex items-center gap-2 min-w-0 flex-1">
              <span className={`${LABEL_TEXT} bg-white/15 px-2 py-0.5 rounded-sm shrink-0`}>
                {preview.usage || preview.propType}
              </span>
              {isNewCase && <span className={`${LABEL_TEXT} rounded-sm bg-blue-500 px-2 py-0.5 text-white`}>신건</span>}
              <span className={`font-mono font-bold ${SECTION_TEXT} truncate`}>
                {(editable ? form.auctionNo : preview.auctionNo) || "경매번호 없음"}
              </span>
              {preview.court && (
                <span className={`${LABEL_TEXT} text-primary-foreground/70 shrink-0`}>
                  ({preview.court})
                </span>
              )}
              <CaseStateBadge caseState={preview.caseState} />
              {preview.isUpdated && <UpdatedBadge variant="onDark" />}
            </p>
            <div className="flex items-center gap-1 shrink-0">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={handleToggleFavorite}
                  disabled={favoriteDisabled}
                  aria-label={isFavorite ? "관심물건 카테고리 변경" : "관심물건 추가"}
                  className={`p-1.5 rounded-sm transition-colors disabled:opacity-50 ${
                    isFavorite ? "bg-rose-500/25 hover:bg-rose-500/35" : "hover:bg-white/15"
                  }`}
                >
                  <Heart size={16} className={isFavorite ? "fill-current text-rose-200" : ""} />
                </button>
              )}
              {preview.link && (
                <a
                  href={preview.link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="경매지정보"
                  className="p-1.5 rounded-sm hover:bg-white/15 transition-colors"
                >
                  <ExternalLink size={16} />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="p-1.5 rounded-sm hover:bg-white/15 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {!editable && preview.specialNote?.trim() && preview.specialNote.trim() !== "없음" && (
            <div className="bg-card px-4 pt-3 text-sm font-semibold text-red-600 sm:hidden">{preview.specialNote.trim()}</div>
          )}

          {!editable && preview.address && (
            <div className="flex items-center gap-2 bg-card px-4 pb-3 pt-3 sm:px-5">
              <a
                href={`https://map.naver.com/p/search/${encodeURIComponent(preview.address)}`}
                target="_blank"
                rel="noreferrer"
                className="group flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-1 py-1 text-left transition-colors hover:text-primary"
                title="네이버 지도에서 주소 보기"
              >
                <MapPin
                  size={17}
                  className="mt-0.5 shrink-0 text-primary"
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className="block text-[0.68rem] font-semibold text-muted-foreground">
                    물건 소재지
                  </span>
                  <span className="mt-0.5 block text-sm font-semibold leading-relaxed text-foreground group-hover:text-primary">
                    {preview.address}
                  </span>
                </span>
                <ExternalLink
                  size={13}
                  className="ml-auto mt-1 shrink-0 text-muted-foreground opacity-60"
                  aria-hidden
                />
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(preview.address);
                    setAddressCopied(true);
                    window.setTimeout(() => setAddressCopied(false), 1800);
                  } catch {
                    setAddressCopied(false);
                  }
                }}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  addressCopied
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:bg-primary/[0.04] hover:text-primary"
                }`}
                aria-label="물건 소재지 복사"
                title="주소 복사"
              >
                {addressCopied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                <span>{addressCopied ? "복사됨" : "주소 복사"}</span>
              </button>
            </div>
          )}

          <div className={editable ? "hidden" : "bg-card px-4 pb-3 sm:px-5"}>
          {!editable && (
          <div>
              <div>
                {(() => {
                  const unpaidFeeAmount = preview.unpaidFeeAmount ?? 0;
                  const hasUnpaidFee = unpaidFeeAmount > 0;
                  const hasUnpaidFeeCheck = hasDisplayValue(preview.unpaidFeeCheckedAt);
                  const hasTenantData =
                    hasDisplayValue(preview.tenantInfo) || hasDisplayValue(preview.tenantDetail);
                  const hasRegistryData = hasDisplayValue(preview.buildingRegistry);
                  return (
                    <>
                      {hasUnpaidFee && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 mb-3">
                          <p className="text-[0.82rem] font-bold text-red-600">
                            미납 관리비(체납금액) {unpaidFeeAmount.toLocaleString("ko-KR")}원
                          </p>
                          {preview.unpaidFeeNote && (
                            <p className="text-[0.72rem] text-red-600/80 mt-0.5 whitespace-pre-wrap">
                              {preview.unpaidFeeNote}
                            </p>
                          )}
                          {preview.unpaidFeeCheckedAt && (
                            <p className="text-[0.68rem] text-muted-foreground mt-1">
                              조사일 {preview.unpaidFeeCheckedAt} 기준
                            </p>
                          )}
                        </div>
                      )}
                      {!hasUnpaidFee && hasUnpaidFeeCheck && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 mb-3">
                          <p className="text-[0.82rem] font-semibold text-emerald-700">
                            조사된 미납 관리비 없음
                          </p>
                          <p className="text-[0.68rem] text-muted-foreground mt-1">
                            조사일 {preview.unpaidFeeCheckedAt} 기준
                          </p>
                        </div>
                      )}
                      {(!hasTenantData || !hasRegistryData) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                          {!hasTenantData && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
                              <p className="text-[0.72rem] font-semibold text-amber-800">임차인 정보 미확인</p>
                              <p className="text-[0.65rem] text-amber-800/65 mt-0.5">입찰 전 점유·전입 확인 필요</p>
                            </div>
                          )}
                          {!hasRegistryData && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
                              <p className="text-[0.72rem] font-semibold text-amber-800">등기 자료 미확인</p>
                              <p className="text-[0.65rem] text-amber-800/65 mt-0.5">권리분석 전 자료 확인 필요</p>
                            </div>
                          )}
                        </div>
                      )}
                      {preview.strategyTagsList && preview.strategyTagsList.length > 0 && (
                        <div className="space-y-2">
                          {dedupeStrategyTagsByLabel(preview.strategyTagsList).map((tag) => (
                            <div
                              key={tag.code}
                              className="rounded-xl px-3.5 py-3"
                              style={{
                                background: "linear-gradient(135deg,#F5F0FF,#FBF6FF)",
                                border: "1px solid rgba(147,51,234,0.15)",
                              }}
                            >
                              <p className="text-[0.8rem] font-bold text-purple-700 flex items-center gap-1.5">
                                <span aria-hidden>💎</span>
                                {tag.label}
                              </p>
                              {tag.description && (
                                <p className="text-[0.72rem] text-purple-900/60 mt-1 leading-relaxed whitespace-pre-wrap">
                                  {tag.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {(onDislike || onReviewed || onViewHistory) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {onDislike && (
                    <button
                      type="button"
                      onClick={() => onDislike(item)}
                      className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs text-muted-foreground border border-border hover:bg-secondary transition-colors"
                    >
                      관심없음
                    </button>
                  )}
                  {onReviewed && (
                    <button
                      type="button"
                      onClick={() => onReviewed(item)}
                      className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs text-muted-foreground border border-border hover:bg-secondary transition-colors"
                    >
                      검토완료
                    </button>
                  )}
                  {onViewHistory && (
                    <button
                      type="button"
                      onClick={() => onViewHistory(item)}
                      className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs text-muted-foreground border border-border hover:bg-secondary transition-colors"
                    >
                      <History size={14} />
                      변경 이력
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          </div>

          {editable && (
          <div className="hidden sm:block px-5 py-4 border-b border-border bg-secondary/10">
            <div className="flex flex-col sm:flex-row items-start justify-between gap-3 sm:gap-4">
              <div className="min-w-0 flex-1">
                <span className={`inline-block mb-2 ${LABEL_TEXT} bg-secondary px-2 py-0.5 rounded-sm text-foreground/70`}>
                  수정 가능
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <HeaderSpecialNote
                    value={String(form.specialNote ?? "")}
                    editable
                    active={editingHeader === "specialNote"}
                    onActivate={() => activateHeaderEdit("specialNote")}
                    onDeactivate={stopEditingHeader}
                    onChange={(v) => setField("specialNote", v)}
                    onDark={false}
                  />
                </div>
                {preview.isUpdated && preview.updatedAt && (
                  <p className={`mt-1 ${LABEL_TEXT} text-muted-foreground`}>
                    최근 갱신 {new Date(preview.updatedAt).toLocaleString("ko-KR")}
                    {preview.updatedBy ? ` · ${preview.updatedBy}` : ""}
                  </p>
                )}
                <div className="mt-2 flex items-start gap-2">
                  <MapPin size={16} className="shrink-0 mt-0.5 opacity-60" />
                  {editingHeader === "address" ? (
                    <textarea
                      ref={addressInputRef}
                      rows={2}
                      value={form.address}
                      onChange={(e) => setField("address", e.target.value)}
                      onBlur={() => setEditingHeader(null)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          setEditingHeader(null);
                        }
                      }}
                      placeholder="물건주소"
                      className={`${headerFieldClass} ${LIST_TEXT} leading-relaxed resize-y min-h-[2.75rem] flex-1`}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => activateHeaderEdit("address")}
                      className={`${headerEditableButtonClass} ${LIST_TEXT} text-foreground leading-relaxed flex-1 min-w-0 text-left`}
                      title="클릭하여 물건주소 수정"
                    >
                      {form.address || "-"}
                    </button>
                  )}
                </div>
                <div className={`mt-2 flex flex-col gap-y-1 ${LABEL_TEXT} text-muted-foreground`}>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 items-center">
                    <span className="inline-flex items-center gap-1">
                      <Building2 size={14} />
                      {preview.city} {preview.district}
                    </span>
                    <HeaderInlineInput
                      active={editingHeader === "area"}
                      onActivate={() => activateHeaderEdit("area")}
                      onDeactivate={stopEditingHeader}
                      value={parseAreaNumber(form.area)}
                      onChange={(v) => setField("area", v)}
                      display={<AreaLabel area={form.area} />}
                      placeholder="면적"
                      title="클릭하여 면적 수정"
                      compact
                    />
                    <HeaderInlineInput
                      active={editingHeader === "builtYear"}
                      onActivate={() => activateHeaderEdit("builtYear")}
                      onDeactivate={stopEditingHeader}
                      value={String(form.builtYear ?? "")}
                      onChange={(v) => setField("builtYear", v)}
                      display={form.builtYear ? `${form.builtYear}년` : "-"}
                      placeholder="연식"
                      title="클릭하여 연식 수정"
                      compact
                    />
                    <HeaderInlineInput
                      active={editingHeader === "totalUnits"}
                      onActivate={() => activateHeaderEdit("totalUnits")}
                      onDeactivate={stopEditingHeader}
                      value={String(form.totalUnits ?? "")}
                      onChange={(v) => setField("totalUnits", v)}
                      display={formatTotalUnitsLabel(form.totalUnits)}
                      placeholder="세대수"
                      title="클릭하여 총 세대수 수정"
                      compact
                    />
                    <HeaderInlineInput
                      active={editingHeader === "officialLandPrice"}
                      onActivate={() => activateHeaderEdit("officialLandPrice")}
                      onDeactivate={stopEditingHeader}
                      value={String(form.officialLandPrice ?? "")}
                      onChange={(v) => setField("officialLandPrice", v)}
                      display={formatOfficialLandPriceLabel(form.officialLandPrice)}
                      placeholder="공시가"
                      title="클릭하여 공시가 수정"
                      compact
                    />
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 items-center">
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={14} />
                      입찰{" "}
                      <HeaderInlineInput
                        active={editingHeader === "bidDate"}
                        onActivate={() => activateHeaderEdit("bidDate")}
                        onDeactivate={stopEditingHeader}
                        value={String(form.bidDate ?? "")}
                        onChange={(v) => setField("bidDate", v)}
                        display={form.bidDate || "-"}
                        placeholder="입찰기일"
                        title="클릭하여 입찰기일 수정"
                        compact
                      />
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto sm:shrink-0">
                {onToggleFavorite && (
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    disabled={favoriteDisabled}
                    aria-label={isFavorite ? "관심물건 카테고리/메모 변경" : "관심물건 추가"}
                    title={isFavorite ? "관심물건 카테고리/메모 변경" : "관심물건 추가"}
                    className={
                      isFavorite
                        ? "flex items-center justify-center w-9 h-9 rounded-sm text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
                        : `flex items-center gap-1.5 px-3 py-1.5 ${LABEL_TEXT} bg-card border border-border rounded-sm hover:bg-secondary transition-colors disabled:opacity-50`
                    }
                  >
                    <Heart size={isFavorite ? 18 : 14} className={isFavorite ? "fill-current" : ""} />
                    {!isFavorite && "관심물건 추가"}
                  </button>
                )}
                {onDislike && (
                  <button
                    type="button"
                    onClick={() => onDislike(item)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 ${LABEL_TEXT} bg-card border border-border rounded-sm hover:bg-secondary transition-colors`}
                  >
                    관심없음
                  </button>
                )}
                {onReviewed && (
                  <button
                    type="button"
                    onClick={() => onReviewed(item)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 ${LABEL_TEXT} bg-card border border-border rounded-sm hover:bg-secondary transition-colors`}
                  >
                    검토완료
                  </button>
                )}
                {onViewHistory && (
                  <button
                    type="button"
                    onClick={() => onViewHistory(item)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 ${LABEL_TEXT} bg-card border border-border rounded-sm hover:bg-secondary transition-colors`}
                  >
                    <History size={14} />
                    변경 이력
                  </button>
                )}
                {preview.link && (
                  <a
                    href={preview.link}
                    target="_blank"
                    rel="noreferrer"
                    className={`flex items-center gap-1.5 px-3 py-1.5 ${LABEL_TEXT} bg-card border border-border rounded-sm hover:bg-secondary transition-colors`}
                  >
                    <ExternalLink size={14} />
                    경매지정보
                  </a>
                )}
              </div>
            </div>
          </div>
          )}

          <section className="border-b border-border bg-card px-4 pb-5 pt-2 sm:px-5">
            {preview.caseState && <div className="mb-2 flex justify-end"><CaseStateBadge caseState={preview.caseState} /></div>}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <InvestmentSummaryCard
                label="최소 필요자금"
                value={equitySummary.value}
                detail={equitySummary.detail}
                missingReason={
                  editable && requiredEquity == null
                    ? "회원별 대출정책 또는 필요자금 계산값이 없습니다."
                    : undefined
                }
                icon={<WalletCards size={13} />}
                accent="primary"
              />
              <InvestmentSummaryCard
                label="가격 여유"
                value={priceMargin.value}
                detail={priceMargin.detail}
                missingReason={
                  editable && (!hasNaver || minPrice <= 0)
                    ? !hasNaver
                      ? "네이버 호가를 입력해야 가격 여유를 계산할 수 있습니다."
                      : "최저가를 입력해야 가격 여유를 계산할 수 있습니다."
                    : undefined
                }
                icon={<TrendingDown size={13} />}
                accent={hasNaver && naverPrice < minPrice ? "warning" : "default"}
              />
              <InvestmentSummaryCard
                label="권리분석 상태"
                value={rights.value}
                detail={rights.detail}
                missingReason={
                  editable && !cachedAnalysis
                    ? "저장된 AI 권리분석이 없습니다."
                    : undefined
                }
                icon={<ShieldCheck size={13} />}
                accent={
                  rights.tone === "positive"
                    ? "positive"
                    : rights.tone === "danger"
                      ? "danger"
                      : rights.tone === "caution"
                        ? "warning"
                        : "default"
                }
              />
              <InvestmentSummaryCard
                label="입찰 일정"
                value={bidSchedule.value}
                detail={bidSchedule.detail}
                missingReason={
                  editable && !parseBidDate(form.bidDate) && !preview.caseState
                    ? "입찰기일 또는 사건 진행 상태를 입력해 주세요."
                    : undefined
                }
                icon={<Calendar size={13} />}
                accent={bidSchedule.value === "기일 경과" ? "warning" : "default"}
              />
            </div>
            {editable && (
              <div className="mt-2.5 flex items-start gap-1.5 text-[0.68rem] leading-relaxed text-muted-foreground">
                <CircleAlert size={13} className="mt-0.5 shrink-0" />
                <span>가격·입찰일을 수정하면 위 미리보기에 즉시 반영됩니다. 최소 필요자금은 회원별 조건에 따라 달라질 수 있습니다.</span>
              </div>
            )}
          </section>

          <div className="sticky top-0 z-10 bg-card border-b border-border flex items-center sm:px-5">
            <button
              type="button"
              onClick={() => setActiveTab("info")}
              className={`flex-1 flex items-center justify-center gap-1.5 py-3.5 text-sm font-semibold border-b-2 -mb-px transition-all ${
                activeTab === "info"
                  ? "border-primary text-primary bg-primary/[0.02]"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/50"
              }`}
            >
              <Home size={14} />
              기본정보
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("ai");
                onAiAnalysisClick?.(item);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-3.5 text-sm font-semibold border-b-2 -mb-px transition-all ${
                activeTab === "ai"
                  ? "border-primary text-primary bg-primary/[0.02]"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/50"
              }`}
            >
              <Brain size={14} />
              AI 권리분석
              <span className={`rounded-full px-1.5 py-0.5 text-[0.6rem] font-bold ${cachedAnalysis ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                {cachedAnalysis ? "완료" : "미분석"}
              </span>
            </button>
            {!editable && (
              <button
                type="button"
                onClick={() => setActiveTab("profit")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-3.5 text-sm font-semibold border-b-2 -mb-px transition-all ${
                  activeTab === "profit"
                    ? "border-primary text-primary bg-primary/[0.02]"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                }`}
              >
                <FileText size={14} />
                입찰계획
                {(hasBidPlan != null ? !hasBidPlan : requiredEquity == null) && (
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[0.6rem] font-bold text-slate-500">입력 필요</span>
                )}
              </button>
            )}
            {extraTab && (
              <button
                type="button"
                onClick={() => setActiveTab("extra")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-3.5 text-sm font-semibold border-b-2 -mb-px transition-all ${
                  activeTab === "extra"
                    ? "border-primary text-primary bg-primary/[0.02]"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                }`}
              >
                <Home size={14} />
                {extraTab.label}
              </button>
            )}
          </div>

          <div className="bg-card px-5 py-5 space-y-6">
          {extraTab && (
            <div className={activeTab === "extra" ? "block" : "hidden"} aria-hidden={activeTab !== "extra"}>
              {activeTab === "extra" && extraTab.content}
            </div>
          )}
          <div className={activeTab === "ai" ? "block" : "hidden"} aria-hidden={activeTab !== "ai"}>
            {item && (
              <AuctionAnalysisPanel
                key={`analysis-${item.id}`}
                auctionId={item.id}
                item={item}
                isAdmin={isAdmin}
                aiAnalysisLimit={aiAnalysisLimit}
                aiAnalysisUsed={aiAnalysisUsed}
                onAnalysisUsed={onAiAnalysisUsed}
                onResult={setCachedAnalysis}
              />
            )}
          </div>
          <div className={activeTab === "profit" ? "block" : "hidden"} aria-hidden={activeTab !== "profit"}>
            {item && (
              <ProfitCalculatorPanel
                key={`profit-${item.id}`}
                item={item}
                rightsAnalysis={cachedAnalysis}
                loanRatio={loanRatio}
                appraisalRatio={appraisalRatio}
                incomeLoanLimit={incomeLoanLimit}
                existingLoanWon={existingLoanWon}
                housingCount={housingCount}
                regulatedArea={regulatedArea}
                annualNetIncomeWon={parseIncomeToWon(annualNetIncome ?? undefined) ?? undefined}
                coachViewUsername={coachViewUsername}
                initialShowAssignmentEditor={initialShowAssignmentEditor}
              />
            )}
          </div>
          <div className={activeTab === "info" ? "block" : "hidden"} aria-hidden={activeTab !== "info"}>

          {/* 아파트·오피스텔이 아니면 동일 아파트 호가·주변 실거래 비교 정보가 없어 구역 전체를 숨긴다(메모는 상단에 따로 둔다, 사용자 요청 2026-10-31). */}
          {/아파트|오피스텔/.test(`${preview.usage ?? ""} ${preview.propType ?? ""}`) && (
          <div className="rounded-2xl bg-card border border-border overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 border-b border-border/50">
              <div className="flex items-center gap-2">
                <Home size={16} className="text-muted-foreground" />
                <h3 className="text-sm font-bold text-foreground">핵심 가격 요약</h3>
              </div>
            </div>
            <div className="px-5 py-4">
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="rounded-xl border border-primary/15 bg-gradient-to-br from-primary/[0.045] to-card px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[0.72rem] font-bold text-primary/70">동일 아파트 호가</p>
                      <NaverComplexLink naverId={naverId} inLabelRow />
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleRefreshNaverPrice()}
                          disabled={naverRefreshBusy}
                          className="rounded-full border border-primary/30 px-2.5 py-0.5 text-[0.62rem] font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
                        >
                          {naverRefreshBusy ? "업데이트 중..." : "호가 업데이트"}
                        </button>
                      )}
                    </div>
                    <div className="mt-1 text-[1.65rem] font-extrabold tracking-tight text-primary">
                      {editable
                        ? renderPriceField("naverPrice", naverPriceDisplay, { accent: "primary", title: "클릭하여 네이버 호가 수정" })
                        : naverPriceDisplay}
                    </div>
                    {isAdmin && naverRefreshMessage && (
                      <p className="mt-1 text-[0.64rem] text-muted-foreground">{naverRefreshMessage}</p>
                    )}
                  </div>
                  {d2 && (
                    <div className={`rounded-xl px-3.5 py-2.5 text-right ${d2.amount >= 0 ? "bg-blue-50 text-blue-700" : "bg-red-50 text-red-700"}`}>
                      <p className="text-[0.64rem] font-semibold">현재 최저가의 가격 차이</p>
                      <p className="mt-0.5 text-base font-extrabold">{fmtEok(Math.abs(d2.amount))} {d2.amount >= 0 ? "낮음" : "높음"}</p>
                    </div>
                  )}
                </div>

                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-orange-200/80 bg-orange-50/70 px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.68rem] font-semibold text-orange-700">현재 최저 입찰가</span>
                    </div>
                    <div className="mt-1 text-lg font-extrabold text-orange-600">
                      {editable ? renderPriceField("minPrice", minPrice ? fmtEok(minPrice) : "-", { accent: "orange", title: "클릭하여 최저가 수정" }) : minPrice ? fmtEok(minPrice) : "-"}
                      {failureRate != null && <span className="ml-1.5 whitespace-nowrap" aria-label={`감정가 대비 ${failureRate}%`} title="감정가 대비 최저 입찰가 비율">({failureRate}%)</span>}
                    </div>
                    <p className="mt-1 text-[0.65rem] text-orange-700/70">{d2 ? `주변 호가보다 ${fmtEok(Math.abs(d2.amount))} ${d2.amount >= 0 ? "낮음" : "높음"}` : "주변 호가 비교 정보 없음"}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-card px-3.5 py-3">
                    <span className="text-[0.68rem] font-semibold text-muted-foreground">감정가</span>
                    <div className="mt-1 text-lg font-bold text-foreground">
                      {editable ? renderPriceField("appraisedValue", appraisedValue ? fmtEok(appraisedValue) : "-", { title: "클릭하여 감정가 수정" }) : appraisedValue ? fmtEok(appraisedValue) : "-"}
                      {!!appraisedValue && <span className="ml-1.5 whitespace-nowrap">(100%)</span>}
                    </div>
                    <p className="mt-1 text-[0.65rem] text-muted-foreground">감정가와 {d3 ? (d3.amount === 0 ? "동일" : `${fmtEok(Math.abs(d3.amount))} ${d3.amount > 0 ? "높음" : "낮음"}`) : "비교 정보 없음"}</p>
                  </div>
                </div>

                {(salePrice || editable) && (
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                    <span className="text-[0.68rem] font-semibold text-emerald-700">실제 낙찰가</span>
                    <div className="text-sm font-bold text-emerald-700">
                      {editable ? renderPriceField("salePrice", salePrice ? fmtEok(salePrice) : "미입력", { accent: "green", title: "클릭하여 실제 낙찰가 수정" }) : fmtEok(salePrice as number)}
                    </div>
                  </div>
                )}
                <p className="mt-3 text-[0.64rem] text-muted-foreground/80">주변 호가는 매물 등록가격으로 실제 거래가격과 다를 수 있습니다.</p>
              </div>
              <div className="flex min-h-64 flex-col rounded-xl border border-border bg-secondary/20 px-4 py-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[0.68rem] font-bold text-muted-foreground">주변 실거래 표본</p>
                    <p className="mt-1 text-lg font-extrabold text-foreground">
                      {tradingSeries.length > 0 ? `최근 3개년 ${tradingTotal}건` : "데이터 없음"}
                    </p>
                  </div>
                  {editable && (
                    <div className="max-w-36 text-right">
                      {renderPriceField("tradingCount", preview.tradingCount || "-", { variant: "trading", title: "클릭하여 실거래 건수 수정" })}
                    </div>
                  )}
                </div>

                {tradingSeries.length > 0 ? (
                  <div className="mt-5 flex flex-1 items-end justify-around gap-3 border-b border-border px-2 pb-0">
                    {tradingSeries.map((item) => {
                      const isCurrentYear = item.year === new Date().getFullYear();
                      return (
                        <div key={item.year} className="flex h-36 flex-1 flex-col items-center justify-end">
                          <span className="mb-1.5 text-[0.68rem] font-bold text-primary">{item.count}건</span>
                          <div
                            className={`w-full max-w-12 rounded-t-md transition-all ${isCurrentYear ? "bg-primary" : "bg-primary/35"}`}
                            style={{ height: `${Math.max(12, (item.count / maxTradingCount) * 96)}px` }}
                            title={`${item.year}년 ${item.count}건${isCurrentYear ? " (올해 누적)" : ""}`}
                          />
                          <div className="mt-2 flex h-9 flex-col items-center">
                            <span className="text-[0.67rem] font-semibold text-foreground/75">{item.year}</span>
                            {isCurrentYear && <span className="mt-0.5 rounded-full bg-primary/10 px-1.5 py-px text-[0.55rem] font-bold text-primary">올해 누적</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 flex flex-1 items-center justify-center rounded-lg border border-dashed border-border bg-card/60 px-3 text-center text-[0.68rem] text-muted-foreground">
                    {formatTradingCountDisplay(preview.tradingCount || "-") === "-" ? "수집된 실거래 건수가 없습니다." : formatTradingCountDisplay(preview.tradingCount || "-")}
                  </div>
                )}
                <p className="mt-3 text-[0.62rem] leading-relaxed text-muted-foreground/75">수집된 인근 실거래 신고 건수 기준이며, 동일 조건 매물 수와는 다를 수 있습니다.</p>
              </div>
            </div>
            </div>
          </div>
          )}

          {editable ? (
            <>
              {AUCTION_FIELD_GROUPS.map((group) => {
                const fields = detailVisibleFields(group);
                if (fields.length === 0) return null;

                return (
                <section key={group.title}>
                  <h3 className={`${SECTION_TEXT} font-semibold text-foreground mb-3 pb-2 border-b border-border`}>
                    {group.title}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                    {fields.map((field) => (
                      <div key={field.key} className={field.full ? "sm:col-span-2" : ""}>
                        <label className={`block ${LABEL_TEXT} text-muted-foreground mb-1.5 flex items-center gap-1.5`}>
                          <span>{field.label}</span>
                          {field.key === "priceDetail" && (
                            <NaverComplexLink naverId={naverId} compact />
                          )}
                        </label>
                        {field.key === "tenantInfo" ? (
                          <TenantInfoField
                            value={String(form.tenantInfo ?? "")}
                            editable
                            onChange={(v) => setField("tenantInfo", v)}
                          />
                        ) : field.key === "tenantDetail" ? (
                          <textarea
                            rows={10}
                            value={
                              displayTenantDetail(String(form.tenantDetail ?? "")) ||
                              String(form.tenantDetail ?? "")
                            }
                            onChange={(e) => setField("tenantDetail", e.target.value)}
                            className="w-full bg-input-background border border-border rounded-sm px-3 py-2 text-sm leading-relaxed focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 resize-y min-h-[10rem]"
                          />
                        ) : isExpandableDetailField(field.key) ? (
                          <ExpandableDetailField
                            label={field.label}
                            value={String(form[field.key] ?? "")}
                            editable
                            onChange={(v) => setField(field.key, v)}
                            valueClassName={
                              field.key === "buildingRegistry"
                                ? buildingRegistryClassName(String(form.buildingRegistry ?? ""))
                                : ""
                            }
                          />
                        ) : (
                          <AuctionFieldInput
                            field={field}
                            value={form[field.key] as string | number | boolean | null}
                            onChange={(v) => setField(field.key, v)}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
                );
              })}

              {error && (
                <p className={`${LIST_TEXT} text-destructive border border-destructive/30 bg-destructive/5 rounded-sm px-3 py-2`}>
                  {error}
                </p>
              )}
            </>
          ) : (
            AUCTION_FIELD_GROUPS.map((group, groupIndex) => {
              if (
                group.title === REGISTRY_TENANT_GROUP_TITLE &&
                hideRegistryTenantForStudents &&
                !isAdmin &&
                !(viewerRole && REGISTRY_TENANT_VISIBLE_ROLES.has(viewerRole))
              ) {
                return null;
              }
              const fields = detailVisibleFields(group).filter((field) => {
                if (field.key === "tenantInfo") return false;
                if (field.key === "recordTime" && !isAdmin) return false;
                return shouldShowUserDetailField(field.key, item);
              });
              if (fields.length === 0) return null;

              return (
                <details key={group.title} open={group.title === "경매 중요정보" || group.title === "건물·면적 정보" || group.title === REGISTRY_TENANT_GROUP_TITLE || group.title === "입찰 및 진행 상태"} className={`group rounded-2xl bg-card border border-border overflow-hidden ${groupIndex === 0 ? "mt-3" : ""}`}>
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 border-b border-border/50 hover:bg-secondary/30 transition-colors [&::-webkit-details-marker]:hidden">
                    <FileText size={16} className="text-muted-foreground" />
                    <h3 className="text-sm font-bold text-foreground">{group.title}</h3>
                    <span className="ml-auto text-[0.68rem] text-muted-foreground">상세 보기</span>
                    <ChevronDown size={15} className="text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-5 py-4">
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                      {fields.map((field) => {
                        const value = formatFieldValue(field.key, item, isAdmin);
                        const isFull = field.full;

                        return (
                          <div key={field.key} className={isFull ? "col-span-2 min-w-0" : "min-w-0"}>
                            <p className="text-[0.68rem] text-muted-foreground mb-1 flex items-center gap-1.5">
                              <span>{field.label}</span>
                              {field.key === "priceDetail" && (
                                <NaverComplexLink naverId={naverId} compact />
                              )}
                              {field.key === "tenantDetail" && isAdmin && isTenantDetailPending(item.tenantDetail) && (
                                <span className="ml-auto flex items-center gap-2">
                                  {tenantRefreshMessage && <span className="text-[0.68rem] text-muted-foreground">{tenantRefreshMessage}</span>}
                                  <button
                                    type="button"
                                    onClick={() => void handleRefreshTenant(false)}
                                    disabled={tenantRefreshBusy}
                                    className="rounded-md border border-border bg-card px-2.5 py-1 text-[0.7rem] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
                                  >
                                    {tenantRefreshBusy ? "업데이트 중..." : "임차현황 업데이트"}
                                  </button>
                                </span>
                              )}
                            </p>
                            <div className="text-[0.82rem] font-medium text-foreground break-words min-w-0">
                              {field.key === "bidDate" ? (
                                <>
                                  <span className={offState ? "text-muted-foreground line-through" : ""}>{value}</span>
                                  {offState && (
                                    <span className={`ml-2 inline-block rounded-md px-2 py-0.5 text-xs font-bold text-white ${offState.ended ? "bg-red-700" : "bg-blue-600"}`}>{offState.note}</span>
                                  )}
                                  {!offState && (/^\d+일 남음$/.test(bidSchedule.value) || bidSchedule.value === "오늘 입찰") && (
                                    <span className="ml-2 inline-block rounded-md bg-orange-50 px-2 py-0.5 text-xs font-bold text-orange-700">
                                      {bidSchedule.value === "오늘 입찰" ? "D-DAY" : `D-${bidSchedule.value.match(/^\d+/)?.[0]}`}
                                    </span>
                                  )}
                                </>
                              ) : field.key === "tenantInfo" ? (
                                <TenantInfoField
                                  value={String(item.tenantInfo ?? "")}
                                  editable={false}
                                />
                              ) : field.key === "tenantDetail" ? (
                                <TenantStatusPanel
                                  value={String(item.tenantDetail ?? "")}
                                  rightsAnalysis={cachedAnalysis}
                                  baselineDate={
                                    parseRegistryDetail(String(item.buildingRegistry ?? "")).find(
                                      (r) => r.isBaseline,
                                    )?.date
                                  }
                                />
                              ) : field.key === "priceDetail" ? (
                                <ListingPriceTable
                                  value={
                                    hasNaverPrice(item.naverPrice)
                                      ? String(item.priceDetail ?? "")
                                      : "-"
                                  }
                                />
                              ) : field.key === "tradingDetail" ? (
                                <TransactionDetailTable value={String(item.tradingDetail ?? "")} />
                              ) : field.key === "education" ? (
                                <EducationTable value={String(item.education ?? "")} />
                              ) : field.key === "buildingRegistry" ? (
                                <RegistryTable value={String(item.buildingRegistry ?? "")} />
                              ) : field.key === "bidInfo" ? (
                                <BidHistoryTimeline value={String(item.bidInfo ?? "")} nextBidDate={preview.bidDate} offState={offState} appraisedValue={item.appraisedValue} />
                              ) : isExpandableDetailField(field.key) ? (
                                <ExpandableDetailField
                                  label={field.label}
                                  value={String(item[field.key as keyof AuctionItem] ?? "")}
                                />
                              ) : (
                                value
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </details>
              );
            })
          )}
          </div>
          </div>
        </div>

        {!editable && (
          <aside className="hidden 2xl:block w-[288px] shrink-0 self-start border-l border-border bg-secondary/10 px-5 py-5 space-y-4 sticky top-0">
            {requiredEquity != null && (
              <div
                className="rounded-xl p-4"
                style={{ background: "linear-gradient(135deg,#EEF4FF,#F0F5FF)", border: "1px solid rgba(42,82,152,0.15)" }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[0.68rem] font-bold text-primary/60 uppercase tracking-wider" style={{ fontFamily: "'Inter', sans-serif" }}>
                    최소 투자금
                  </span>
                  {regulatedArea != null && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[0.6rem] font-semibold ${
                        regulatedArea ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-600"
                      }`}
                    >
                      {regulatedArea ? "규제지역" : "비규제지역"}
                    </span>
                  )}
                </div>
                <p className="text-[1.5rem] font-bold text-primary leading-none mt-1 mb-0.5" style={{ fontFamily: "'Inter', sans-serif" }}>
                  {formatWonShort(requiredEquity)}
                </p>
                {loanPolicyLabel && (
                  <p className="text-[0.68rem] text-primary/50">
                    {housingLoanLabel(loanPolicyLabel, firstTimeBuyer)}
                  </p>
                )}
                {(annualNetIncome || existingLoanWon != null || creditScore) && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {annualNetIncome && (
                      <span className="px-1.5 py-0.5 rounded bg-primary/5 text-[0.62rem] text-primary/60">
                        소득 {annualNetIncome}
                      </span>
                    )}
                    {existingLoanWon != null && (
                      <span className="px-1.5 py-0.5 rounded bg-primary/5 text-[0.62rem] text-primary/60">
                        기존대출 {existingLoanWon > 0 ? formatWonShort(existingLoanWon) : "0원"}
                      </span>
                    )}
                    {creditScore && (
                      <span className="px-1.5 py-0.5 rounded bg-primary/5 text-[0.62rem] text-primary/60">
                        신용 {creditScore}
                      </span>
                    )}
                  </div>
                )}
                {(() => {
                  const byAppraisal =
                    appraisalRatio != null ? Math.floor(appraisedValue * appraisalRatio) : null;
                  const byMinPrice = loanRatio != null ? Math.floor(minPrice * loanRatio) : null;
                  const limits = [byAppraisal, byMinPrice, incomeLoanLimit].filter(
                    (v): v is number => v != null,
                  );
                  const lowestLimit = limits.length > 0 ? Math.min(...limits) : null;
                  const finalLoanAmount = Math.max(0, minPrice - requiredEquity);

                  const LimitRow = ({
                    label,
                    value,
                  }: {
                    label: string;
                    value: number;
                  }) => {
                    const isLowest = lowestLimit != null && value === lowestLimit;
                    return (
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[0.7rem] ${isLowest ? "font-semibold text-primary" : "text-primary/55"}`}
                        >
                          {label}
                        </span>
                        <span
                          className={`text-[0.8rem] font-semibold ${isLowest ? "text-primary" : "text-primary/55"}`}
                          style={{ fontFamily: "'Inter', sans-serif" }}
                        >
                          {formatWonShort(value)}
                          {isLowest && (
                            <span className="ml-1 text-[0.58rem] font-bold text-blue-500 align-middle">
                              최저
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  };

                  return (
                    <div className="mt-3 pt-3 border-t border-primary/10 space-y-3">
                      {limits.length > 0 && (
                        <div className="rounded-lg bg-white/60 border border-primary/10 px-3 py-2.5 space-y-1.5">
                          <p className="text-[0.62rem] font-bold text-primary/40 uppercase tracking-wider mb-1.5">
                            대출 기준액 비교
                          </p>
                          {byAppraisal != null && appraisalRatio != null && (
                            <LimitRow
                              label={`감정가 ${Math.round(appraisalRatio * 100)}%`}
                              value={byAppraisal}
                            />
                          )}
                          {byMinPrice != null && loanRatio != null && (
                            <LimitRow
                              label={`낙찰가 ${Math.round(loanRatio * 100)}%`}
                              value={byMinPrice}
                            />
                          )}
                          {incomeLoanLimit != null && (
                            <LimitRow label="소득적용대출" value={incomeLoanLimit} />
                          )}
                        </div>
                      )}

                      {existingLoanWon != null && existingLoanWon > 0 && (
                        <div className="flex items-center justify-center gap-1.5 text-[0.68rem] text-red-500">
                          <span>기존대출 차감</span>
                          <span className="font-semibold">-{formatWonShort(existingLoanWon)}</span>
                        </div>
                      )}

                      <div className="rounded-lg px-3 py-2.5 space-y-1.5" style={{ background: "rgba(42,82,152,0.08)" }}>
                        <div className="flex items-center justify-between">
                          <span className="text-[0.72rem] font-semibold text-primary/70">최종대출금</span>
                          <span className="text-[0.95rem] font-bold text-primary" style={{ fontFamily: "'Inter', sans-serif" }}>
                            {formatWonShort(finalLoanAmount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[0.72rem] font-semibold text-primary/70">최소투자금</span>
                          <span className="text-[0.95rem] font-bold text-primary" style={{ fontFamily: "'Inter', sans-serif" }}>
                            {formatWonShort(requiredEquity)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[0.65rem] text-muted-foreground leading-relaxed">
                        현재 대출 금액은 추정치이므로 반드시 대출상담사와 다시 한 번 확인 후 진행하세요.
                      </p>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[0.72rem] text-primary/60 flex items-center gap-1">
                          최저입찰가
                          {failureRate != null && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-600 text-[0.6rem] font-bold border border-blue-200">
                              {failureRate}%
                            </span>
                          )}
                        </span>
                        <span className="text-[0.8rem] font-semibold text-primary" style={{ fontFamily: "'Inter', sans-serif" }}>
                          {fmtEok(minPrice)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[0.72rem] text-primary/60">감정가</span>
                        <span className="text-[0.8rem] font-semibold text-primary/70" style={{ fontFamily: "'Inter', sans-serif" }}>
                          {fmtEok(appraisedValue)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="rounded-xl bg-card border border-border p-4 space-y-3">
              <div className={`flex items-center gap-2 p-3 rounded-xl border ${offState ? (offState.ended ? "bg-red-50 border-red-200" : "bg-blue-50 border-blue-200") : "bg-amber-50 border-amber-100"}`}>
                <Clock size={16} className={`shrink-0 ${offState ? (offState.ended ? "text-red-600" : "text-blue-600") : "text-amber-500"}`} />
                <div>
                  <p className={`text-[0.72rem] font-semibold ${offState ? (offState.ended ? "text-red-700" : "text-blue-700") : "text-amber-700"}`}>{offState ? offState.note : "다음 기일"}</p>
                  <p className={`text-[0.82rem] font-bold ${offState ? "text-muted-foreground line-through" : "text-amber-800"}`} style={{ fontFamily: "'Inter', sans-serif" }}>
                    {preview.bidDate || "-"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("ai");
                  onAiAnalysisClick?.(item);
                }}
                className="w-full h-10 rounded-xl text-sm font-medium text-primary border border-primary/20 bg-primary/4 hover:bg-primary/8 transition-all"
              >
                AI 권리분석 요청
              </button>
            </div>

            <div className="rounded-xl bg-card border border-border p-4 space-y-3">
              {[
                { icon: <Building2 size={14} />, label: "소재지", value: `${preview.city} ${preview.district}` },
                { icon: <Calendar size={14} />, label: "입찰기일", value: preview.bidDate || "-" },
                { icon: <WalletCards size={14} />, label: "감정가", value: appraisedValue > 0 ? fmtEok(appraisedValue) : "-" },
                { icon: <WalletCards size={14} />, label: "최저 입찰가", value: minPrice > 0 ? `${fmtEok(minPrice)}${failureRate != null ? ` (${failureRate}%)` : ""}` : "-" },
                ...(isAdmin ? [{ icon: <Eye size={14} />, label: "조회수 (수집 시점 누적)", value: (item.views ?? 0).toLocaleString("ko-KR") }] : []),
              ].map(({ icon, label, value }, i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <div className="w-4 h-4 flex items-center justify-center text-muted-foreground flex-shrink-0 mt-0.5">{icon}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[0.65rem] text-muted-foreground">{label}</p>
                    <p className="text-[0.78rem] font-medium text-foreground truncate">{value}</p>
                  </div>
                </div>
              ))}
            </div>

            {(() => {
              // 아파트/오피스텔은 N단지정보(naverId/djNo 기반 단지
              // 상세페이지)도 함께 보여준다(사용자 요청, 2026-08-10).
              // naverId는 지오코딩 없이 이미 물건 데이터에 있어 좌표
              // 캐싱 여부와 무관하게 항상 즉시 표시 가능.
              const isApartOrOfficetel = /아파트|오피스텔/.test(preview.usage ?? "");
              const complexUrl = isApartOrOfficetel ? naverComplexUrl(naverId) : null;
              const allLinks = complexUrl
                ? [{ label: "N단지정보", url: complexUrl }, ...referenceLinks]
                : referenceLinks;
              if (allLinks.length === 0) return null;
              return (
                <div className="rounded-xl bg-card border border-border p-4 space-y-2">
                  <p className="text-[0.68rem] font-bold text-muted-foreground">외부 참고링크</p>
                  <div className="flex flex-wrap gap-2">
                    {allLinks.map((link) => (
                      <a
                        key={link.label}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-full border border-border bg-secondary/20 px-3 py-1 text-[0.68rem] font-semibold text-foreground hover:bg-secondary"
                        onClick={(e) => {
                          // 탭이 아니라 새 창으로 열리게 한다(사용자 요청,
                          // 2026-08-10). 크기/위치는 탱크옥션 원본
                          // (tank_detailview.js의 "out-link" 핸들러)을 실측해
                          // 그대로 맞췄다 — 현재 창 오른쪽에 크게 띄워서
                          // 물건은 좌측, 외부링크는 우측에 나란히 보이게
                          // 하는 구조(width=1220, height=화면 높이-100,
                          // left=현재 창 X좌표+1350).
                          e.preventDefault();
                          e.stopPropagation();
                          const left = window.screenX + 1350;
                          const height = window.screen.availHeight - 100;
                          window.open(
                            link.url,
                            `ref-link-${link.label}`,
                            `noopener,noreferrer,width=1220,height=${height},left=${left},top=0,scrollbars=yes,resizable=yes`,
                          );
                        }}
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              );
            })()}
          </aside>
        )}
        </div>

        {activeTab === "info" && editable && (
          <div className="px-5 py-3 border-t border-border bg-secondary/20 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={saving || deleting}
              className={`flex items-center gap-1.5 px-4 py-2 ${LIST_TEXT} font-medium text-destructive border border-destructive/30 rounded-sm hover:bg-destructive/5 transition-colors disabled:opacity-50`}
            >
              <Trash2 size={16} />
              {deleting ? "삭제 중..." : "삭제"}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || deleting}
                className={`flex items-center gap-1.5 px-5 py-2 ${LIST_TEXT} font-semibold bg-primary text-primary-foreground rounded-sm hover:bg-accent transition-colors disabled:opacity-50`}
              >
                <Save size={16} />
                {saving ? "저장 중..." : "저장"}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={deleting}
                className={`px-5 py-2 ${LIST_TEXT} font-medium border border-border rounded-sm hover:bg-secondary transition-colors disabled:opacity-50`}
              >
                닫기
              </button>
            </div>
          </div>
        )}
      </div>

      {favoritePickerOpen && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          onMouseDown={(e) => {
            // 이 팝업은 물건 상세 모달(contentRef) 바깥의 형제 요소라서,
            // 여기서 발생한 mousedown/mouseup이 그대로 버블링되면 바깥
            // 모달의 "모달 밖 클릭" 판정에 걸려 상세 모달 전체가 닫혀버린다
            // (사용자 리포트, 2026-08-04: "빨간박스안에 있는거 누르면 저
            // 창이 그냥꺼져버려"). 바깥으로 전파되지 않게 막는다.
            e.stopPropagation();
            pickerMouseDownRef.current = !pickerContentRef.current?.contains(e.target as Node);
          }}
          onMouseUp={(e) => {
            e.stopPropagation();
            if (pickerMouseDownRef.current && !pickerContentRef.current?.contains(e.target as Node)) {
              setFavoritePickerOpen(false);
            }
            pickerMouseDownRef.current = false;
          }}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div
            ref={pickerContentRef}
            className="relative w-full max-w-sm bg-card border border-border rounded-xl shadow-xl p-4"
          >
            <p className="text-sm font-semibold text-foreground">{isFavorite ? "관심물건 카테고리 변경" : "관심물건 카테고리 선택"}</p>
            <p className="mb-3 mt-1 text-xs text-muted-foreground">
              분류와 메모를 고른 뒤 아래 저장 버튼을 눌러야 반영됩니다.
            </p>

            {favoriteCategoriesLoading ? (
              <p className="text-xs text-muted-foreground mb-3">불러오는 중...</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 mb-3 max-h-32 overflow-y-auto">
                <button
                  type="button"
                  disabled={favoriteSaving}
                  onClick={() => setFavoriteCategoryDraft(null)}
                  className={`px-3 py-1.5 rounded-full border text-xs transition-colors disabled:opacity-50 ${
                    favoriteCategoryDraft === null
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border text-muted-foreground hover:bg-secondary/60"
                  }`}
                >
                  미분류
                </button>
                {favoriteCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={favoriteSaving}
                    onClick={() => setFavoriteCategoryDraft(c)}
                    className={`px-3 py-1.5 rounded-full border text-xs transition-colors disabled:opacity-50 ${
                      favoriteCategoryDraft === c
                        ? "bg-primary text-primary-foreground border-primary"
                        : "border-border text-foreground hover:bg-secondary/60"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 mb-3">
              <input
                type="text"
                value={newFavoriteCategory}
                onChange={(e) => setNewFavoriteCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newFavoriteCategory.trim() && !favoriteSaving) {
                    e.preventDefault();
                    void addFavoriteCategory();
                  }
                }}
                placeholder="새 카테고리 이름"
                className="flex-1 h-9 px-3 rounded-lg border border-border bg-input-background text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                disabled={favoriteSaving || !newFavoriteCategory.trim()}
                onClick={() => void addFavoriteCategory()}
                className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50 shrink-0"
              >
                추가
              </button>
            </div>

            <div className="mb-3">
              <label className="mb-1 block text-xs font-medium text-muted-foreground">메모(선택)</label>
              <textarea
                value={favoriteMemoDraft}
                onChange={(e) => setFavoriteMemoDraft(e.target.value)}
                placeholder="이 물건에 대해 기억해둘 내용을 적어보세요"
                rows={3}
                className="w-full resize-none rounded-lg border border-border bg-input-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {isFavorite && (
                  <button
                    type="button"
                    disabled={favoriteSaving}
                    onClick={() => void removeFavoriteFromPicker()}
                    className="text-xs font-medium text-red-500 hover:text-red-600 transition-colors disabled:opacity-50"
                  >
                    관심 해제
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFavoritePickerOpen(false)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  취소
                </button>
              </div>
              <button
                type="button"
                disabled={favoriteSaving}
                onClick={() => void confirmAddFavorite()}
                className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"
              >
                {favoriteSaving ? "저장 중..." : "저장"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
