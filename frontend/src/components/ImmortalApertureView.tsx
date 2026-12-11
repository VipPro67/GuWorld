"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Activity, AlertTriangle, Gem, Hourglass, Info, Layers, Lock as LockIcon, Map as MapIcon, RefreshCw, Settings2, Sparkles, Users } from "lucide-react";
import { useGameStore, type ApertureGuest } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { formatNumber } from "@/lib/utils";
import { GamePanel, GameTabs } from "@/components/ui";
import { AperturePointsPanel, pointIsReady } from "@/components/AperturePointsPanel";
import { useAccessibleDialog } from "@/hooks/useAccessibleDialog";
import { ApertureDaoTab } from "./aperture/ApertureDaoTab";
import { ApertureMapTab } from "./aperture/ApertureMapTab";
import { ApertureOverviewTab } from "./aperture/ApertureOverviewTab";
import { ApertureVariantTab } from "./aperture/ApertureVariantTab";

export const ImmortalApertureView: React.FC = () => {
  const {
    player,
    aperture,
    aperturePoints,
    portal,
    guests,
    actionLoading,
    setView,
    fetchAperture,
    fetchDaoMarks,
    fetchDaoNgan,
    fetchApertureNodes,
    fetchAperturePoints,
    fetchActiveTribulation,
    fetchVariantHumans,
    fetchVariantEvents,
    fetchSettlements,
    fetchNPCs,
    fetchRefinementQueue,
    fetchPortal,
    fetchGuests,
    leaveAperture,
    managePortal,
    anchorAperture,
    unanchorAperture,
    setGuestRole,
    evictGuest,
    signAllianceContract,
    fetchDictionary,
    dictionaryLoaded,
  } = useGameStore(
    useShallow((s) => ({
      player: s.player,
      aperture: s.aperture,
      aperturePoints: s.aperturePoints,
      portal: s.portal,
      guests: s.guests,
      actionLoading: s.actionLoading,
      setView: s.setView,
      fetchAperture: s.fetchAperture,
      fetchDaoMarks: s.fetchDaoMarks,
      fetchDaoNgan: s.fetchDaoNgan,
      fetchApertureNodes: s.fetchApertureNodes,
      fetchAperturePoints: s.fetchAperturePoints,
      fetchActiveTribulation: s.fetchActiveTribulation,
      fetchVariantHumans: s.fetchVariantHumans,
      fetchVariantEvents: s.fetchVariantEvents,
      fetchSettlements: s.fetchSettlements,
      fetchNPCs: s.fetchNPCs,
      fetchRefinementQueue: s.fetchRefinementQueue,
      fetchPortal: s.fetchPortal,
      fetchGuests: s.fetchGuests,
      leaveAperture: s.leaveAperture,
      managePortal: s.managePortal,
      anchorAperture: s.anchorAperture,
      unanchorAperture: s.unanchorAperture,
      setGuestRole: s.setGuestRole,
      evictGuest: s.evictGuest,
      signAllianceContract: s.signAllianceContract,
      fetchDictionary: s.fetchDictionary,
      dictionaryLoaded: s.dictionaryLoaded,
    }))
  );

  const [activeTab, setActiveTab] = useState<"overview" | "map" | "points" | "dao" | "tribulation" | "variant_humans">("overview");
  const rank = player?.rank ?? 6;
  const isApertureOwner = Boolean(aperture?.player_id && aperture.player_id === player?.id);
  const insideApertureInstance = Boolean(
    player?.current_region === "aperture_interior" && aperture?.id && player.map_instance_id === aperture.id
  );

  // Aperture Anchoring & Portal / Guest State
  const [showAnchorModal, setShowAnchorModal] = useState<boolean>(false);
  const [anchorPortalName, setAnchorPortalName] = useState<string>("Môn Hộ Tiên Khiếu");
  const [anchorAccessPolicy, setAnchorAccessPolicy] = useState<string>("OPEN");
  const [showPortalManageModal, setShowPortalManageModal] = useState<boolean>(false);
  const [portalManageName, setPortalManageName] = useState<string>("");
  const [portalManagePolicy, setPortalManagePolicy] = useState<string>("OPEN");
  const [showUnanchorModal, setShowUnanchorModal] = useState<boolean>(false);
  const [showGuestModal, setShowGuestModal] = useState<boolean>(false);
  const [contractGuest, setContractGuest] = useState<ApertureGuest | null>(null);
  const [contractTier, setContractTier] = useState<string>("MAJOR");

  const apertureDialogOpen = Boolean(showAnchorModal || showPortalManageModal || showUnanchorModal || showGuestModal || contractGuest);
  const apertureDialogKey = contractGuest ? `contract-${contractGuest.player_id}` : showGuestModal ? "guests" : showUnanchorModal ? "unanchor" : showPortalManageModal ? "manage" : "anchor";
  const closeApertureDialog = () => {
    if (contractGuest) setContractGuest(null);
    else if (showGuestModal) setShowGuestModal(false);
    else if (showUnanchorModal) setShowUnanchorModal(false);
    else if (showPortalManageModal) setShowPortalManageModal(false);
    else if (showAnchorModal) setShowAnchorModal(false);
  };
  const { dialogRef: apertureDialogRef, onKeyDown: apertureDialogKeyDown } = useAccessibleDialog<HTMLDivElement>(closeApertureDialog, apertureDialogOpen, apertureDialogKey);

  useEffect(() => {
    if (player?.current_region === "aperture_interior" && player.map_instance_id === aperture?.id) {
      setActiveTab("map");
    }
  }, [aperture?.id, aperture?.is_placed, player?.current_region, player?.map_instance_id]);

  const [isReloading, setIsReloading] = useState(false);

  useEffect(() => {
    if (!dictionaryLoaded) {
      fetchDictionary();
    }
    fetchAperture();
    fetchDaoMarks();
    fetchDaoNgan();
    fetchAperturePoints();
    fetchActiveTribulation();
    fetchPortal();
    fetchGuests();
  }, []);

  useEffect(() => {
    if (aperture?.id) {
      fetchPortal();
      fetchGuests();
    }
  }, [aperture?.id, aperture?.is_placed]);

  useEffect(() => {
    if (portal) {
      setPortalManageName(portal.name || "Môn Hộ Tiên Khiếu");
      setPortalManagePolicy(portal.access_policy || "OPEN");
    }
  }, [portal]);

  useEffect(() => {
    if (activeTab === "overview") {
      if (!aperture) fetchAperture(true);
    } else if (activeTab === "dao") {
      fetchDaoMarks();
      fetchDaoNgan();
    } else if (activeTab === "map") {
      if (!aperture) fetchAperture(true);
      fetchApertureNodes();
      fetchAperturePoints();
    } else if (activeTab === "points") {
      fetchAperturePoints(true);
      fetchVariantHumans();
    } else if (activeTab === "tribulation") {
      fetchActiveTribulation();
    } else if (activeTab === "variant_humans") {
      fetchVariantHumans();
      fetchVariantEvents();
      fetchApertureNodes();
      fetchSettlements();
      fetchNPCs();
      fetchRefinementQueue();
    }
  }, [activeTab]);

  const handleReloadAll = async () => {
    setIsReloading(true);
    await Promise.all([
      fetchAperture(true),
      fetchDaoMarks(true),
      fetchDaoNgan(true),
      fetchApertureNodes(true),
      fetchAperturePoints(true),
      fetchActiveTribulation(true),
      fetchVariantHumans(),
      fetchPortal(),
      fetchGuests(),
    ]);
    setIsReloading(false);
  };


  // Auto-refresh when tribulation is active to show enemy movement
  useEffect(() => {
    if (aperture?.state === "TRIBULATION_ACTIVE") {
      const interval = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
        fetchApertureNodes(true);
        fetchActiveTribulation(true);
        // Also fetch aperture to update aperture HP if taking damage
        fetchAperture(true);
      }, 15000);
      return () => clearInterval(interval);
    }
  }, [aperture?.state]);

  const getStateName = (state?: string) => {
    switch (state) {
      case "STABLE":
        return { text: "Ổn Định", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30" };
      case "TRIBULATION_PENDING":
        return { text: "Kiếp Lực Tích Lũy", color: "text-yellow-400 bg-yellow-500/10 border-yellow-500/30" };
      case "TRIBULATION_ACTIVE":
        return { text: "Tai Kiếp Hoành Hành", color: "text-rose-400 bg-rose-500/10 border-rose-500/30 animate-pulse border" };
      case "DAMAGED":
        return { text: "Hư Tổn Nặng", color: "text-amber-400 bg-amber-500/10 border-amber-500/30" };
      case "DESTROYED":
        return { text: "Đã Bị Huỷ", color: "text-red-500 bg-red-500/10 border-red-500/30" };
      default:
        return { text: "Ổn Định", color: "text-emerald-400 bg-emerald-500/10" };
    }
  };

  const getApertureState = getStateName(aperture?.state);

  if (!player) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-700/50 max-w-lg mx-auto text-center">
        <Loader />
        <p className="mt-4 text-slate-400">Đang tải thông tin Cổ sư...</p>
      </div>
    );
  }

  if (player.rank < 6 && !insideApertureInstance) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-700/50 max-w-lg mx-auto text-center">
        <LockIcon className="w-16 h-16 text-amber-500 mb-4 animate-pulse" />
        <h2 className="text-2xl font-bold bg-gradient-to-r from-amber-200 to-yellow-500 bg-clip-text text-transparent mb-2">
          Chưa Khai Mở Tiên Khiếu
        </h2>
        <p className="text-slate-300 mb-6 leading-relaxed">
          Đạo hữu hiện tại tu vi mới là **Rank {player.rank}**.
          Chỉ sau khi đột phá **Rank 5 Đỉnh Phong**, tụ khí tam hoa thăng thiên thành công lên **Rank 6 (Hồn Tiên/Yêu Tiên)**, đạo hữu mới có thể phá vỡ phàm khiếu, khai mở **Tiên Khiếu** (Phúc Địa) của riêng mình.
        </p>
        <button
          onClick={() => setView("dashboard")}
          className="px-6 py-2 bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-600 hover:to-slate-700 text-slate-100 rounded-lg border border-slate-600 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
        >
          Quay lại Động Phủ
        </button>
      </div>
    );
  }

return (
    <GamePanel variant="default" className="w-full mx-auto space-y-6">
      {/* Header Panel */}
      <div className="relative overflow-hidden bg-slate-900/80 backdrop-blur-md border border-slate-700/50 rounded-2xl p-6 shadow-xl">
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl -z-10" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500 bg-clip-text text-transparent flex items-center gap-2">
              <Sparkles className="w-6 h-6 sm:w-8 sm:h-8 text-amber-400" />
              Tiên Khiếu Phúc Địa
            </h1>
            <p className="text-slate-400 mt-1 text-sm">
              Thế giới nội bộ độc lập của Cổ sư Rank 6. Tích lũy tài nguyên, tăng phúc Đạo Ngân và chống chọi thiên đạo kiếp nạn.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className={`px-4 py-2 rounded-xl text-sm font-semibold border ${getApertureState.color}`}>
              Trạng thái: {getApertureState.text}
            </div>
            <button
              onClick={handleReloadAll}
              disabled={isReloading}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-xl border border-slate-700 transition disabled:opacity-50"
              title="Tải lại dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${isReloading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => {
                if (!isApertureOwner) {
                  void leaveAperture().then((left) => {
                    if (left) setView("explore");
                  });
                  return;
                }
                setView("dashboard");
              }}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-xl border border-slate-700 transition whitespace-nowrap shrink-0"
            >
              {isApertureOwner ? "Về Động Phủ" : "Rời Tiên Khiếu"}
            </button>
          </div>
        </div>
      </div>

      {/* Placement & Tam Khí Status Banner (Canon Reverend Insanity) */}
      <div className="bg-slate-900/90 border border-slate-700/60 rounded-2xl p-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
              aperture?.is_placed
                ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-300"
                : "bg-amber-950/60 border-amber-500/50 text-amber-300"
            }`}>
              <span>{aperture?.is_placed ? "⛩️ Hạ Khiếu (Tọa Lạc)" : "✨ Tiên Thể (Trên Người)"}</span>
              {aperture?.is_placed && (
                <span className="text-slate-400 font-mono text-[11px]">
                  • {aperture.placed_region || portal?.region_id || "Địa Mạch"} ({aperture.placed_x ?? portal?.x ?? 500}, {aperture.placed_y ?? portal?.y ?? 500})
                </span>
              )}
            </div>

            <div className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-cyan-950/50 border border-cyan-500/40 text-cyan-300 flex items-center gap-1.5">
              <Hourglass className="w-3.5 h-3.5 text-cyan-400" />
              <span>Sông Quang Âm: <strong>{aperture?.is_placed ? "1.0x (Đồng Bộ Ngoại Giới)" : `x${aperture?.time_rate ?? 10} lần`}</strong></span>
            </div>

            {aperture?.is_placed && (
              <div className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-purple-950/50 border border-purple-500/40 text-purple-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-purple-400" />
                <span>Ngoại Khách: <strong>{guests.length}</strong></span>
              </div>
            )}
          </div>

          {/* Tam Khí Gauges & Controls */}
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {isApertureOwner && <div className="flex items-center gap-2">
              <span className="text-cyan-400 font-semibold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Thiên Khí:
              </span>
              <span className="font-mono text-slate-200">
                {formatNumber(aperture?.heaven_qi ?? 1000, 0)} / {formatNumber(aperture?.max_heaven_qi ?? 1000, 0)}
              </span>
              <div className="w-16 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, ((aperture?.heaven_qi ?? 1000) / (aperture?.max_heaven_qi ?? 1000)) * 100)}%` }}
                />
              </div>
            </div>}

            <div className="flex items-center gap-2">
              <span className="text-amber-400 font-semibold flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" /> Địa Khí:
              </span>
              <span className="font-mono text-slate-200">
                {formatNumber(aperture?.earth_qi ?? 1000, 0)} / {formatNumber(aperture?.max_earth_qi ?? 1000, 0)}
              </span>
              <div className="w-16 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, ((aperture?.earth_qi ?? 1000) / (aperture?.max_earth_qi ?? 1000)) * 100)}%` }}
                />
              </div>
            </div>

            {/* Quick Action Buttons */}
            {isApertureOwner && <div className="flex items-center gap-2">
              {!aperture?.is_placed ? (
                <button
                  onClick={() => setShowAnchorModal(true)}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-md border border-emerald-400/40 transition active:scale-95 flex items-center gap-1 cursor-pointer"
                >
                  ⛩️ Hạ Khiếu
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setShowPortalManageModal(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-semibold rounded-xl transition flex items-center gap-1 cursor-pointer"
                  >
                    ⛩️ Môn Hộ
                  </button>
                  <button
                    onClick={() => setShowGuestModal(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-purple-300 border border-purple-500/40 text-xs font-semibold rounded-xl transition flex items-center gap-1 cursor-pointer"
                  >
                    👥 Khách ({guests.length})
                  </button>
                  <button
                    onClick={() => setShowUnanchorModal(true)}
                    className="px-3.5 py-1.5 bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 text-white font-bold text-xs rounded-xl shadow-md border border-rose-500/40 transition active:scale-95 flex items-center gap-1 cursor-pointer"
                  >
                    ⛩️ Thu Khiếu
                  </button>
                </>
              )}
            </div>}
          </div>
        </div>
      </div>
      {/* Tabs Navigation */}
      <GameTabs
        items={isApertureOwner ? [
          { id: "overview", label: "Tổng Quan", icon: <Activity className="w-4 h-4 shrink-0" />, disabled: false },
          { id: "map", label: "Bản Đồ & Phòng Thủ", icon: <MapIcon className="w-4 h-4 shrink-0" />, disabled: false, badge: aperture?.state === "TRIBULATION_ACTIVE" ? <span className="absolute top-0 right-0 flex h-2.5 w-2.5"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span><span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span></span> : undefined },
          { id: "points", label: "Điểm Tài Nguyên", icon: <Gem className="w-4 h-4 shrink-0" />, disabled: false, count: aperturePoints.filter(pointIsReady).length },
          { id: "dao", label: "Bảng Đạo Ngân", icon: <Layers className="w-4 h-4 shrink-0" />, disabled: false },
          { id: "variant_humans", label: "Dị Nhân", icon: <Users className="w-4 h-4 shrink-0" />, disabled: false },
        ] : [
          { id: "map", label: "Bản Đồ", icon: <MapIcon className="w-4 h-4 shrink-0" />, disabled: false },
          { id: "points", label: "Mỏ tài nguyên", icon: <Gem className="w-4 h-4 shrink-0" />, disabled: false },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as ApiResponseData)}
        variant="pills"
        size="sm"
        scrollable={true}
      >
      </GameTabs>

      {/* Tab Contents */}
      <div className="grid grid-cols-1 gap-6">
        {activeTab === "overview" && (
          <ApertureOverviewTab
            onOpenAnchor={() => setShowAnchorModal(true)}
            onOpenPortal={() => setShowPortalManageModal(true)}
            onOpenUnanchor={() => setShowUnanchorModal(true)}
            onOpenGuests={() => setShowGuestModal(true)}
            onSelectContractGuest={(guest) => setContractGuest(guest)}
            onOpenMap={() => setActiveTab("map")}
          />
        )}
        {activeTab === "map" && <ApertureMapTab onOpenPoints={() => setActiveTab("points")} />}
        {activeTab === "points" && <AperturePointsPanel />}
        {activeTab === "dao" && <ApertureDaoTab />}
        {activeTab === "variant_humans" && <ApertureVariantTab />}
      </div>

      {/* MODAL 1: HẠ KHIẾU (ANCHOR APERTURE) */}
      {showAnchorModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Hạ Khiếu — Mở Môn Hộ Thế Giới" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-emerald-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span className="text-lg">⛩️</span>
                Hạ Khiếu — Mở Môn Hộ Thế Giới
              </h3>
              <button type="button" onClick={() => setShowAnchorModal(false)} aria-label="Đóng hạ khiếu" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Tên Môn Hộ</label>
                <input
                  type="text"
                  value={anchorPortalName}
                  onChange={(e) => setAnchorPortalName(e.target.value)}
                  placeholder="Ví dụ: Môn Hộ Tiên Khiếu [Tên]"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Chính Sách Ra Vào Môn Hộ</label>
                <select
                  value={anchorAccessPolicy}
                  onChange={(e) => setAnchorAccessPolicy(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="OPEN">🌐 Tự Do (Mọi Cổ sư đều có thể bước qua Môn Hộ)</option>
                  <option value="PARTY">🛡️ Tổ Đội (Chỉ đồng đội trong nhóm của Chủ Khiếu)</option>
                  <option value="SECT">🏛️ Tông Môn (Chỉ đồng môn cùng Tông Môn)</option>
                  <option value="HIDDEN">👁️ Ẩn Mật (Giấu khỏi danh bạ bản đồ thế giới)</option>
                </select>
              </div>

              <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 space-y-2 text-[11px] text-slate-300 leading-relaxed">
                <p className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-400" />
                  Quy Tắc Hạ Khiếu (Cổ Chân Nhân):
                </p>
                <ul className="list-disc list-inside space-y-1 text-slate-400">
                  <li>Neo Tiên Khiếu vào địa mạch khu vực hiện tại, sinh ra Môn Hộ thế giới.</li>
                  <li><strong>Nhục thân Cổ Tiên sẽ tiến vào trong Tiên Khiếu</strong> để tọa trấn và không thể chu du ngoại giới cho đến khi Thu Khiếu.</li>
                  <li>Sông Quang Âm tạm hoãn về <strong>1.0x</strong> (đồng bộ ngoại giới), nạp lại +1% Thiên Khí và Địa Khí mỗi phút.</li>
                </ul>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnchorModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await anchorAperture(anchorPortalName, anchorAccessPolicy);
                    if (ok) setShowAnchorModal(false);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Đang Hạ Khiếu..." : "Xác Nhận Hạ Khiếu"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 2: CẤU HÌNH MÔN HỘ (PORTAL MANAGE) */}
      {showPortalManageModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Cấu hình Môn Hộ Thế Giới" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-amber-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Settings2 className="w-5 h-5 text-amber-400" />
                Cấu Hình Môn Hộ Thế Giới
              </h3>
              <button type="button" onClick={() => setShowPortalManageModal(false)} aria-label="Đóng cấu hình Môn Hộ" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Tên Môn Hộ</label>
                <input
                  type="text"
                  value={portalManageName}
                  onChange={(e) => setPortalManageName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Chính Sách Ra Vào</label>
                <select
                  value={portalManagePolicy}
                  onChange={(e) => setPortalManagePolicy(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                >
                  <option value="OPEN">🌐 Tự Do (Mở cho tất cả)</option>
                  <option value="PARTY">🛡️ Tổ Đội (Chỉ thành viên nhóm)</option>
                  <option value="SECT">🏛️ Tông Môn (Chỉ đệ tử cùng môn)</option>
                  <option value="HIDDEN">👁️ Ẩn Mật (Giấu khỏi radar)</option>
                </select>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPortalManageModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await managePortal(portalManageName, portalManagePolicy);
                    if (ok) setShowPortalManageModal(false);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-white font-bold rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Đang lưu..." : "Lưu Cấu Hình"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 3: THU KHIẾU (UNANCHOR APERTURE) */}
      {showUnanchorModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Thu Khiếu Về Thể" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-rose-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span className="text-lg">⛩️</span>
                Thu Khiếu Về Thể
              </h3>
              <button type="button" onClick={() => setShowUnanchorModal(false)} aria-label="Đóng thu khiếu" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              {guests.length > 0 && (
                <div className="p-3 bg-rose-950/60 border border-rose-500/50 rounded-xl text-rose-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-rose-300">
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                    Không Thể Thu Khiếu Khi Còn Ngoại Khách ({guests.length} người):
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Đạo Ngân của khách có thể xé rách vách ngăn Tiên Khiếu nếu thu hồi đột ngột. Hãy yêu cầu khách bước qua Môn Hộ ra ngoài hoặc thực hiện Trục Xuất trước khi thu khiếu.
                  </p>
                </div>
              )}

              {aperture?.state === "TRIBULATION_ACTIVE" && (
                <div className="p-3 bg-rose-950/60 border border-rose-500/50 rounded-xl text-rose-200">
                  <p className="font-bold flex items-center gap-1.5 text-rose-300">
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                    Đang Trong Quá Trình Độ Kiếp:
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Không thể thu hồi Tiên Khiếu khi tai kiếp chưa tiêu tán hoàn toàn.
                  </p>
                </div>
              )}

              <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                <p className="font-bold text-amber-300">Kết Quả Thu Khiếu:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-400">
                  <li>Môn Hộ thế giới sẽ khép lại ngay lập tức.</li>
                  <li>Tiên Khiếu thu hồi an toàn vào nhục thân Cổ Tiên.</li>
                  <li>Sông Quang Âm khôi phục tốc độ chảy xiết ban đầu (<strong>x{aperture?.time_rate ?? 10}</strong>).</li>
                  <li>Thân thể Cổ Tiên trở lại tọa độ đặt khiếu ngoại giới: <strong>{portal?.region_id || aperture?.placed_region || "Ngoại Giới"} ({portal?.x ?? aperture?.placed_x ?? 500}, {portal?.y ?? aperture?.placed_y ?? 500})</strong>.</li>
                </ul>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUnanchorModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await unanchorAperture();
                    if (ok) setShowUnanchorModal(false);
                  }}
                  disabled={actionLoading || guests.length > 0 || aperture?.state === "TRIBULATION_ACTIVE"}
                  className="flex-1 py-2.5 bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg transition cursor-pointer"
                >
                  {actionLoading ? "Đang Thu Khiếu..." : "Xác Nhận Thu Khiếu"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 4: QUẢN LÝ NGOẠI KHÁCH (GUEST MATRIX MODAL) */}
      {showGuestModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal={contractGuest ? undefined : "true"} aria-label="Danh sách ngoại khách trong Tiên Khiếu" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="bg-slate-900 border border-purple-500/50 rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 max-h-[90dvh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-400" />
                Danh Sách Ngoại Khách Trong Tiên Khiếu ({guests.length})
              </h3>
              <button type="button" onClick={() => setShowGuestModal(false)} aria-label="Đóng danh sách ngoại khách" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs overflow-y-auto flex-1 pr-1">
              {guests.length === 0 ? (
                <div className="p-8 bg-slate-950/60 rounded-xl border border-slate-800 text-center space-y-2">
                  <p className="text-slate-400 font-medium">Hiện không có ngoại khách nào trong Tiên Khiếu.</p>
                  <p className="text-slate-500 text-[11px]">Cổ sư bước qua Môn Hộ sẽ hiển thị tại danh sách này.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {guests.map((g) => {
                    const guestRank = g.rank || 1;
                    const rankDiff = guestRank - rank;
                    const hasStress = rankDiff > 0;
                    const stressDamage = rankDiff * 250;

                    return (
                      <div key={g.player_id} className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-100">{g.username || g.player_id.substring(0, 8)}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              guestRank >= 6 ? "bg-amber-950 border border-amber-500/40 text-amber-300" : "bg-slate-800 text-slate-300"
                            }`}>
                              Rank {guestRank}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2">
                            <span>Vào lúc: {new Date(g.entered_at).toLocaleTimeString()}</span>
                            {hasStress && (
                              <span className="text-rose-400 font-bold flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-rose-400" />
                                Áp lực Đạo Ngân: +{stressDamage} HP/s
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={g.role}
                            onChange={async (e) => {
                              await setGuestRole(g.player_id, e.target.value);
                            }}
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                          >
                            <option value="VISITOR">Khách Thường</option>
                            <option value="ASSISTANT">Hộ Pháp Trợ Kiếp</option>
                            <option value="PRISONER">Tù Nhân Phong Ấn</option>
                          </select>

                          <button
                            onClick={() => setContractGuest(g)}
                            className="px-3 py-1.5 bg-purple-900/60 hover:bg-purple-800/70 border border-purple-500/40 text-purple-300 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Minh Ước
                          </button>

                          <button
                            onClick={async () => {
                              await evictGuest(g.player_id);
                            }}
                            className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Trục Xuất
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setShowGuestModal(false)}
                className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl text-xs transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 5: MINH ƯỚC TÍN ĐẠO (SIGN CONTRACT MODAL) */}
      {contractGuest && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[110] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Lập Minh Ước Tín Đạo" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-purple-500/60 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-400" />
                Lập Minh Ước Tín Đạo
              </h3>
              <button type="button" onClick={() => setContractGuest(null)} aria-label="Đóng minh ước tín đạo" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <p className="text-slate-300 leading-relaxed">
                Thiết lập khế ước Tín Đạo với <strong>{contractGuest.username || contractGuest.player_id.substring(0, 8)}</strong> để ngăn chặn tạo phản và bảo hộ Tiên Khiếu.
              </p>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Cấp Độ Minh Ước</label>
                <select
                  value={contractTier}
                  onChange={(e) => setContractTier(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-purple-500 cursor-pointer"
                >
                  <option value="MINOR">Tiểu Minh Ước (Ngăn ngừa xung đột cơ bản)</option>
                  <option value="MAJOR">Đại Minh Ước (Phản phệ 30% Đạo Ngân nếu làm loạn)</option>
                  <option value="ABSOLUTE">Tử Sinh Huyết Thệ (Tiêu diệt 100% tu vi nếu phản bội)</option>
                </select>
              </div>

              <div className="p-3 bg-purple-950/30 border border-purple-900/50 rounded-xl text-[11px] text-purple-200/90 leading-relaxed">
                Minh ước Tín Đạo được bảo hộ bởi đại đạo thiên địa. Nếu đối phương có hành vi tổn hại đến phúc địa hoặc tấn công Chủ Khiếu, khế ước sẽ lập tức kích hoạt phản phệ tàn khốc!
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setContractGuest(null)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await signAllianceContract(contractGuest.player_id, contractTier);
                    if (ok) setContractGuest(null);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Đang Lập Ước..." : "Ký Minh Ước"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </GamePanel>
  );
};

// Simple spinning loader
const Loader: React.FC = () => (
  <svg
    className="animate-spin -ml-1 mr-3 h-10 w-10 text-amber-500"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);
