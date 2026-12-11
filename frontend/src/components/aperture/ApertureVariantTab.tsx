"use client";

import React, { useEffect, useState } from "react";
import { Flame, Map as MapIcon, Plus, Sparkles, Users } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { formatNumber } from "@/lib/utils";
import { GameTabs, SearchableSelect } from "@/components/ui";
import { useAccessibleDialog } from "@/hooks/useAccessibleDialog";

export function ApertureVariantTab() {
  const {
    player,
    variantHumans,
    variantEvents,
    settlements,
    variantNPCs,
    refinementQueue,
    recipes,
    guDictionary,
    actionLoading,
    resolveVariantEvent,
    recruitVariantHumans,
    feedVariantHumans,
    toggleEssenceRelief,
    ascendVariantNPC,
    toggleNPCDefense,
    buildSettlement,
    upgradeSettlement,
    setApertureLabor,
    assignNPCRole,
    setNPCFormation,
    cultivateNPC,
    equipNPCGu,
    unequipNPCGu,
    fetchRecipes,
    createRefinementJob,
    deleteRefinementJob,
    showConfirm,
    addToast,
  } = useGameStore(
    useShallow((s) => ({
      player: s.player,
      variantHumans: s.variantHumans,
      variantEvents: s.variantEvents,
      settlements: s.settlements,
      variantNPCs: s.variantNPCs,
      refinementQueue: s.refinementQueue,
      recipes: s.recipes,
      guDictionary: s.guDictionary,
      actionLoading: s.actionLoading,
      resolveVariantEvent: s.resolveVariantEvent,
      recruitVariantHumans: s.recruitVariantHumans,
      feedVariantHumans: s.feedVariantHumans,
      toggleEssenceRelief: s.toggleEssenceRelief,
      ascendVariantNPC: s.ascendVariantNPC,
      toggleNPCDefense: s.toggleNPCDefense,
      buildSettlement: s.buildSettlement,
      upgradeSettlement: s.upgradeSettlement,
      setApertureLabor: s.setApertureLabor,
      assignNPCRole: s.assignNPCRole,
      setNPCFormation: s.setNPCFormation,
      cultivateNPC: s.cultivateNPC,
      equipNPCGu: s.equipNPCGu,
      unequipNPCGu: s.unequipNPCGu,
      fetchRecipes: s.fetchRecipes,
      createRefinementJob: s.createRefinementJob,
      deleteRefinementJob: s.deleteRefinementJob,
      showConfirm: s.showConfirm,
      addToast: s.addToast,
    }))
  );
  const [variantSubTab, setVariantSubTab] = useState<"overview" | "settlements" | "npcs" | "refine">("overview");
  const [showBuildSettlementModal, setShowBuildSettlementModal] = useState(false);
  const [buildRace, setBuildRace] = useState("HAIRY_MAN");
  const [buildType, setBuildType] = useState("VILLAGE");
  const [buildName, setBuildName] = useState("");
  const [showBuildRefineModal, setShowBuildRefineModal] = useState(false);
  const [refineRecipeId, setRefineRecipeId] = useState("GU_LIQUOR_WORM");
  const [refineMode, setRefineMode] = useState("FIXED_COUNT");
  const [refineTargetQty, setRefineTargetQty] = useState(10);

  useEffect(() => {
    if (variantSubTab === "refine") {
      fetchRecipes();
    }
  }, [variantSubTab, fetchRecipes]);

  const handleSetLabor = async (race: string, intensity: string) => {
    await setApertureLabor(race, intensity);
  };

  const dialogOpen = showBuildSettlementModal || showBuildRefineModal;
  const dialogKey = showBuildRefineModal ? "refine" : "settlement";
  const closeDialog = () => {
    if (showBuildRefineModal) setShowBuildRefineModal(false);
    else if (showBuildSettlementModal) setShowBuildSettlementModal(false);
  };
  const { dialogRef: apertureDialogRef, onKeyDown: apertureDialogKeyDown } = useAccessibleDialog<HTMLDivElement>(closeDialog, dialogOpen, dialogKey);

  return (
          <div className="space-y-6">
            {/* Sub-tab Navigation */}
            <GameTabs
              items={[
                { id: "overview", label: "Tổng Quan", icon: <Users className="w-4 h-4 shrink-0" /> },
                { id: "settlements", label: "Thành Trì", icon: <MapIcon className="w-4 h-4 shrink-0" /> },
                { id: "npcs", label: "Cổ Sư", icon: <Sparkles className="w-4 h-4 shrink-0" /> },
                { id: "refine", label: "Luyện Cổ Tự Động", icon: <Flame className="w-4 h-4 shrink-0" /> },
              ]}
              activeId={variantSubTab}
              onChange={(id) => setVariantSubTab(id as ApiResponseData)}
              variant="pills"
              size="sm"
              scrollable={true}
            />

            {/* SUB-TAB: OVERVIEW — Race Cards */}
            {variantSubTab === "overview" && (
              <div className="space-y-6">
                <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center gap-2">
                      <Users className="w-5 h-5 text-amber-400" />
                      Bảng Điều Khiển Bộ Tộc Dị Nhân
                    </h2>
                    <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                      Nuôi dưỡng, cai quản các tộc Dị nhân định cư trong Tiên Khiếu. Thiết lập cường độ lao động để gia tăng sản xuất hoặc ổn định hạnh phúc của bộ tộc nhằm triệt tiêu nguy cơ nổi loạn.
                    </p>
                  </div>

                  {/* Active Variant Events Alert */}
                  {variantEvents.filter((ev) => !ev.resolved).length > 0 && (
                    <div className="space-y-2 mb-4">
                      {variantEvents.filter((ev) => !ev.resolved).map((ev) => (
                        <div key={ev.id} className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <span className="font-bold text-rose-300">[{ev.event_type}] {ev.race}: </span>
                            <span className="text-slate-200">{ev.description}</span>
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => resolveVariantEvent(ev.id, "PACIFY")} disabled={actionLoading}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-[11px]">
                              An dân (300 Thạch)
                            </button>
                            <button onClick={() => resolveVariantEvent(ev.id, "SUPPRESS")} disabled={actionLoading}
                              className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]">
                              Trấn áp (20 Tiên Nguyên)
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Variant Humans List (All 9 Races) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {(() => {
                      const racesList: {
                        race: string;
                        name: string;
                        desc: string;
                        icon: string;
                        buffLabel: string;
                      }[] = [
                        { race: "HAIRY_MAN", name: "Mao Dân", desc: "Tinh thông Luyện Đạo, sở trường Luyện Cổ Tự Động và mỏ Luyện Đạo.", icon: "🧔", buffLabel: "Luyện Cổ & Mỏ Luyện" },
                        { race: "ROCKMAN", name: "Thạch Nhân", desc: "Chuyên khai khoáng Thổ/Kim, sức chịu đựng cao khi lao động nặng.", icon: "🗿", buffLabel: "Khoáng Thạch & Chịu Đựng" },
                        { race: "FEATHERMAN", name: "Vũ Dân", desc: "Sở trường Phong/Không Gian, giúp giảm 20% tiêu hao Thiên Địa Khí.", icon: "🦅", buffLabel: "Tiết Kiệm Thiên Địa Khí" },
                        { race: "SNOWMAN", name: "Tuyết Nhân", desc: "Sống ở vùng Băng/Tuyết, tăng tỉ lệ thu hoạch vật phẩm hiếm.", icon: "❄️", buffLabel: "Băng Tuyết & Tài Nguyên Hiếm" },
                        { race: "INKMAN", name: "Mặc Nhân", desc: "Sở trường Trí/Luật/Trận Đạo, giỏi quản trị và ổn định áp bức.", icon: "📜", buffLabel: "Quản Trị & Trận Pháp" },
                        { race: "MINIMAN", name: "Tiểu Nhân", desc: "Sinh sản rất nhanh, chuyên canh tác Mộc/Thực Đạo tạo lương thực.", icon: "🌱", buffLabel: "Canh Tác & Lương Thực" },
                        { race: "MERMAN", name: "Giao Nhân", desc: "Thủy/Huyết Đạo, sở trường nuôi trồng thủy sản và Long Ngư.", icon: "🧜", buffLabel: "Thủy Sản & Long Ngư" },
                        { race: "MUSHROOMMAN", name: "Nấm Nhân", desc: "Độc/Hắc Ám, thích nghi hoàn hảo với các điểm tài nguyên độc hại.", icon: "🍄", buffLabel: "Độc Địa & Hắc Ám" },
                        { race: "DRAGONMAN", name: "Long Nhân", desc: "Biến Hóa/Nô Đạo, tỉ lệ xuất hiện Cổ Sư & Cổ Tiên chiến đấu rất cao.", icon: "🐉", buffLabel: "Chiến Đấu & Cổ Tiên" },
                      ];

                      return racesList.map((raceInfo) => {
                        const record = variantHumans.find((v) => v.race === raceInfo.race);
                        const settlement = settlements.find((s) => s.race === raceInfo.race);
                        const population = record ? record.population : 0;
                        const happiness = record ? record.happiness : 70;
                        const oppression = record ? record.oppression : 0;
                        const laborIntensity = record ? record.labor_intensity : "NORMAL";
                        const prosperity = record ? record.prosperity : 50;
                        const guMasters = record ? record.gu_master_count : 0;
                        const guImmortals = record ? record.gu_immortal_count : 0;
                        const foodStored = record ? record.food_stored : 0;
                        const starving = Boolean(record?.starving);
                        const autoRelief = Boolean(record?.auto_essence_relief);
                        const maxPop = settlement ? settlement.population_capacity : 0;
                        const rebellionRate = record ? record.rebellion_rate : 0;
                        const showRebellionAlert = rebellionRate >= 40 || happiness < 30 || oppression > 70;

                        const laborLabels: Record<string, string> = {
                          LOW: "Nhàn Hạ (0.7x)",
                          NORMAL: "Bình Thường (1.0x)",
                          HIGH: "Lao Dịch (1.4x)",
                          EXPLOIT: "Bóc Lột (1.8x)"
                        };

                        const handleLaborChange = async (intensity: string) => {
                          let confirmText = `Đạo hữu muốn đổi cường độ lao động của tộc ${raceInfo.name} thành ${laborLabels[intensity]}?`;
                          if (intensity === "HIGH") {
                            confirmText = `⚠️ CẢNH BÁO: 'Lao Dịch' (1.4x sản lượng) sẽ tăng 25% hao sinh khí điểm tài nguyên, tăng 15% tiêu hao lương thực và giảm 2.0 Hạnh phúc mỗi chu kỳ 5 phút.`;
                          } else if (intensity === "EXPLOIT") {
                            confirmText = `💥 CẢNH BÁO NGUY HIỂM: 'Bóc Lột' (1.8x sản lượng) sẽ tăng 60% hao sinh khí mỏ, giảm 5.0 Hạnh phúc và tăng Áp bức/Nổi loạn mỗi chu kỳ 5 phút!`;
                          }

                          if (await showConfirm(confirmText)) {
                            await handleSetLabor(raceInfo.race, intensity);
                          }
                        };

                        return (
                          <div key={raceInfo.race} className="bg-slate-950/60 border border-slate-850 hover:border-slate-800 rounded-2xl p-4 flex flex-col justify-between space-y-4">
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                  <span className="text-2xl select-none">{raceInfo.icon}</span>
                                  <div>
                                    <h3 className="font-extrabold text-sm text-slate-100">{raceInfo.name}</h3>
                                    <span className="text-[10px] text-slate-500">
                                      {settlement ? `${settlement.settlement_type} (${settlement.pos_x ?? 0},${settlement.pos_y ?? 0})` : "Chưa có Thành Trì"}
                                    </span>
                                  </div>
                                </div>
                                {starving && <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-bold">ĐÓI KÉM</span>}
                              </div>
                              <p className="text-[10px] text-slate-400 leading-relaxed min-h-[32px]">{raceInfo.desc}</p>

                              <div className="space-y-1">
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-400">Dân số:</span>
                                  <span className="font-bold text-slate-200">{formatNumber(population, 0)} / {formatNumber(maxPop, 0)}</span>
                                </div>
                                <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                  <div className="h-full bg-cyan-500" style={{ width: `${maxPop > 0 ? Math.min(100, (population / maxPop) * 100) : 0}%` }} />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-[10px]">
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Hạnh phúc</span>
                                  <span className={`font-bold ${happiness < 30 ? "text-rose-400" : "text-emerald-400"}`}>{happiness.toFixed(0)}%</span>
                                </div>
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Nổi loạn</span>
                                  <span className={`font-bold ${showRebellionAlert ? "text-rose-400" : "text-emerald-400"}`}>{rebellionRate.toFixed(0)}%</span>
                                </div>
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Lương thực</span>
                                  <span className="font-bold text-amber-300">{formatNumber(Math.floor(foodStored), 0)}</span>
                                </div>
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Sư / Tiên</span>
                                  <span className="font-bold text-purple-300">{guMasters} / {guImmortals}</span>
                                </div>
                              </div>
                            </div>

                            <div className="space-y-2.5 pt-2 border-t border-slate-850">
                              <div className="grid grid-cols-2 gap-1 text-[9px] font-bold">
                                {["LOW", "NORMAL", "HIGH", "EXPLOIT"].map((mode) => (
                                  <button key={mode} onClick={() => handleLaborChange(mode)} disabled={actionLoading || !settlement}
                                    className={`py-1 px-1 rounded transition border disabled:opacity-40 ${laborIntensity === mode ? "bg-amber-500/20 border-amber-500/40 text-amber-300" : "bg-slate-900 border-transparent text-slate-400 hover:text-slate-200"}`}>
                                    {mode === "LOW" ? "Nhàn Nhã" : mode === "NORMAL" ? "Thường" : mode === "HIGH" ? "Lao Dịch" : "Bóc Lột"}
                                  </button>
                                ))}
                              </div>
                              {settlement && (
                                <div className="flex flex-wrap gap-1.5 text-[9px]">
                                  <button onClick={() => recruitVariantHumans(raceInfo.race, 500)} disabled={actionLoading}
                                    className="flex-1 py-1 px-2 rounded bg-cyan-600/20 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-600/30 font-semibold">
                                    +500 Dân
                                  </button>
                                  <button onClick={() => feedVariantHumans(raceInfo.race, 1)} disabled={actionLoading}
                                    className="flex-1 py-1 px-2 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-600/30 font-semibold">
                                    Nạp Lương
                                  </button>
                                  <button onClick={() => toggleEssenceRelief(raceInfo.race, !autoRelief)} disabled={actionLoading}
                                    className={`w-full py-1 px-2 rounded border font-semibold ${autoRelief ? "bg-amber-500/20 border-amber-500/40 text-amber-200" : "bg-slate-900 border-slate-800 text-slate-400"}`}>
                                    Cứu trợ Tiên Nguyên: {autoRelief ? "BẬT" : "TẮT"}
                                  </button>
                                </div>
                              )}
                              <div className="text-[9px] text-emerald-400/90 font-semibold flex justify-between">
                                <span className="text-slate-400">{raceInfo.buffLabel}</span>
                                <span>Thịnh vượng: {prosperity.toFixed(0)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB: SETTLEMENTS */}
            {variantSubTab === "settlements" && (
              <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                      <MapIcon className="w-5 h-5 text-cyan-400" />
                      Quản Lý Thành Trì & Định Cư Dị Nhân
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Xây dựng và nâng cấp các cơ sở định cư cho từng chủng tộc để mở rộng sức chứa dân số, nhà ở và kho lương thực.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowBuildSettlementModal(true)}
                    disabled={actionLoading}
                    className="px-4 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold rounded-xl shadow-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-2 shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    Xây Thành Trì Mới
                  </button>
                </div>

                {/* Summary Header */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Tổng Thành Trì</div>
                    <div className="text-base font-bold text-cyan-400 mt-0.5">{settlements.length} Cơ sở</div>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Tổng Sức Chứa Dân Số</div>
                    <div className="text-base font-bold text-emerald-400 mt-0.5">
                      {formatNumber(settlements.reduce((acc, s) => acc + s.population_capacity, 0), 0)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Tổng Mức Nhà Ở</div>
                    <div className="text-base font-bold text-amber-400 mt-0.5">
                      {formatNumber(settlements.reduce((acc, s) => acc + s.housing, 0), 0)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Kho Lương Thực</div>
                    <div className="text-base font-bold text-purple-400 mt-0.5">
                      {formatNumber(settlements.reduce((acc, s) => acc + s.food_storage, 0), 0)}
                    </div>
                  </div>
                </div>

                {/* Settlements Grid */}
                {settlements.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-12 bg-slate-950/40 rounded-xl border border-dashed border-slate-800">
                    Chưa có thành trì nào được xây dựng. Nhấn "Xây Thành Trì Mới" để tạo nơi định cư cho bộ tộc dị nhân.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {settlements.map((s) => {
                      const raceIcons: Record<string, string> = {
                        HAIRY_MAN: "🧔",
                        ROCKMAN: "🗿",
                        FEATHERMAN: "🦅",
                        SNOWMAN: "❄️",
                        INKMAN: "📜",
                        MINIMAN: "🌱",
                        MERMAN: "🧜",
                        MUSHROOMMAN: "🍄",
                        DRAGONMAN: "🐉",
                      };
                      const raceNames: Record<string, string> = {
                        HAIRY_MAN: "Tộc Người Lông",
                        ROCKMAN: "Tộc Người Đá",
                        FEATHERMAN: "Tộc Người Lông Vũ",
                        SNOWMAN: "Tộc Người Tuyết",
                        INKMAN: "Tộc Mặc Nhân",
                        MINIMAN: "Tộc Tiểu Nhân",
                        MERMAN: "Tộc Giao Nhân",
                        MUSHROOMMAN: "Tộc Cô Nhân",
                        DRAGONMAN: "Tộc Long Nhân",
                      };
                      const typeLabels: Record<string, { label: string; color: string; nextType?: string; nextLabel?: string }> = {
                        VILLAGE: { label: "Bản Làng (Cấp 1)", color: "text-slate-300 bg-slate-800", nextType: "TOWN", nextLabel: "Thị Trấn (50k)" },
                        TOWN: { label: "Thị Trấn (Cấp 2)", color: "text-cyan-300 bg-cyan-950/80 border-cyan-800", nextType: "CITY", nextLabel: "Thành Thị (250k)" },
                        CITY: { label: "Thành Thị (Cấp 3)", color: "text-amber-300 bg-amber-950/80 border-amber-800", nextType: "FORTRESS", nextLabel: "Pháo Đài (1M)" },
                        FORTRESS: { label: "Đại Pháo Đài (Tối Đa)", color: "text-rose-300 bg-rose-950/80 border-rose-800" },
                      };

                      const typeInfo = typeLabels[s.settlement_type] || { label: s.settlement_type, color: "text-slate-300 bg-slate-800" };

                      const handleUpgrade = async () => {
                        if (!typeInfo.nextType) {
                          addToast("Thành trì đã đạt cấp tối đa!", "info");
                          return;
                        }
                        const confirmed = await showConfirm(`Xác nhận nâng cấp ${s.name || raceNames[s.race]} lên ${typeInfo.nextLabel}?`);
                        if (confirmed) {
                          await upgradeSettlement(s.id, { settlement_type: typeInfo.nextType });
                        }
                      };

                      return (
                        <div key={s.id} className="bg-slate-950/80 border border-slate-800 hover:border-cyan-800/60 rounded-xl p-4 space-y-4 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="text-3xl">{raceIcons[s.race] || "🏘️"}</span>
                                <div>
                                  <h3 className="font-bold text-sm text-slate-100">{s.name || raceNames[s.race]}</h3>
                                  <span className="text-[10px] text-slate-400">{raceNames[s.race] || s.race}</span>
                                </div>
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${typeInfo.color}`}>
                                {typeInfo.label}
                              </span>
                            </div>

                            <div className="space-y-2 text-xs bg-slate-900/60 p-3 rounded-lg border border-slate-850">
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Sức chứa dân số:</span>
                                <span className="text-cyan-400 font-bold">{formatNumber(s.population_capacity, 0)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Nhà ở (Housing):</span>
                                <span className="text-amber-400 font-bold">{formatNumber(s.housing, 0)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Kho lương thực:</span>
                                <span className="text-purple-400 font-bold">{formatNumber(s.food_storage, 0)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Chỉ số an ninh:</span>
                                <span className="text-emerald-400 font-bold">{s.security.toFixed(0)}%</span>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-850">
                            {typeInfo.nextType ? (
                              <button
                                onClick={handleUpgrade}
                                disabled={actionLoading}
                                className="w-full py-2 bg-slate-900 hover:bg-cyan-950/60 border border-slate-700 hover:border-cyan-600 text-cyan-300 text-xs font-bold rounded-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center justify-center gap-1.5"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                                Nâng cấp lên {typeInfo.nextLabel}
                              </button>
                            ) : (
                              <div className="w-full py-2 text-center text-[10px] font-bold text-amber-400 bg-amber-950/30 border border-amber-900/40 rounded-lg">
                                ⭐ Cấp độ thành trì tối đa
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Build Settlement Modal */}
                {showBuildSettlementModal && (
                  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Xây dựng cơ sở định cư mới" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <MapIcon className="w-5 h-5 text-cyan-400" />
                          Xây Dựng Cơ Sở Định Cư Mới
                        </h3>
                        <button type="button" onClick={() => setShowBuildSettlementModal(false)} aria-label="Đóng xây dựng cơ sở" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200">
                          ✕
                        </button>
                      </div>

                      <div className="space-y-4 text-xs">
                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Chọn Bộ Tộc Dị Nhân</label>
                          <select
                            value={buildRace}
                            onChange={(e) => setBuildRace(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                          >
                            <option value="HAIRY_MAN">🧔 Tộc Người Lông (Luyện Cổ)</option>
                            <option value="ROCKMAN">🗿 Tộc Người Đá (Khai Khoáng)</option>
                            <option value="FEATHERMAN">🦅 Tộc Người Lông Vũ (Vận Chuyển & Kiếp Nạn)</option>
                            <option value="SNOWMAN">❄️ Tộc Người Tuyết (Băng Tuyết)</option>
                            <option value="INKMAN">📜 Tộc Mặc Nhân (Nghiên Cứu)</option>
                            <option value="MINIMAN">🌱 Tộc Tiểu Nhân (Trồng Trọt)</option>
                            <option value="MERMAN">🧜 Tộc Giao Nhân (Thủy Vực)</option>
                            <option value="MUSHROOMMAN">🍄 Tộc Cô Nhân (Độc Thảo)</option>
                            <option value="DRAGONMAN">🐉 Tộc Long Nhân (Quân Sự)</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Loại Định Cư Ban Đầu</label>
                          <select
                            value={buildType}
                            onChange={(e) => setBuildType(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                          >
                            <option value="VILLAGE">🏠 Bản Làng (Sức chứa: 10,000 người)</option>
                            <option value="TOWN">🏘️ Thị Trấn (Sức chứa: 50,000 người)</option>
                            <option value="CITY">🏰 Thành Thị (Sức chứa: 250,000 người)</option>
                            <option value="FORTRESS">🛡️ Pháo Đài (Sức chứa: 1,000,000 người)</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Tên Thành Trì (Tùy chọn)</label>
                          <input
                            type="text"
                            placeholder="VD: Mao Gia Thôn, Thạch Sấm Động..."
                            value={buildName}
                            onChange={(e) => setBuildName(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                      </div>

                      <div className="flex gap-3 pt-2">
                        <button
                          onClick={() => setShowBuildSettlementModal(false)}
                          className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Hủy Bỏ
                        </button>
                        <button
                          onClick={async () => {
                            const success = await buildSettlement(buildRace, buildName, buildType);
                            if (success) {
                              setShowBuildSettlementModal(false);
                              setBuildName("");
                            }
                          }}
                          disabled={actionLoading}
                          className="flex-1 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Xác Nhận Xây Dựng
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB: NPCs */}
            {variantSubTab === "npcs" && (
              <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-purple-400" />
                  Cổ Sư Dị Nhân
                </h2>
                <p className="text-xs text-slate-400">Quản lý các Cổ Sư được sinh ra từ dân số dị nhân. Phân công vai trò để tối ưu hiệu suất.</p>
                {variantNPCs.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-8">Chưa có Cổ Sư nào. Dân số đủ lớn sẽ tự sinh ra Cổ Sư.</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {variantNPCs.map((npc) => {
                      const raceIcons: Record<string, string> = { HAIRY_MAN: "🧔", ROCKMAN: "🗿", FEATHERMAN: "🦅", SNOWMAN: "❄️", INKMAN: "📜", MINIMAN: "🌱", MERMAN: "🧜", MUSHROOMMAN: "🍄", DRAGONMAN: "🐉" };
                      const rankLabels: Record<number, string> = { 1: "Sơ Giai", 2: "Trung Giai", 3: "Hậu Giai", 4: "Đỉnh Phong", 5: "Siêu Việt" };
                      return (
                        <div key={npc.id} className="bg-slate-950/60 border border-slate-850 rounded-xl p-3 space-y-3">
                          <div className="flex items-center gap-3">
                          <span className="text-2xl">{raceIcons[npc.race] || "👤"}</span>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-xs text-slate-100 truncate">{npc.name}</div>
                            <div className="text-[9px] text-slate-500">Rank {npc.rank} · {rankLabels[npc.sub_rank] || "?"} · {npc.path}</div>
                            <div className="text-[9px] text-slate-500">Loyal: {npc.loyalty.toFixed(0)} · Talent: {npc.talent.toFixed(0)}</div>
                            <div className="text-[9px] text-slate-500">HP {formatNumber(npc.hp, 0)}/{formatNumber(npc.max_hp, 0)} · Tu vi {formatNumber(npc.experience, 0)} · Slot {npc.formation_slot || "—"}</div>
                          </div>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${npc.status === "IDLE" ? "bg-slate-800 text-slate-400" : "bg-amber-500/20 text-amber-400"}`}>
                            {npc.role}
                          </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <select value={npc.role} onChange={(e) => assignNPCRole(npc.id, e.target.value)} className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200">
                              {['NONE','REFINER','MINER','FARMER','STEWARD'].map(role => <option key={role}>{role}</option>)}
                            </select>
                            <select value={npc.formation_slot} onChange={(e) => setNPCFormation(npc.id, Number(e.target.value))} disabled={npc.role !== 'NONE'} className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200 disabled:opacity-40">
                              <option value={0}>Không chiến đấu</option>{[1,2,3,4,5,6,7,8].map(slot => <option key={slot} value={slot}>Đội hình {slot}</option>)}
                            </select>
                            {npc.rank >= 5 && npc.sub_rank >= 4 && npc.rank < 6 ? (
                              <button onClick={() => ascendVariantNPC(npc.id)} className="rounded bg-purple-600 hover:bg-purple-500 px-2 py-1 text-[10px] font-bold text-white">Hộ pháp Thăng Tiên</button>
                            ) : npc.rank >= 6 ? (
                              <button onClick={() => toggleNPCDefense(npc.id, !npc.defense_stationed)} className={`rounded border px-2 py-1 text-[10px] ${npc.defense_stationed ? "bg-emerald-600/30 border-emerald-500/40 text-emerald-200" : "bg-slate-900 border-slate-700 text-slate-300"}`}>
                                {npc.defense_stationed ? "Đang thủ khiếu" : "Thủ khiếu"}
                              </button>
                            ) : (
                              <button onClick={() => cultivateNPC(npc.id)} disabled={npc.role !== 'NONE'} className="rounded bg-purple-600/30 border border-purple-500/40 px-2 py-1 text-[10px] text-purple-200 disabled:opacity-40">Tu luyện</button>
                            )}
                            <button onClick={() => {
                              const available = player?.gu_inventory?.find((gu) => !gu.equipped && !gu.is_vital && gu.status === 'ACTIVE' && gu.rank <= npc.rank);
                              if (available) equipNPCGu(npc.id, available.instance_id, 0);
                              else addToast("Không có Cổ phù hợp trong túi", "error");
                            }} className="rounded bg-amber-600/30 border border-amber-500/40 px-2 py-1 text-[10px] text-amber-200">Giao Cổ khả dụng</button>
                          </div>
                          {(npc.equipped_gu || []).map(gu => <button key={gu.instance_id} onClick={() => unequipNPCGu(npc.id, gu.instance_id)} className="mr-1 rounded bg-slate-800 px-2 py-1 text-[9px] text-slate-300">{gu.gu_id} R{gu.rank} ×</button>)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB: REFINEMENT QUEUE */}
            {variantSubTab === "refine" && (
              <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                      <Flame className="w-5 h-5 text-orange-400" />
                      Luyện Cổ Tự Động (Mao Dân)
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Mao Dân sẽ tự động luyện Cổ theo hàng chờ. Hãy chuẩn bị nguyên liệu vào kho Tiên Khiếu để bắt đầu.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowBuildRefineModal(true)}
                    disabled={actionLoading}
                    className="px-4 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white text-xs font-bold rounded-xl shadow-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-2 shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    Tạo Lệnh Mới
                  </button>
                </div>

                {refinementQueue.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-12 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 space-y-3">
                    <Flame className="w-10 h-10 mx-auto text-orange-500/30" />
                    <div>Chưa có lệnh luyện Cổ nào trong hàng đợi.</div>
                    <button
                      onClick={() => setShowBuildRefineModal(true)}
                      className="px-4 py-1.5 bg-orange-600/20 border border-orange-500/40 text-orange-300 font-bold rounded-lg text-xs hover:bg-orange-600/40 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                    >
                      Tạo Lệnh Luyện Cổ Mới
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {refinementQueue.map((job) => {
                      const cleanGuId = job.recipe_id.replace(/^recipe_/, '').replace(/_\d+_\d+$/, '');
                      const guInfo = guDictionary?.[job.recipe_id] || guDictionary?.[cleanGuId];
                      const guName = guInfo?.name || cleanGuId || job.recipe_id;

                      const modeLabels: Record<string, { label: string; color: string }> = {
                        FIXED_COUNT: { label: "Số lượng cố định", color: "text-slate-300 bg-slate-800 border-slate-700" },
                        MAINTAIN_STOCK: { label: "Duy trì số lượng", color: "text-cyan-300 bg-cyan-950/80 border-cyan-800" },
                        UNTIL_SUCCESS: { label: "Luyện đến khi thành công", color: "text-emerald-300 bg-emerald-950/80 border-emerald-800" },
                        UNTIL_MATERIAL_EMPTY: { label: "Luyện hết nguyên liệu", color: "text-amber-300 bg-amber-950/80 border-amber-800" },
                      };

                      const modeInfo = modeLabels[job.mode] || { label: job.mode, color: "text-slate-300 bg-slate-800 border-slate-700" };
                      const progressPct = job.target_quantity > 0 ? Math.min(100, (job.current_quantity / job.target_quantity) * 100) : 0;

                      return (
                        <div key={job.id} className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-orange-950/50 border border-orange-800/60 rounded-lg text-orange-400">
                                  <Flame className="w-5 h-5" />
                                </div>
                                <div>
                                  <div className="text-sm font-bold text-slate-100">{guName}</div>
                                  <div className="text-[10px] text-slate-400">Recipe: {job.recipe_id}</div>
                                </div>
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${modeInfo.color}`}>
                                {modeInfo.label}
                              </span>
                            </div>

                            <div className="space-y-1.5 pt-1">
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Tiến độ luyện:</span>
                                <span className="font-bold text-amber-300">{job.current_quantity} / {job.target_quantity}</span>
                              </div>
                              <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800">
                                <div className="h-full bg-gradient-to-r from-orange-500 to-amber-500 transition-[width] duration-500" style={{ width: `${progressPct}%` }} />
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-between items-center pt-2 border-t border-slate-850">
                            <span className={`text-[10px] font-bold flex items-center gap-1 ${job.enabled ? "text-emerald-400" : "text-slate-500"}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${job.enabled ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
                              {job.enabled ? "Đang luyện..." : "Tạm dừng"}
                            </span>
                            <button
                              onClick={async () => {
                                const confirmed = await showConfirm(`Xóa lệnh luyện Cổ ${guName}?`);
                                if (confirmed) {
                                  await deleteRefinementJob(job.id);
                                }
                              }}
                              disabled={actionLoading}
                              className="px-2.5 py-1 text-[10px] font-bold text-rose-400 hover:text-rose-300 bg-rose-950/40 border border-rose-900/60 hover:bg-rose-900/60 rounded-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                            >
                              Xóa Lệnh
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Create Refinement Job Modal */}
                {showBuildRefineModal && (
                  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Tạo lệnh luyện cổ tự động" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <Flame className="w-5 h-5 text-orange-400" />
                          Tạo Lệnh Luyện Cổ Tự Động
                        </h3>
                        <button type="button" onClick={() => setShowBuildRefineModal(false)} aria-label="Đóng lệnh luyện cổ" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200">
                          ✕
                        </button>
                      </div>

                      <div className="space-y-4 text-xs">
                        {(() => {
                          const completedRecipes = (recipes || []).filter(
                            (r) => (r.completion_rate ?? 0) >= 100 || (r as { is_unlocked?: boolean }).is_unlocked
                          );

                          if (completedRecipes.length === 0) {
                            return (
                              <div className="p-3 bg-amber-950/40 border border-amber-800/60 rounded-xl text-amber-300 text-xs leading-relaxed space-y-1">
                                <div className="font-bold flex items-center gap-1.5 text-amber-200">
                                  <span>⚠️</span> Chưa có Bí Phương Hoàn Thiện
                                </div>
                                <div>
                                  Mao Dân chỉ có thể nhận luyện tự động các Cổ trùng mà đạo hữu đã <strong>hoàn thiện bí phương (đạt 100% tiến độ suy diễn)</strong>. Hãy vào mục Luyện Cổ để khai mở và hoàn thiện bí phương trước.
                                </div>
                              </div>
                            );
                          }

                          const currentSelectedId = completedRecipes.some((r) => r.id === refineRecipeId || r.target_gu_id === refineRecipeId)
                            ? (completedRecipes.find((r) => r.id === refineRecipeId || r.target_gu_id === refineRecipeId)?.id || refineRecipeId)
                            : (completedRecipes[0]?.id || completedRecipes[0]?.target_gu_id);

                          const recipeOptions = completedRecipes.map((r) => {
                            const guName = guDictionary?.[r.target_gu_id]?.name || r.target_gu_id || r.id;
                            const rank = r.target_rank || guDictionary?.[r.target_gu_id]?.rank || 1;
                            return {
                              value: r.id,
                              label: `[${rank} Chuyển] Bí phương ${guName}`,
                              badge: "100%",
                              badgeColor: "bg-emerald-950 text-emerald-300 border-emerald-800",
                            };
                          });

                          return (
                            <div className="space-y-1.5">
                              <label className="text-slate-300 font-bold">Chọn Bí Phương Hoàn Thiện</label>
                              <SearchableSelect
                                options={recipeOptions}
                                value={currentSelectedId}
                                onChange={setRefineRecipeId}
                                placeholder="Chọn bí phương..."
                                searchPlaceholder="Tìm bí phương hoàn thiện..."
                              />
                            </div>
                          );
                        })()}

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Chế Độ Luyện</label>
                          <select
                            value={refineMode}
                            onChange={(e) => setRefineMode(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-orange-500"
                          >
                            <option value="FIXED_COUNT">🔢 Số Lượng Cố Định (Luyện N lần)</option>
                            <option value="MAINTAIN_STOCK">📦 Duy Trì Số Lượng Trong Kho (Tự bổ sung khi thiếu)</option>
                            <option value="UNTIL_SUCCESS">🎯 Luyện Đến Khi Thành Công N Con</option>
                            <option value="UNTIL_MATERIAL_EMPTY">⚡ Luyện Hết Nguyên Liệu Trong Kho</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Số Lượng Mục Tiêu</label>
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            value={refineTargetQty}
                            onChange={(e) => setRefineTargetQty(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-orange-500"
                          />
                        </div>
                      </div>

                      <div className="flex gap-3 pt-2">
                        <button
                          onClick={() => setShowBuildRefineModal(false)}
                          className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Hủy Bỏ
                        </button>
                        <button
                          onClick={async () => {
                            const completedRecipes = (recipes || []).filter(
                              (r) => (r.completion_rate ?? 0) >= 100 || (r as { is_unlocked?: boolean }).is_unlocked
                            );
                            const selectedRecipe = completedRecipes.find(r => r.id === refineRecipeId || r.target_gu_id === refineRecipeId) || completedRecipes[0];
                            const selectedId = selectedRecipe?.id || selectedRecipe?.target_gu_id || refineRecipeId;
                            if (!selectedId) {
                              addToast("Cần có bí phương hoàn thiện để tạo lệnh!", "error");
                              return;
                            }
                            const success = await createRefinementJob(selectedId, refineMode, refineTargetQty);
                            if (success) {
                              setShowBuildRefineModal(false);
                            }
                          }}
                          disabled={actionLoading}
                          className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Xác Nhận Tạo Lệnh
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
  );
}
