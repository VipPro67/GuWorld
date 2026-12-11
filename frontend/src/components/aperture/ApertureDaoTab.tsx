"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Award, BookOpen, Info, Layers, RefreshCw, Search, ShieldAlert, ShieldCheck, Sparkles, Star, TrendingUp } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { translatePath } from "@/lib/translate";
import { formatNumber } from "@/lib/utils";
import { Num } from "@/components/Num";
import { useAccessibleDialog } from "@/hooks/useAccessibleDialog";
import { DAO_GROUPS, PATH_TO_DAO_GROUP, getAttainmentBadge, getPathIconAndColor } from "./apertureShared";

export function ApertureDaoTab() {
  const { daoMarks, daoNgan, player, actionLoading, fetchDaoMarks, fetchDaoNgan, cleanseDaoMarks, addToast } = useGameStore(
    useShallow((s) => ({
      daoMarks: s.daoMarks,
      daoNgan: s.daoNgan,
      player: s.player,
      actionLoading: s.actionLoading,
      fetchDaoMarks: s.fetchDaoMarks,
      fetchDaoNgan: s.fetchDaoNgan,
      cleanseDaoMarks: s.cleanseDaoMarks,
      addToast: s.addToast,
    }))
  );
  const [showDaoGuide, setShowDaoGuide] = useState(false);
  const [showCleanseModal, setShowCleanseModal] = useState(false);
  const [cleansePath, setCleansePath] = useState("");
  const [cleanseMarks, setCleanseMarks] = useState(1000);
  const [daoGroupFilter, setDaoGroupFilter] = useState("ALL");
  const [daoSearch, setDaoSearch] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const closeCleanse = () => setShowCleanseModal(false);
  const { dialogRef: apertureDialogRef, onKeyDown: apertureDialogKeyDown } = useAccessibleDialog<HTMLDivElement>(closeCleanse, showCleanseModal, "dao-cleanse");

  // ── Thanh Đạo Tẩy Thể (spec §6) ──
  const dominantPurity = daoNgan?.paths?.find((p) => p.path === daoNgan?.dominant_path)?.purity_pct ?? 0;
  const purityTier = dominantPurity >= 70 ? "safe" : dominantPurity >= 50 ? "warn" : "danger";
  const foreignDaoPaths = (daoNgan?.paths ?? []).filter(
    (p) => p.path !== daoNgan?.dominant_path && p.amount > 0
  );
  const cleanseTarget = foreignDaoPaths.find((p) => p.path === cleansePath) || foreignDaoPaths[0] || null;
  const cleanseAvailable = cleanseTarget?.amount ?? 0;
  const cleanseEffective = Math.min(cleanseMarks, cleanseAvailable);
  const cleanseStoneCost = Math.ceil(cleanseEffective / 100);
  const cleanseRefundQty = Math.floor((cleanseEffective * 0.3) / 1000);
  const cleanseRefundMarks = cleanseRefundQty * 1000;
  const totalMarksNow = daoNgan?.total_marks ?? 0;
  const dominantAmount = (daoNgan?.paths ?? []).find((p) => p.path === daoNgan?.dominant_path)?.amount ?? 0;
  const purityAfter = (totalMarksNow - cleanseEffective) > 0
    ? (dominantAmount / (totalMarksNow - cleanseEffective)) * 100
    : 100;

  return (
          <div className="space-y-6">
            {/* Header & Controls Panel */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                    <Layers className="w-5 h-5 text-amber-400" />
                    Bảng Đạo Ngân & Uy Lực Tiên Khiếu
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Cơ chế tính toán toàn diện theo hệ thống Đạo Ngân, Xung Đột Lưu Phái, Cảnh Giới Chân Ý và Màng Kháng Bản Nguyên.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowDaoGuide(!showDaoGuide)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 rounded-lg text-xs font-semibold transition"
                  >
                    <BookOpen className="w-4 h-4" />
                    {showDaoGuide ? "Ẩn Cơ Chế" : "Cơ Chế Đạo Ngân"}
                  </button>
                  <button
                    onClick={async () => {
                      setIsRefreshing(true);
                      await Promise.all([fetchDaoMarks(true), fetchDaoNgan(true)]);
                      setIsRefreshing(false);
                    }}
                    disabled={actionLoading || isRefreshing}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                    Làm Mới
                  </button>
                </div>
              </div>

              {/* Explainer Box if showDaoGuide is open */}
              {showDaoGuide && (
                <div className="p-4 bg-slate-950/80 border border-amber-500/20 rounded-xl space-y-3 text-xs text-slate-300">
                  <div className="font-bold text-amber-300 flex items-center gap-2 text-sm">
                    <Info className="w-4 h-4 text-amber-400" />
                    Quy Tắc Vận Hành Đạo Ngân (Dao Combat Mechanics)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                        1. Tăng Phúc Uy Lực
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Mỗi <strong className="text-amber-400">100 Đạo Ngân</strong> tăng +100% (+1.0x) sát thương và phòng thủ tương ứng khi thi triển cổ chiêu cùng hệ.
                      </p>
                    </div>

                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                        2. Xung Đột & Ngưỡng An Toàn
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Ngưỡng an toàn ngoại hệ là <strong className="text-cyan-400">{daoNgan?.grace_threshold ? daoNgan.grace_threshold.toLocaleString() : "1.000"} Đạo Ngân</strong>. Vượt qua ngưỡng này sẽ gây xung đột nội thể làm suy giảm bội số công kích.
                      </p>
                      <p className="text-slate-400 leading-relaxed">
                        Khi <strong className="text-amber-300">tổng Đạo Ngân ≤ {(daoNgan?.conflict_floor ?? 10000).toLocaleString()}</strong>, tiên khiếu được xem là <strong className="text-emerald-400">miễn toàn bộ xung đột</strong> (không suy giảm sát thương, không tán loạn, không phản phệ, không kháng đạo tự nhiên và không kích hoạt Kiếp Nạn Hỗn Loạn).
                      </p>
                    </div>

                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-purple-400" />
                        3. Cảnh Giới Chân Ý
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Cảnh giới lưu phái (Đại Sư, Tông Sư, Đại Tông Sư) giúp <strong className="text-purple-300">điều hòa xung đột</strong> (+10%~50%) và <strong className="text-purple-300">nhân bội hiệu suất</strong> (1.05x ~ 1.30x).
                      </p>
                    </div>

                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                        4. Màng Kháng Tự Nhiên
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Đạo Ngân hình thành lớp màng bảo hộ tự nhiên, giúp <strong className="text-blue-300">giảm trực tiếp sát thương</strong> nhận vào khi bị kẻ địch tấn công bằng chiêu thức cùng hệ.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* 3 Top Summary KPI Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Total Marks & Power */}
                <div className="p-4 bg-gradient-to-br from-amber-950/40 to-slate-950/80 border border-amber-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Tổng Đạo Ngân Tích Lũy</span>
                    <Layers className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black text-amber-400">
                      <Num value={daoNgan?.total_marks ?? daoMarks.reduce((acc, m) => acc + m.amount, 0)} />
                    </span>
                    <span className="text-xs text-slate-400">Đạo Ngân</span>
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>Điểm Uy Lực Tổng:</span>
                    <span className="font-bold text-amber-300">
                      <Num value={daoNgan?.total_dao_ngan ?? 0} />
                    </span>
                  </div>
                </div>

                {/* Dominant Path */}
                <div className="p-4 bg-gradient-to-br from-purple-950/40 to-slate-950/80 border border-purple-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Lưu Phái Chủ Tu</span>
                    <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />
                  </div>
                  <div className="flex items-center gap-2">
                    {daoNgan?.dominant_path ? (
                      <>
                        <span className="text-xl font-black text-purple-200">
                          {translatePath(daoNgan.dominant_path)}
                        </span>
                        <span className="text-xs text-purple-400/80 font-mono">
                          ({daoNgan.dominant_path})
                        </span>
                      </>
                    ) : (
                      <span className="text-sm font-semibold text-slate-500">Chưa xác định</span>
                    )}
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>Tỷ trọng Đạo Ngân chủ đạo:</span>
                    <span className="font-bold text-purple-300">
                      {daoNgan?.paths?.find(p => p.path === daoNgan?.dominant_path)?.purity_pct.toFixed(1) ?? "0"}%
                    </span>
                  </div>
                  <div className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold border ${purityTier === "safe" ? "bg-blue-950/40 border-blue-500/40 text-blue-300" : purityTier === "warn" ? "bg-amber-950/40 border-amber-500/40 text-amber-300" : "bg-rose-950/40 border-rose-500/50 text-rose-300"}`}>
                    {purityTier === "safe" && "🔹 Đạo Ngân tập trung ở lưu phái chủ đạo. Tỷ lệ này không bảo đảm an toàn cho kỹ năng thuộc lưu phái khác; xung đột được tính riêng theo từng kỹ năng."}
                    {purityTier === "warn" && "🟡 Đạo Ngân bắt đầu phân tán. Mức xung đột và hao phí Chân Nguyên phụ thuộc lưu phái của kỹ năng được sử dụng."}
                    {purityTier === "danger" && "🔴 Đạo Ngân phân tán mạnh. Kỹ năng có thể thất bại hoặc phản phệ nếu lưu phái thi triển xung đột; xem log chiến đấu để biết lưu phái và hệ số cụ thể."}
                  </div>
                  <button
                    onClick={() => {
                      if (foreignDaoPaths.length > 0) {
                        setCleansePath(foreignDaoPaths[0].path);
                        setCleanseMarks(foreignDaoPaths[0].amount);
                        setShowCleanseModal(true);
                      } else {
                        addToast("Tiên Khiếu đã thuần khiết, không có Đạo Ngân ngoại hệ để tẩy.", "info");
                      }
                    }}
                    className="w-full mt-1 px-3 py-2 bg-purple-900/40 hover:bg-purple-800/60 text-purple-200 border border-purple-500/40 rounded-lg text-xs font-bold transition"
                  >
                    ✨ Thanh Đạo Tẩy Thể
                  </button>
                </div>

                {/* Thanh Đạo Tẩy Thể Modal */}
                {showCleanseModal && typeof document !== "undefined" && createPortal(
                  <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Thanh Đạo Tẩy Thể" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-purple-700/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <Sparkles className="w-5 h-5 text-purple-400" />
                          Thanh Đạo Tẩy Thể
                        </h3>
                        <button type="button" onClick={() => setShowCleanseModal(false)} aria-label="Đóng tẩy thể" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200">✕</button>
                      </div>

                      <div className="space-y-4 text-xs">
                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Lưu Phái Dị Chủng Cần Bóc Tách</label>
                          <select
                            value={cleanseTarget?.path ?? ""}
                            onChange={(e) => {
                              setCleansePath(e.target.value);
                              const t = foreignDaoPaths.find((p) => p.path === e.target.value);
                              setCleanseMarks(t?.amount ?? 0);
                            }}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-purple-500"
                          >
                            {foreignDaoPaths.map((p) => (
                              <option key={p.path} value={p.path}>
                                {translatePath(p.path)} — {p.amount.toLocaleString()} Đạo Ngân
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between">
                            <label className="text-slate-300 font-bold">Số Đạo Ngân Bóc Tách</label>
                            <span className="font-mono text-purple-300">{cleanseEffective.toLocaleString()} / {cleanseAvailable.toLocaleString()}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={cleanseAvailable}
                            step={100}
                            value={cleanseEffective}
                            onChange={(e) => setCleanseMarks(Number(e.target.value))}
                            className="w-full accent-purple-500"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                            <div className="text-[10px] text-slate-500 uppercase">Chi Phí</div>
                            <div className="font-bold text-amber-300">{formatNumber(cleanseStoneCost, 0)} TNT</div>
                          </div>
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                            <div className="text-[10px] text-slate-500 uppercase">Đạo Tài Thu Hồi</div>
                            <div className="font-bold text-emerald-300">{formatNumber(cleanseRefundQty, 0)} món</div>
                            <div className="text-[10px] text-emerald-500/80">+{formatNumber(cleanseRefundMarks, 0)} Đạo Ngân</div>
                          </div>
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                            <div className="text-[10px] text-slate-500 uppercase">Độ Thuần Khiết</div>
                            <div className="font-bold text-purple-300">
                              {dominantPurity.toFixed(1)}% → {purityAfter.toFixed(1)}%
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Tiêu hao <b>1 Tiên Nguyên Thạch / 100 Đạo Ngân tạp</b>. Hoàn trả 30% giá trị dưới dạng <b>Đạo Tài</b> của lưu phái tương ứng ({cleanseRefundQty.toLocaleString()} món
                          {cleanseTarget ? ` ${translatePath(cleanseTarget.path)}` : ""}, mỗi món bổ sung 1.000 Đạo Ngân khi sử dụng).
                          Bế quan hồi phục 1 giờ giữa mỗi lần đại tẩy thể.
                        </p>
                      </div>

                      <div className="flex gap-3">
                        <button
                          onClick={() => setShowCleanseModal(false)}
                          className="flex-1 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-semibold transition"
                        >
                          Hủy
                        </button>
                        <button
                          disabled={!cleanseTarget || cleanseEffective <= 0 || (player?.immortal_stones ?? 0) < cleanseStoneCost}
                          onClick={async () => {
                            if (!cleanseTarget) return;
                            const ok = await cleanseDaoMarks(cleanseTarget.path, cleanseEffective);
                            if (ok) setShowCleanseModal(false);
                          }}
                          className="flex-1 px-4 py-2.5 bg-purple-700 hover:bg-purple-600 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold transition"
                        >
                          Xác Nhận Tẩy Thể
                        </button>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}

                {/* Dao Body & Grace Threshold */}
                <div className="p-4 bg-gradient-to-br from-cyan-950/40 to-slate-950/80 border border-cyan-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Đặc Tính Đạo Thể</span>
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="text-sm font-bold">
                    {daoNgan?.has_non_conflicting_dao ? (
                      <span className="text-cyan-300 flex items-center gap-1.5">
                        ✨ Tiên Thể Chí Tôn — miễn xung đột 100%
                      </span>
                    ) : (
                      <span className="text-slate-300">
                        Giảm xung đột từ Cổ: {(daoNgan?.dao_conflict_reduction_pct ?? 0).toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>Ngưỡng An Toàn Ngoại Hệ:</span>
                    <span className={`font-bold ${daoNgan?.below_conflict_floor ? "text-emerald-400" : "text-cyan-300"}`}>
                      {daoNgan?.below_conflict_floor
                        ? `Miễn xung đột (tổng ≤ ${(daoNgan?.conflict_floor ?? 10000).toLocaleString()})`
                        : `${daoNgan?.grace_threshold ? daoNgan.grace_threshold.toLocaleString() : "1.000"} Đạo`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Group Filter & Search */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full scrollbar-thin">
                    {DAO_GROUPS.map((grp) => {
                      const count = grp.id === "ALL"
                        ? (daoNgan?.paths?.length ?? daoMarks.length)
                        : (daoNgan?.paths ?? []).filter(p => (PATH_TO_DAO_GROUP[p.path.toLowerCase()] || "ELEMENTAL") === grp.id).length;

                      
                      const isSelected = daoGroupFilter === grp.id;
                      return (
                        <button
                          key={grp.id}
                          onClick={() => setDaoGroupFilter(grp.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition flex items-center gap-1.5 border ${
                            isSelected
                              ? `${grp.color} border-current shadow-lg shadow-black/40`
                              : "bg-slate-950/50 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200"
                          }`}
                        >
                          <span>{grp.icon}</span>
                          <span>{grp.name}</span>
                          {count > 0 && (
                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                              isSelected ? "bg-white/20 text-white" : "bg-slate-800 text-slate-400"
                            }`}>
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative shrink-0 w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      placeholder="Tìm lưu phái..."
                      value={daoSearch}
                      onChange={(e) => setDaoSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-slate-950/70 border border-slate-800 focus:border-amber-500/50 rounded-lg text-xs text-slate-200 placeholder:text-slate-600 outline-none transition"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* List of Path Cards */}
            {(() => {
              const pathsList = daoNgan?.paths && daoNgan.paths.length > 0
                ? daoNgan.paths
                : daoMarks.map(m => ({
                    path: m.path,
                    amount: m.amount,
                    multiplier: 1.0 + m.amount / 100.0,
                    base_multiplier: 1.0 + m.amount / 100.0,
                    power: m.amount * (1.0 + m.amount / 100.0),
                    attainment_level: 0,
                    attainment_name: "Phổ Thông",
                    realm_control_pct: 0,
                    realm_efficiency: 1.0,
                    internal_conflict_penalty_pct: 0,
                    natural_resistance_pct: 0,
                    purity_pct: daoMarks.length > 0 ? (m.amount / daoMarks.reduce((a, b) => a + b.amount, 0)) * 100 : 100,
                  }));

              const filteredPaths = pathsList.filter(p => {
                const group = PATH_TO_DAO_GROUP[p.path.toLowerCase()] || "ELEMENTAL";
                if (daoGroupFilter !== "ALL" && group !== daoGroupFilter) return false;
                if (daoSearch.trim()) {
                  const query = daoSearch.toLowerCase();
                  const vnName = translatePath(p.path).toLowerCase();
                  const enName = p.path.toLowerCase();
                  if (!vnName.includes(query) && !enName.includes(query)) return false;
                }
                return true;
              });

              if (filteredPaths.length === 0) {
                return (
                  <div className="p-12 text-center text-slate-500 border border-slate-800/60 rounded-2xl bg-slate-900/30">
                    <Layers className="w-10 h-10 mx-auto text-slate-600 mb-3 opacity-50" />
                    <p className="text-sm font-medium text-slate-400">Không tìm thấy Đạo Ngân phù hợp bộ lọc.</p>
                    <p className="text-xs text-slate-600 mt-1">Hãy thử đổi nhóm Đạo hoặc phòng thủ vượt qua kiếp nạn để nhận thêm Đạo Ngân!</p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredPaths.map((detail) => {
                    const isDominant = (daoNgan?.dominant_path || "").toLowerCase() === detail.path.toLowerCase();
                    const groupKey = PATH_TO_DAO_GROUP[detail.path.toLowerCase()] || "ELEMENTAL";
                    const groupDef = DAO_GROUPS.find(g => g.id === groupKey) || DAO_GROUPS[1];
                    const attainmentBadge = getAttainmentBadge(detail.attainment_name, detail.attainment_level);
                    const pathIconColor = getPathIconAndColor(detail.path, undefined);

                    return (
                      <div
                        key={detail.path}
                        className={`p-5 bg-slate-950/70 border rounded-2xl transition hover:border-slate-700 space-y-4 relative overflow-hidden ${
                          isDominant
                            ? "border-amber-500/40 shadow-lg shadow-amber-500/5 ring-1 ring-amber-500/20"
                            : "border-slate-800/80"
                        }`}
                      >
                        {/* Background subtle accent */}
                        <div className="absolute -top-12 -right-12 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl border ${pathIconColor.color}`}>
                              {pathIconColor.icon}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-base text-slate-100">
                                  {translatePath(detail.path)}
                                </span>
                                {isDominant && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-gradient-to-r from-amber-500/30 to-yellow-500/30 text-amber-300 border border-amber-400/40 flex items-center gap-1 shadow-sm">
                                    <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                                    CHỦ TU
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[11px] text-slate-500 font-mono uppercase">{detail.path} Path</span>
                                <span className="text-slate-700">•</span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${groupDef.badgeBg}`}>
                                  {groupDef.icon} {groupDef.name}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-bold border ${attainmentBadge.bg} ${attainmentBadge.textCol} ${attainmentBadge.border}`}>
                              {attainmentBadge.text}
                            </span>
                          </div>
                        </div>

                        {/* Marks & Purity Progress */}
                        <div className="space-y-1.5 p-3 bg-slate-900/60 rounded-xl border border-slate-850">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-400">Tích lũy Đạo Ngân:</span>
                            <span className="font-bold text-amber-400">
                              <Num value={detail.amount} /> Đạo Ngân
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Tỷ lệ tinh thuần:</span>
                            <span className="text-purple-300 font-medium">{detail.purity_pct.toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
                            <div
                              className="bg-gradient-to-r from-amber-500 to-purple-500 h-full rounded-full transition-[width] duration-500"
                              style={{ width: `${Math.min(100, Math.max(0, detail.purity_pct))}%` }}
                            />
                          </div>
                        </div>

                        {/* Combat Modifiers Grid (4 Tiles) */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          {/* Multiplier */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Khuếch Đại Thực Chiến</div>
                            <div className="text-sm font-black text-emerald-400 flex items-center gap-0.5">
                              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                              x{detail.multiplier >= 10000 ? formatNumber(detail.multiplier) : detail.multiplier.toFixed(2)}
                            </div>
                            <div className="text-[9px] text-slate-500" title={`Gốc: x${(detail.base_multiplier || (1 + detail.amount / 100)).toFixed(1)}`}>
                              Gốc: x{formatNumber(detail.base_multiplier || (1 + detail.amount / 100))}
                            </div>
                          </div>

                          {/* Attainment Efficiency */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Hiệu Suất Chân Ý</div>
                            <div className="text-sm font-black text-purple-300">
                              x{(detail.realm_efficiency || 1.0).toFixed(2)}
                            </div>
                            <div className="text-[9px] text-slate-500">
                              Điều hòa: +{(detail.realm_control_pct || 0).toFixed(0)}%
                            </div>
                          </div>

                          {/* Conflict Penalty */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Phạt Xung Đột</div>
                            <div className={`text-sm font-black ${detail.internal_conflict_penalty_pct > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                              {detail.internal_conflict_penalty_pct > 0 ? `-${detail.internal_conflict_penalty_pct.toFixed(1)}%` : "0%"}
                            </div>
                            <div className="text-[9px] text-slate-600">
                              {detail.internal_conflict_penalty_pct > 0 ? "Suy giảm do ngoại hệ" : "Hoàn toàn an toàn"}
                            </div>
                          </div>

                          {/* Natural Resistance */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Kháng Tự Nhiên</div>
                            <div className="text-sm font-black text-cyan-400">
                              +{(detail.natural_resistance_pct || 0).toFixed(1)}%
                            </div>
                            <div className="text-[9px] text-slate-600">Giảm sát thương nhận</div>
                          </div>
                        </div>

                        {/* Power Contribution Footer */}
                        <div className="pt-2 border-t border-slate-850 flex items-center justify-between text-xs text-slate-400">
                          <span>Uy lực đóng góp:</span>
                          <span className="font-bold text-amber-400">
                            <Num value={detail.power} /> Điểm
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
  );
}
