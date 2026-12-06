"use client";

import { useState } from "react";
import { Crosshair, Eye, Clock, Trash2, Coins, ShieldAlert } from "lucide-react";
import { useGameStore } from "@/store/useGameStore";
import { GameButton, GameCard, GameInput, GameBadge } from "@/components/ui";
import { formatNumber } from "@/lib/utils";

interface BountyBoardTabProps {
  actionLoading: boolean;
}

export function BountyBoardTab({ actionLoading }: BountyBoardTabProps) {
  const bountyOrders = useGameStore((s) => s.bountyOrders);
  const myBountyOrders = useGameStore((s) => s.myBountyOrders);
  const createBountyOrder = useGameStore((s) => s.createBountyOrder);
  const cancelBountyOrder = useGameStore((s) => s.cancelBountyOrder);

  const [filterType, setFilterType] = useState<"ALL" | "HUNT_PLAYER" | "SCOUT_TARGET">("ALL");
  const [bountyType, setBountyType] = useState<"HUNT_PLAYER" | "SCOUT_TARGET">("HUNT_PLAYER");
  const [targetUsername, setTargetUsername] = useState("");
  const [currency, setCurrency] = useState<"primeval" | "immortal">("primeval");
  const [rewardAmount, setRewardAmount] = useState<number>(500);
  const [durationHours, setDurationHours] = useState<number>(72);
  const [note, setNote] = useState("");

  const filteredOrders = bountyOrders.filter((o) =>
    filterType === "ALL" ? true : o.bounty_type === filterType
  );

  const feePreview = Math.round(rewardAmount * 0.04 * 1000) / 1000;
  const totalPreview = Math.round((rewardAmount + feePreview) * 1000) / 1000;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUsername.trim() || rewardAmount <= 0) return;
    const ok = await createBountyOrder({
      bountyType,
      targetUsername: targetUsername.trim(),
      currency,
      rewardAmount,
      durationHours,
      note: note.trim(),
    });
    if (ok) {
      setTargetUsername("");
      setNote("");
    }
  };

  return (
    <div className="space-y-6">
      {/* Form đăng đơn ủy thác mới */}
      <GameCard className="p-4 border-amber-500/30 bg-slate-900/70">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-amber-400" />
            Đăng Ủy Thác Ẩn Danh (Bảo Hoàng Thiên)
          </h3>
          <GameBadge variant="cooldown">Phí niêm yết 4% (không hoàn)</GameBadge>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Loại Ủy Thác</label>
            <div className="flex gap-2">
              <GameButton
                type="button"
                size="xs"
                variant={bountyType === "HUNT_PLAYER" ? "danger" : "ghost"}
                onClick={() => setBountyType("HUNT_PLAYER")}
                className="flex-1"
              >
                <Crosshair className="w-3.5 h-3.5 mr-1" /> Truy Sát PvP
              </GameButton>
              <GameButton
                type="button"
                size="xs"
                variant={bountyType === "SCOUT_TARGET" ? "primary" : "ghost"}
                onClick={() => setBountyType("SCOUT_TARGET")}
                className="flex-1"
              >
                <Eye className="w-3.5 h-3.5 mr-1" /> Trinh Sát
              </GameButton>
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Đạo Hiệu Mục Tiêu</label>
            <GameInput
              value={targetUsername}
              onChange={(e) => setTargetUsername(e.target.value)}
              placeholder="Nhập tên cổ sư/cổ tiên..."
              required
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tiền Tệ</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as "primeval" | "immortal")}
              className="w-full h-9 rounded-lg bg-slate-950/80 border border-slate-700 px-2.5 text-xs text-slate-100"
            >
              <option value="primeval">Nguyên Thạch</option>
              <option value="immortal">Tiên Nguyên Thạch</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tiền Thưởng</label>
            <GameInput
              type="number"
              min={currency === "primeval" ? 100 : 1}
              step="any"
              value={rewardAmount}
              onChange={(e) => setRewardAmount(Number(e.target.value) || 0)}
              required
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Thời Hạn (1–168 giờ)</label>
            <GameInput
              type="number"
              min={1}
              max={168}
              value={durationHours}
              onChange={(e) => setDurationHours(Math.min(168, Math.max(1, Number(e.target.value) || 72)))}
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Lời Nhắn Thần Niệm (tùy chọn)</label>
            <GameInput
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              placeholder="Ghi chú ẩn danh..."
            />
          </div>

          <div className="flex items-end">
            <GameButton
              type="submit"
              variant="primary"
              loading={actionLoading}
              className="w-full"
            >
              Khóa {formatNumber(totalPreview)} & Đăng
            </GameButton>
          </div>
        </form>
      </GameCard>

      {/* Bộ lọc & Danh sách bảng treo thưởng */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GameButton
              size="xs"
              variant={filterType === "ALL" ? "primary" : "ghost"}
              onClick={() => setFilterType("ALL")}
            >
              Tất Cả ({bountyOrders.length})
            </GameButton>
            <GameButton
              size="xs"
              variant={filterType === "HUNT_PLAYER" ? "danger" : "ghost"}
              onClick={() => setFilterType("HUNT_PLAYER")}
            >
              Truy Sát ({bountyOrders.filter((o) => o.bounty_type === "HUNT_PLAYER").length})
            </GameButton>
            <GameButton
              size="xs"
              variant={filterType === "SCOUT_TARGET" ? "primary" : "ghost"}
              onClick={() => setFilterType("SCOUT_TARGET")}
            >
              Trinh Sát ({bountyOrders.filter((o) => o.bounty_type === "SCOUT_TARGET").length})
            </GameButton>
          </div>
          <span className="text-xs text-slate-400">
            Tự động nghiệm thu khi hạ gục PvP hoặc Suy Diễn đạt mức Toàn Phần
          </span>
        </div>

        {filteredOrders.length === 0 ? (
          <GameCard className="p-6 text-center text-sm text-slate-400">
            Hiện chưa có đơn ủy thác nào đang mở trên Bảo Hoàng Thiên.
          </GameCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredOrders.map((order) => (
              <GameCard key={order.id} className="p-3.5 border-slate-700/60 bg-slate-900/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GameBadge variant={order.bounty_type === "HUNT_PLAYER" ? "vital" : "equipped"}>
                      {order.bounty_type === "HUNT_PLAYER" ? "Truy Sát" : "Trinh Sát"}
                    </GameBadge>
                    <span className="text-xs text-slate-400">{order.alias}</span>
                  </div>
                  <span className="text-xs font-semibold text-amber-300 flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" />
                    {formatNumber(order.reward_amount)}{" "}
                    {order.currency === "immortal" ? "Tiên Thạch" : "Nguyên Thạch"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-100">
                    Mục tiêu: <span className="text-rose-300">{order.target_username}</span> (Rank {order.target_rank})
                  </span>
                  {order.target_sat_khi >= 3 && (
                    <GameBadge variant="vital" className="text-[10px]">
                      <ShieldAlert className="w-3 h-3 mr-0.5" /> Sát Khí {order.target_sat_khi} (Miễn giới hạn Rank)
                    </GameBadge>
                  )}
                </div>

                {order.note && (
                  <p className="text-xs text-slate-300 italic bg-slate-950/50 rounded px-2 py-1">
                    &ldquo;{order.note}&rdquo;
                  </p>
                )}

                <div className="flex items-center justify-between pt-1 text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Hết hạn: {new Date(order.expires_at).toLocaleString("vi-VN")}
                  </span>
                  {order.is_mine && (
                    <GameButton
                      size="xs"
                      variant="ghost"
                      onClick={() => cancelBountyOrder(order.id)}
                      loading={actionLoading}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-400" /> Hủy Đơn
                    </GameButton>
                  )}
                </div>
              </GameCard>
            ))}
          </div>
        )}
      </div>

      {/* Đơn của tôi */}
      {myBountyOrders.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Lịch Sử Ủy Thác Của Bạn ({myBountyOrders.length})
          </h4>
          <div className="space-y-1.5">
            {myBountyOrders.slice(0, 10).map((order) => (
              <div
                key={order.id}
                className="flex items-center justify-between rounded-lg bg-slate-950/60 border border-slate-800 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <GameBadge variant={order.status === "COMPLETED" ? "approval" : order.status === "ACTIVE" ? "cooldown" : "default"}>
                    {order.status}
                  </GameBadge>
                  <span className="text-slate-200">{order.alias}</span>
                  <span className="text-slate-400">→ {order.target_username}</span>
                </div>
                <span className="text-amber-300">
                  {formatNumber(order.reward_amount)} {order.currency === "immortal" ? "TT" : "NT"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
