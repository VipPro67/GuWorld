"use client";

import React from "react";
import { useGameStore, guSpecFor, type CombatTactic } from "@/store/useGameStore";
import { LegalModal, LegalDocType } from "@/components/legal/LegalModal";
import { AccountDeletionModal } from "@/components/legal/AccountDeletionModal";
import { LobbyGridSettingsEditor } from "@/components/LobbyGridSettingsEditor";
import {
  CombatTacticsOrderEditor,
  normalizeTacticCondition,
  type AddableTacticOption,
  type TacticOrderRow,
} from "@/components/CombatTacticsOrderEditor";
import { Scale, Trash2, Shield } from "lucide-react";
import {
  useUiPreferences,
  updateUiPreferences,
  MENU_THEME_PRESETS,
  type MenuThemePreset,
} from "@/lib/ui-preferences";

export const LobbySettingsPanel: React.FC = () => {
  const prefs = useUiPreferences();
  const [savingCombatSettings, setSavingCombatSettings] = React.useState(false);
  const [legalModalOpen, setLegalModalOpen] = React.useState(false);
  const [legalDocType, setLegalDocType] = React.useState<LegalDocType>("TOS");
  const [accountDeletionOpen, setAccountDeletionOpen] = React.useState(false);
  const combatSettings = useGameStore((state) => state.combatSettings);
  const combatSettingsLoading = useGameStore((state) => state.combatSettingsLoading);
  const fetchCombatSettings = useGameStore((state) => state.fetchCombatSettings);
  const saveCombatSettings = useGameStore((state) => state.saveCombatSettings);
  const player = useGameStore((state) => state.player);
  const killerMoves = useGameStore((state) => state.killerMoves);
  const fetchKillerMoves = useGameStore((state) => state.fetchKillerMoves);

  const [draftGuPriorities, setDraftGuPriorities] = React.useState<CombatTactic[]>([]);
  const [draftKmPriorities, setDraftKmPriorities] = React.useState<CombatTactic[]>([]);
  const syncedSettingsRef = React.useRef(false);

  React.useEffect(() => {
    if (!combatSettings) void fetchCombatSettings();
  }, [combatSettings, fetchCombatSettings]);

  React.useEffect(() => {
    void fetchKillerMoves();
  }, [fetchKillerMoves]);

  React.useEffect(() => {
    if (!combatSettings || syncedSettingsRef.current) return;
    syncedSettingsRef.current = true;
    setDraftGuPriorities(combatSettings.gu_priorities || []);
    setDraftKmPriorities(combatSettings.killer_move_priorities || combatSettings.km_priorities || []);
  }, [combatSettings]);

  const handleThemeChange = (preset: MenuThemePreset) => {
    updateUiPreferences({
      menuColor: {
        ...prefs.menuColor,
        preset,
      },
    });
  };

  const handleSoundToggle = () => {
    updateUiPreferences({
      soundEnabled: !prefs.soundEnabled,
    });
  };

  const handlePlayerNamesToggle = () => {
    updateUiPreferences({
      showOtherPlayerNames: !prefs.showOtherPlayerNames,
    });
  };

  const handleSkipBattleToggle = async (skipBattle: boolean) => {
    if (!combatSettings) return;
    setSavingCombatSettings(true);
    try {
      await saveCombatSettings({ ...combatSettings, skip_battle: skipBattle });
    } finally {
      setSavingCombatSettings(false);
    }
  };

  const equippedActiveGus = React.useMemo(() => {
    const inv = player?.gu_inventory || [];
    return inv.filter((g) => g.equipped && g.status === "ACTIVE");
  }, [player?.gu_inventory]);

  const guRows = React.useMemo<TacticOrderRow[]>(() => {
    return draftGuPriorities.map((t) => {
      const match = equippedActiveGus
        .filter((g) => g.gu_id === t.gu_id)
        .sort((a, b) => b.rank - a.rank)[0];
      const spec = guSpecFor(t.gu_id, match?.rank);
      return {
        id: t.gu_id,
        tacticKey: t.gu_id,
        name: spec?.name || t.gu_id,
        subtitle: spec ? `Bậc ${match?.rank || spec.rank}` : undefined,
        badge: match ? undefined : "Đang tháo",
        useCondition: normalizeTacticCondition(t.use_condition),
        conditionValue: t.condition_value ?? 0,
      };
    });
  }, [draftGuPriorities, equippedActiveGus]);

  const availableGusToAdd = React.useMemo<AddableTacticOption[]>(() => {
    if (draftGuPriorities.length >= 15) return [];
    const existing = new Set(draftGuPriorities.map((t) => t.gu_id));
    const bestByGuId = new Map<string, AddableTacticOption>();
    for (const g of equippedActiveGus) {
      if (existing.has(g.gu_id)) continue;
      const spec = guSpecFor(g.gu_id, g.rank);
      const prev = bestByGuId.get(g.gu_id);
      if (!prev || g.rank > prev.rank) {
        bestByGuId.set(g.gu_id, {
          id: g.gu_id,
          name: spec?.name || g.gu_id,
          rank: g.rank || spec?.rank || 1,
        });
      }
    }
    return Array.from(bestByGuId.values()).sort((a, b) => b.rank - a.rank);
  }, [draftGuPriorities, equippedActiveGus]);

  const kmRows = React.useMemo<TacticOrderRow[]>(() => {
    return draftKmPriorities.map((t) => {
      const km = killerMoves.find((m) => m.id === t.gu_id);
      return {
        id: t.gu_id,
        tacticKey: t.gu_id,
        name: km?.name || t.gu_id,
        subtitle: km ? `Bậc ${km.main_gu_rank} · ${km.components?.length || 1} Cổ` : undefined,
        badge: km ? (km.available ? undefined : "Thiếu Cổ") : "Không tìm thấy",
        useCondition: normalizeTacticCondition(t.use_condition),
        conditionValue: t.condition_value ?? 0,
      };
    });
  }, [draftKmPriorities, killerMoves]);

  const availableKmsToAdd = React.useMemo<AddableTacticOption[]>(() => {
    if (draftKmPriorities.length >= 4) return [];
    const existing = new Set(draftKmPriorities.map((t) => t.gu_id));
    return killerMoves
      .filter((m) => !existing.has(m.id))
      .map((m) => ({ id: m.id, name: m.name, rank: m.main_gu_rank }));
  }, [draftKmPriorities, killerMoves]);

  const moveItem = (list: CombatTactic[], index: number, dir: -1 | 1): CombatTactic[] => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= list.length) return list;
    const copy = [...list];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    return copy.map((item, idx) => ({ ...item, priority: idx + 1 }));
  };

  const handleSaveTactics = async () => {
    setSavingCombatSettings(true);
    try {
      const guPriorities = draftGuPriorities.map((t, idx) => ({ ...t, priority: idx + 1 }));
      const kmPriorities = draftKmPriorities.map((t, idx) => ({ ...t, priority: idx + 1 }));
      await saveCombatSettings({
        ...(combatSettings || {}),
        gu_priorities: guPriorities,
        killer_move_priorities: kmPriorities,
        km_priorities: kmPriorities,
      });
    } finally {
      setSavingCombatSettings(false);
    }
  };

  return (
    <div className="space-y-6 text-sm text-zinc-300">
      <div>
        <h3 className="font-serif font-semibold text-amber-200 mb-2">Chủ đề giao diện (Menu Theme)</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {MENU_THEME_PRESETS.map((item) => {
            const isSelected = prefs.menuColor.preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleThemeChange(item.id)}
                className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${
                  isSelected
                    ? "border-amber-400 bg-amber-950/40 text-amber-100 shadow-md"
                    : "border-zinc-800 bg-zinc-900/60 hover:bg-zinc-800/80 text-zinc-400"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/20"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-semibold text-xs">{item.name}</span>
                </div>
                <span className="text-[10px] text-zinc-500">{item.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-zinc-800 pt-4 space-y-3">
        <h3 className="font-serif font-semibold text-amber-200">Âm thanh & Hiển thị</h3>
        <label className="flex items-center justify-between cursor-pointer p-2 rounded-lg bg-zinc-900/40 hover:bg-zinc-900 border border-zinc-800">
          <span>Âm thanh trò chơi</span>
          <input
            type="checkbox"
            checked={prefs.soundEnabled}
            onChange={handleSoundToggle}
            className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500 h-4 w-4"
          />
        </label>

        <label className="flex items-center justify-between cursor-pointer p-2 rounded-lg bg-zinc-900/40 hover:bg-zinc-900 border border-zinc-800">
          <span>Hiện danh xưng người chơi khác</span>
          <input
            type="checkbox"
            checked={prefs.showOtherPlayerNames}
            onChange={handlePlayerNamesToggle}
            className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500 h-4 w-4"
          />
        </label>
      </div>

      <div className="border-t border-zinc-800 pt-4 space-y-3">
        <h3 className="font-serif font-semibold text-amber-200">Chiến thuật turn-based</h3>
        <label className="flex items-center justify-between gap-4 cursor-pointer p-3 rounded-lg bg-zinc-900/40 hover:bg-zinc-900 border border-zinc-800">
          <span className="min-w-0">
            <span className="block">Tự động xử lý chiến đấu khi farm</span>
            <span className="mt-1 block text-xs text-zinc-500">Bỏ qua màn điều khiển và báo cáo trận khi gặp quái lúc di chuyển.</span>
          </span>
          <input
            type="checkbox"
            checked={combatSettings?.skip_battle ?? false}
            disabled={combatSettingsLoading || savingCombatSettings || !combatSettings}
            onChange={(event) => void handleSkipBattleToggle(event.target.checked)}
            className="h-4 w-4 shrink-0 rounded border-zinc-700 text-amber-500 focus:ring-amber-500 disabled:opacity-50"
          />
        </label>

        <CombatTacticsOrderEditor
          guRows={guRows}
          kmRows={kmRows}
          onMoveGu={(idx, dir) => setDraftGuPriorities((prev) => moveItem(prev, idx, dir))}
          onUpdateGuCondition={(guId, useCondition, conditionValue) =>
            setDraftGuPriorities((prev) =>
              prev.map((t) =>
                t.gu_id === guId ? { ...t, use_condition: useCondition, condition_value: conditionValue } : t,
              ),
            )
          }
          onRemoveGu={(guId) =>
            setDraftGuPriorities((prev) =>
              prev.filter((t) => t.gu_id !== guId).map((t, idx) => ({ ...t, priority: idx + 1 })),
            )
          }
          onAddGu={(guId) =>
            setDraftGuPriorities((prev) =>
              prev.some((t) => t.gu_id === guId)
                ? prev
                : [...prev, { gu_id: guId, priority: prev.length + 1, use_condition: "", condition_value: 0 }],
            )
          }
          availableGusToAdd={availableGusToAdd}
          onMoveKm={(idx, dir) => setDraftKmPriorities((prev) => moveItem(prev, idx, dir))}
          onUpdateKmCondition={(kmId, useCondition, conditionValue) =>
            setDraftKmPriorities((prev) =>
              prev.map((t) =>
                t.gu_id === kmId ? { ...t, use_condition: useCondition, condition_value: conditionValue } : t,
              ),
            )
          }
          onRemoveKm={(kmId) =>
            setDraftKmPriorities((prev) =>
              prev.filter((t) => t.gu_id !== kmId).map((t, idx) => ({ ...t, priority: idx + 1 })),
            )
          }
          onAddKm={(kmId) =>
            setDraftKmPriorities((prev) =>
              prev.some((t) => t.gu_id === kmId)
                ? prev
                : [...prev, { gu_id: kmId, priority: prev.length + 1, use_condition: "", condition_value: 0 }],
            )
          }
          availableKmsToAdd={availableKmsToAdd}
          disabled={combatSettingsLoading}
          onSaveDefault={() => void handleSaveTactics()}
          saving={savingCombatSettings}
          saveLabel="Lưu chiến thuật"
        />
      </div>

      <div className="border-t border-zinc-800 pt-4">
        <LobbyGridSettingsEditor />
      </div>

      <div className="border-t border-zinc-800 pt-4 space-y-3">
        <h3 className="font-serif font-semibold text-amber-200">Văn Bản Pháp Lý & Bảo Vệ Dữ Liệu</h3>
        <p className="text-xs text-zinc-400">
          Tuân thủ Nghị định 147/2024/NĐ-CP (18+, hạn chế 180 phút/ngày, cấm RMT) và Nghị định 13/2023/NĐ-CP (Bảo vệ dữ liệu cá nhân).
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setLegalDocType("TOS");
              setLegalModalOpen(true);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/30 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
          >
            <Scale className="w-3.5 h-3.5 text-amber-400" />
            <span>Điều Khoản & Pháp Lý</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLegalDocType("PRIVACY");
              setLegalModalOpen(true);
            }}
            className="inline-flex min-h-10 items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/30 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span>Chính Sách Bảo Mật (NĐ 13)</span>
          </button>
          <button
            type="button"
            onClick={() => setAccountDeletionOpen(true)}
            className="inline-flex min-h-10 items-center gap-1.5 px-3 py-2 rounded-xl bg-red-950/30 hover:bg-red-950/60 border border-red-900/40 hover:border-red-700/60 text-xs font-semibold text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-red-400" />
            <span>Xóa Dữ Liệu & Tài Khoản</span>
          </button>
        </div>
      </div>

      <LegalModal
        isOpen={legalModalOpen}
        initialTab={legalDocType}
        onClose={() => setLegalModalOpen(false)}
        onRequestDeleteAccount={() => setAccountDeletionOpen(true)}
      />

      <AccountDeletionModal
        isOpen={accountDeletionOpen}
        onClose={() => setAccountDeletionOpen(false)}
      />
    </div>
  );
};
