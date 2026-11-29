"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Flame, Sparkles, BookOpen, Hammer, CheckCircle2, AlertTriangle, Trash2, Plus } from "lucide-react";
import { Player, GuSpec, ItemSpec, useGameStore } from "@/store/useGameStore";
import type { CustomGuBlockInput, CustomGuOperationInput, CustomGuPreviewResponse } from "@/store/slices/customGuSlice";
import { translatePath, translateMastery, masteryKeyForPoints, masteryLevelForPoints } from "@/lib/translate";
import { formatNumber } from "@/lib/utils";

interface CustomGuBuilderTabProps {
  player: Player;
  guDictionary: Record<string, GuSpec>;
  itemDictionary: Record<string, ItemSpec>;
  onSelectRecipeForRefine: (recipeId: string) => void;
}

const OP_CATALOG: Array<{
  key: string;
  label: string;
  template: CustomGuOperationInput;
}> = [
  { key: "OP:DAMAGE:FLAT", label: "Sát thương cố định (DAMAGE FLAT)", template: { op: "DAMAGE", sub_type: "FLAT", unit: "FLAT", value: 60 } },
  { key: "OP:DAMAGE:MULTIPLIER", label: "Hệ số sát thương (DAMAGE MULTIPLIER)", template: { op: "DAMAGE", sub_type: "MULTIPLIER", unit: "RATIO", value: 1.4 } },
  { key: "OP:SHIELD:FLAT", label: "Hộ thuẫn cố định (SHIELD FLAT)", template: { op: "SHIELD", sub_type: "FLAT", unit: "FLAT", value: 50 } },
  { key: "OP:SHIELD:PERCENT", label: "Hộ thuẫn % HP (SHIELD PERCENT)", template: { op: "SHIELD", sub_type: "PERCENT", unit: "PERCENT", value: 15 } },
  { key: "OP:HEAL:FLAT", label: "Hồi phục cố định (HEAL FLAT)", template: { op: "HEAL", sub_type: "FLAT", unit: "FLAT", value: 45 } },
  { key: "OP:STAT_MOD:ADD_FLAT", label: "Tăng chỉ số chiến đấu (STAT_MOD)", template: { op: "STAT_MOD", sub_type: "ADD_FLAT", stat: "ATTACK", unit: "FLAT", value: 25, turns: 2 } },
  { key: "OP:CLEANSE:DEBUFF", label: "Giải trừ debuff (CLEANSE DEBUFF)", template: { op: "CLEANSE", sub_type: "DEBUFF", value: 1 } },
  { key: "OP:HP_COST:CURRENT_HP_PERCENT", label: "Hiến tế HP giảm tải (HP_COST)", template: { op: "HP_COST", sub_type: "CURRENT_HP_PERCENT", unit: "PERCENT", value: 10 } },
  { key: "OP:DAMAGE_MODIFIER:MISSING_HP", label: "Tăng sát thương theo HP mất", template: { op: "DAMAGE_MODIFIER", sub_type: "MISSING_HP", unit: "PERCENT", value: 25 } },
];

const TRIGGER_OPTIONS = [
  { key: "TRG:ON_ACTION", value: "ON_ACTION", label: "ON_ACTION (Chủ động thi triển)" },
  { key: "TRG:ON_TURN_START", value: "ON_TURN_START", label: "ON_TURN_START (Đầu mỗi lượt)" },
  { key: "TRG:ON_HIT", value: "ON_HIT", label: "ON_HIT (Khi đánh trúng)" },
  { key: "TRG:BEFORE_HIT", value: "BEFORE_HIT", label: "BEFORE_HIT (Trước khi trúng đòn)" },
  { key: "TRG:COMBAT_PASSIVE", value: "COMBAT_PASSIVE", label: "COMBAT_PASSIVE (Nội tại chiến đấu)" },
  { key: "TRG:ON_CAST", value: "ON_CAST", label: "ON_CAST (Khi xuất chiêu)" },
  { key: "TRG:ON_BATTLE_START", value: "ON_BATTLE_START", label: "ON_BATTLE_START (Đầu trận)" },
];

const TARGET_OPTIONS = [
  { value: "TARGET", label: "Đơn mục tiêu (TARGET)" },
  { value: "SELF", label: "Bản thân (SELF)" },
  { value: "ROW", label: "Hàng ngang (ROW)" },
  { value: "ALL_ENEMIES", label: "Toàn bộ địch (ALL_ENEMIES)" },
];

export const CustomGuBuilderTab: React.FC<CustomGuBuilderTabProps> = ({
  player,
  guDictionary,
  itemDictionary,
  onSelectRecipeForRefine,
}) => {
  const customGuState = useGameStore((s) => s.customGuState);
  const fetchCustomGuState = useGameStore((s) => s.fetchCustomGuState);
  const extractCustomGuFragments = useGameStore((s) => s.extractCustomGuFragments);
  const previewCustomGu = useGameStore((s) => s.previewCustomGu);
  const createCustomGu = useGameStore((s) => s.createCustomGu);
  const unlockCustomGuRecipe = useGameStore((s) => s.unlockCustomGuRecipe);

  const [subTab, setSubTab] = useState<"builder" | "extract" | "catalog">("builder");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [rank, setRank] = useState(Math.min(5, Math.max(1, player.rank || 1)));
  const [path, setPath] = useState("fire");
  const [trigger, setTrigger] = useState("ON_ACTION");
  const [target, setTarget] = useState("TARGET");
  const [operations, setOperations] = useState<CustomGuOperationInput[]>([
    { op: "DAMAGE", sub_type: "FLAT", unit: "FLAT", value: 60 },
  ]);
  const [preview, setPreview] = useState<CustomGuPreviewResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchCustomGuState();
  }, [fetchCustomGuState]);

  const unlockedSet = useMemo(
    () => new Set(customGuState?.unlocked_fragments || []),
    [customGuState?.unlocked_fragments]
  );

  const blocks: CustomGuBlockInput[] = useMemo(
    () => [
      {
        id: "CUSTOM_BLK_1",
        trigger,
        target: { selector: target },
        operations,
      },
    ],
    [trigger, target, operations]
  );

  useEffect(() => {
    const timer = setTimeout(async () => {
      const res = await previewCustomGu({
        name: name || "Bản Nháp Cổ",
        description,
        rank,
        path,
        blocks,
      });
      if (res) setPreview(res);
    }, 250);
    return () => clearTimeout(timer);
  }, [name, description, rank, path, blocks, previewCustomGu]);

  const sacrificeCandidates = useMemo(
    () =>
      (player.gu_inventory || []).filter(
        (g) => !g.is_vital && !g.equipped && g.status !== "DEAD"
      ),
    [player.gu_inventory]
  );

  const pathOptions = useMemo(() => {
    const keys = Object.keys(player.path_masteries || {});
    const merged = Array.from(new Set(["fire", "water", "wood", "sword", "earth", "wind", "ice", "lightning", "strength", "wisdom", ...keys]));
    return merged;
  }, [player.path_masteries]);

  const handleAddOp = (tpl: CustomGuOperationInput) => {
    setOperations((prev) => [...prev, { ...tpl }]);
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await createCustomGu({ name, description, rank, path, blocks });
      if (res?.success && res.recipe_id) {
        setName("");
        setDescription("");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const evalData = preview?.evaluation;
  const pct = evalData && evalData.power_budget > 0 ? (evalData.power_load / evalData.power_budget) * 100 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 border-b border-zinc-800/80 pb-3">
        <button
          onClick={() => setSubTab("builder")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
            subTab === "builder"
              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
              : "bg-zinc-900/60 text-zinc-400 border border-zinc-800"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Thiết Kế Cổ Tự Sáng Tạo
        </button>
        <button
          onClick={() => setSubTab("extract")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
            subTab === "extract"
              ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
              : "bg-zinc-900/60 text-zinc-400 border border-zinc-800"
          }`}
        >
          <Hammer className="w-3.5 h-3.5" />
          Nghiền Cổ Mẫu &amp; Thư Viện Mảnh ({unlockedSet.size})
        </button>
        <button
          onClick={() => setSubTab("catalog")}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
            subTab === "catalog"
              ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/40"
              : "bg-zinc-900/60 text-zinc-400 border border-zinc-800"
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Kho Cổ Tự Sáng Tạo Chung ({customGuState?.custom_gus?.length ?? 0})
        </button>
      </div>

      {subTab === "builder" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-3 bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Tên Cổ Tự Sáng Tạo</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Phần Thiên Hỏa Liên Cổ"
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Lưu Phái Chính</label>
                <select
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                >
                  {pathOptions.map((p) => {
                    const pts = player.path_masteries?.[p] ?? 0;
                    return (
                      <option key={p} value={p}>
                        {translatePath(p)} ({translateMastery(masteryKeyForPoints(pts))})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Rank Mục Tiêu</label>
                <select
                  value={rank}
                  onChange={(e) => setRank(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((r) => (
                    <option key={r} value={r}>
                      {r} Chuyển (Rank {r})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Mô tả (tuỳ chọn)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ghi chú nguồn gốc hoặc ý nghĩa sát cổ..."
                className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Trigger Kích Hoạt</label>
                <select
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                >
                  {TRIGGER_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {unlockedSet.has(t.key) ? "✓ " : "🔒 "}
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Bộ Chọn Mục Tiêu</label>
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100"
                >
                  {TARGET_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex justify-between items-center text-xs text-zinc-300 font-semibold">
                <span>Operations đã lắp ({operations.length} / {evalData?.op_cap ?? "?"})</span>
              </div>
              {operations.map((op, idx) => (
                <div key={idx} className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-mono text-amber-300">
                      {op.op}{op.sub_type ? ` · ${op.sub_type}` : ""}{op.stat ? ` (${op.stat})` : ""}
                    </span>
                    <button
                      onClick={() => setOperations((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-zinc-500 block">Value</label>
                      <input
                        type="number"
                        step="0.1"
                        value={op.value}
                        onChange={(e) =>
                          setOperations((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, value: Number(e.target.value) } : item))
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-zinc-500 block">Turns (0..10)</label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={op.turns ?? 0}
                        onChange={(e) =>
                          setOperations((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, turns: Number(e.target.value) } : item))
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-xs text-zinc-100"
                      />
                    </div>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap gap-1.5 pt-1">
                {OP_CATALOG.map((item) => {
                  const hasFrag = unlockedSet.has(item.key);
                  return (
                    <button
                      key={item.key}
                      onClick={() => handleAddOp(item.template)}
                      disabled={!hasFrag}
                      className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 border cursor-pointer ${
                        hasFrag
                          ? "bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-amber-500/50"
                          : "bg-zinc-950 border-zinc-900 text-zinc-600 cursor-not-allowed"
                      }`}
                    >
                      <Plus className="w-3 h-3" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3 bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              Ngân Sách Sức Mạnh &amp; Thông Số Tự Sinh
            </h4>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-zinc-400">Power Budget</span>
                <span className="font-mono text-zinc-200">
                  {evalData ? `${formatNumber(evalData.power_load, 0)} / ${formatNumber(evalData.power_budget, 0)} (${pct.toFixed(1)}%)` : "—"}
                </span>
              </div>
              <div className="w-full h-2.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                <div
                  className={`h-full transition-all ${pct > 100 ? "bg-rose-500" : pct > 70 ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
            </div>

            {preview && (
              <div className={`p-2.5 rounded-xl text-xs border flex items-start gap-2 ${
                preview.valid
                  ? "bg-emerald-950/30 border-emerald-800/40 text-emerald-300"
                  : "bg-rose-950/30 border-rose-800/40 text-rose-300"
              }`}>
                {preview.valid ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{preview.valid ? "Cấu trúc hợp lệ, sẵn sàng khai sáng Bí Phương!" : preview.error}</span>
              </div>
            )}

            {evalData && (
              <div className="space-y-1.5 text-xs border-t border-zinc-800/80 pt-2">
                <div className="flex justify-between"><span className="text-zinc-400">Vai trò / Loại</span><span className="font-mono text-zinc-200">{evalData.primary_role} · {evalData.gu_type}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Tiêu hao Mana</span><span className="font-mono text-cyan-300">{evalData.base_mana_cost}</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Cooldown</span><span className="font-mono text-zinc-200">{evalData.cooldown} lượt</span></div>
                <div className="flex justify-between"><span className="text-zinc-400">Tỉ lệ luyện thành công</span><span className="font-mono text-emerald-300">{(evalData.recipe_success_rate * 100).toFixed(1)}%</span></div>
                <div className="pt-1 text-zinc-400">
                  Nguyên liệu tự sinh:{" "}
                  {Object.entries(evalData.required_materials || {}).map(([matId, qty]) => (
                    <span key={matId} className="text-zinc-200 font-mono">
                      {itemDictionary[matId]?.name || matId} ×{qty}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {preview?.conceive_cost && (
              <div className="text-[11px] text-zinc-400 border-t border-zinc-800/80 pt-2 space-y-1">
                <div>Chi phí thí nghiệm: <span className="text-cyan-300 font-mono">{preview.conceive_cost.thought} Niệm Lực</span> · <span className="text-amber-300 font-mono">{rank <= 5 ? `${preview.conceive_cost.primeval_stones} NT` : `${preview.conceive_cost.immortal_stones} Tiên Thạch`}</span></div>
                <div>Xác suất sáng tạo thành công: <span className="text-emerald-300 font-mono">{(preview.accuracy * 100).toFixed(1)}%</span></div>
              </div>
            )}

            <button
              onClick={handleCreate}
              disabled={!preview?.valid || !name.trim() || isSubmitting}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-xs cursor-pointer transition"
            >
              {isSubmitting ? "Đang thí nghiệm sáng tạo..." : "Khai Sáng Cổ Tự Sáng Tạo"}
            </button>
          </div>
        </div>
      )}

      {subTab === "extract" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase text-rose-300">Nghiền Cổ Mẫu (Loại trừ Bản Mệnh &amp; Effect tính năng)</h4>
            <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
              {sacrificeCandidates.length > 0 ? sacrificeCandidates.map((g) => {
                const spec = guDictionary[g.gu_id];
                return (
                  <div key={g.instance_id} className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs">
                    <div>
                      <div className="font-semibold text-zinc-200">{spec?.name || g.gu_id}</div>
                      <div className="text-[10px] text-zinc-500">Rank {g.rank}</div>
                    </div>
                    <button
                      onClick={() => extractCustomGuFragments(g.instance_id)}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30 text-[11px] cursor-pointer"
                    >
                      Nghiền lấy mảnh
                    </button>
                  </div>
                );
              }) : (
                <div className="text-xs text-zinc-500 italic">Không có Cổ trùng hợp lệ trong túi (hãy tháo trang bị trước).</div>
              )}
            </div>
          </div>

          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase text-emerald-300">Thư Viện Mảnh Effect Đã Mở Khóa</h4>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(unlockedSet).map((fk) => (
                <span key={fk} className="px-2 py-1 rounded-lg bg-emerald-950/40 border border-emerald-800/40 text-emerald-300 font-mono text-[11px]">
                  {fk}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === "catalog" && (
        <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
          <h4 className="text-xs font-bold uppercase text-indigo-300">Kho Cổ Tự Sáng Tạo Toàn Server</h4>
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {(customGuState?.custom_gus || []).length > 0 ? (customGuState?.custom_gus || []).map((cg) => {
              const rec = customGuState?.custom_recipes?.find((r) => r.target_gu_id === cg.id && r.target_rank === cg.rank);
              return (
                <div key={`${cg.id}_${cg.rank}`} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs">
                  <div>
                    <div className="font-bold text-zinc-100">
                      {cg.name} <span className="text-amber-400 font-mono">(Rank {cg.rank})</span>
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Khai sáng: {cg.creator_name} · {cg.path.join(", ")} · {cg.primary_role} · Mana {cg.base_mana_cost} · CD {cg.cooldown}
                    </div>
                  </div>
                  {rec && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          const r = await unlockCustomGuRecipe(rec.id);
                          if (r?.success) onSelectRecipeForRefine(rec.id);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500/30 text-[11px] cursor-pointer"
                      >
                        Lĩnh Ngộ &amp; Luyện Cổ
                      </button>
                    </div>
                  )}
                </div>
              );
            }) : (
              <div className="text-xs text-zinc-500 italic">Chưa có Cổ Tự Sáng Tạo nào trên server. Hãy là người đầu tiên khai sáng!</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
