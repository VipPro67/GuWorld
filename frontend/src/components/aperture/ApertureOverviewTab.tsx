"use client";

import React from "react";
import { AlertTriangle, Coins, Hourglass, Info, RefreshCw, Settings2, Sparkles, TrendingUp, Users } from "lucide-react";
import { useGameStore, type ApertureGuest } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { calculateTribulationProgress, formatNumber } from "@/lib/utils";
import { TribulationRealTimeInfo } from "@/components/TribulationRealTimeInfo";

export interface ApertureOverviewTabProps {
  onOpenAnchor: () => void;
  onOpenPortal: () => void;
  onOpenUnanchor: () => void;
  onOpenGuests: () => void;
  onSelectContractGuest: (guest: ApertureGuest) => void;
  onOpenMap: () => void;
}

function getGradeName(grade?: string): string {
  switch (grade) {
    case "LOW":
      return "Hạ Đẳng";
    case "MID":
      return "Trung Đẳng";
    case "HIGH":
      return "Thượng Đẳng";
    case "EXTREME":
      return "Chí Cao";
    default:
      return "Không Xác Định";
  }
}

export function ApertureOverviewTab(props: ApertureOverviewTabProps) {
  const { player, aperture, guests, portal, fetchAperture, setGuestRole, evictGuest } = useGameStore(
    useShallow((s) => ({
      player: s.player,
      aperture: s.aperture,
      guests: s.guests,
      portal: s.portal,
      fetchAperture: s.fetchAperture,
      setGuestRole: s.setGuestRole,
      evictGuest: s.evictGuest,
    }))
  );
  const { onOpenAnchor, onOpenPortal, onOpenUnanchor, onOpenGuests, onSelectContractGuest, onOpenMap } = props;
  const rank = player?.rank ?? 6;
  const timeSpeedMultiplier = player?.time_speed_multiplier ?? 1;
  const essenceProd = aperture?.essence_production_per_year ?? 10;
  const timeRate = aperture?.time_rate ?? 10;
  const effectiveTimeRate = timeRate * timeSpeedMultiplier;
  const hourlyRegen = (essenceProd / 10.0) * effectiveTimeRate;
  const MANA_QUALITY_NAMES: Record<number, string> = {
    6: "Thanh Đề Tiên Nguyên",
    7: "Hồng Tảo Tiên Nguyên",
    8: "Bạch Lệ Tiên Nguyên",
    9: "Hoàng Hạnh Tiên Nguyên",
    10: "Hỗn Độn Tiên Nguyên",
  };
  const manaName = MANA_QUALITY_NAMES[rank] || "Tiên Nguyên";

  if (!player) return null;

  return (
    <>
        {!aperture && (
          <div className="flex flex-col items-center justify-center p-12 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl text-center space-y-4">
            <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
            <p className="text-slate-300 font-medium">Đang tải thông tin Tiên Khiếu...</p>
            <button
              onClick={() => fetchAperture(true)}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-sm font-semibold transition"
            >
              Tải lại
            </button>
          </div>
        )}
        {aperture && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Core Stats Card */}
            <div className="md:col-span-2 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
              <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" />
                Thông Số Tiên Khiếu
              </h2>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">Cấp Phúc Địa</div>
                  <div className="text-lg font-bold text-amber-400 mt-1">{getGradeName(aperture.grade)}</div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">Gia Tốc Thời Gian</div>
                  <div className="text-lg font-bold text-cyan-400 mt-1">x{formatNumber(aperture.time_rate, 2)} lần</div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">Tốc Độ Cá Nhân</div>
                  <div className="text-lg font-bold text-violet-400 mt-1">x{formatNumber(timeSpeedMultiplier, 2)} lần</div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">{manaName} Dự Trữ</div>
                  <div className="text-lg font-bold text-yellow-400 mt-1 flex items-center gap-1">
                    <Coins className="w-5 h-5 text-yellow-500" />
                    {formatNumber(Math.floor(player.current_mana), 0)} viên
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 font-mono">
                    Hồi phục: +{formatNumber(hourlyRegen, 1)} viên/giờ
                  </div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80 col-span-2">
                  <div className="text-slate-400 text-xs font-semibold">Diện Tích Đất Đai</div>
                  <div className="text-lg font-bold text-slate-200 mt-1">{(aperture.area_size / 666.67).toFixed(1)} Mẫu (đất cát, rừng hồ...)</div>
                </div>
              </div>

              {/* Time Flow Slider */}
              {/* <div className="bg-slate-950/50 p-6 rounded-xl border border-slate-800 space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-md font-bold text-slate-200 flex items-center gap-1.5">
                      <Hourglass className="w-4 h-4 text-cyan-400" />
                      Điều Chỉnh Dòng Thời Gian
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Gia tốc dòng thời gian giúp sản xuất tài nguyên cực nhanh, nhưng tiêu tốn Thọ Nguyên tương ứng.
                    </p>
                  </div>
                  <span className="text-xl font-bold text-cyan-400">x{sliderRate.toFixed(1)}</span>
                </div>

                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min="1"
                    max="100"
                    step="0.5"
                    value={sliderRate}
                    onChange={(e) => setSliderRate(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                  <button
                    onClick={handleSetTimeRate}
                    disabled={actionLoading || sliderRate === aperture.time_rate}
                    className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition whitespace-nowrap"
                  >
                    Xác Nhận
                  </button>
                </div>



                {sliderRate > 30 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Cảnh báo: Đạo hữu đang tăng tốc dòng thời gian lên mức cao ({sliderRate}x). Điều này sẽ đẩy nhanh Kiếp nạn ập đến!
                    </span>
                  </div>
                )}
              </div> */}
            </div>

            {/* Time / Next Tribulation Year */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6 flex flex-col justify-between">
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center gap-2">
                  <Hourglass className="w-5 h-5 text-cyan-400" />
                  Mốc Khai Linh
                </h2>

                <div className="space-y-3">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">Số năm nội bộ đã trôi qua</span>
                    <span className="text-slate-200 font-semibold">{Math.floor(aperture.internal_years_passed)} năm</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">Mốc tai kiếp kế tiếp</span>
                    <span className="text-rose-400 font-semibold">
                      {player?.race === "cuong_thi" ? "Tử Khiếu (Ngưng trệ)" : (player?.rank ?? 0) >= 10 ? "Vĩnh Sinh (Bất diệt)" : `${Math.round(aperture.next_tribulation_year)} năm`}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">Tổng số kiếp nạn vượt qua</span>
                    <span className="text-emerald-400 font-semibold">{aperture.tribulation_count} lần</span>
                  </div>
                  {aperture.earth_calamity_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Địa Tai</span>
                      <span className="text-emerald-400 font-semibold">{aperture.earth_calamity_count} lần</span>
                    </div>
                  )}
                  {aperture.heavenly_tribulation_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Thiên Kiếp</span>
                      <span className="text-amber-400 font-semibold">{aperture.heavenly_tribulation_count} lần</span>
                    </div>
                  )}
                  {aperture.grand_tribulation_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Hạo Kiếp</span>
                      <span className="text-red-400 font-semibold">{aperture.grand_tribulation_count} lần</span>
                    </div>
                  )}
                  {aperture.myriad_tribulation_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Vạn Kiếp</span>
                      <span className="text-purple-400 font-semibold">{aperture.myriad_tribulation_count} lần</span>
                    </div>
                  )}
                  {aperture.chaos_calamity_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Hỗn Độn Đại Nạn</span>
                      <span className="text-orange-400 font-semibold">{aperture.chaos_calamity_count} lần</span>
                    </div>
                  )}
                </div>

                {/* Progress to next Tribulation */}
                <div className="space-y-2 pt-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Tiến độ tích kiếp lực</span>
                    <span className="text-amber-400 font-semibold">
                      {player?.race === "cuong_thi" ? "0.0% (Tử Khiếu)" : `${calculateTribulationProgress(aperture, player?.race).toFixed(1)}%`}
                    </span>
                  </div>
                  <div className="w-full bg-slate-950/80 h-2 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-amber-500"
                      style={{ width: `${calculateTribulationProgress(aperture, player?.race)}%` }}
                    />
                  </div>
                  <TribulationRealTimeInfo aperture={aperture} timeSpeedMultiplier={player?.time_speed_multiplier ?? 1} isCompact={false} />
                </div>
              </div>

              {aperture.state === "TRIBULATION_ACTIVE" ? (
                <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-center space-y-2">
                  <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto animate-bounce" />
                  <p className="text-sm text-rose-200 font-medium">
                    Một tai kiếp cuồng bạo đã ập đến! Mau chóng vào phòng thủ bảo vệ Tiên Khiếu.
                  </p>
                  <button
                    onClick={() => onOpenMap()}
                    className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm rounded-lg transition"
                  >
                    Vào Vượt Kiếp
                  </button>
                </div>
              ) : aperture.state === "TRIBULATION_PENDING" ? (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-center space-y-2">
                  <Hourglass className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm text-amber-200 font-medium">
                    Tai kiếp đang chờ. Vì đạo hữu vắng mặt, quái tai kiếp chưa xuất hiện để phá hoại — chúng sẽ giáng xuống khi bạn online. Trì hoãn quá 24 giờ sẽ làm giảm phần thưởng Đạo Ngân.
                  </p>
                </div>
              ) : (''
                // <div className="p-4 bg-slate-950/50 border border-slate-850 rounded-xl text-center">
                //   <Check className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                //   <p className="text-xs text-slate-400">
                //     Tiên Khiếu hòa bình. 1 giờ thực sẽ trôi qua {aperture.time_rate / 10} năm Tiên Khiếu.
                //   </p>
                // </div>
              )}
            </div>

            {/* World Gateway & Anchoring Card (Canon) */}
            <div className="col-span-1 md:col-span-3 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  <span className="text-xl">⛩️</span>
                  Môn Hộ Thế Giới & Địa Mạch Hạ Khiếu
                </h2>
                <div className="flex items-center gap-2">
                  {!aperture.is_placed ? (
                    <button
                      onClick={() => onOpenAnchor()}
                      className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-lg border border-emerald-400/40 transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>⛩️</span>
                      <span>Hạ Khiếu Mở Cổng</span>
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => onOpenPortal()}
                        className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Cấu Hình Môn Hộ</span>
                      </button>
                      <button
                        onClick={() => onOpenUnanchor()}
                        className="px-3.5 py-2 bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 text-white text-xs font-bold rounded-xl shadow-lg border border-rose-500/40 transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>⛩️</span>
                        <span>Thu Khiếu Về Thể</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!aperture.is_placed ? (
                <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-2 text-xs text-slate-300 leading-relaxed">
                  <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-amber-400" />
                    Quy Chuẩn Cổ Chân Nhân — Tiên Khiếu trên thân thể:
                  </p>
                  <p>
                    Hiện tại Tiên Khiếu đang nương tựa trong nhục thân Cổ Tiên. Trên bản đồ thế giới <strong>không tồn tại lối vào hay môn hộ độc lập</strong>. 
                    Khi ở trạng thái này, dòng sông Quang Âm chảy xiết với tốc độ <strong>x{aperture.time_rate}</strong> giúp sản xuất tài nguyên và tu luyện nhanh chóng, nhưng sẽ tiêu hao dần Thiên Địa Khí.
                  </p>
                  <p className="text-slate-400">
                    Thực hiện <strong>Hạ Khiếu</strong> sẽ neo Tiên Khiếu cắm rễ vào địa mạch hiện tại, mở Môn Hộ thế giới cho phép đồng đạo hoặc khách tiến vào, đồng thời nhục thân Cổ Tiên sẽ ở bên trong tọa trấn và liên tục nạp lại Thiên Địa Khí.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Tên Môn Hộ</div>
                    <div className="text-base font-bold text-amber-300 mt-1 truncate">
                      {portal?.name || "Môn Hộ Tiên Khiếu"}
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Tọa Lạc Ngoại Giới</div>
                    <div className="text-base font-bold text-cyan-300 mt-1 truncate">
                      {portal?.region_id || aperture.placed_region || "Địa Mạch"} ({portal?.x ?? aperture.placed_x ?? 500}, {portal?.y ?? aperture.placed_y ?? 500})
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Chính Sách Ra Vào</div>
                    <div className="text-base font-bold text-emerald-400 mt-1">
                      {portal?.access_policy === "OPEN" ? "🌐 Tự Do (Mở)" :
                       portal?.access_policy === "PARTY" ? "🛡️ Chỉ Tổ Đội" :
                       portal?.access_policy === "SECT" ? "🏛️ Chỉ Tông Môn" :
                       portal?.access_policy === "HIDDEN" ? "👁️ Ẩn Mật" : portal?.access_policy || "OPEN"}
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Tốc Độ Nạp Khí</div>
                    <div className="text-base font-bold text-emerald-300 mt-1 flex items-center gap-1">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      <span>+1% trần/phút</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Guest Matrix Card */}
            <div className="col-span-1 md:col-span-3 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                    <Users className="w-5 h-5 text-purple-400" />
                    Quản Lý Ngoại Khách & Trận Pháp Hộ Khiếu ({guests.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Kiểm soát những người đang hiện diện trong tiểu thế giới Tiên Khiếu. Thiết lập vai trò, ký Minh Ước Tín Đạo hoặc Trục Xuất.
                  </p>
                </div>
                <button
                  onClick={() => onOpenGuests()}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-xl border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Xem Chi Tiết & Phân Quyền</span>
                </button>
              </div>

              {guests.length === 0 ? (
                <div className="p-6 bg-slate-950/40 rounded-xl border border-slate-800/80 text-center space-y-1">
                  <p className="text-slate-400 text-xs font-medium">Hiện không có ngoại khách nào bên trong Tiên Khiếu.</p>
                  <p className="text-slate-500 text-[11px]">Khi Hạ Khiếu và mở Môn Hộ, cổ sư khác có thể bước vào thăm quan hoặc trợ trận độ kiếp.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="p-3">Cổ Sư</th>
                        <th className="p-3">Chuyển Số (Rank)</th>
                        <th className="p-3">Vai Trò Khiếu Vực</th>
                        <th className="p-3">Áp Lực Đạo Ngân</th>
                        <th className="p-3 text-right">Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {guests.map((g) => {
                        const guestRank = g.rank || 1;
                        const rankDiff = guestRank - rank;
                        const hasStress = rankDiff > 0;
                        const stressDamage = rankDiff * 250;

                        return (
                          <tr key={g.player_id} className="hover:bg-slate-850/40 transition">
                            <td className="p-3 font-bold text-slate-100 flex items-center gap-2">
                              <span>{guestRank >= 6 ? "🌟" : "👤"}</span>
                              <span>{g.username || g.player_id.substring(0, 8)}</span>
                            </td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                guestRank >= 6 ? "bg-amber-950 border border-amber-500/40 text-amber-300" : "bg-slate-800 text-slate-300"
                              }`}>
                                Rank {guestRank}
                              </span>
                            </td>
                            <td className="p-3">
                              <select
                                value={g.role}
                                onChange={async (e) => {
                                  await setGuestRole(g.player_id, e.target.value);
                                }}
                                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                              >
                                <option value="VISITOR">Khách Thường (VISITOR)</option>
                                <option value="ASSISTANT">Hộ Pháp Trợ Kiếp (ASSISTANT)</option>
                                <option value="PRISONER">Tù Nhân Phong Ấn (PRISONER)</option>
                              </select>
                            </td>
                            <td className="p-3">
                              {hasStress ? (
                                <span className="text-rose-400 font-semibold flex items-center gap-1" title="Cần yêu cầu khách áp chế khí tức hoặc ký Minh Ước">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                                  <span>+{stressDamage} HP/s</span>
                                </span>
                              ) : (
                                <span className="text-emerald-400 font-medium">Bình Thường</span>
                              )}
                            </td>
                            <td className="p-3 text-right space-x-2">
                              <button
                                onClick={() => onSelectContractGuest(g)}
                                className="px-2.5 py-1 bg-purple-900/50 hover:bg-purple-800/60 border border-purple-500/40 text-purple-300 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              >
                                Minh Ước
                              </button>
                              <button
                                onClick={async () => {
                                  await evictGuest(g.player_id);
                                }}
                                className="px-2.5 py-1 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              >
                                Trục Xuất
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

    </>
  );
}
