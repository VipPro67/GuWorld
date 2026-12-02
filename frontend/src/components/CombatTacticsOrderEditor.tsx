"use client";

import React from "react";
import { ArrowDown, ArrowUp, Save, Sparkles, WandSparkles, X } from "lucide-react";

export interface TacticOrderRow {
  id: string;
  tacticKey: string;
  name: string;
  subtitle?: string;
  badge?: string;
  useCondition: string;
  conditionValue: number;
}

export interface AddableTacticOption {
  id: string;
  name: string;
  rank: number;
}

interface CombatTacticsOrderEditorProps {
  guRows: TacticOrderRow[];
  kmRows: TacticOrderRow[];
  onMoveGu: (index: number, dir: -1 | 1) => void;
  onUpdateGuCondition: (tacticKey: string, useCondition: string, conditionValue: number) => void;
  onMoveKm: (index: number, dir: -1 | 1) => void;
  onUpdateKmCondition: (tacticKey: string, useCondition: string, conditionValue: number) => void;
  onRemoveGu?: (id: string) => void;
  onAddGu?: (guId: string) => void;
  availableGusToAdd?: AddableTacticOption[];
  onRemoveKm?: (id: string) => void;
  onAddKm?: (kmId: string) => void;
  availableKmsToAdd?: AddableTacticOption[];
  disabled?: boolean;
  onSaveDefault?: () => void;
  saving?: boolean;
  saveLabel?: string;
}

const CONDITION_OPTIONS = [
  { value: "", label: "Luôn dùng" },
  { value: "hp_below", label: "HP bản thân ≤ %" },
  { value: "mana_above", label: "Chân nguyên ≥ %" },
  { value: "enemy_hp_below", label: "HP địch ≤ %" },
];

export const normalizeTacticCondition = (cond?: string): string => {
  if (cond === "hp_below" || cond === "mana_above" || cond === "enemy_hp_below") {
    return cond;
  }
  return "";
};

const TacticOrderList: React.FC<{
  title: string;
  icon: React.ReactNode;
  rows: TacticOrderRow[];
  emptyText: string;
  accentClass: string;
  onMove: (index: number, dir: -1 | 1) => void;
  onUpdateCondition: (tacticKey: string, useCondition: string, conditionValue: number) => void;
  onRemove?: (id: string) => void;
  onAdd?: (id: string) => void;
  availableToAdd?: AddableTacticOption[];
  addPlaceholder?: string;
  disabled?: boolean;
}> = ({
  title,
  icon,
  rows,
  emptyText,
  accentClass,
  onMove,
  onUpdateCondition,
  onRemove,
  onAdd,
  availableToAdd,
  addPlaceholder,
  disabled,
}) => {
  const [pendingAddId, setPendingAddId] = React.useState("");

  const handleAdd = (value: string) => {
    setPendingAddId("");
    if (value && onAdd) {
      onAdd(value);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
          {icon}
          <span>{title}</span>
          <span className="text-[11px] font-mono text-zinc-500">({rows.length})</span>
        </h4>
        {onAdd && availableToAdd && availableToAdd.length > 0 && (
          <select
            value={pendingAddId}
            disabled={disabled}
            onChange={(e) => handleAdd(e.target.value)}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none disabled:opacity-50"
          >
            <option value="">{addPlaceholder || "+ Thêm..."}</option>
            {availableToAdd.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name} (Bậc {opt.rank})
              </option>
            ))}
          </select>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/30 px-3 py-2.5 text-xs italic text-zinc-500">
          {emptyText}
        </p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((row, idx) => {
            const cond = normalizeTacticCondition(row.useCondition);
            return (
              <div
                key={row.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-2.5 py-2"
              >
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold font-mono ${accentClass}`}
                >
                  {idx + 1}
                </span>

                <div className="min-w-[120px] flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-zinc-100">{row.name}</span>
                    {row.badge && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                        {row.badge}
                      </span>
                    )}
                  </div>
                  {row.subtitle && (
                    <div className="text-[10px] text-zinc-500">{row.subtitle}</div>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={cond}
                    disabled={disabled}
                    aria-label={`Điều kiện kích hoạt cho ${row.name}`}
                    onChange={(e) => {
                      const nextCond = e.target.value;
                      const defaultVal =
                        nextCond === ""
                          ? 0
                          : row.conditionValue > 0
                            ? row.conditionValue
                            : 50;
                      onUpdateCondition(row.tacticKey, nextCond, defaultVal);
                    }}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 focus:border-amber-500 focus:outline-none disabled:opacity-50"
                  >
                    {CONDITION_OPTIONS.map((opt) => (
                      <option key={opt.value || "always"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {cond !== "" && (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={row.conditionValue}
                        disabled={disabled}
                        aria-label={`Ngưỡng phần trăm cho ${row.name}`}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          const clamped = Number.isFinite(parsed)
                            ? Math.max(0, Math.min(100, parsed))
                            : 0;
                          onUpdateCondition(row.tacticKey, cond, clamped);
                        }}
                        className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-center text-[11px] font-mono text-zinc-100 focus:border-amber-500 focus:outline-none disabled:opacity-50"
                      />
                      <span className="text-[11px] text-zinc-500">%</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    onClick={() => onMove(idx, -1)}
                    aria-label={`Đưa ${row.name} lên`}
                    className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-amber-500/60 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === rows.length - 1}
                    onClick={() => onMove(idx, 1)}
                    aria-label={`Đưa ${row.name} xuống`}
                    className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-300 hover:border-amber-500/60 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  {onRemove && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onRemove(row.id)}
                      aria-label={`Bỏ ${row.name} khỏi danh sách`}
                      className="rounded border border-zinc-800 bg-zinc-900 p-1 text-zinc-500 hover:border-rose-700/60 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const CombatTacticsOrderEditor: React.FC<CombatTacticsOrderEditorProps> = ({
  guRows,
  kmRows,
  onMoveGu,
  onUpdateGuCondition,
  onMoveKm,
  onUpdateKmCondition,
  onRemoveGu,
  onAddGu,
  availableGusToAdd,
  onRemoveKm,
  onAddKm,
  availableKmsToAdd,
  disabled,
  onSaveDefault,
  saving,
  saveLabel = "Lưu mặc định",
}) => {
  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-amber-200">Thứ tự Cổ &amp; Sát chiêu tự động</h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
            Mỗi lượt tự động chọn tối đa 3 chiêu từ trên xuống (đạt điều kiện &amp; đủ Chân nguyên). Chiêu hỗ trợ bản thân (SELF) luôn chạy trước chiêu đánh địch trong cùng lượt.
          </p>
        </div>
        {onSaveDefault && (
          <button
            type="button"
            disabled={disabled || saving}
            onClick={onSaveDefault}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Đang lưu..." : saveLabel}</span>
          </button>
        )}
      </div>

      <TacticOrderList
        title="Thứ tự Cổ Trùng"
        icon={<Sparkles className="h-3.5 w-3.5 text-emerald-400" />}
        rows={guRows}
        emptyText="Chưa chọn Cổ nào trong danh sách ưu tiên."
        accentClass="bg-emerald-900/60 text-emerald-200 border border-emerald-700/50"
        onMove={onMoveGu}
        onUpdateCondition={onUpdateGuCondition}
        onRemove={onRemoveGu}
        onAdd={onAddGu}
        availableToAdd={availableGusToAdd}
        addPlaceholder="+ Thêm Cổ đang trang bị"
        disabled={disabled}
      />

      <TacticOrderList
        title="Thứ tự Sát Chiêu"
        icon={<WandSparkles className="h-3.5 w-3.5 text-amber-400" />}
        rows={kmRows}
        emptyText="Chưa chọn Sát chiêu nào trong danh sách ưu tiên."
        accentClass="bg-amber-900/60 text-amber-200 border border-amber-700/50"
        onMove={onMoveKm}
        onUpdateCondition={onUpdateKmCondition}
        onRemove={onRemoveKm}
        onAdd={onAddKm}
        availableToAdd={availableKmsToAdd}
        addPlaceholder="+ Thêm Sát chiêu"
        disabled={disabled}
      />
    </div>
  );
};
