"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Heart, Calendar, SlidersHorizontal, Search, Wallet, X, LayoutGrid, List, ChevronDown } from "lucide-react";
import { FilterPresetBar } from "@/components/home/FilterPresetBar";
import type { AuctionItem, UserProfile } from "@/types/auction";
import { dedupeStrategyTagsByLabel } from "@/types/auction";
import { clearAuthCookie, getLoginRedirect } from "@/lib/auth";
import {
  fetchRecommendations,
  fetchFavorites,
  fetchStrategyLabelOptions,
  addFavorite,
  removeFavorite,
  logoutUser,
  logUserAction,
  logUserActionsBatch,
  updateMyProfile,
  type FavoriteItem,
} from "@/lib/api";
import { useProfileStore } from "@/store/useProfileStore";
import { AppHeader, HEADER_BTN, HEADER_NAV_TRAILING, HEADER_TAB_ACTIVE } from "@/components/AppHeader";
import { AccountNavLink } from "@/components/AccountNavLink";
import { useRedevelopmentTab } from "@/components/useRedevelopmentTab";
import { AuctionDetailModal } from "@/components/AuctionDetailModal";
import { CaseStateBadge } from "@/components/CaseStateBadge";
import { InvestmentInfoSection } from "@/components/InvestmentInfoSection";
import { SelectField, MoneyInputField, InvestmentGoalField, CheckboxField } from "@/components/InvestmentFormFields";
import {
  EXISTING_LOAN_OPTIONS,
  HOUSING_COUNT_OPTIONS,
  INVESTABLE_FUNDS_OPTIONS,
  TARGET_RETURN_OPTIONS,
  CREDIT_SCORE_OPTIONS,
  ANNUAL_NET_INCOME_OPTIONS,
} from "@/data/investment-options";
import { formatWonShort, parseMoneyToWon } from "@/lib/investment-money";
import { housingLoanLabel } from "@/lib/loan-policy-label";
import { estimateDefaultProfit } from "@/lib/profit-calculator";
import { RecommendCard, type LoanInfo } from "@/components/RecommendCard";
import { getFailureRateRatio, getFailureRoundCount } from "@/lib/failure-rate";
import { CITIES } from "@/data/korea-regions";
import { PROPERTY_TYPE_OPTIONS } from "@/data/property-type-options";
import {
  parseBidDate,
  progressLabelToStatus,
  isBidDateEnded,
  PROGRESS_STATUS_LABELS,
  PROGRESS_STATUS_OPTIONS,
} from "@/lib/progress-status-filter";

const fmtEok = (n: number) => {
  if (!n) return "-";
  const abs = Math.abs(n);
  if (abs >= 100000000) return `${(abs / 100000000).toFixed(2)}억`;
  if (abs >= 10000) return `${Math.round(abs / 10000).toLocaleString("ko-KR")}만`;
  return abs.toLocaleString("ko-KR");
};

const HIDDEN_SPECIAL_NOTE_PATTERNS = [/공시가/, /임차권\s*등기/];

function displaySpecialNote(specialNote: string | null | undefined): string {
  if (!specialNote || specialNote === "없음") return "";
  const visible = specialNote
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && !HIDDEN_SPECIAL_NOTE_PATTERNS.some((re) => re.test(part)));
  return visible.join("/");
}

function formatAreaLabel(area: string | null | undefined): string {
  const num = Number.parseFloat(String(area ?? "").match(/[\d.]+/)?.[0] ?? "");
  if (!Number.isFinite(num) || num <= 0) return "-";
  const pyeong = Math.round(num / 3.3);
  return `건물 전용${pyeong}평(${num}㎡)`;
}

function bidDatePresentation(bidDate: string | null | undefined, caseState: string | null | undefined) {
  const state = String(caseState ?? "").replace(/\s+/g, "");
  if (/기일변경|변경/.test(state)) {
    return { label: "기일 변경", className: "bg-slate-100 text-slate-600 border-slate-200" };
  }
  const parsed = parseBidDate(bidDate ?? "");
  if (!parsed) return { label: "일정 확인", className: "bg-slate-100 text-slate-500 border-slate-200" };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  const days = Math.round((parsed.getTime() - today.getTime()) / 86_400_000);
  if (days < 0 || isBidDateEnded(bidDate ?? "", caseState ?? undefined)) {
    return { label: "입찰 종료", className: "bg-red-50 text-red-600 border-red-100" };
  }
  if (days === 0) return { label: "오늘 입찰", className: "bg-orange-100 text-orange-700 border-orange-200" };
  if (days <= 7) return { label: `D-${days}`, className: "bg-orange-50 text-orange-700 border-orange-200" };
  return { label: `D-${days}`, className: "bg-blue-50 text-blue-700 border-blue-100" };
}


/** 물건의 최종 대출금액(낙찰가 - 필요자기자금). 감정가·낙찰가·소득 기준 중
 *  가장 낮은 값이 이미 반영된 결과다. */
function finalLoanAmount(item: AuctionItem, loanInfo: LoanInfo | undefined): number | null {
  if (!loanInfo) return null;
  return item.minPrice - loanInfo.requiredEquity;
}

type RecommendFilters = {
  /** 다중 선택 가능(사용자 요청, 2026-07-23). */
  city: string[];
  propType: string[];
  maxFailureRate: string;
  favoritesOnly: boolean;
  progressStatus: string;
  strategyLabel: string[];
  /** 권리분석 키워드 — 하나라도 들어 있는 물건만(사용자 요청, 2026-10-26). */
  rightsKeyword: string[];
  /** 키워드 검색 범위: 임차현황표(기본) / 메모 / 글 전체. */
  rightsScope: "table" | "memo" | "all";
  /** 키워드를 가진 임차인 중 대항력 있는 임차인이 있는 물건만. */
  rightsOpposable: boolean;
  minArea: string;
  maxArea: string;
  /** 조회수 범위(관리자 전용). */
  minViews: string;
  maxViews: string;
  /** 낙찰 물건 입찰자 수 범위(관리자 전용). */
  minBidders: string;
  maxBidders: string;
  /** "N개년 실거래 개수" 필터(사용자 요청, 2026-08-10) — 예: 1개년+10
   * 이면 올해 실거래 건수가 10건 이상인 물건만. */
  tradingYears: string;
  tradingMinCount: string;
};

const EMPTY_RECOMMEND_FILTERS: RecommendFilters = {
  city: [],
  propType: [],
  maxFailureRate: "",
  favoritesOnly: false,
  progressStatus: PROGRESS_STATUS_LABELS.active,
  strategyLabel: [],
  rightsKeyword: [],
  rightsScope: "table",
  rightsOpposable: false,
  minArea: "",
  maxArea: "",
  minViews: "",
  maxViews: "",
  minBidders: "",
  maxBidders: "",
  tradingYears: "",
  tradingMinCount: "",
};

// favoritesOnly도 서버에 그대로 보낸다(백엔드는 이미 지원) — 예전엔
// "토글 즉시 반영을 위해" 클라이언트에서만 걸렀는데, 그러면 관심물건이
// 현재 로드된 페이지(예: 30건)에 없을 때 실제로는 다른 페이지에 있는
// 관심물건인데도 "검색 결과 없음"으로 잘못 보였다(실측: 검색어로
// 좁혀서 그 물건을 서버가 직접 찾아 반환할 때만 보이고, 검색어를
// 지우면 사라짐 — 클라이언트 필터링이 "로드된 목록 중에서만" 걸렀기
// 때문, 2026-07-24).
function toApiFilters(
  filters: RecommendFilters,
  searchText: string,
): {
  city?: string[];
  propType?: string[];
  maxFailureRate?: string;
  favoritesOnly?: boolean;
  progressStatus?: "all" | "active" | "ended";
  search?: string;
  strategyLabel?: string[];
  rightsKeyword?: string[];
  rightsScope?: "table" | "memo" | "all";
  rightsOpposable?: boolean;
  minArea?: number;
  maxArea?: number;
  minViews?: number;
  maxViews?: number;
  minBidders?: number;
  maxBidders?: number;
  tradingYears?: number;
  tradingMinCount?: number;
} {
  // 관심물건 보기는 상세 필터·검색과 독립된 목록 모드다. 켜져 있을 때는
  // 이전에 선택한 조건을 API로 보내지 않아 관심 등록한 전체 물건을 보여준다.
  if (filters.favoritesOnly) {
    return { favoritesOnly: true };
  }

  return {
    city: filters.city.length > 0 ? filters.city : undefined,
    propType: filters.propType.length > 0 ? filters.propType : undefined,
    maxFailureRate: filters.maxFailureRate || undefined,
    favoritesOnly: filters.favoritesOnly || undefined,
    progressStatus: progressLabelToStatus(filters.progressStatus),
    search: searchText.trim() || undefined,
    strategyLabel: filters.strategyLabel.length > 0 ? filters.strategyLabel : undefined,
    rightsKeyword: filters.rightsKeyword.length > 0 ? filters.rightsKeyword : undefined,
    rightsScope: filters.rightsKeyword.length > 0 ? filters.rightsScope : undefined,
    rightsOpposable: filters.rightsKeyword.length > 0 && filters.rightsOpposable ? true : undefined,
    minArea: filters.minArea ? Number(filters.minArea) || undefined : undefined,
    maxArea: filters.maxArea ? Number(filters.maxArea) || undefined : undefined,
    minViews: filters.minViews ? Number(filters.minViews) : undefined,
    maxViews: filters.maxViews ? Number(filters.maxViews) : undefined,
    minBidders: filters.minBidders ? Number(filters.minBidders) : undefined,
    maxBidders: filters.maxBidders ? Number(filters.maxBidders) : undefined,
    // 두 값이 모두 있어야 서버가 실제로 필터링한다(둘 중 하나만 있으면
    // 무시) — 연도만 고르고 개수를 안 넣은 상태로 걸리지 않게.
    tradingYears:
      filters.tradingYears && filters.tradingMinCount
        ? Number(filters.tradingYears) || undefined
        : undefined,
    tradingMinCount:
      filters.tradingYears && filters.tradingMinCount
        ? Number(filters.tradingMinCount) || undefined
        : undefined,
  };
}

/** 체크박스 목록으로 여러 값을 고를 수 있는 드롭다운. 선택된 항목이
 * 있으면 실제 선택한 값들을 콤마로 나열해서, 없으면 placeholder
 * ("전체")로 표시한다(사용자 요청: 지역/물건종류/투자 전략 중복 선택,
 * "N개 선택" 대신 실제 값 표시, 2026-07-23). */
function MultiSelectDropdown({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  function toggle(value: string) {
    onChange(
      selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value],
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={selected.length > 0 ? selected.join(", ") : undefined}
        className="w-full h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-primary/20"
      >
        <span className={`truncate ${selected.length === 0 ? "text-muted-foreground" : ""}`}>
          {selected.length === 0 ? "전체" : selected.join(", ")}
        </span>
        <ChevronDown size={16} className="text-muted-foreground shrink-0" />
      </button>
      {open && (
        <div className="absolute z-10 mt-1 w-full max-h-60 overflow-y-auto border border-border rounded-sm bg-card shadow-lg py-1">
          {options.map((opt) => (
            <label
              key={opt}
              className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-secondary cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={selected.includes(opt)}
                onChange={() => toggle(opt)}
                className="accent-primary"
              />
              {opt}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** 권리분석 키워드를 고르는 칩 목록. 기본 키워드("미상")에 직접 단어를 계속 추가할 수 있고, 추가한 단어는 이
 * 브라우저에 저장된다. 칩을 눌러 선택/해제하며, 선택한 단어 중 하나라도 들어 있는 물건만 보인다. */
const RIGHTS_KEYWORDS_KEY = "coachpick-rights-keywords";
const DEFAULT_RIGHTS_KEYWORDS = ["미상"];

function loadCustomRightsKeywords(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RIGHTS_KEYWORDS_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
  } catch {
    return [];
  }
}

function RightsKeywordPicker({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
  const [custom, setCustom] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  useEffect(() => setCustom(loadCustomRightsKeywords()), []);
  const all = [...DEFAULT_RIGHTS_KEYWORDS, ...custom.filter((k) => !DEFAULT_RIGHTS_KEYWORDS.includes(k))];

  function saveCustom(next: string[]) {
    setCustom(next);
    try {
      localStorage.setItem(RIGHTS_KEYWORDS_KEY, JSON.stringify(next));
    } catch {
      // 저장이 막힌 환경이면 이번 화면에서만 유지된다.
    }
  }
  function add() {
    // 서버가 쉼표로 값을 나누므로 쉼표는 공백으로 바꾼다.
    const word = draft.replace(/,/g, " ").trim();
    if (!word) return;
    if (!all.includes(word)) saveCustom([...custom, word]);
    if (!selected.includes(word)) onChange([...selected, word]);
    setDraft("");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {all.map((k) => {
          const on = selected.includes(k);
          const removable = !DEFAULT_RIGHTS_KEYWORDS.includes(k);
          return (
            <span
              key={k}
              className={`inline-flex items-center overflow-hidden rounded-full border text-[13px] ${
                on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground"
              }`}
            >
              <button type="button" onClick={() => onChange(on ? selected.filter((v) => v !== k) : [...selected, k])} className="px-3 py-1 font-medium">
                {k}
              </button>
              {removable && (
                <button
                  type="button"
                  title="이 키워드 삭제"
                  onClick={() => {
                    saveCustom(custom.filter((v) => v !== k));
                    onChange(selected.filter((v) => v !== k));
                  }}
                  className="px-2 py-1 opacity-70 hover:opacity-100"
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="찾을 단어 추가 (예: 위반건축물)"
          className="flex-1 h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <button type="button" onClick={add} className="h-10 px-3 text-sm font-medium border border-border rounded-sm hover:bg-secondary">
          추가
        </button>
      </div>
    </div>
  );
}

function RecommendFilterModal({
  filters,
  strategyLabelOptions,
  canFilterRights,
  canFilterViews,
  onClose,
  onApply,
}: {
  filters: RecommendFilters;
  strategyLabelOptions: string[];
  /** 임차인·등기 정보를 볼 수 있는 등급(컨설팅수강생 이상)만 권리분석 키워드 필터를 쓴다. */
  canFilterRights: boolean;
  canFilterViews: boolean;
  onClose: () => void;
  onApply: (next: RecommendFilters) => void;
}) {
  const [city, setCity] = useState(filters.city);
  const [propType, setPropType] = useState(filters.propType);
  const [maxFailureRate, setMaxFailureRate] = useState(filters.maxFailureRate);
  const [progressStatus, setProgressStatus] = useState(filters.progressStatus);
  const [strategyLabel, setStrategyLabel] = useState(filters.strategyLabel);
  const [rightsKeyword, setRightsKeyword] = useState(filters.rightsKeyword);
  const [rightsScope, setRightsScope] = useState(filters.rightsScope);
  const [rightsOpposable, setRightsOpposable] = useState(filters.rightsOpposable);
  const [minArea, setMinArea] = useState(filters.minArea);
  const [maxArea, setMaxArea] = useState(filters.maxArea);
  const [minViews, setMinViews] = useState(filters.minViews ?? "");
  const [maxViews, setMaxViews] = useState(filters.maxViews ?? "");
  const [minBidders, setMinBidders] = useState(filters.minBidders ?? "");
  const [maxBidders, setMaxBidders] = useState(filters.maxBidders ?? "");
  const [tradingYears, setTradingYears] = useState(filters.tradingYears);
  const [tradingMinCount, setTradingMinCount] = useState(filters.tradingMinCount);
  const contentRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);
  // 지금 창에서 고른 조건(적용·즐겨찾기 저장에 함께 쓴다).
  const current: RecommendFilters = {
    city,
    propType,
    maxFailureRate,
    favoritesOnly: filters.favoritesOnly,
    progressStatus,
    strategyLabel,
    rightsKeyword,
    rightsScope,
    rightsOpposable,
    minArea,
    maxArea,
    minViews,
    maxViews,
    minBidders,
    maxBidders,
    tradingYears,
    tradingMinCount,
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-0 sm:p-6 overflow-y-auto bg-black/45"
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
      <div
        ref={contentRef}
        className="relative w-full max-w-md sm:my-4 min-h-screen sm:min-h-0 bg-card border-0 sm:border border-border rounded-none sm:rounded-sm shadow-xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-base font-bold text-foreground">상세 필터</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-sm hover:bg-secondary">
            <X size={18} />
          </button>
        </div>
        <p className="text-[13px] text-muted-foreground mb-5">
          조건을 선택하면 추천 물건 리스트가 바로 필터링됩니다.
        </p>

        {/* 저장 당시에 없던 항목은 기본값으로 채운다. */}
        <FilterPresetBar<RecommendFilters>
          current={current}
          onApply={(saved) => onApply({ ...EMPTY_RECOMMEND_FILTERS, ...saved, favoritesOnly: false })}
        />

        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-muted-foreground text-[13px]">지역</span>
            <MultiSelectDropdown label="지역" options={CITIES} selected={city} onChange={setCity} />
          </div>

          <div className="space-y-1.5">
            <span className="text-muted-foreground text-[13px]">물건종류</span>
            <MultiSelectDropdown
              label="물건종류"
              options={[...PROPERTY_TYPE_OPTIONS]}
              selected={propType}
              onChange={setPropType}
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-muted-foreground text-[13px]">전용면적(㎡)</span>
              <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="decimal"
                value={minArea}
                onChange={(e) => setMinArea(e.target.value)}
                placeholder="최소"
                className="w-full h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <span className="text-muted-foreground text-sm shrink-0">~</span>
              <input
                type="number"
                inputMode="decimal"
                value={maxArea}
                onChange={(e) => setMaxArea(e.target.value)}
                placeholder="최대"
                className="w-full h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          <label className="block text-sm space-y-1.5">
            <span className="text-muted-foreground text-[13px]">유찰률(감정가 대비 최저가, 이하)</span>
            <select
              value={maxFailureRate}
              onChange={(e) => setMaxFailureRate(e.target.value)}
              className="w-full h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">전체</option>
              <option value="100">100% 이하 (신건 포함)</option>
              <option value="80">80% 이하</option>
              <option value="70">70% 이하</option>
              <option value="60">60% 이하</option>
              <option value="50">50% 이하</option>
            </select>
          </label>

          <label className="block text-sm space-y-1.5">
            <span className="text-muted-foreground text-[13px]">진행상태</span>
            <select
              value={progressStatus}
              onChange={(e) => setProgressStatus(e.target.value)}
              className="w-full h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              {PROGRESS_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>

          {strategyLabelOptions.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-muted-foreground text-[13px]">투자 전략</span>
              <MultiSelectDropdown
                label="투자 전략"
                options={strategyLabelOptions}
                selected={strategyLabel}
                onChange={setStrategyLabel}
              />
            </div>
          )}

          {canFilterViews && (
            <div className="space-y-1.5">
              <span className="text-muted-foreground text-[13px]">조회수 (관리자 전용)</span>
              <div className="flex items-center gap-2">
                {([["최소", minViews, setMinViews], ["최대", maxViews, setMaxViews]] as const).map(([label, value, setValue], index) => (
                  <Fragment key={label}>
                    {index === 1 && <span className="text-muted-foreground">~</span>}
                    <input
                      inputMode="numeric"
                      value={value}
                      onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder={label}
                      className="h-10 min-w-0 flex-1 rounded-sm border border-border bg-card px-3 text-sm text-foreground"
                    />
                  </Fragment>
                ))}
              </div>
            </div>
          )}

          {canFilterViews && (
            <div className="space-y-1.5">
              <span className="text-muted-foreground text-[13px]">낙찰 사례 · 입찰자 수 (관리자 전용)</span>
              <div className="flex items-center gap-2">
                {([["최소 (예: 1)", minBidders, setMinBidders], ["최대", maxBidders, setMaxBidders]] as const).map(([label, value, setValue], index) => (
                  <Fragment key={label}>
                    {index === 1 && <span className="text-muted-foreground">~</span>}
                    <input
                      inputMode="numeric"
                      value={value}
                      onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder={label}
                      className="h-10 min-w-0 flex-1 rounded-sm border border-border bg-card px-3 text-sm text-foreground"
                    />
                  </Fragment>
                ))}
                <span className="text-sm text-muted-foreground">명</span>
              </div>
              <p className="text-xs text-muted-foreground">입력하면 낙찰 물건만 보여 줍니다. 이때 내 투자금 조건과 진행상태는 적용하지 않습니다.</p>
            </div>
          )}

          {canFilterRights && (
            <div className="space-y-1.5">
              <span className="text-muted-foreground text-[13px]">권리분석 키워드 (하나라도 포함)</span>
              <div className="inline-flex overflow-hidden rounded-sm border border-border text-[13px] font-medium" role="group" aria-label="검색 범위">
                {([
                  ["table", "임차현황표"],
                  ["memo", "메모"],
                  ["all", "글 전체"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRightsScope(value)}
                    aria-pressed={rightsScope === value}
                    className={`px-3 py-1.5 ${rightsScope === value ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[12px] text-muted-foreground">
                {rightsScope === "table"
                  ? "임차현황표(임차인·점유·보증금 등 표)에서만 찾습니다. 하단 [기타사항] 메모는 제외합니다."
                  : rightsScope === "memo"
                    ? "표 아래 [기타사항] 메모 문장에서만 찾습니다."
                    : "표와 메모, 등기 권리내역까지 글 전체에서 찾습니다."}
              </p>
              <RightsKeywordPicker selected={rightsKeyword} onChange={setRightsKeyword} />
              <label className="flex items-start gap-2 pt-1 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rightsOpposable}
                  onChange={(e) => setRightsOpposable(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">대항력 있는 임차인만</span>
                  <span className="block text-[12px] text-muted-foreground">
                    위 키워드(예: 미상)를 가진 임차인 중, 전입일이 말소기준일보다 빠른 임차인이 있는 물건만 보여줍니다.
                  </span>
                </span>
              </label>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-muted-foreground text-[13px]">최근 주변 실거래</span>
            <div className="flex items-center gap-2">
              <select
                value={tradingYears}
                onChange={(e) => setTradingYears(e.target.value)}
                className="w-28 h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">전체</option>
                <option value="1">1개년</option>
                <option value="2">2개년</option>
                <option value="3">3개년</option>
              </select>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={tradingMinCount}
                onChange={(e) => setTradingMinCount(e.target.value)}
                placeholder="예: 10"
                disabled={!tradingYears}
                className="flex-1 h-10 px-3 border border-border rounded-sm bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-50 disabled:bg-secondary/40"
              />
              <span className="text-muted-foreground text-sm shrink-0">건 이상</span>
            </div>
          </div>

        </div>

        <div className="flex justify-between gap-2 mt-6">
          <button
            type="button"
            onClick={() => {
              setCity([]);
              setPropType([]);
              setMaxFailureRate("");
              setProgressStatus(PROGRESS_STATUS_LABELS.active);
              setStrategyLabel([]);
              setRightsKeyword([]);
              setRightsScope("table");
              setRightsOpposable(false);
              setMinArea("");
              setMaxArea("");
              setMinViews("");
              setMaxViews("");
              setMinBidders("");
              setMaxBidders("");
              setTradingYears("");
              setTradingMinCount("");
            }}
            className="px-4 py-2 text-sm font-medium border border-border rounded-sm hover:bg-secondary transition-colors"
          >
            초기화
          </button>
          <button
            type="button"
            onClick={() => onApply(current)}
            className="px-5 py-2 text-sm font-semibold bg-primary text-primary-foreground rounded-sm hover:bg-accent transition-colors"
          >
            필터 적용
          </button>
        </div>
      </div>
    </div>
  );
}

function WelcomeGuideModal({ onClose }: { onClose: () => void }) {
  const contentRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/45"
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
      <div
        ref={contentRef}
        className="relative w-full max-w-sm bg-card border border-border rounded-sm shadow-xl p-5 sm:p-6"
      >
        <h2 className="text-base font-bold text-foreground mb-3">
          회원님의 투자정보를 바탕으로 추천된 물건입니다.
        </h2>
        <p className="text-[13px] text-muted-foreground leading-relaxed mb-5">
          '투자정보'에서 자금, 지역, 투자목적을 변경하면 추천 결과도 함께 변경됩니다.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="w-full px-4 py-2.5 text-sm font-semibold bg-primary text-primary-foreground rounded-sm hover:bg-accent transition-colors"
        >
          확인
        </button>
      </div>
    </div>
  );
}

function InvestmentInfoModal({
  profile,
  onClose,
  onSaved,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSaved: (updated: UserProfile) => void;
}) {
  const [investableFunds, setInvestableFunds] = useState(profile.investableFunds ?? "");
  const [existingLoanAmount, setExistingLoanAmount] = useState(profile.existingLoanAmount ?? "");
  const [housingCount, setHousingCount] = useState(String(profile.housingCount ?? 0));
  const [creditScore, setCreditScore] = useState(profile.creditScore ?? "");
  const [annualNetIncome, setAnnualNetIncome] = useState(profile.annualNetIncome ?? "");
  const [targetReturn, setTargetReturn] = useState(profile.targetReturn ?? "");
  const [investmentGoal, setInvestmentGoal] = useState(profile.investmentGoal ?? "");
  const [firstTimeBuyer, setFirstTimeBuyer] = useState(profile.firstTimeBuyer ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // 목표 수익은 선택 항목이라 제외 — 비워두지 못하게 막을 필수 필드만 담는다.
  const [invalidFields, setInvalidFields] = useState<Set<string>>(new Set());
  const contentRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);

  async function handleSave() {
    const trimmedInvestableFunds = investableFunds.trim();
    const trimmedExistingLoanAmount = existingLoanAmount.trim();
    const trimmedCreditScore = creditScore.trim();
    const trimmedAnnualNetIncome = annualNetIncome.trim();
    const trimmedTargetReturn = targetReturn.trim();
    const trimmedInvestmentGoal = investmentGoal.trim();
    const parsedHousingCount = Number.parseInt(housingCount, 10);

    const missing = new Set<string>();
    if (!trimmedInvestableFunds) missing.add("investableFunds");
    if (!trimmedExistingLoanAmount) missing.add("existingLoanAmount");
    if (!trimmedCreditScore) missing.add("creditScore");
    if (!trimmedAnnualNetIncome) missing.add("annualNetIncome");
    if (!trimmedInvestmentGoal) missing.add("investmentGoal");
    if (Number.isNaN(parsedHousingCount) || parsedHousingCount < 0) {
      missing.add("housingCount");
    }

    if (missing.size > 0) {
      setInvalidFields(missing);
      setError(
        missing.has("housingCount") && missing.size === 1
          ? "주택수는 0 이상의 숫자로 입력해 주세요."
          : "빨간색으로 표시된 항목을 입력해 주세요.",
      );
      return;
    }

    setInvalidFields(new Set());
    setSaving(true);
    setError("");
    try {
      const updated = await updateMyProfile({
        investableFunds: trimmedInvestableFunds,
        existingLoanAmount: trimmedExistingLoanAmount,
        housingCount: parsedHousingCount,
        creditScore: trimmedCreditScore,
        annualNetIncome: trimmedAnnualNetIncome,
        targetReturn: trimmedTargetReturn,
        investmentGoal: trimmedInvestmentGoal,
        firstTimeBuyer,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장에 실패했습니다.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-0 sm:p-6 overflow-y-auto bg-black/45"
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
      <div
        ref={contentRef}
        className="relative w-full max-w-lg sm:my-4 min-h-screen sm:min-h-0 bg-card border-0 sm:border border-border rounded-none sm:rounded-sm shadow-xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-base font-bold text-foreground">투자정보 수정</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-sm hover:bg-secondary">
            <X size={18} />
          </button>
        </div>
        <p className="text-[13px] text-muted-foreground mb-5">
          여기서 수정한 내용이 추천 물건 리스트에 바로 반영됩니다.
        </p>

        {error && (
          <p className="mb-4 text-sm text-destructive bg-destructive/5 border border-destructive/20 rounded-sm px-3 py-2">
            {error}
          </p>
        )}

        <InvestmentInfoSection className="rounded-sm">
          <MoneyInputField
            label="투자가능자금"
            placeholder="투자가능자금 선택"
            value={investableFunds}
            onChange={(v) => {
              setInvestableFunds(v);
              setInvalidFields((prev) => {
                const next = new Set(prev);
                next.delete("investableFunds");
                return next;
              });
            }}
            options={INVESTABLE_FUNDS_OPTIONS}
            invalid={invalidFields.has("investableFunds")}
          />
          <MoneyInputField
            label="연순소득"
            placeholder="연순소득 선택"
            value={annualNetIncome}
            onChange={(v) => {
              setAnnualNetIncome(v);
              setInvalidFields((prev) => {
                const next = new Set(prev);
                next.delete("annualNetIncome");
                return next;
              });
            }}
            options={ANNUAL_NET_INCOME_OPTIONS}
            hint="* 매출이 아닌 순소득정보입니다."
            invalid={invalidFields.has("annualNetIncome")}
          />
          <MoneyInputField
            label="기존대출금액"
            placeholder="기존대출금액 선택"
            value={existingLoanAmount}
            onChange={(v) => {
              setExistingLoanAmount(v);
              setInvalidFields((prev) => {
                const next = new Set(prev);
                next.delete("existingLoanAmount");
                return next;
              });
            }}
            options={EXISTING_LOAN_OPTIONS}
            invalid={invalidFields.has("existingLoanAmount")}
          />
          <div className="flex items-end gap-4">
            <div className="flex-1">
              <SelectField
                label="주택수"
                placeholder="보유 주택수 선택"
                value={housingCount}
                onChange={(v) => {
                  setHousingCount(v);
                  if (v !== "0") setFirstTimeBuyer(false);
                  setInvalidFields((prev) => {
                    const next = new Set(prev);
                    next.delete("housingCount");
                    return next;
                  });
                }}
                options={HOUSING_COUNT_OPTIONS}
                invalid={invalidFields.has("housingCount")}
              />
            </div>
            <div className={`h-11 flex items-center ${housingCount !== "0" ? "opacity-40 pointer-events-none" : ""}`}>
              <CheckboxField
                label="생애최초 주택구입"
                checked={firstTimeBuyer}
                onChange={setFirstTimeBuyer}
              />
            </div>
          </div>
          <SelectField
            label="신용점수"
            placeholder="신용점수 선택"
            value={creditScore}
            onChange={(v) => {
              setCreditScore(v);
              setInvalidFields((prev) => {
                const next = new Set(prev);
                next.delete("creditScore");
                return next;
              });
            }}
            options={CREDIT_SCORE_OPTIONS}
            hint="* 나이스/KCB 신용점수는 토스/카카오를 통해 확인가능합니다."
            invalid={invalidFields.has("creditScore")}
          />
          <SelectField
            label="목표 수익 (선택)"
            placeholder="목표 수익 선택 — 선택 안 하면 필터 없이 추천"
            value={targetReturn}
            onChange={setTargetReturn}
            options={TARGET_RETURN_OPTIONS}
          />
          <InvestmentGoalField
            value={investmentGoal}
            onChange={(v) => {
              setInvestmentGoal(v);
              setInvalidFields((prev) => {
                const next = new Set(prev);
                next.delete("investmentGoal");
                return next;
              });
            }}
            invalid={invalidFields.has("investmentGoal")}
          />
        </InvestmentInfoSection>

        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium border border-border rounded-sm hover:bg-secondary transition-colors disabled:opacity-50"
          >
            닫기
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold bg-primary text-primary-foreground rounded-sm hover:bg-accent transition-colors disabled:opacity-50"
          >
            {saving ? "저장 중..." : "저장하고 추천 새로고침"}
          </button>
        </div>
      </div>
    </div>
  );
}

function RecommendListRow({
  item,
  loanInfo,
  firstTimeBuyer,
  availableCapital,
  isFavorite,
  favoriteBusy,
  onToggleFavorite,
  onOpen,
}: {
  item: AuctionItem;
  loanInfo: LoanInfo | undefined;
  firstTimeBuyer: boolean;
  availableCapital: number | null;
  isFavorite: boolean;
  favoriteBusy: boolean;
  onToggleFavorite: () => void;
  onOpen: () => void;
}) {
  const requiredEquity = loanInfo?.requiredEquity ?? null;
  const bidTiming = bidDatePresentation(item.bidDate, item.caseState);
  const loanAmount = finalLoanAmount(item, loanInfo);
  const loanPolicyLabel = loanInfo
    ? housingLoanLabel(loanInfo.loanPolicyLabel, firstTimeBuyer)
    : null;
  const failureRate = getFailureRateRatio(item.minPrice, item.appraisedValue);
  const failureCount = getFailureRoundCount(item.minPrice, item.appraisedValue, item.city);
  const isNew = failureRate === 100;
  const capitalUsageRatio = requiredEquity != null && availableCapital != null && availableCapital > 0
    ? (requiredEquity / availableCapital) * 100
    : null;
  const capitalBuffer = requiredEquity != null && availableCapital != null
    ? availableCapital - requiredEquity
    : null;
  const fitLabel = capitalUsageRatio == null
    ? "조건 확인"
    : capitalUsageRatio <= 70
      ? "조건 여유"
      : capitalUsageRatio <= 90
        ? "조건 충족"
        : "조건 경계";
  const recommendationReasons = [
    capitalBuffer != null
      ? capitalBuffer >= 0
        ? `투자가능자금 내 · ${formatWonShort(capitalBuffer)} 여유`
        : `필요자금 ${formatWonShort(Math.abs(capitalBuffer))} 초과`
      : null,
    loanInfo
      ? loanInfo.loanUnavailable
        ? "대출 조건 확인 필요"
        : `${loanInfo.regulatedArea ? "규제지역" : "비규제지역"} 대출 기준 반영`
      : null,
  ].filter((reason): reason is string => Boolean(reason));

  const isApartment = item.usage === "아파트";

  return (
    <div className="bg-card border border-border rounded-2xl p-4 md:px-5 md:py-4 hover:border-primary/25 hover:shadow-md hover:shadow-[rgba(30,58,95,0.08)] hover:-translate-y-px transition-all duration-150 group">
      <div className="flex items-start gap-3 md:gap-4">
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 text-left">
        <div className="flex items-start gap-3 md:gap-4">
        <div className="w-24 h-20 md:w-28 md:h-24 rounded-xl overflow-hidden flex-shrink-0 bg-secondary">
          <img
            src={
              isApartment ? "/thumb-apartment.jpg" : "/thumb-villa.jpg"
            }
            alt={item.usage || "물건"}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-[0.75rem] lg:text-[0.82rem] font-medium text-muted-foreground mb-1.5">{item.auctionNo}</p>
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="shrink-0 px-1.5 py-px rounded text-[0.66rem] lg:text-[0.7rem] font-semibold border bg-[#EEF4FF] text-[#2A5298] border-transparent">
              {item.usage || "물건"}
            </span>
            <CaseStateBadge caseState={item.caseState} />
            {isNew ? (
              <span className="shrink-0 px-1.5 py-px rounded text-[0.66rem] lg:text-[0.7rem] font-medium border bg-blue-50 text-blue-700 border-blue-100">
                신건
              </span>
            ) : failureRate != null ? (
              <span className="shrink-0 px-1.5 py-px rounded text-[0.66rem] lg:text-[0.7rem] font-medium border bg-amber-50 text-amber-700 border-amber-100">
                유찰 {failureCount}회<span className="hidden sm:inline"> · {failureRate}%</span>
              </span>
            ) : null}
            {displaySpecialNote(item.specialNote) && (
              <span className="min-w-0 px-1.5 py-px rounded text-[0.66rem] lg:text-[0.7rem] font-medium border bg-red-50 text-red-600 border-red-100 truncate">
                {displaySpecialNote(item.specialNote)}
              </span>
            )}
          </div>
          <p className="font-semibold text-[0.95rem] lg:text-base text-foreground truncate">{item.address}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.75rem] lg:text-[0.8rem] text-muted-foreground">
            <span className="truncate">{formatAreaLabel(item.area)}</span>
            <span>·</span>
            <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[0.64rem] lg:text-[0.68rem] font-bold ${bidTiming.className}`}>{bidTiming.label}</span>
            <span className={`shrink-0 ${bidTiming.label === "입찰 종료" ? "text-red-600 font-medium" : ""}`}>{item.bidDate || "-"}</span>
          </div>
          {item.strategyTagsList && item.strategyTagsList.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {dedupeStrategyTagsByLabel(item.strategyTagsList).map((tag) => (
                <span
                  key={tag.code}
                  title={tag.description}
                  className="inline-flex items-center gap-0.5 px-1.5 py-px rounded-full text-[0.66rem] lg:text-[0.7rem] font-semibold"
                  style={{
                    background: "linear-gradient(135deg,#F5F0FF,#FBF6FF)",
                    border: "1px solid rgba(147,51,234,0.18)",
                    color: "#7E22CE",
                  }}
                >
                  <span aria-hidden>💎</span>
                  {tag.label}
                </span>
              ))}
            </div>
          )}
          {recommendationReasons.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.72rem] lg:text-[0.78rem]">
              <span className={`rounded-full px-2 py-0.5 font-bold ${capitalUsageRatio != null && capitalUsageRatio > 90 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
                {fitLabel}
              </span>
              <span className="font-semibold text-primary">추천 이유</span>
              <span className="text-muted-foreground">{recommendationReasons.join(" · ")}</span>
            </div>
          )}
        </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/70 pt-3 md:hidden">
          <ListPriceMetric label="최소 투자금" value={requiredEquity != null ? formatWonShort(requiredEquity) : "-"} primary />
          <ListPriceMetric label="예상대출" value={loanAmount != null && loanAmount > 0 ? formatWonShort(loanAmount) : "-"} />
          <ListPriceMetric label="최저입찰가" value={fmtEok(item.minPrice)} />
          <ListPriceMetric label="감정가" value={fmtEok(item.appraisedValue)} muted />
        </div>
      </button>

        <div className="hidden md:grid flex-shrink-0 grid-cols-[9rem_8rem_7rem_7rem] lg:grid-cols-[9.25rem_8.5rem_7.25rem_7.25rem] items-center gap-3 self-stretch">
          {requiredEquity != null && (
            <div
              className="px-3 py-2.5 text-right"
              style={{
                background: "linear-gradient(135deg,#EEF4FF,#F0F5FF)",
                border: "1px solid rgba(42,82,152,0.12)",
                borderRadius: "0.75rem",
              }}
            >
              <div className="flex items-center justify-end gap-1 mb-0.5">
                {loanInfo && (
                  <span
                    className={`px-1 py-0.5 rounded text-[0.55rem] lg:text-[0.62rem] font-semibold ${
                      loanInfo.regulatedArea
                        ? "bg-red-50 text-red-600"
                        : "bg-emerald-50 text-emerald-600"
                    }`}
                  >
                    {loanInfo.regulatedArea ? "규제지역" : "비규제지역"}
                  </span>
                )}
                <p className="text-[0.62rem] lg:text-[0.68rem] font-semibold text-muted-foreground uppercase tracking-wide">최소 투자금</p>
              </div>
              <p className="font-bold text-primary text-sm lg:text-[0.95rem]" style={{ fontFamily: "'Inter', 'Noto Sans KR', sans-serif" }}>
                {formatWonShort(requiredEquity)}
              </p>
            </div>
          )}

          {loanInfo?.loanUnavailable ? (
            <div className="text-right flex-shrink-0 hidden lg:block">
              <p className="text-[0.62rem] lg:text-[0.68rem] text-red-500 font-semibold whitespace-nowrap">
                {loanPolicyLabel} · 대출불가
              </p>
            </div>
          ) : (
            loanPolicyLabel && loanAmount != null && loanAmount > 0 && (
              <div className="text-right flex-shrink-0 hidden lg:block">
                <p className="text-[0.62rem] lg:text-[0.68rem] text-muted-foreground mb-0.5 whitespace-nowrap">{loanPolicyLabel} 예상대출</p>
                <p className="font-semibold text-sm lg:text-[0.95rem] text-foreground/80" style={{ fontFamily: "'Inter', 'Noto Sans KR', sans-serif" }}>
                  {formatWonShort(loanAmount)}
                </p>
              </div>
            )
          )}

          <div className="text-right">
            <p className="text-[0.62rem] lg:text-[0.68rem] text-muted-foreground mb-0.5 whitespace-nowrap">최저입찰가</p>
            <p className="font-semibold text-sm lg:text-[0.95rem] text-foreground/80" style={{ fontFamily: "'Inter', 'Noto Sans KR', sans-serif" }}>
              {fmtEok(item.minPrice)}
            </p>
          </div>

          <div className="text-right">
            <p className="text-[0.62rem] lg:text-[0.68rem] text-muted-foreground mb-0.5 whitespace-nowrap">감정가</p>
            <p className="text-sm lg:text-[0.95rem] text-foreground/50" style={{ fontFamily: "'Inter', 'Noto Sans KR', sans-serif" }}>
              {fmtEok(item.appraisedValue)}
            </p>
          </div>
        </div>

      <div className="flex flex-col items-center gap-1 flex-shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          disabled={favoriteBusy}
          aria-label={isFavorite ? "관심물건 해제" : "관심물건 추가"}
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-secondary transition-colors disabled:opacity-50"
        >
          <Heart size={16} className={isFavorite ? "fill-rose-500 text-rose-500" : "text-muted-foreground"} />
        </button>
        <button type="button" onClick={onOpen} className="hidden lg:block whitespace-nowrap text-[0.75rem] font-semibold text-primary opacity-0 transition-opacity group-hover:opacity-100">
          상세보기 →
        </button>
      </div>
      </div>
    </div>
  );
}

function ListPriceMetric({ label, value, primary = false, muted = false }: { label: string; value: string; primary?: boolean; muted?: boolean }) {
  return (
    <div className="rounded-lg bg-secondary/35 px-3 py-2">
      <p className="text-[0.68rem] text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-[0.95rem] font-bold ${primary ? "text-primary" : muted ? "text-foreground/55" : "text-foreground/80"}`} style={{ fontFamily: "'Inter', 'Noto Sans KR', sans-serif" }}>
        {value}
      </p>
    </div>
  );
}

// 첫 로딩 속도를 위해 한 번에 가져오는 개수를 줄이고, 나머지는 스크롤 시
// 추가로 불러온다(사용자 피드백: "30개씩 로드되니까 로드 시간이 오래 걸리는
// 것 같다", 2026-08-20).
const PAGE_SIZE = 12;

const SORT_OPTIONS = ["최신순", "실투자금낮은순", "입찰기일순", "최저가낮은순", "감정가높은순"] as const;
type SortOption = (typeof SORT_OPTIONS)[number];

function sortRecommendItems(
  items: AuctionItem[],
  sortBy: SortOption,
  loanInfoByItemId: Record<string, LoanInfo>,
): AuctionItem[] {
  const withEquity = (item: AuctionItem) => loanInfoByItemId[item.id]?.requiredEquity ?? item.minPrice;
  const bidTime = (item: AuctionItem) => {
    const parsed = parseBidDate(item.bidDate ?? "");
    return parsed ? parsed.getTime() : Infinity;
  };

  const sorted = [...items];
  switch (sortBy) {
    case "실투자금낮은순":
      return sorted.sort((a, b) => withEquity(a) - withEquity(b));
    case "입찰기일순":
      return sorted.sort((a, b) => bidTime(a) - bidTime(b));
    case "최저가낮은순":
      return sorted.sort((a, b) => a.minPrice - b.minPrice);
    case "감정가높은순":
      return sorted.sort((a, b) => b.appraisedValue - a.appraisedValue);
    default:
      return sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}

export function HomePageClient() {
  const router = useRouter();
  const profile = useProfileStore((s) => s.profile);
  const fetchProfile = useProfileStore((s) => s.fetchProfile);
  const setProfile = useProfileStore((s) => s.setProfile);
  const patchProfile = useProfileStore((s) => s.patchProfile);
  const clearProfile = useProfileStore((s) => s.clearProfile);
  const queryClient = useQueryClient();

  const [currentBudget, setCurrentBudget] = useState<string | undefined>(undefined);
  const [selectedItem, setSelectedItem] = useState<AuctionItem | null>(null);
  const [favoriteBusyId, setFavoriteBusyId] = useState<string | null>(null);
  const [favoriteCategoryFilter, setFavoriteCategoryFilter] = useState<string | null>(null);
  const [showInvestmentModal, setShowInvestmentModal] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [debouncedSearchText, setDebouncedSearchText] = useState("");
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [filters, setFilters] = useState<RecommendFilters>(EMPTY_RECOMMEND_FILTERS);
  const [sortBy, setSortBy] = useState<SortOption>("입찰기일순");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showWelcomeGuide, setShowWelcomeGuide] = useState(false);

  const isAdmin = profile?.role === "admin";
  const redevelopmentTab = useRedevelopmentTab(selectedItem?.id, isAdmin);
  const isConsultant = profile?.role === "consultant";

  useEffect(() => {
    fetchProfile()
      .then((data) => {
        const guideKey = `welcomeGuideSeen:${data.id}`;
        if (typeof window !== "undefined" && !window.localStorage.getItem(guideKey)) {
          setShowWelcomeGuide(true);
        }
      })
      .catch(() => {});
  }, [fetchProfile]);

  function dismissWelcomeGuide() {
    setShowWelcomeGuide(false);
    if (profile && typeof window !== "undefined") {
      window.localStorage.setItem(`welcomeGuideSeen:${profile.id}`, "1");
    }
  }

  const strategyLabelOptionsQuery = useQuery({
    queryKey: ["strategy-label-options"],
    queryFn: fetchStrategyLabelOptions,
    staleTime: 5 * 60 * 1000,
  });
  const strategyLabelOptions = useMemo(
    () => (strategyLabelOptionsQuery.data ?? []).map((item) => item.label),
    [strategyLabelOptionsQuery.data],
  );

  const favoritesQuery = useQuery({
    queryKey: ["favorites"],
    queryFn: fetchFavorites,
  });
  const favorites = favoritesQuery.data ?? [];

  // apiFilters를 쿼리키에 그대로 쓰면 필터/검색어가 바뀔 때마다 새 쿼리로
  // 취급되어 자동으로 1페이지부터 다시 불러온다 — 기존 loadRecommendations
  // useEffect가 하던 일을 React Query가 대신한다.
  const apiFilters = useMemo(
    () => toApiFilters(filters, debouncedSearchText),
    [filters, debouncedSearchText],
  );

  const recommendationsQuery = useInfiniteQuery({
    queryKey: ["recommendations", currentBudget, apiFilters],
    queryFn: ({ pageParam }) =>
      fetchRecommendations(currentBudget, { limit: PAGE_SIZE, offset: pageParam }, apiFilters),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.hasMore ? allPages.reduce((sum, page) => sum + page.items.length, 0) : undefined,
    // 필터가 바뀌는 순간 목록이 빈 화면으로 깜빡이지 않도록 이전 결과를 유지한 채 새로 불러온다.
    placeholderData: keepPreviousData,
  });

  const items = useMemo(
    () => recommendationsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [recommendationsQuery.data],
  );
  const loanInfoByItemId = useMemo(() => {
    const merged: Record<string, LoanInfo> = {};
    for (const page of recommendationsQuery.data?.pages ?? []) {
      Object.assign(merged, page.loanInfoByItemId);
    }
    return merged;
  }, [recommendationsQuery.data]);
  const creditScoreWarning = recommendationsQuery.data?.pages[0]?.creditScoreWarning ?? false;
  // 서버가 알려주는 조건에 맞는 물건의 실제 전체 개수 — 지금까지 로드된
  // 개수(30건 단위 페이지네이션)가 아니라 이 값을 보여줘야 "총 30건"처럼
  // 실제보다 적어 보이는 착시가 없다(사용자 피드백, 2026-08-20).
  const totalCount = recommendationsQuery.data?.pages[0]?.total ?? 0;
  const loading = recommendationsQuery.isPending;
  // 필터를 바꾸면 새 결과가 올 때까지 이전 목록이 남는다 — 그동안 "적용 중" 표시를 띄운다.
  const applyingFilter = recommendationsQuery.isPlaceholderData && recommendationsQuery.isFetching;
  const loadingMore = recommendationsQuery.isFetchingNextPage;
  const hasMore = recommendationsQuery.hasNextPage ?? false;
  const loadError = recommendationsQuery.isError
    ? recommendationsQuery.error instanceof Error
      ? recommendationsQuery.error.message
      : "추천 물건을 불러오지 못했습니다."
    : "";

  function loadRecommendations(budget?: string) {
    setCurrentBudget(budget);
    queryClient.invalidateQueries({ queryKey: ["recommendations"] });
  }

  function loadMoreRecommendations() {
    if (recommendationsQuery.isFetchingNextPage || !recommendationsQuery.hasNextPage) return;
    recommendationsQuery.fetchNextPage();
  }

  // 검색어 입력은 타이핑마다 서버에 요청하지 않도록 디바운스한다.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchText(searchText), 400);
    return () => clearTimeout(timer);
  }, [searchText]);

  const [sentinelEl, setSentinelEl] = useState<HTMLDivElement | null>(null);
  const loadMoreRef = useRef(loadMoreRecommendations);
  loadMoreRef.current = loadMoreRecommendations;

  useEffect(() => {
    if (!sentinelEl) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMoreRef.current();
      },
      { rootMargin: "400px" },
    );
    observer.observe(sentinelEl);
    return () => observer.disconnect();
  }, [sentinelEl]);

  useEffect(() => {
    if (items.length === 0) return;
    const timer = setTimeout(() => {
      logUserActionsBatch(
        items.map((item) => ({ itemId: item.id, actionType: "impression", metadata: { recommended: true } })),
      );
    }, 800);
    return () => clearTimeout(timer);
  }, [items]);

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
      setFavoriteBusyId(auctionId);
      // 클릭 직후 하트와 상단 건수가 반응하도록 먼저 캐시를 낙관적으로 갱신한다.
      // 네트워크 요청이 실패하면 onError에서 이 물건만 원래 상태로 되돌린다.
      await queryClient.cancelQueries({ queryKey: ["favorites"] });
      const previous = queryClient.getQueryData<FavoriteItem[]>(["favorites"]);
      queryClient.setQueryData<FavoriteItem[]>(["favorites"], (prev = []) => {
        const withoutExisting = prev.filter((favorite) => favorite.auctionId !== auctionId);
        return next
          ? [...withoutExisting, { auctionId, category: category?.trim() || null, memo: memo?.trim() || null }]
          : withoutExisting;
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context) queryClient.setQueryData(["favorites"], context.previous);
    },
    onSettled: () => setFavoriteBusyId(null),
  });

  async function handleToggleFavorite(auctionId: string, next: boolean, category?: string | null, memo?: string | null) {
    await toggleFavoriteMutation.mutateAsync({ auctionId, next, category, memo });
  }

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.auctionId)), [favorites]);
  const favoriteById = useMemo(() => {
    const map = new Map<string, FavoriteItem>();
    for (const f of favorites) map.set(f.auctionId, f);
    return map;
  }, [favorites]);
  // 관심등록 시 카테고리를 지정하지 않은 물건은 favorites/page.tsx와 동일하게
  // "미분류"로 묶어 필터 칩에 노출한다(사용자 요청, 2026-08-04: "관심물건을
  // 누를때 카테고리별로도 물건을 볼 수 있게 해줘").
  const FAVORITE_UNCATEGORIZED = "미분류";
  const favoriteCategories = useMemo(() => {
    const set = new Set<string>();
    for (const f of favorites) if (f.category) set.add(f.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ko"));
  }, [favorites]);

  const filteredItems = sortRecommendItems(items, sortBy, loanInfoByItemId).filter((item) => {
    if (!filters.favoritesOnly || !favoriteCategoryFilter) return true;
    const category = favoriteById.get(item.id)?.category?.trim() || FAVORITE_UNCATEGORIZED;
    return category === favoriteCategoryFilter;
  });
  // 관심물건 카테고리 세부 필터는 서버 total에 반영되지 않는(클라이언트 전용)
  // 필터라 이때만 실제로 로드·필터된 개수를 보여준다. 그 외에는 서버가 알려준
  // 전체 개수를 보여준다.
  const displayedTotalCount =
    filters.favoritesOnly && favoriteCategoryFilter ? filteredItems.length : totalCount;
  const availableCapital = parseMoneyToWon(currentBudget ?? profile?.investableFunds ?? "");

  const activeFilterCount =
    (filters.city.length > 0 ? 1 : 0) +
    (filters.propType.length > 0 ? 1 : 0) +
    (filters.maxFailureRate ? 1 : 0) +
    (filters.progressStatus !== PROGRESS_STATUS_LABELS.active ? 1 : 0) +
    (filters.strategyLabel.length > 0 ? 1 : 0) +
    (filters.rightsKeyword.length > 0 ? 1 : 0) +
    (filters.minArea || filters.maxArea ? 1 : 0) +
    (isAdmin && (filters.minViews || filters.maxViews) ? 1 : 0) +
    (isAdmin && (filters.minBidders || filters.maxBidders) ? 1 : 0) +
    (filters.tradingYears && filters.tradingMinCount ? 1 : 0);

  return (
    <div className="min-h-screen bg-background" style={{ fontFamily: "'Noto Sans KR', sans-serif" }}>
      <div className="sm:sticky sm:top-0 z-50">
        <AppHeader
          maxWidth="1400"
          nav={
            <>
              <span className={HEADER_TAB_ACTIVE}>추천 물건</span>
              {isAdmin && (
                <Link href="/search" className={HEADER_BTN}>
                  전체 검색
                </Link>
              )}
              {isConsultant && (
                <Link href="/consultant" className={HEADER_BTN}>
                  컨설턴트
                </Link>
              )}
              <Link href="/favorites" className={HEADER_BTN}>
                내 물건
              </Link>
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
                <button type="button" onClick={handleLogout} className={HEADER_BTN} aria-label="로그아웃">
                  <LogOut size={16} />
                  <span className="hidden sm:inline">로그아웃</span>
                </button>
              </div>
            </>
          }
        />
      </div>

      <div className="sticky top-0 sm:top-14 z-40">
        <div className="bg-white" style={{ borderTop: "1px solid rgba(30,58,95,0.08)", borderBottom: "1px solid rgba(30,58,95,0.08)" }}>
          <div className="max-w-[1400px] mx-auto px-4 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3 sm:flex-wrap">
            <div className="flex items-center gap-2 sm:contents">
              <div className="relative flex-1 min-w-0 sm:flex-none sm:w-[280px] sm:shrink-0">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="주소, 사건번호(1202, 타경1202)"
                  className="w-full h-9 pl-10 pr-4 border border-transparent text-sm focus:outline-none focus:border-primary/30 focus:ring-2 focus:ring-primary/10 transition-all"
                  style={{ background: "#F4F6F9", borderRadius: "0.5rem" }}
                />
              </div>
              <button
                type="button"
                onClick={() => setShowFilterModal(true)}
                className="h-9 px-3 sm:px-4 flex items-center gap-1.5 sm:gap-2 border border-border text-sm font-normal text-foreground/70 hover:bg-secondary/60 transition-colors shrink-0"
                style={{ borderRadius: "0.5rem" }}
              >
                <SlidersHorizontal size={14} />
                <span>상세 필터</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold">
                    {activeFilterCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowInvestmentModal(true)}
                className="h-9 px-3 sm:px-4 flex items-center gap-1.5 sm:gap-2 border border-border text-sm font-normal text-foreground/70 hover:bg-secondary/60 transition-colors shrink-0"
                style={{ borderRadius: "0.5rem" }}
              >
                <Wallet size={14} />
                <span>투자정보</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFavoriteCategoryFilter(null);
                  setFilters((current) => ({
                    ...current,
                    favoritesOnly: !current.favoritesOnly,
                  }));
                }}
                aria-pressed={filters.favoritesOnly}
                className={`h-9 px-3 sm:px-4 flex items-center gap-1.5 sm:gap-2 border text-sm font-medium transition-colors shrink-0 ${
                  filters.favoritesOnly
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : "border-border text-foreground/70 hover:bg-secondary/60"
                }`}
                style={{ borderRadius: "0.5rem" }}
              >
                <Heart size={14} fill={filters.favoritesOnly ? "currentColor" : "none"} />
                <span className="hidden sm:inline">관심물건</span>
                <span className="sm:hidden">관심</span>
                <span className="text-[11px]">({favoriteIds.size})</span>
              </button>
            </div>

            {filters.favoritesOnly && favoriteCategories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 w-full">
                <button
                  type="button"
                  onClick={() => setFavoriteCategoryFilter(null)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    favoriteCategoryFilter === null
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground border-border hover:bg-secondary/60"
                  }`}
                >
                  전체
                </button>
                {favoriteCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFavoriteCategoryFilter(c)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      favoriteCategoryFilter === c
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-muted-foreground border-border hover:bg-secondary/60"
                    }`}
                  >
                    {c}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setFavoriteCategoryFilter(FAVORITE_UNCATEGORIZED)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    favoriteCategoryFilter === FAVORITE_UNCATEGORIZED
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground border-border hover:bg-secondary/60"
                  }`}
                >
                  미분류
                </button>
              </div>
            )}

            <div className="hidden sm:block flex-1" />

            <div className="hidden sm:flex items-center gap-2">
              <span className="text-xs text-muted-foreground shrink-0">
                총 <span className="font-semibold text-foreground">{displayedTotalCount}</span>건
              </span>
              <div className="relative shrink-0">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="h-7 pl-3 pr-7 bg-secondary text-xs text-foreground/70 focus:outline-none appearance-none cursor-pointer border-0"
                  style={{ borderRadius: "0.5rem" }}
                >
                  {SORT_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground pointer-events-none" />
              </div>
              <div className="flex items-center border border-border overflow-hidden shrink-0" style={{ borderRadius: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-label="카드형 보기"
                  className={`w-7 h-7 flex items-center justify-center transition-colors ${
                    viewMode === "grid" ? "bg-primary text-white" : "hover:bg-secondary text-muted-foreground"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-label="리스트형 보기"
                  className={`w-7 h-7 flex items-center justify-center transition-colors ${
                    viewMode === "list" ? "bg-primary text-white" : "hover:bg-secondary text-muted-foreground"
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <main className="max-w-[1400px] mx-auto px-4 py-6 space-y-4">
        {creditScoreWarning && (
          <div className="text-sm px-4 py-3 rounded-sm border border-amber-200 bg-amber-50 text-amber-800">
            신용점수가 750점 미만으로 등록되어 있습니다. 아래 추천 물건은 대출 비율 기준으로
            계산된 것이며, 실제 대출 승인은 신용점수에 따라 제한되거나 불가능할 수 있습니다.
          </div>
        )}
        <div className="flex sm:hidden items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground shrink-0">
            총 <span className="font-semibold text-foreground">{filteredItems.length}</span>건
          </span>
          <div className="flex items-center gap-2">
            <div className="relative shrink-0">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-7 pl-3 pr-7 bg-secondary text-xs text-foreground/70 focus:outline-none appearance-none cursor-pointer border-0"
                style={{ borderRadius: "0.5rem" }}
              >
                {SORT_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground pointer-events-none" />
            </div>
            <div className="flex items-center border border-border overflow-hidden shrink-0" style={{ borderRadius: "0.5rem" }}>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="카드형 보기"
                className={`w-7 h-7 flex items-center justify-center transition-colors ${
                  viewMode === "grid" ? "bg-primary text-white" : "hover:bg-secondary text-muted-foreground"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="리스트형 보기"
                className={`w-7 h-7 flex items-center justify-center transition-colors ${
                  viewMode === "list" ? "bg-primary text-white" : "hover:bg-secondary text-muted-foreground"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {applyingFilter && (
          <div role="status" className="fixed left-1/2 top-1/2 z-[90] flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-xl">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />
            필터 적용 중...
          </div>
        )}

        <div className={applyingFilter ? "pointer-events-none opacity-40 transition-opacity" : "transition-opacity"} aria-busy={applyingFilter}>
        {loading ? (
          <div className="text-center py-16 text-muted-foreground text-sm">추천 물건을 불러오는 중...</div>
        ) : loadError ? (
          <div className="text-center py-16 text-destructive text-sm">{loadError}</div>
        ) : items.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground text-sm space-y-2">
            <p>아직 추천할 물건이 없습니다.</p>
            <p className="text-[13px]">
              <Link href="/account" className="text-primary hover:underline">
                회원정보
              </Link>
              에서 투자가능자금을 입력하면 추천이 시작됩니다.
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground text-sm">검색 결과가 없습니다.</div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
            {filteredItems.map((item) => (
              <RecommendCard
                key={item.id}
                item={item}
                loanInfo={loanInfoByItemId[item.id]}
                firstTimeBuyer={profile?.firstTimeBuyer ?? false}
                housingCount={profile?.housingCount}
                availableCapital={availableCapital}
                isFavorite={favoriteIds.has(item.id)}
                favoriteBusy={favoriteBusyId === item.id}
                onToggleFavorite={() => handleToggleFavorite(item.id, !favoriteIds.has(item.id))}
                onOpen={() => {
                  logUserAction({ itemId: item.id, actionType: "click", metadata: { recommended: true } });
                  setSelectedItem(item);
                }}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredItems.map((item) => (
              <RecommendListRow
                key={item.id}
                item={item}
                loanInfo={loanInfoByItemId[item.id]}
                firstTimeBuyer={profile?.firstTimeBuyer ?? false}
                availableCapital={availableCapital}
                isFavorite={favoriteIds.has(item.id)}
                favoriteBusy={favoriteBusyId === item.id}
                onToggleFavorite={() => handleToggleFavorite(item.id, !favoriteIds.has(item.id))}
                onOpen={() => {
                  logUserAction({ itemId: item.id, actionType: "click", metadata: { recommended: true } });
                  setSelectedItem(item);
                }}
              />
            ))}
          </div>
        )}

        {!loading && filteredItems.length > 0 && (
          <div ref={setSentinelEl} className="py-8 text-center">
            {loadingMore ? (
              <p className="text-sm text-muted-foreground">더 불러오는 중...</p>
            ) : !hasMore ? (
              <p className="text-sm text-muted-foreground">모든 추천 물건을 불러왔습니다.</p>
            ) : null}
          </div>
        )}
        </div>
      </main>

      <AuctionDetailModal
        item={selectedItem}
        extraTab={redevelopmentTab}
        onClose={() => setSelectedItem(null)}
        editable={false}
        isAdmin={isAdmin}
        viewerRole={profile?.role ?? null}
        isFavorite={selectedItem ? favoriteIds.has(selectedItem.id) : false}
        favoriteBusy={selectedItem ? favoriteBusyId === selectedItem.id : false}
        favoriteMemo={selectedItem ? favoriteById.get(selectedItem.id)?.memo ?? null : null}
        favoriteCategory={selectedItem ? favoriteById.get(selectedItem.id)?.category ?? null : null}
        onToggleFavorite={
          selectedItem
            ? (next, category, memo) => handleToggleFavorite(selectedItem.id, next, category, memo)
            : undefined
        }
        onAiAnalysisClick={(row) =>
          logUserAction({ itemId: row.id, actionType: "ai_analysis_click", metadata: { recommended: true } })
        }
        loanRatio={selectedItem ? loanInfoByItemId[selectedItem.id]?.loanRatio ?? null : null}
        loanPolicyLabel={
          selectedItem ? loanInfoByItemId[selectedItem.id]?.loanPolicyLabel ?? null : null
        }
        requiredEquity={
          selectedItem ? loanInfoByItemId[selectedItem.id]?.requiredEquity ?? null : null
        }
        appraisalRatio={
          selectedItem ? loanInfoByItemId[selectedItem.id]?.appraisalRatio ?? null : null
        }
        regulatedArea={
          selectedItem ? loanInfoByItemId[selectedItem.id]?.regulatedArea ?? null : null
        }
        housingCount={profile?.housingCount}
        incomeLoanLimit={
          selectedItem ? loanInfoByItemId[selectedItem.id]?.incomeLoanLimit ?? null : null
        }
        existingLoanWon={
          selectedItem ? loanInfoByItemId[selectedItem.id]?.existingLoanWon ?? null : null
        }
        firstTimeBuyer={profile?.firstTimeBuyer ?? false}
        annualNetIncome={profile?.annualNetIncome ?? null}
        creditScore={profile?.creditScore ?? null}
        aiAnalysisLimit={profile?.aiAnalysisLimit}
        aiAnalysisUsed={profile?.aiAnalysisUsed}
        onAiAnalysisUsed={() =>
          patchProfile({ aiAnalysisUsed: (profile?.aiAnalysisUsed ?? 0) + 1 })
        }
      />

      {showInvestmentModal && profile && (
        <InvestmentInfoModal
          profile={profile}
          onClose={() => setShowInvestmentModal(false)}
          onSaved={(updated) => {
            setProfile(updated);
            setShowInvestmentModal(false);
            loadRecommendations();
          }}
        />
      )}

      {showFilterModal && (
        <RecommendFilterModal
          filters={filters}
          strategyLabelOptions={strategyLabelOptions}
          canFilterRights={isAdmin || isConsultant || profile?.role === "consulting_student"}
          canFilterViews={isAdmin}
          onClose={() => setShowFilterModal(false)}
          onApply={(next) => {
            setFilters(next);
            setShowFilterModal(false);
          }}
        />
      )}

      {showWelcomeGuide && <WelcomeGuideModal onClose={dismissWelcomeGuide} />}
    </div>
  );
}
