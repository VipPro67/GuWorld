"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { operationsBy } from "@/lib/effect-blocks";
import { useGameStore, type ApertureResourceNode, type ApertureResourcePoint, type TribulationEnemy } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/store/useWorldStore";
import { MonsterSprite } from "@/components/MonsterSprite";
import {
  Activity,
  AlertTriangle,
  Check,
  Flame,
  Heart,
  Info,
  Layers,
  Map as MapIcon,
  Package,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Skull,
  Sparkles,
  Star,
  Sword,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import { translatePath } from "@/lib/translate";
import { calculateTribulationProgress, formatNumber } from "@/lib/utils";
import { Num } from "@/components/Num";
import { GameButton, GameCard, GameModal, GamePanel, SearchableSelect } from "@/components/ui";
import { pointGlyph, pointIsReady } from "@/components/AperturePointsPanel";
import { TribulationRealTimeInfo } from "@/components/TribulationRealTimeInfo";
import { usePolling } from "@/lib/usePolling";
import { uiRealtimeManager } from "@/lib/realtime/UIRealtimeManager";
import { applyWorldPosition, type WorldPositionEvent } from "@/lib/realtime/worldPositions";
import { getItemZoneCategory, getPathIconAndColor, getRankName, getTribulationTypeName, type ApertureMapSnapshot } from "./apertureShared";

export interface ApertureMapTabProps {
  onOpenPoints: () => void;
}

export function ApertureMapTab({ onOpenPoints }: ApertureMapTabProps) {
  const {
    player,
    aperture,
    daoNgan,
    apertureNodes,
    aperturePoints,
    guests,
    itemDictionary,
    activeTribulation,
    actionLoading,
    movePlayer,
    fetchAperture,
    fetchAperturePoints,
    apertureAbsorption,
    fetchApertureAbsorptionStatus,
    startApertureAbsorption,
    landSpirit,
    fetchLandSpirit,
    fulfillLandSpirit,
    placeApertureNode,
    collectAllAperturePoints,
    uninstallApertureNode,
    deleteApertureNode,
    repairApertureNode,
    repairAllApertureNodes,
    upgradeApertureNode,
    manageApertureNodesBatch,
    engageTribulation,
    startTribulationStage,
    mitigateHazard,
    captureBeast,
    claimTribulationSpoil,
    claimAllTribulationSpoils,
    cleanseSoil,
    pivotSoil,
    finalizeTribulationAftermath,
    useItems: consumeItems,
    showConfirm,
    addToast,
  } = useGameStore(
    useShallow((s) => ({
      player: s.player,
      aperture: s.aperture,
      daoNgan: s.daoNgan,
      apertureNodes: s.apertureNodes,
      aperturePoints: s.aperturePoints,
      guests: s.guests,
      itemDictionary: s.itemDictionary,
      activeTribulation: s.activeTribulation,
      actionLoading: s.actionLoading,
      movePlayer: s.movePlayer,
      fetchAperture: s.fetchAperture,
      fetchAperturePoints: s.fetchAperturePoints,
      apertureAbsorption: s.apertureAbsorption,
      fetchApertureAbsorptionStatus: s.fetchApertureAbsorptionStatus,
      startApertureAbsorption: s.startApertureAbsorption,
      landSpirit: s.landSpirit,
      fetchLandSpirit: s.fetchLandSpirit,
      fulfillLandSpirit: s.fulfillLandSpirit,
      placeApertureNode: s.placeApertureNode,
      collectAllAperturePoints: s.collectAllAperturePoints,
      uninstallApertureNode: s.uninstallApertureNode,
      deleteApertureNode: s.deleteApertureNode,
      repairApertureNode: s.repairApertureNode,
      repairAllApertureNodes: s.repairAllApertureNodes,
      upgradeApertureNode: s.upgradeApertureNode,
      manageApertureNodesBatch: s.manageApertureNodesBatch,
      engageTribulation: s.engageTribulation,
      startTribulationStage: s.startTribulationStage,
      mitigateHazard: s.mitigateHazard,
      captureBeast: s.captureBeast,
      claimTribulationSpoil: s.claimTribulationSpoil,
      claimAllTribulationSpoils: s.claimAllTribulationSpoils,
      cleanseSoil: s.cleanseSoil,
      pivotSoil: s.pivotSoil,
      finalizeTribulationAftermath: s.finalizeTribulationAftermath,
      useItems: s.useItems,
      showConfirm: s.showConfirm,
      addToast: s.addToast,
    }))
  );

  const rank = player?.rank ?? 6;

  const fetchGrid = useGameStore((state) => state.fetchGrid);
  const worldMonsters = useWorldStore((state) => state.worldMonsters);
  const mapRevision = useWorldStore((state) => state.mapRevision);
  const fetchWorldMonsters = useWorldStore((state) => state.fetchWorldMonsters);
  const checkWorldRevisions = useWorldStore((state) => state.checkWorldRevisions);
  const [apertureMapSnapshot, setApertureMapSnapshot] = useState<ApertureMapSnapshot | null>(null);
  const recentWorldPositions = useRef(new Map<string, WorldPositionEvent>());
  const [selectedCell, setSelectedCell] = useState<{ x: number; y: number } | null>(null);
  const [buildCells, setBuildCells] = useState<{ x: number; y: number }[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState<ApertureResourceNode | null>(null);
  const [showHealMenu, setShowHealMenu] = useState(false);
  const [pendingBuildZone, setPendingBuildZone] = useState<string | null>(null);
  const [buildCategory, setBuildCategory] = useState<"khu_trong" | "khu_nuoi" | "khu_khai_thac" | "defense">("defense");
  const [buildPath, setBuildPath] = useState<string>("Wisdom Path");
  const [buildProdKey, setBuildProdKey] = useState<string>("");
  const [pathSearch, setPathSearch] = useState<string>("");
  const [itemSearch, setItemSearch] = useState<string>("");
  const [showAllZoneItems, setShowAllZoneItems] = useState<boolean>(false);
  const insideApertureInstance = Boolean(
    player?.current_region === "aperture_interior" && aperture?.id && player.map_instance_id === aperture.id
  );
  const isApertureOwner = Boolean(aperture?.player_id && aperture.player_id === player?.id);
  const ownerInsideAperture = Boolean(insideApertureInstance && isApertureOwner);
  const publicAperture = Boolean(insideApertureInstance && !aperture?.player_id && aperture?.public_state === "PUBLIC");
  const ownerlessApertureInstance = Boolean(insideApertureInstance && !aperture?.player_id);
  useEffect(() => {
    if (publicAperture && aperture?.id) {
      void fetchApertureAbsorptionStatus(aperture.id);
      void fetchLandSpirit(aperture.id);
    }
  }, [aperture?.id, fetchApertureAbsorptionStatus, fetchLandSpirit, publicAperture]);
  usePolling(
    () => publicAperture && aperture?.id ? fetchApertureAbsorptionStatus(aperture.id) : Promise.resolve(),
    10000,
    publicAperture,
  );
  usePolling(() => ownerlessApertureInstance ? fetchAperture(true) : Promise.resolve(), 15000, ownerlessApertureInstance);

  const refreshApertureMap = useCallback(async () => {
    if (!insideApertureInstance) return;
    let snapshot = await fetchGrid(10) as ApertureMapSnapshot | null;
    if (snapshot) {
      const now = Date.now();
      for (const [playerID, event] of recentWorldPositions.current) {
        if (now - event.ts > 30_000) {
          recentWorldPositions.current.delete(playerID);
          continue;
        }
        snapshot = applyWorldPosition(snapshot, event, player?.id || "");
      }
    }
    if (useGameStore.getState().player?.map_instance_id === aperture?.id && snapshot) {
      setApertureMapSnapshot(snapshot);
    }
  }, [aperture?.id, fetchGrid, insideApertureInstance, player?.id]);

  useEffect(() => {
    if (insideApertureInstance) void refreshApertureMap();
  }, [insideApertureInstance, mapRevision, refreshApertureMap]);
  usePolling(refreshApertureMap, 10000, insideApertureInstance);
  useEffect(() => {
    if (insideApertureInstance) void fetchWorldMonsters();
  }, [insideApertureInstance, fetchWorldMonsters]);
  usePolling(() => checkWorldRevisions().then(() => undefined), 5000, insideApertureInstance);
  useEffect(() => {
    if (!insideApertureInstance || !player?.id) return;
    return uiRealtimeManager.subscribe<WorldPositionEvent>("world:pos", (event) => {
      if (!event || typeof event.id !== "string" || typeof event.ts !== "number") return;
      const previous = recentWorldPositions.current.get(event.id);
      if (previous && previous.ts > event.ts) return;
      recentWorldPositions.current.set(event.id, event);
      setApertureMapSnapshot((snapshot) => snapshot
        ? applyWorldPosition(snapshot, event, player.id)
        : snapshot);
    });
  }, [insideApertureInstance, player?.id]);

  if (!player) return null;

  const handleRepair = async (nodeId: string) => {
    const success = await repairApertureNode(nodeId);
    if (success) {
      setSelectedNode(null);
      setSelectedCell(null);
    }
  };

  const handleUpgrade = async (nodeId: string) => {
    const success = await upgradeApertureNode(nodeId);
    if (success) {
      // Refresh selected node data
      const updated = apertureNodes.find(n => n.id === nodeId);
      if (updated) setSelectedNode(updated);
    }
  };

  const handleUseHealingItem = async (itemId: string) => {
    const success = await consumeItems([itemId]);
    if (success) {
      await fetchAperture();
      setShowHealMenu(false);
    }
  };

  const nodeMap = new Map<string, ApertureResourceNode>();
  apertureNodes.forEach((node) => {
    const cells = node.cells?.length ? node.cells : [{ x: node.x, y: node.y }];
    cells.forEach(cell => nodeMap.set(`${cell.x},${cell.y}`, node));
  });
  const occupiedCells = nodeMap.size;

  // Resource points live on the same 20x20 grid (x,y 0..19). Several points can
  // share a cell with a defense structure, so keep a list per coordinate.
  const pointsMap = new Map<string, ApertureResourcePoint[]>();
  aperturePoints.forEach((point) => {
    const key = `${point.x},${point.y}`;
    const bucket = pointsMap.get(key);
    if (bucket) bucket.push(point);
    else pointsMap.set(key, [point]);
  });
  const readyPointCount = aperturePoints.filter(pointIsReady).length;
  const selectedNodes = apertureNodes.filter(node => selectedNodeIds.includes(node.id));
  const repairableSelectedNodes = selectedNodes.filter(node => !node.is_destroyed && node.hp < node.max_hp);
  const upgradeableSelectedNodes = selectedNodes.filter(node => !node.is_destroyed && node.level < 5);
  const selectedRepairCost = repairableSelectedNodes.reduce((sum, node) => sum + Math.ceil((node.max_hp - node.hp) / 50), 0);
  const upgradeBaseCosts: Record<string, number> = {
    FARMING_ZONE: 10, BREEDING_ZONE: 24, MINING_ZONE: 20, WALL: 16,
    WATCHTOWER: 24, GUARDIAN_STATUE: 30, BARRACKS: 40, FORCE_FIELD: 50,
  };
  const selectedUpgradeCost = upgradeableSelectedNodes.reduce((sum, node) =>
    sum + Math.max(5, Math.floor((upgradeBaseCosts[node.node_type] || 10) * node.level * 1.5)), 0);

  const handleBatchNodeAction = async (action: "repair" | "upgrade" | "delete") => {
    const nodes = action === "repair" ? repairableSelectedNodes
      : action === "upgrade" ? upgradeableSelectedNodes : selectedNodes;
    if (!nodes.length) return;
    const nodeNames = nodes.slice(0, 4).map(node => node.name).join(", ");
    const moreCount = nodes.length > 4 ? ` và ${nodes.length - 4} node khác` : "";
    const actionText = action === "repair" ? `Sửa ${nodes.length} node, hết ${selectedRepairCost} Tiên Nguyên Thạch?`
      : action === "upgrade" ? `Nâng cấp ${nodes.length} node, hết ${selectedUpgradeCost} Tiên Nguyên Thạch?`
        : `San phẳng vĩnh viễn ${nodes.length} node (${nodeNames}${moreCount})? Không hoàn trả vật phẩm.`;
    if (!(await showConfirm(actionText))) return;
    const success = await manageApertureNodesBatch(action, nodes.map(node => node.id));
    if (success) {
      setSelectedNodeIds([]);
      setSelectedNode(null);
      setSelectedCell(null);
    }
  };

  // Define enemies dict for grid overlay
  const enemyMap = new Map<string, TribulationEnemy>();
  if (activeTribulation) {
    activeTribulation.enemies.forEach((enemy) => {
      enemyMap.set(`${enemy.x},${enemy.y}`, enemy);
    });
  }

  const playersByCell = new Map<string, { id: string; username: string }[]>();
  apertureMapSnapshot?.players_on_map?.forEach((mapPlayer) => {
    const key = `${mapPlayer.x},${mapPlayer.y}`;
    playersByCell.set(key, [...(playersByCell.get(key) || []), mapPlayer]);
  });
  const dropsByCell = new Map<string, { id: string }[]>();
  apertureMapSnapshot?.ground_drops?.forEach((drop) => {
    const key = `${drop.x},${drop.y}`;
    dropsByCell.set(key, [...(dropsByCell.get(key) || []), drop]);
  });

  const handleCellClick = (x: number, y: number) => {
    const coordKey = `${x},${y}`;
    const node = nodeMap.get(coordKey);
    const pointsHere = pointsMap.get(coordKey);

    // Resource points are harvested from the dedicated tab (stock, vitality,
    // labour, upgrades). Clicking their cell jumps there with the point
    // preselected so the grid stays a defence-building surface.
    if (pointsHere?.length && !node && !multiSelectMode && !pendingBuildZone) {
      onOpenPoints();
      return;
    }

    if (multiSelectMode) {
      if (!node) return;
      setSelectedNodeIds(current => current.includes(node.id)
        ? current.filter(id => id !== node.id)
        : [...current, node.id]);
      setSelectedNode(null);
      setSelectedCell(null);
      return;
    }

    if (pendingBuildZone) {
      if (node) {
        addToast("Ô này đã thuộc về một khu khác.", "error");
        return;
      }
      if (buildCells.some(cell => cell.x === x && cell.y === y)) return;
      const connected = buildCells.length === 0 || buildCells.some(cell => Math.abs(cell.x - x) + Math.abs(cell.y - y) === 1);
      if (!connected) {
        addToast("Hãy chọn ô liền cạnh với khu đang khoanh.", "error");
        return;
      }
      setBuildCells(current => [...current, { x, y }]);
      if (!selectedCell) setSelectedCell({ x, y });
      return;
    }

    setSelectedCell({ x, y });
    setSelectedNode(node || null);
  };

  const handleBuildNode = async (nodeType: string, customPath?: string, customProdKey?: string) => {
    if (!selectedCell) return;
    const cells = pendingBuildZone ? buildCells : [selectedCell];
    const success = await placeApertureNode(nodeType, selectedCell.x, selectedCell.y, customPath, customProdKey, cells);
    if (success) {
      setSelectedCell(null);
      setSelectedNode(null);
      setPendingBuildZone(null);
      setBuildCells([]);
    }
  };

  const handleRepairAll = async () => {
    const success = await repairAllApertureNodes();
    if (success) {
      setSelectedCell(null);
      setSelectedNode(null);
    }
  };

  const handleUninstall = async () => {
    if (!selectedNode) return;
    if (await showConfirm(`Đạo hữu có chắc chắn muốn tháo dỡ ${selectedNode.name}? Mỏ sẽ được thu hồi thành vật phẩm cất vào túi đồ.`)) {
      const success = await uninstallApertureNode(selectedNode.id);
      if (success) {
        setSelectedCell(null);
        setSelectedNode(null);
      }
    }
  };

  const handleDelete = async () => {
    if (!selectedNode) return;
    const confirmMsg = selectedNode.is_destroyed
      ? `Mỏ này đã bị phá hủy. Đạo hữu muốn dọn dẹp phế tích và san phẳng ô đất chứ?`
      : `CẢNH BÁO: Đạo hữu có chắc chắn muốn san phẳng ${selectedNode.name}? Hành động này sẽ xóa vĩnh viễn mỏ và KHÔNG hoàn trả lại mô hình mỏ.`;
    if (await showConfirm(confirmMsg)) {
      const success = await deleteApertureNode(selectedNode.id);
      if (success) {
        setSelectedCell(null);
        setSelectedNode(null);
      }
    }
  };

  const handleStartTribulation = async () => {
    if (!activeTribulation) return;
    await engageTribulation(activeTribulation.event.id);
  };

  // Helper helper to format names nicely
  const getDaoConflictMultiplier = (node: ApertureResourceNode) => {
    if (typeof node.dao_conflict_multiplier === "number") return node.dao_conflict_multiplier;
    const path = node.path.toLowerCase().replace(/ path$/i, "").replace(/_path$/i, "").trim();
    const detail = daoNgan?.paths?.find(p => p.path.toLowerCase() === path);
    return detail ? 1 - detail.internal_conflict_penalty_pct / 100 : 1;
  };

  // Bulk action helpers
  const bulkDamagedNodes = apertureNodes.filter(n => !n.is_destroyed && n.hp < n.max_hp);
  const bulkRepairCount = bulkDamagedNodes.length;
  const bulkRepairCost = bulkDamagedNodes.reduce((sum, n) => {
    const baseCost = Math.ceil((n.max_hp - n.hp) / 50);
    return sum + Math.ceil(baseCost * 1.3);
  }, 0);
  const canAffordBulkRepair = player.immortal_stones >= bulkRepairCost;

  return (
    <>
        {!aperture && (
          <div className="flex flex-col items-center justify-center p-12 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl text-center space-y-4">
            <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
            <p className="text-slate-300 font-medium">Đang tải bản đồ Tiên Khiếu...</p>
            <button
              onClick={() => fetchAperture(true)}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-sm font-semibold transition"
            >
              Tải lại
            </button>
          </div>
        )}
        {aperture && (
          <div className="space-y-6">
            {/* Aperture Stability Card */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 relative z-50">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400 font-medium flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      Độ Ổn Định Linh Khiếu
                    </span>
                    <span className="text-slate-200 font-bold">
                      {aperture.aperture_hp} / {aperture.max_aperture_hp}
                    </span>
                  </div>
                  <div className="w-full bg-slate-950/80 h-3 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-rose-500 to-emerald-500 transition-[width] duration-500"
                      style={{ width: `${(aperture.aperture_hp / aperture.max_aperture_hp) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Healing Button */}
                {aperture.aperture_hp < aperture.max_aperture_hp && (() => {
                  const healingItems = Object.entries(player.materials_inventory || {})
                    .filter(([, qty]) => qty > 0)
                    .map(([itemId, qty]) => ({
                      itemId,
                      qty,
                      spec: itemDictionary[itemId],
                    }))
                    .filter(item => item.spec && operationsBy(item.spec.effects, { code: "HEAL_APERTURE" }).length > 0);

                  if (healingItems.length === 0) return null;

                  return (
                    <div className="relative shrink-0">
                      {healingItems.length === 1 ? (
                        <button
                          onClick={() => handleUseHealingItem(healingItems[0].itemId)}
                          disabled={actionLoading}
                          className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-2 shadow-lg shadow-emerald-950/20"
                        >
                          <Heart className="w-3.5 h-3.5 fill-current text-slate-950" />
                          Hồi Phục ({healingItems[0].spec.name})
                        </button>
                      ) : (
                        <div>
                          <button
                            onClick={() => setShowHealMenu(!showHealMenu)}
                            disabled={actionLoading}
                            className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-2 shadow-lg shadow-emerald-950/20"
                          >
                            <Heart className="w-3.5 h-3.5 fill-current text-slate-950" />
                            Hồi Phục Linh Khiếu
                          </button>
                          {showHealMenu && (
                            <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-750 rounded-xl shadow-2xl p-2 z-20 space-y-1">
                              <div className="text-[10px] text-slate-500 font-semibold px-2 py-1 uppercase tracking-wider">Chọn dược phẩm</div>
                              {healingItems.map(item => (
                                <button
                                  key={item.itemId}
                                  onClick={() => handleUseHealingItem(item.itemId)}
                                  disabled={actionLoading}
                                  className="w-full text-left px-2 py-2 hover:bg-slate-800 rounded-lg text-xs flex justify-between items-center transition text-slate-200"
                                >
                                  <div>
                                    <div className="font-bold">{item.spec.name}</div>
                                    <div className="text-[10px] text-slate-400">Số lượng: {item.qty}</div>
                                  </div>
                                  <div className="text-emerald-400 font-bold">+{operationsBy(item.spec.effects, { code: "HEAL_APERTURE" })[0]?.value || 0} HP</div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-col gap-6">
            {/* Lưới Grid Bản Đồ */}
            <div className="w-full bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 flex flex-col items-center">
              <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 w-full mb-4 flex items-center gap-2">
                <MapIcon className="w-5 h-5 text-amber-400" />
                Lưới Địa Hình Tiên Khiếu
              </h2>

              {/* Bulk actions */}
              {isApertureOwner && <div className="w-full flex flex-col sm:flex-row gap-2 mb-4">
                <button
                  onClick={() => void collectAllAperturePoints()}
                  disabled={actionLoading || readyPointCount === 0}
                  className="flex-1 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                  title="Thu hoạch mọi điểm tài nguyên đang có tồn kho (Nhân Khí +2/điểm)"
                >
                  {actionLoading ? "Đang xử lý..." : `Thu Hoạch Tất Cả (${readyPointCount} điểm)`}
                </button>
                <button
                  onClick={handleRepairAll}
                  disabled={actionLoading || bulkRepairCount === 0 || !canAffordBulkRepair}
                  className="flex-1 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                  title="Sửa chữa mọi công trình hư tổn (phí +30%)"
                >
                  {actionLoading ? "Đang xử lý..." : `Sửa Chữa Tất Cả (${bulkRepairCount} công trình, ${bulkRepairCost.toLocaleString()} Đá)`}
                </button>
              </div>}

              {isApertureOwner && <div className="w-full mb-4">
                <button
                  type="button"
                  onClick={() => {
                    setMultiSelectMode(current => !current);
                    setSelectedNodeIds([]);
                    setSelectedNode(null);
                    setSelectedCell(null);
                    setPendingBuildZone(null);
                    setBuildCells([]);
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${multiSelectMode ? "border-violet-400/60 bg-violet-500/15 text-violet-200" : "border-slate-700 bg-slate-950/50 text-slate-300 hover:bg-slate-800"}`}
                >
                  {multiSelectMode ? "✓ Đang chọn nhiều node" : "☑ Chọn nhiều node"}
                </button>
                {multiSelectMode && (
                  <div className="mt-2 rounded-xl border border-violet-500/30 bg-violet-950/20 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-violet-100">Đã chọn {selectedNodes.length} node · {selectedNodes.reduce((sum, node) => sum + (node.cells?.length || 1), 0)} ô</span>
                      <span className="text-slate-400">Bấm node trên bản đồ để thêm hoặc bỏ chọn</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => handleBatchNodeAction("repair")} disabled={actionLoading || repairableSelectedNodes.length === 0 || player.immortal_stones < selectedRepairCost} className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-bold text-white disabled:bg-slate-800 disabled:text-slate-500">
                        Sửa ({repairableSelectedNodes.length}) · {selectedRepairCost} đá
                      </button>
                      <button type="button" onClick={() => handleBatchNodeAction("upgrade")} disabled={actionLoading || upgradeableSelectedNodes.length === 0 || player.immortal_stones < selectedUpgradeCost} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white disabled:bg-slate-800 disabled:text-slate-500">
                        Nâng cấp ({upgradeableSelectedNodes.length}) · {selectedUpgradeCost} đá
                      </button>
                      <button type="button" onClick={() => handleBatchNodeAction("delete")} disabled={actionLoading || selectedNodes.length === 0} className="rounded-lg border border-rose-700 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-40">
                        San phẳng ({selectedNodes.length})
                      </button>
                      <button type="button" onClick={() => setSelectedNodeIds([])} disabled={selectedNodeIds.length === 0} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-40">
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                )}
              </div>}

              {/* Grid 20x20 container */}
              <div
                className="bg-slate-950/90 p-3 rounded-2xl border border-slate-800/60 overflow-auto max-w-full shadow-[inset_0_4px_20px_rgba(0,0,0,0.6)] relative"
                style={{
                  backgroundImage: "radial-gradient(circle at center, rgba(16, 185, 129, 0.08) 0%, rgba(30, 41, 59, 0.15) 50%, rgba(15, 23, 42, 0.9) 100%)",
                }}
              >
                <div
                  className="grid gap-1 select-none mx-auto"
                  style={{
                    gridTemplateColumns: "repeat(20, minmax(28px, 1fr))",
                    width: "fit-content",
                  }}
                >
                  {Array.from({ length: 20 }).map((_, y) =>
                    Array.from({ length: 20 }).map((_, x) => {
                      const coordKey = `${x},${y}`;
                      const node = nodeMap.get(coordKey);
                      const enemy = enemyMap.get(coordKey);
                      const pointsHere = pointsMap.get(coordKey);
                      const playersHere = playersByCell.get(coordKey) || [];
                      const dropsHere = dropsByCell.get(coordKey) || [];
                      const worldMonsterHere = worldMonsters.find((monster) => Math.round(monster.x) === x && Math.round(monster.y) === y);
                      const isOwnerHere = player?.x === x && player?.y === y;
                      const hasPoint = !!pointsHere?.length;
                      const readyPointHere = pointsHere?.some(pointIsReady) ?? false;
                      const isSelected = selectedCell?.x === x && selectedCell?.y === y;
                      const isBuildSelected = buildCells.some(cell => cell.x === x && cell.y === y);
                      const isMultiSelected = !!node && selectedNodeIds.includes(node.id);

                      // Determine cell contents / look
                      let cellIcon = null;
                      let cellColor = "bg-slate-900/60 hover:bg-slate-800 border-slate-800/80";

                      const hasConflict = node ? getDaoConflictMultiplier(node) < 0.999 : false;
                      const isPlant = node ? ["MOON_ORCHID_FIELD", "GREEN_BAMBOO_GROVE", "SWORD_LEAF_GRASS"].includes(node.node_type) : false;
                      const isHerb = node ? node.node_type === "SPIRIT_DEER_PASTURE" : false;
                      const isCarn = node ? node.node_type === "SILVER_WOLF_DEN" : false;

                      const pCount = apertureNodes.filter(n => !n.is_destroyed && ["MOON_ORCHID_FIELD", "GREEN_BAMBOO_GROVE", "SWORD_LEAF_GRASS"].includes(n.node_type)).length;
                      const hCount = apertureNodes.filter(n => !n.is_destroyed && n.node_type === "SPIRIT_DEER_PASTURE").length;
                      const cCount = apertureNodes.filter(n => !n.is_destroyed && n.node_type === "SILVER_WOLF_DEN").length;

                      const overgrazed = isPlant && hCount > pCount && cCount === 0;
                      const starvingHerb = isHerb && pCount === 0;
                      const starvingCarn = isCarn && hCount === 0;
                      const isEcosystemStressed = overgrazed || starvingHerb || starvingCarn;

                      const spoilHere = activeTribulation?.spoils?.find(s => s.x === x && s.y === y && !s.claimed);
                      const contamHere = activeTribulation?.contaminations?.find(c => c.x === x && c.y === y);
                      const hazardCellHere = activeTribulation?.event?.hazard_metadata?.cells?.find(c => c.x === x && c.y === y && !c.extinguished);

                      if (spoilHere) {
                        cellIcon = "✨";
                        cellColor = "bg-amber-950/70 border-amber-400 animate-pulse cursor-pointer shadow-[0_0_10px_rgba(245,158,11,0.6)]";
                      } else if (contamHere) {
                        cellIcon = contamHere.contam_type === "fire" ? "🌋" : contamHere.contam_type === "ice" ? "❄️" : "☠️";
                        cellColor = "bg-purple-950/70 border-purple-500/50 cursor-pointer shadow-[0_0_8px_rgba(168,85,247,0.4)]";
                      } else if (hazardCellHere) {
                        cellIcon = "🔥";
                        cellColor = "bg-red-950/70 border-red-500/60 animate-pulse cursor-pointer shadow-[0_0_8px_rgba(239,68,68,0.5)]";
                      } else if (enemy) {
                        cellIcon = "💀";
                        cellColor = "bg-rose-950/60 border-rose-500/40 animate-pulse cursor-pointer shadow-[0_0_8px_rgba(239,68,68,0.2)]";
                      } else if (!node && hasPoint && pointsHere) {
                        cellIcon = pointGlyph(pointsHere[0]);
                        cellColor = "bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/40 cursor-pointer shadow-[0_0_6px_rgba(16,185,129,0.25)]";
                      } else if (node) {
                        if (node.is_destroyed) {
                          cellIcon = "🪦";
                          cellColor = "bg-slate-950 border-slate-900 opacity-60";
                        } else {
                          const res = getPathIconAndColor(node.path, node.node_type);
                          cellIcon = res.icon;
                          cellColor = res.color;

                          if (hasConflict) {
                            cellColor += " border-red-500 animate-pulse shadow-[0_0_6px_rgba(239,68,68,0.5)]";
                          } else if (isEcosystemStressed) {
                            cellColor += " border-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.5)]";
                          }
                        }
                      }

                      if (isSelected) {
                        cellColor += " ring-2 ring-amber-500 border-transparent scale-110 z-10";
                      }
                      if (isBuildSelected) {
                        cellColor += " ring-2 ring-cyan-400 border-cyan-300 bg-cyan-500/30 scale-105 z-10";
                      }
                      if (isMultiSelected) {
                        cellColor += " ring-2 ring-violet-400 border-violet-300 brightness-125 z-10";
                      }

                      return (
                        <div
                          key={coordKey}
                          onPointerDown={(event) => {
                            if (isApertureOwner && pendingBuildZone && event.button === 0) {
                              event.preventDefault();
                              handleCellClick(x, y);
                            }
                          }}
                          onPointerEnter={(event) => {
                            if (isApertureOwner && pendingBuildZone && event.buttons === 1) handleCellClick(x, y);
                          }}
                          onClick={() => {
                            if (isApertureOwner && !pendingBuildZone) handleCellClick(x, y);
                            else if (!isApertureOwner) {
                              const target = playersHere.find((nearby) => nearby.id !== player.id);
                              void movePlayer(x, y, target?.id).then((result) => {
                                if (result && hasPoint && Math.max(Math.abs(result.player.x - x), Math.abs(result.player.y - y)) <= 6) {
                                  onOpenPoints();
                                  void fetchAperturePoints(true);
                                }
                              });
                            }
                          }}
                          className={`w-full aspect-square flex items-center justify-center text-sm font-bold rounded cursor-pointer border transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${cellColor} ${isOwnerHere ? "ring-2 ring-emerald-300" : ""}`}
                          title={`${node ? `${node.name} · ${node.cells?.length || 1} ô · ` : hasPoint ? `${pointsHere?.[0]?.name} · ` : ""}Tọa độ: (${x}, ${y})${isOwnerHere ? " · Chủ khiếu" : ""}${worldMonsterHere ? ` · Quái: ${worldMonsterHere.monster_template_id}` : ""}${playersHere.length ? ` · ${playersHere.map((p) => p.username).join(", ")}` : ""}${dropsHere.length ? ` · ${dropsHere.length} chiến lợi phẩm` : ""}${hasPoint && !node ? " · bấm để mở Điểm Tài Nguyên" : ""}`}
                          style={{ minWidth: "28px" }}
                        >
                          <span className="relative flex h-full w-full items-center justify-center">
                            {cellIcon}
                            {isOwnerHere && <span className="absolute left-0.5 top-0.5 z-10 rounded border border-emerald-300/80 bg-emerald-950/90 px-0.5 text-[7px] leading-3 text-emerald-100">Ta</span>}
                            {playersHere.length > 0 && <span className="absolute right-0.5 top-0.5 z-10 rounded border border-violet-300/80 bg-violet-950/90 px-0.5 text-[7px] leading-3 text-violet-100" title={playersHere.map((p) => p.username).join(", ")}>{playersHere.length}</span>}
                            {dropsHere.length > 0 && <Package className="absolute bottom-0.5 left-0.5 z-10 h-2.5 w-2.5 text-amber-300" />}
                            {worldMonsterHere && <MonsterSprite templateId={worldMonsterHere.monster_template_id} alt="Quái" className="absolute bottom-0.5 right-0.5 z-10 h-3 w-3 object-contain" />}
                            {hasPoint && (
                              <span className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${readyPointHere ? "bg-emerald-400" : "bg-emerald-700"}`} />
                            )}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Dynamic Map Legend */}
              <div className="flex gap-3 mt-4 text-xs text-slate-400 flex-wrap justify-center">
                <div className="flex items-center gap-1"><span className="rounded border border-emerald-300/80 bg-emerald-950/90 px-1 text-[8px] text-emerald-100">Ta</span><span>Chủ khiếu</span></div>
                <div className="flex items-center gap-1"><span className="rounded border border-violet-300/80 bg-violet-950/90 px-1 text-[8px] text-violet-100">n</span><span>Khách</span></div>
                <div className="flex items-center gap-1"><Package className="h-3 w-3 text-amber-300" /><span>Chiến lợi phẩm</span></div>
                {(() => {
                  const activePaths = Array.from(
                    new Set(apertureNodes.filter(n => !n.is_destroyed && n.node_category !== "DEFENSE" && n.path).map(n => n.path))
                  );

                  const defaultLegendPaths = [
                    "Wood Path", "Fire Path", "Earth Path", "Metal Path", "Water Path",
                    "Wind Path", "Wisdom Path", "Sword Path", "Blood Path", "Poison Path"
                  ];

                  const displayPaths = activePaths.length > 0 ? activePaths : defaultLegendPaths;

                  return (
                    <>
                      {displayPaths.map(p => {
                        const res = getPathIconAndColor(p, undefined);
                        return (
                          <div key={p} className="flex items-center gap-1">
                            <span>{res.icon}</span>
                            <span>{translatePath(p)}</span>
                          </div>
                        );
                      })}
                      <div className="flex items-center gap-1 text-rose-400">💀 Quái Tai Kiếp</div>
                      <div className="flex items-center gap-1 text-orange-400">🧱 Tường Thành</div>
                      <div className="flex items-center gap-1 text-blue-400">🗼 Tháp Canh</div>
                      <div className="flex items-center gap-1 text-emerald-400">🗿 Tượng Hộ Mệnh</div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Chi tiết ô chọn / Xây dựng HOẶC Vượt Kiếp */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 flex flex-col justify-between space-y-6">
              {isApertureOwner ? <>
              {activeTribulation ? (
                // COMBAT AND RESOLVE CONTROLS FOR TRIBULATION
                <div className="space-y-6">
                  {/* Calamity general info / combat actions */}
                  <div className="space-y-4">
                    <h3 className="text-md font-bold text-slate-200 border-b border-slate-800 pb-2 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      Chi Tiết Tai Kiếp
                    </h3>

                    {/* Stage & Calamity general info */}
                    <div className="p-4 bg-rose-950/20 border border-rose-500/20 rounded-xl space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-rose-300 text-sm">
                          {getRankName(rank)} - {getTribulationTypeName(activeTribulation.event.tribulation_type)}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          (activeTribulation.event.stage || "ORDEAL_ACTIVE") === "HARBINGER"
                            ? "bg-amber-900/80 text-amber-300 border border-amber-500/40"
                            : (activeTribulation.event.stage || "ORDEAL_ACTIVE") === "AFTERMATH"
                            ? "bg-emerald-900/80 text-emerald-300 border border-emerald-500/40"
                            : "bg-rose-900/80 text-rose-300 border border-rose-500/40"
                        }`}>
                          {activeTribulation.event.stage || "ORDEAL_ACTIVE"}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-slate-200 uppercase tracking-wide">
                          {activeTribulation.event.path.toUpperCase()} PATH · {activeTribulation.event.archetype || "ANOMALOUS_COMBAT"}
                        </span>
                      </div>
                      <div className="text-yellow-400 font-extrabold flex items-center gap-1 pt-1 border-t border-rose-950/50">
                        Phần thưởng: +{activeTribulation.event.reward_dao_marks} Đạo Ngân
                      </div>
                    </div>

                    {/* STAGE 1: HARBINGER */}
                    {(activeTribulation.event.stage === "HARBINGER") && (
                      <div className="space-y-3 p-3.5 bg-amber-950/30 border border-amber-500/40 rounded-xl text-xs">
                        <div className="flex items-center gap-2 font-bold text-amber-300">
                          <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
                          <span>⚡ Điềm Báo Tai Kiếp Đang Tụ Nguyên Khí</span>
                        </div>
                        <p className="text-slate-300 text-[11px] leading-relaxed">
                          Thiên Đạo đang cân bằng nguyên khí giáng phạt. Cổ Tiên có thời gian gia cố trận pháp phòng thủ, bố trí tài nguyên và điều chỉnh sát chiêu trước khi kiếp nạn chính thức bùng nổ.
                        </p>
                        <button
                          onClick={() => startTribulationStage(activeTribulation.event.id)}
                          disabled={actionLoading}
                          className="w-full py-2.5 bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-500 hover:to-rose-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
                        >
                          <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                          ⚡ Nghênh kiếp sớm
                        </button>
                      </div>
                    )}

                    {/* STAGE 2: ORDEAL_ACTIVE */}
                    {((!activeTribulation.event.stage || activeTribulation.event.stage === "ORDEAL_ACTIVE") && (
                      <div className="space-y-3">
                        {/* Environmental Hazards */}
                        {activeTribulation.event.archetype === "ENVIRONMENTAL" && (
                          <div className="space-y-2 p-3 bg-cyan-950/20 border border-cyan-500/30 rounded-xl">
                            <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Vùng Hiểm Họa Thiên Tai Trên Bản Đồ:
                            </span>
                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                              {activeTribulation.event.hazard_metadata?.cells?.map((cell, idx) => (
                                <div key={idx} className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-slate-800">
                                  <div>
                                    <span className="font-bold text-rose-300 flex items-center gap-1.5">
                                      <span>{cell.extinguished ? "✅" : "🔥"}</span>
                                      <span>Tọa độ ({cell.x}, {cell.y}) · Cấp {cell.severity}</span>
                                    </span>
                                    <span className="text-[10px] text-slate-500">{cell.extinguished ? "Đã dập tắt" : "Đang thiêu đốt vách khiếu"}</span>
                                  </div>
                                  {!cell.extinguished && (
                                    <button
                                      onClick={() => mitigateHazard(activeTribulation.event.id, cell.x, cell.y)}
                                      disabled={actionLoading}
                                      className="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[10px] rounded-lg transition"
                                    >
                                      Dập Tắt (Sát Chiêu)
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Enemies summary + engage */}
                        <div className="text-xs font-bold text-slate-300 flex justify-between items-center">
                          <span>Quái Tai Kiếp</span>
                          <span className="text-slate-500 font-normal">
                            Đã diệt: {activeTribulation.defeated_enemies ?? Math.max(0, (activeTribulation.total_enemies ?? activeTribulation.enemies.length) - activeTribulation.enemies.length)}
                            /{activeTribulation.total_enemies ?? activeTribulation.enemies.length} · Còn lại: {activeTribulation.remaining_enemies ?? activeTribulation.enemies.length} quái
                          </span>
                        </div>

                        <div className="space-y-2 max-h-40 overflow-y-auto border border-slate-800 rounded-xl p-2 bg-slate-950/50">
                          {activeTribulation.enemies.map((enemy) => (
                            <div
                              key={enemy.id}
                              className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-transparent text-slate-400"
                            >
                              <div>
                                <div className="font-bold flex items-center gap-1.5">
                                  <span>{enemy.is_boss ? "👑" : "👾"}</span>
                                  <span>{enemy.name}</span>
                                  {enemy.rank && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-950/80 border border-rose-500/30 text-rose-300 font-semibold">
                                      {getRankName(enemy.rank)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 flex items-center gap-2 flex-wrap mt-0.5">
                                  <span>Tọa độ: ({enemy.x}, {enemy.y})</span>
                                  <span className="text-rose-400 font-semibold">⚔️ Công: <Num value={enemy.attack} /></span>
                                  <span className="text-emerald-400 font-semibold">🛡️ Thủ: <Num value={enemy.defense} /></span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="font-bold text-rose-400"><Num value={enemy.hp} /> HP</div>
                                {enemy.hp <= enemy.max_hp * 0.3 && !enemy.is_dead && (
                                  <button
                                    onClick={() => captureBeast(activeTribulation.event.id, enemy.id)}
                                    disabled={actionLoading}
                                    className="px-2 py-1 bg-purple-600 hover:bg-purple-500 text-white font-bold text-[10px] rounded transition shadow"
                                  >
                                    🪤 Thu Phục
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Co-op Tribulation Assistance Details */}
                        {guests.length > 0 && (() => {
                          const assistants = guests.filter((g) => g.role === "ASSISTANT");
                          let coopMult = 1.0;
                          for (const g of assistants) {
                            const deltaR = Math.max(0, (g.rank || 1) - rank);
                            coopMult += 0.4 + 0.3 * deltaR;
                          }

                          return (
                            <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/40 text-[11px] text-purple-200 leading-relaxed space-y-2">
                              <div className="flex justify-between items-center">
                                <span className="font-bold text-purple-300 flex items-center gap-1.5">
                                  <Users className="w-4 h-4 text-purple-400" />
                                  Trợ Trận Độ Kiếp ({assistants.length} Hộ Pháp)
                                </span>
                                <span className="px-2 py-0.5 rounded bg-purple-900/60 border border-purple-400/30 text-amber-300 font-bold font-mono text-[10px]">
                                  Kiếp Lực ×{coopMult.toFixed(1)}
                                </span>
                              </div>
                              <p className="text-slate-300">
                                Hộ pháp hỗ trợ chống đỡ tai kiếp. Toàn bộ <strong>100% Đạo Ngân</strong> ({activeTribulation.event.reward_dao_marks} Đạo Ngân) thuộc về Chủ Khiếu; Hộ pháp nhận Tiên Nguyên Thạch theo thù lao thỏa thuận.
                              </p>
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-1 gap-3">
                          <button
                            onClick={handleStartTribulation}
                            disabled={actionLoading}
                            className="w-full py-3.5 bg-gradient-to-r from-amber-600 via-rose-600 to-indigo-600 hover:from-amber-500 hover:to-indigo-500 disabled:from-slate-850 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg ring-1 ring-amber-400/40"
                          >
                            <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                            <span>Nghênh chiến tai kiếp</span>
                            <span className="rounded-md border border-white/20 bg-black/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-100/80">Theo lượt</span>
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* STAGE 3: AFTERMATH */}
                    {(activeTribulation.event.stage === "AFTERMATH") && (
                      <div className="space-y-4 p-3.5 bg-emerald-950/20 border border-emerald-500/40 rounded-xl text-xs">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-emerald-400" />
                            🌾 Kết Toán Dư Ba & Thu Hoạch Kiếp Tài
                          </span>
                          <button
                            onClick={() => claimAllTribulationSpoils(activeTribulation.event.id)}
                            disabled={actionLoading || !activeTribulation.spoils?.some(s => !s.claimed)}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white font-bold text-[10px] rounded-lg transition"
                          >
                            ⚡ Dị Nhân Gom Tất Cả
                          </button>
                        </div>

                        {/* Spoils Drops */}
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {activeTribulation.spoils?.map((spoil) => (
                            <div key={spoil.id} className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-amber-900/40">
                              <div>
                                <span className="font-bold text-amber-200">✨ {spoil.item_name} x{spoil.quantity}</span>
                                <span className="text-[10px] text-slate-500 block">Tọa độ: ({spoil.x}, {spoil.y})</span>
                              </div>
                              {spoil.claimed ? (
                                <span className="text-[10px] text-emerald-400 font-semibold">Đã thu</span>
                              ) : (
                                <button
                                  onClick={() => claimTribulationSpoil(activeTribulation.event.id, spoil.id)}
                                  disabled={actionLoading}
                                  className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-[10px] rounded transition"
                                >
                                  Thu Hoạch
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Contaminations */}
                        {activeTribulation.contaminations && activeTribulation.contaminations.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-800">
                            <span className="text-xs font-bold text-purple-300">⚠️ Ô Đất Bị Nhiễm Đạo Ngân:</span>
                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                              {activeTribulation.contaminations.map((ct, idx) => (
                                <div key={idx} className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-purple-900/40">
                                  <div>
                                    <span className="font-bold text-purple-200">({ct.x}, {ct.y}) · Hệ {ct.path.toUpperCase()}</span>
                                    <span className="text-[10px] text-slate-500 block">Loại: {ct.contam_type} (Cấp {ct.severity})</span>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      onClick={() => cleanseSoil(ct.x, ct.y)}
                                      disabled={actionLoading}
                                      className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[10px] rounded transition"
                                    >
                                      🌿 Thanh Tẩy
                                    </button>
                                    <button
                                      onClick={() => pivotSoil(ct.x, ct.y)}
                                      disabled={actionLoading}
                                      className="px-2 py-1 bg-purple-700 hover:bg-purple-600 text-white font-bold text-[10px] rounded transition"
                                    >
                                      ✨ Khai Mỏ
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <button
                          onClick={() => finalizeTribulationAftermath(activeTribulation.event.id)}
                          disabled={actionLoading}
                          className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
                        >
                          <Shield className="w-4 h-4 text-emerald-300" />
                          🏆 Hoàn tất độ kiếp
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Turn-based settlement panel */}
                  <div className="space-y-3 pt-4 border-t border-slate-800">
                    <h3 className="text-md font-bold text-slate-200 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      Kết Toán Tai Kiếp
                    </h3>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Trận chiến được kết toán theo lượt. Tai kiếp hoàn tất khi toàn bộ đối thủ bị đánh bại hoặc nhân vật rút lui.
                    </p>
                    <p className="text-[11px] text-cyan-400 font-semibold leading-relaxed">
                      Đột phá tu vi được xét khi tai kiếp hoàn tất, dựa trên tiến trình Đạo Ngân và cảnh giới lưu phái.
                    </p>
                  </div>
                </div>
              ) : (
                // STANDARD LAND ACTION PANEL
                <div>
                  <h2 className="text-sm font-bold text-slate-100 border-b border-slate-800/80 pb-1.5 mb-2.5 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-cyan-400" />
                    Hành Động Ô Đất
                  </h2>

                {selectedCell ? (
                  <div className="space-y-3">
                    <div className="bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-850 flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Tọa độ đang chọn:</span>
                      <span className="font-bold text-amber-300">X: {selectedCell.x}, Y: {selectedCell.y}</span>
                    </div>

                    {selectedNode ? (
                      // Node Interaction details
                      <div className="space-y-4">
                        <div className="p-4 bg-slate-950/50 rounded-xl border border-slate-800 space-y-3">
                          <div className="flex justify-between items-center">
                            <h3 className="font-bold text-slate-200">{selectedNode.name}</h3>
                            <span className="text-xs px-2 py-0.5 bg-slate-800 text-slate-400 rounded">Lv. {selectedNode.level}</span>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span>Đại đạo: </span>
                            <span className="text-slate-300 font-medium">{translatePath(selectedNode.path)}</span>
                            <span className="text-slate-500">|</span>
                            <span>Loại: </span>
                            <span className="text-slate-300 font-medium">{selectedNode.node_category === "DEFENSE" ? "Công trình phòng thủ" : selectedNode.node_type}</span>
                          </div>

                          <div className="flex justify-between text-xs text-slate-400">
                            <span>{selectedNode.cells?.length || 1} ô · Độ bền: {selectedNode.hp}/{selectedNode.max_hp}</span>
                            {selectedNode.is_destroyed && <span className="text-rose-500 font-bold">Bị phá hủy</span>}
                          </div>

                          {/* Defense Structure Details */}
                          {!selectedNode.is_destroyed && selectedNode.node_category === "DEFENSE" && (() => {
                            return (
                              <details className="rounded-lg border border-slate-800 bg-slate-900/40">
                                <summary className="cursor-pointer list-none px-3 py-2 text-[10px] font-bold text-slate-300">Thông tin công trình phòng thủ</summary>
                                <div className="px-3 pb-3 text-[10px] space-y-1 text-slate-400">
                                {selectedNode.blocks_movement && (
                                  <div>• <span className="text-amber-400 font-medium">Tường Thành</span>: Chặn kẻ thù di chuyển qua ô này</div>
                                )}
                                {selectedNode.defense_power > 0 && (
                                  <div>• <span className="text-cyan-400 font-medium">Tháp Canh</span>: Gây {selectedNode.defense_power} sát thương/kẻ thù trong phạm vi {selectedNode.attack_range} ô</div>
                                )}
                                {selectedNode.hp_bonus > 0 && (
                                  <div>• <span className="text-emerald-400 font-medium">Tượng Hộ Mệnh</span>: Tăng +{selectedNode.hp_bonus} HP cho công trình trong phạm vi {selectedNode.attack_range} ô</div>
                                )}
                                {selectedNode.damage_reduction > 0 && selectedNode.attack_range === 0 && (
                                  <div>• <span className="text-blue-400 font-medium">Doanh Trại</span>: Giảm {selectedNode.damage_reduction}% sát thương cho TẤT CẢ công trình</div>
                                )}
                                {selectedNode.damage_reduction > 0 && selectedNode.attack_range > 0 && (
                                  <div>• <span className="text-purple-400 font-medium">Trường Lực</span>: Giảm {selectedNode.damage_reduction}% sát thương cho công trình trong phạm vi {selectedNode.attack_range} ô</div>
                                )}
                                {selectedNode.required_gu_id && (
                                  <div>• Cổ trùng đã hy sinh: <span className="text-rose-400 font-medium">{selectedNode.required_gu_id}</span> (rank {selectedNode.required_gu_rank}+)</div>
                                )}
                                </div>
                              </details>
                            );
                          })()}

                          {/* Repair Node Section */}
                          {!selectedNode.is_destroyed && selectedNode.hp < selectedNode.max_hp && (() => {
                            const repairCost = Math.ceil((selectedNode.max_hp - selectedNode.hp) / 50);
                            const canRepair = player.immortal_stones >= repairCost;
                            return (
                              <div className="pt-2 border-t border-slate-800">
                                <button
                                  onClick={() => handleRepair(selectedNode.id)}
                                  disabled={actionLoading || !canRepair}
                                  className="w-full py-2 bg-gradient-to-r from-cyan-600 to-blue-600 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                                >
                                  {actionLoading ? "Đang sửa..." : `Sửa chữa độ bền (${repairCost} Tiên Nguyên Thạch)`}
                                </button>
                              </div>
                            );
                          })()}

                          {/* Upgrade Node Section */}
                          {!selectedNode.is_destroyed && (() => {
                            const MAX_LEVEL = 5;
                            const isMaxLevel = selectedNode.level >= MAX_LEVEL;
                            const template = (() => {
                              const costs: Record<string, number> = {
                                FARMING_ZONE: 10, BREEDING_ZONE: 24, MINING_ZONE: 20,
                                WALL: 16, WATCHTOWER: 24, GUARDIAN_STATUE: 30, BARRACKS: 40, FORCE_FIELD: 50,
                              };
                              return costs[selectedNode.node_type] || 10;
                            })();
                            const upgradeCost = Math.max(5, Math.floor(template * selectedNode.level * 1.5));
                            const canUpgrade = player.immortal_stones >= upgradeCost;

                            return (
                              <div className="pt-2 border-t border-slate-800">
                                {isMaxLevel ? (
                                  <div className="text-center text-xs text-emerald-400 font-semibold py-2">
                                    ⭐ Đã đạt cấp tối đa (Lv.{MAX_LEVEL})
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="text-[10px] text-slate-400 flex justify-between">
                                      <span>Nâng cấp lên Lv.{selectedNode.level + 1}:</span>
                                      <span className={canUpgrade ? "text-amber-400" : "text-rose-400"}>
                                        {upgradeCost} Tiên Nguyên Thạch
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {selectedNode.node_category === "RESOURCE"
                                        ? `+50% sản lượng, +500 HP`
                                        : `+25% hiệu ứng phòng thủ, +500 HP`}
                                    </div>
                                    <button
                                      onClick={() => handleUpgrade(selectedNode.id)}
                                      disabled={actionLoading || !canUpgrade}
                                      className="w-full py-2 bg-gradient-to-r from-amber-600 to-yellow-600 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                                    >
                                      {actionLoading ? "Đang nâng cấp..." : `Nâng Cấp (Lv.${selectedNode.level} → ${selectedNode.level + 1})`}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Action Buttons: Uninstall and Bulldoze */}
                          <div className="pt-2 border-t border-slate-800 space-y-2">
                            {!selectedNode.is_destroyed && (
                              <button
                                onClick={handleUninstall}
                                disabled={actionLoading}
                                className="w-full py-1.5 bg-slate-805 hover:bg-slate-800 text-slate-300 font-semibold text-xs rounded-lg border border-slate-700 transition"
                                title="Tháo dỡ mỏ tài nguyên về dạng mô hình vật phẩm cất vào túi đồ"
                              >
                                {actionLoading ? "Đang xử lý..." : "Tháo Dỡ (Thu hồi mỏ)"}
                              </button>
                            )}
                            <button
                              onClick={handleDelete}
                              disabled={actionLoading}
                              className="w-full py-1.5 bg-rose-950/40 hover:bg-rose-900/40 text-rose-300 border border-rose-800/50 font-semibold text-xs rounded-lg transition"
                              title="Xóa vĩnh viễn mỏ tài nguyên (không hoàn trả)"
                            >
                              {actionLoading ? "Đang xử lý..." : selectedNode.is_destroyed ? "Dọn phế tích (San phẳng)" : "San Phẳng (Xóa vĩnh viễn)"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (() => {
                      // Build Node menu
                      const isAtLimit = occupiedCells >= 400;

                      const qtyWall = player.materials_inventory?.["node_wall"] || 0;
                      const qtyWatchtower = player.materials_inventory?.["node_watchtower"] || 0;
                      const qtyGuardianStatue = player.materials_inventory?.["node_guardian_statue"] || 0;
                      const qtyBarracks = player.materials_inventory?.["node_barracks"] || 0;
                      const qtyForceField = player.materials_inventory?.["node_force_field"] || 0;

                      type NodeOption = {
                        id: string;
                        name: string;
                        desc: string;
                        cost: number;
                        qty: number;
                        zone: string;
                      };

                      const categoryData: Record<"khu_trong" | "khu_nuoi" | "khu_khai_thac" | "defense", NodeOption[]> = {
                        khu_trong: [],
                        khu_nuoi: [],
                        khu_khai_thac: [],
                        defense: [
                          { id: "WALL", name: "🧱 Tường Thành", desc: "Chặn kẻ thù di chuyển. HP: 3000. Chi phí: 16 Tiên Nguyên Thạch + 2 Cổ trùng (Thú Bì, Thạch Bì).", cost: 16, qty: qtyWall, zone: "defense" },
                          { id: "WATCHTOWER", name: "🗼 Tháp Canh", desc: "Bắn kẻ thù phạm vi 3 ô. HP: 2000. Chi phí: 24 Tiên Nguyên Thạch + 2 Cổ trùng (Thiết Bì, Bán Thạch).", cost: 24, qty: qtyWatchtower, zone: "defense" },
                          { id: "GUARDIAN_STATUE", name: "🗿 Tượng Hộ Mệnh", desc: "Tăng 500 HP node lân cận (phạm vi 2 ô). HP: 2500. Chi phí: 30 Tiên Nguyên Thạch + 2 Cổ trùng (Bạch Ngọc, Nguyệt Nghê).", cost: 30, qty: qtyGuardianStatue, zone: "defense" },
                          { id: "BARRACKS", name: "⚔️ Doanh Trại", desc: "Giảm 15% sát thương toàn bộ Tiên Khiếu. HP: 4000. Chi phí: 40 Tiên Nguyên Thạch + 2 Cổ trùng (Kim Chung, Tượng Nha).", cost: 40, qty: qtyBarracks, zone: "defense" },
                          { id: "FORCE_FIELD", name: "🔮 Trường Lực", desc: "Giảm 30% sát thương phạm vi 2 ô. HP: 1500. Chi phí: 50 Tiên Nguyên Thạch + 2 Cổ trùng (Chí Tôn, Kim Chung).", cost: 50, qty: qtyForceField, zone: "defense" },
                        ],
                      };

                      return (
                        <div className="space-y-2.5">
                          <div className="bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-850 flex justify-between items-center text-xs">
                            <span className="text-slate-400 font-medium">Diện tích đã sử dụng:</span>
                            <span className={`${isAtLimit ? 'text-rose-400' : 'text-amber-400'} font-bold`}>
                              {occupiedCells} / 400 ô
                            </span>
                          </div>

                          {isAtLimit && (
                            <div className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-lg text-center text-xs text-rose-300">
                              Toàn bộ diện tích Tiên Khiếu đã được sử dụng.
                            </div>
                          )}

                          {/* Production zones moved to the Điểm Tài Nguyên tab; the
                              grid now only hosts DEFENSE structures. */}
                          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[10px]">
                            <span className="font-bold text-amber-400">🛡️ Công Trình Phòng Thủ</span>
                            <button
                              type="button"
                              onClick={() => onOpenPoints()}
                              className="text-cyan-300 underline"
                            >
                              Điểm tài nguyên →
                            </button>
                          </div>

                          <div className="space-y-3 pt-1">
                            {
                              categoryData[buildCategory]?.map((option) => {
                                const nodeItemID = "node_" + option.id.toLowerCase();
                                const hasModel = option.qty > 0;
                                const canBuild = hasModel || player.immortal_stones >= option.cost;

                                return (
                                  <div key={option.id} className="flex items-center justify-between p-3 bg-slate-950/60 hover:bg-slate-950 border border-slate-850 hover:border-slate-800 rounded-xl transition gap-2">
                                    <div className="flex-grow min-w-0">
                                      <div className="text-xs font-bold text-slate-200 truncate">{option.name}</div>
                                      <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{option.desc}</div>
                                      {hasModel && (
                                        <div className="text-[9px] text-emerald-400 font-semibold mt-0.5">Sẵn có mô hình ({option.qty}x) | Miễn phí đặt</div>
                                      )}
                                    </div>
                                    <button
                                      onClick={() => {
                                        if (["FARMING_ZONE", "BREEDING_ZONE", "MINING_ZONE"].includes(option.id)) {
                                          setPendingBuildZone(option.id);
                                          const selectedKey = selectedCell ? `${selectedCell.x},${selectedCell.y}` : "";
                                          const startCell = selectedCell && !nodeMap.has(selectedKey) ? selectedCell : null;
                                          setBuildCells(startCell ? [startCell] : []);
                                          setSelectedNode(null);
                                          if (!startCell) setSelectedCell(null);
                                        } else {
                                          handleBuildNode(option.id);
                                        }
                                      }}
                                      disabled={actionLoading || isAtLimit || !canBuild}
                                      className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-yellow-600 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 hover:brightness-110 text-slate-950 font-bold text-[10px] rounded-lg transition whitespace-nowrap shrink-0"
                                    >
                                      {hasModel ? "Đặt" : "Xây"}
                                    </button>
                                  </div>
                                );
                              })
                            }
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-500 text-center">
                    <Plus className="w-12 h-12 text-slate-700 mb-2" />
                    <p className="text-sm">Click vào một ô trên bản đồ để xây công trình phòng thủ, hoặc mở tab Điểm Tài Nguyên để thu hoạch.</p>
                  </div>
                )}
              </div>
              )}

              {!activeTribulation && selectedCell && (
                <button
                  onClick={() => { setSelectedCell(null); setSelectedNode(null); }}
                  className="mt-6 w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm transition"
                >
                  Đóng
                </button>
              )}
              </> : (
                <div className="flex h-full flex-col justify-center gap-3 text-center">
                  <MapIcon className="mx-auto h-10 w-10 text-emerald-400" />
                  <h2 className="text-lg font-bold text-emerald-200">Tiên Khiếu công cộng</h2>
                  <p className="text-sm leading-6 text-slate-300">
                    {aperture?.public_state === "RUIN"
                      ? `Tàn tích đang mở để thăm dò, giao tranh và thu hoạch lượng tồn kho đến ${aperture.public_ruin_expires_at ? new Date(aperture.public_ruin_expires_at).toLocaleString() : "khi bị dọn khỏi thế giới"}.`
                      : "Khám phá địa hình, giao tranh với người chơi khác và thu hoạch stock mỏ chung."}
                    {aperture?.public_state === "RUIN"
                      ? " Mỏ và tài nguyên không còn sản xuất."
                      : " Tai kiếp tự nhiên có thể làm suy giảm vách Tiên Khiếu."}
                  </p>
                  {aperture && (
                    <div className="mx-auto w-full max-w-sm space-y-1 text-left">
                      <div className="flex justify-between text-xs text-slate-300">
                        <span>Độ bền vách</span>
                        <span>{Math.max(0, aperture.aperture_hp).toLocaleString()} / {aperture.max_aperture_hp.toLocaleString()}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-700">
                        <div
                          className={`h-full rounded-full ${aperture.public_state === "RUIN" ? "bg-red-500" : "bg-emerald-400"}`}
                          style={{ width: `${Math.max(0, Math.min(100, (aperture.aperture_hp / Math.max(1, aperture.max_aperture_hp)) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {publicAperture && landSpirit && (
                    <div className="mx-auto max-w-md rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3 text-left text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-indigo-200">{landSpirit.spirit_name}</span>
                        <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${landSpirit.is_claimed ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-200"}`}>
                          {landSpirit.is_claimed ? (landSpirit.claimed_by === player?.id ? "Đã nhận chủ (Bạn)" : "Đã có chủ") : "Chưa nhận chủ"}
                        </span>
                      </div>
                      <p className="text-slate-300">{landSpirit.obsession_desc}</p>
                      {!landSpirit.is_claimed && (
                        <button
                          onClick={() => void fulfillLandSpirit(aperture?.id || "")}
                          disabled={Boolean(actionLoading)}
                          className="w-full rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 font-semibold text-indigo-100 transition hover:bg-indigo-500/30 disabled:opacity-50"
                        >
                          Hoàn thành chấp niệm · Thu phục Địa Linh
                        </button>
                      )}
                      {landSpirit.is_claimed && landSpirit.claimed_by === player?.id && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => onOpenPoints()}
                            className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                          >
                            Quản lý & Khai thác
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {publicAperture && (
                    apertureAbsorption?.in_progress ? (
                      <p className="text-xs text-amber-200">
                        {apertureAbsorption.is_mine ? "Nghi thức của đạo hữu" : "Có người đang hấp thụ Tiên Khiếu này"}
                        {apertureAbsorption.finishes_at ? ` · dự kiến ${new Date(apertureAbsorption.finishes_at).toLocaleString()}` : ""}
                      </p>
                    ) : (
                      <button
                        onClick={() => void startApertureAbsorption(aperture?.id || "").then((started) => {
                          if (started && aperture?.id) void fetchApertureAbsorptionStatus(aperture.id);
                        })}
                        disabled={Boolean(actionLoading)}
                        className="mx-auto rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                      >
                        {landSpirit?.is_claimed && landSpirit.claimed_by === player?.id ? "Sát nhập Tiên Khiếu (-50% chi phí & thời gian)" : "Bắt đầu hấp thụ"}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
