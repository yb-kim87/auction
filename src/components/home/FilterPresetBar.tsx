"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";

const KEY = "coachpick-filter-presets";

type Preset<T> = { name: string; filters: T };

/** 상세 필터 즐겨찾기 — 지금 고른 조건을 이름 붙여 저장하고, 이름을 누르면 바로 적용한다(이 브라우저에 저장). */
export function FilterPresetBar<T>({ current, onApply }: { current: T; onApply: (filters: T) => void }) {
  const [presets, setPresets] = useState<Preset<T>[]>([]);
  const [name, setName] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(saved)) setPresets(saved);
    } catch {
      // 저장값이 깨졌으면 빈 목록으로 시작한다.
    }
  }, []);

  const store = (next: Preset<T>[]) => {
    setPresets(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // 저장할 수 없으면 이번 화면에서만 쓴다.
    }
  };

  const save = () => {
    const title = name.trim();
    if (!title) return;
    // 같은 이름이면 지금 조건으로 덮어쓴다.
    const entry = { name: title, filters: current };
    store(presets.some((p) => p.name === title) ? presets.map((p) => (p.name === title ? entry : p)) : [...presets, entry]);
    setName("");
  };

  return (
    <div className="mb-5 space-y-2 rounded-sm border border-amber-200 bg-amber-50/60 p-3">
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
        <Star size={14} className="fill-amber-400 text-amber-500" /> 즐겨찾기 필터
      </span>
      {presets.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <span key={p.name} className="inline-flex items-center overflow-hidden rounded-full border border-border bg-card text-[13px]">
              <button type="button" onClick={() => onApply(p.filters)} title="이 조건 적용" className="px-3 py-1 font-medium hover:bg-secondary">
                {p.name}
              </button>
              <button
                type="button"
                title="삭제"
                onClick={() => {
                  if (window.confirm(`"${p.name}" 즐겨찾기를 삭제할까요?`)) store(presets.filter((x) => x.name !== p.name));
                }}
                className="px-2 py-1 opacity-60 hover:opacity-100"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">아래에서 조건을 고른 뒤 이름을 적어 저장하세요.</p>
      )}
      <div className="flex items-center gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
          maxLength={30}
          placeholder="이름 (예: 경기 아파트 미상)"
          className="h-9 min-w-0 flex-1 rounded-sm border border-border bg-card px-3 text-sm"
        />
        <button type="button" onClick={save} disabled={!name.trim()} className="h-9 rounded-sm border border-border bg-card px-3 text-sm font-medium hover:bg-secondary disabled:opacity-50">
          현재 조건 저장
        </button>
      </div>
    </div>
  );
}
