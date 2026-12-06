"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Gem, ShoppingBag, QrCode, RefreshCw, ShieldCheck, Gift, Lock, ArrowLeftRight, Coins, Sparkles, Maximize2, Scale, FileText } from "lucide-react";
import { LegalModal, LegalDocType } from "@/components/legal/LegalModal";
import { PremiumWallet, WalletBalance } from "./PremiumWallet";
import { useGameStore } from "@/store/useGameStore";
import { GamePanel, GameTabs, GameButton, GameCard } from "@/components/ui";
import { authFetch } from "@/lib/auth";
import { formatNumber } from "@/lib/utils";
// UI migrated to shared components
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8080";

interface TopupPackage {
  id: string;
  name: string;
  amountVnd: number;
  jadeAmount: number;
}

interface TopupOrder {
  orderCode: number;
  amountVnd: number;
  jadeAmount: number;
  checkoutUrl: string;
  qrCode: string;
  status: string;
}

interface Reward {
  currency?: string;
  amount?: number;
  itemId?: string;
  itemName?: string;
  quantity?: number;
  note?: string;
}

interface ShopPackage {
  id: string;
  name: string;
  priceJade: number;
  rewards: Reward[];
  requirements?: { minRank?: number; minSubRank?: number };
  limit: { count: number; period: string };
  description: string;
  remainingPurchaseCount?: number;
}

interface PremiumStoreViewProps {
  // Legacy entry points still request the topup/packages tabs. Only "exchange"
  // is currently enabled, so any requested tab renders exchange.
  defaultTab?: "topup" | "packages" | "exchange";
  successMode?: boolean;
}

export const PremiumStoreView: React.FC<PremiumStoreViewProps> = ({
  successMode = false,
}) => {
  const [activeTab, setActiveTab] = useState<"exchange">("exchange");
  const [wallet, setWallet] = useState<WalletBalance | null>(null);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalDocType, setLegalDocType] = useState<LegalDocType>("PAYMENT");

  // Topup State
  const [topupPackages, setTopupPackages] = useState<TopupPackage[]>([]);
  const [order, setOrder] = useState<TopupOrder | null>(null);
  const [topupMessage, setTopupMessage] = useState<string | null>(null);
  const [loadingPackage, setLoadingPackage] = useState<string | null>(null);

  // Premium Shop State
  const [shopPackages, setShopPackages] = useState<ShopPackage[]>([]);
  const [shopMessage, setShopMessage] = useState<string | null>(null);
  const [buyingPackage, setBuyingPackage] = useState<string | null>(null);

  // Exchange State
  const [exchangeMessage, setExchangeMessage] = useState<string | null>(null);
  const [exchangeError, setExchangeError] = useState(false);
  const [immortalToPrimevalAmount, setImmortalToPrimevalAmount] = useState("");
  const [primevalToImmortalAmount, setPrimevalToImmortalAmount] = useState("");
  const [exchanging, setExchanging] = useState<string | null>(null);
  const [walletRefreshKey, setWalletRefreshKey] = useState(0);



  const orderCodeFromUrl = useMemo(
    () => (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("orderCode") : null),
    []
  );

  // Fetch Topup Packages
  useEffect(() => {
    authFetch(`${BACKEND_URL}/api/topup/packages`, { credentials: "include" })
      .then((res) => res.json())
      .then(setTopupPackages)
      .catch(() => setTopupMessage("Không tải được danh sách gói nạp."));
  }, []);

  // Fetch Shop Packages
  const fetchShopPackages = useCallback(async () => {
    const response = await authFetch(`${BACKEND_URL}/api/shop/packages`, { credentials: "include" });
    if (response.ok) setShopPackages(await response.json());
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchShopPackages();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchShopPackages]);

  // Refresh Order Status
  const refreshOrder = useCallback(
    async (code = order?.orderCode || orderCodeFromUrl) => {
      if (!code) return;
      const response = await authFetch(`${BACKEND_URL}/api/topup/orders/${code}`, { credentials: "include" });
      if (response.ok) {
        setOrder(await response.json());
        setTopupMessage(null);
      } else {
        setTopupMessage("Không tìm thấy đơn nạp hoặc đạo hữu không sở hữu đơn này.");
      }
    },
    [order?.orderCode, orderCodeFromUrl]
  );

  useEffect(() => {
    if (!successMode || !orderCodeFromUrl) return;
    setActiveTab("exchange");
    const timer = window.setTimeout(() => {
      void refreshOrder(orderCodeFromUrl);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [successMode, orderCodeFromUrl, refreshOrder]);

  // Create payOS order
  const createOrder = async (packageId: string) => {
    setTopupMessage("Chức năng nạp tiền hiện đang tạm ngưng.");
    return;
  };

  // Buy Premium Package
  const buyPackage = async (packageId: string) => {
    setBuyingPackage(packageId);
    setShopMessage(null);
    try {
      const response = await authFetch(`${BACKEND_URL}/api/shop/buy-package`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Mua gói thất bại");
      setWallet(data.wallet);
      if (data.player) {
        useGameStore.getState().setPlayerFromServer(data.player);
      }
      setShopMessage("Mua gói thành công, phần thưởng đã nhập kho.");
      await fetchShopPackages();
    } catch (err) {
      setShopMessage(err instanceof Error ? err.message : "Mua gói thất bại");
    } finally {
      setBuyingPackage(null);
    }
  };

  // Exchange Tiên Nguyên Thạch ↔ Nguyên Thạch
  const exchangeStones = async (currency: "PRIMEVAL_STONE" | "IMMORTAL_ESSENCE_STONE", amount: number) => {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      setExchangeError(true);
      setExchangeMessage("Số lượng không hợp lệ");
      return;
    }
    const sourceLabel = currency === "IMMORTAL_ESSENCE_STONE" ? "Tiên Nguyên Thạch" : "Nguyên Thạch";
    const targetLabel = currency === "IMMORTAL_ESSENCE_STONE" ? "Nguyên Thạch" : "Tiên Nguyên Thạch";
    const gain = currency === "IMMORTAL_ESSENCE_STONE" ? amount * 100 : Math.floor(amount / 100000);
    const confirmed = await useGameStore.getState().showConfirm(
      `Đạo hữu xác nhận đổi ${amount.toLocaleString()} ${sourceLabel} thành ${gain.toLocaleString()} ${targetLabel}?`,
      { confirmText: "Xác nhận đổi", cancelText: "Hủy bỏ" }
    );
    if (!confirmed) return;
    setExchanging(currency);
    setExchangeMessage(null);
    setExchangeError(false);
    try {
      const response = await authFetch(`${BACKEND_URL}/api/shop/exchange`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currency, amount }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Đổi đá thất bại");
      setWallet(data.wallet);
      if (data.player) {
        useGameStore.getState().setPlayerFromServer(data.player);
      }
      setWalletRefreshKey((k) => k + 1);
      setExchangeMessage(`Đổi thành công ${amount.toLocaleString()} ${sourceLabel} → ${gain.toLocaleString()} ${targetLabel}.`);
      setExchangeError(false);
      setImmortalToPrimevalAmount("");
      setPrimevalToImmortalAmount("");
    } catch (err) {
      setExchangeError(true);
      setExchangeMessage(err instanceof Error ? err.message : "Đổi đá thất bại");
    } finally {
      setExchanging(null);
    }
  };

  const rewardText = (reward: Reward) => {
    if (reward.currency) {
      const label =
        reward.currency === "IMMORTAL_JADE"
          ? "Tiên Ngọc"
          : reward.currency === "IMMORTAL_ESSENCE_STONE"
          ? "Tiên Nguyên Thạch"
          : "Nguyên Thạch";
      return `+${Number(reward.amount || 0).toLocaleString()} ${label}`;
    }
    return `${reward.itemName || reward.itemId} x${reward.quantity || 1}`;
  };

  return (
    <GamePanel variant="default" className="mx-auto w-full space-y-6 rounded-3xl border border-zinc-800 bg-zinc-950/70 p-3 sm:p-6 shadow-2xl backdrop-blur-md">
      {/* Header & Wallet */}
      <div className="flex flex-col gap-4 border-b border-zinc-850 pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-bold text-zinc-100 flex items-center gap-2">
            🏛️ Cát Bảo Các
          </h2>
          <p className="mt-1 text-xs text-zinc-400 font-mono">
            Tiên nhân bảo các — Đổi Nguyên Thạch và Tiên Nguyên Thạch theo tỷ giá.
          </p>
        </div>
        <PremiumWallet compact onLoaded={setWallet} refreshKey={walletRefreshKey} />
      </div>

      {/* Tabs Switcher */}
      <GameTabs
        items={[
          // { id: "packages", label: "Gói Tu Luyện", icon: <ShoppingBag className="h-4 w-4" />, disabled: false },
          // { id: "topup", label: "Nạp Tiên Ngọc", icon: <Gem className="h-4 w-4" />, disabled: true },
          { id: "exchange", label: "Đổi Đá", icon: <ArrowLeftRight className="h-4 w-4" />, disabled: false },
        ]}
        activeId={activeTab}
        onChange={(id) => {
          setActiveTab(id as ApiResponseData);
          if (id === "packages") setShopMessage(null);
          else if (id === "topup") setTopupMessage(null);
          else if (id === "exchange") setExchangeMessage(null);
        }}
        variant="pills"
        size="sm"
        scrollable={true}
        fullWidth={false}
      >
      </GameTabs>

      {/* Tab 1: Gói Tu Luyện */}
      {/* {activeTab === "packages" && (
        <div className="space-y-6">
          {shopMessage && (
            <div className="rounded-2xl border border-violet-700/40 bg-violet-950/30 p-3 text-sm text-violet-100 font-mono">
              {shopMessage}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {shopPackages.map((pkg) => {
              const remaining = pkg.remainingPurchaseCount ?? pkg.limit.count;
              const canAfford = (wallet?.immortalJade ?? 0) >= pkg.priceJade;
              const blocked = remaining <= 0 || !canAfford;
              return (
                <div
                  key={pkg.id}
                  className="rounded-2xl border border-zinc-900 bg-zinc-950/60 p-5 hover:border-violet-600/30 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] text-left flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-serif text-lg font-bold text-zinc-100">{pkg.name}</h3>
                        <p className="mt-1 text-xs text-zinc-500">{pkg.description}</p>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl border border-emerald-700/40 bg-emerald-950/30 px-3 py-1.5 text-sm font-bold text-emerald-300">
                        <Gem className="h-4 w-4" /> {pkg.priceJade}
                      </div>
                    </div>

                    <div className="mt-4 space-y-2">
                      {pkg.rewards.map((reward, index) => (
                        <div
                          key={`${pkg.id}-${index}`}
                          className="flex items-center gap-2 rounded-xl bg-zinc-900/50 px-3 py-2 text-xs text-zinc-300 font-mono"
                        >
                          <Gift className="h-4 w-4 text-amber-300" /> {rewardText(reward)}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mt-4 flex flex-wrap gap-2 text-[10px] text-zinc-500 font-mono">
                      <span className="rounded-lg border border-zinc-900 px-2 py-0.5">
                        Giới hạn: {pkg.limit.count}/{pkg.limit.period}
                      </span>
                      <span className="rounded-lg border border-zinc-900 px-2 py-0.5">Còn: {remaining} lượt</span>
                    </div>

                    <button
                      disabled={blocked || buyingPackage === pkg.id}
                      onClick={() => buyPackage(pkg.id)}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-650 hover:bg-violet-650 px-4 py-2 text-xs font-mono font-bold text-white disabled:bg-zinc-900 disabled:text-zinc-650 transition-colors"
                    >
                      {blocked ? <Lock className="h-3.5 w-3.5" /> : <ShoppingBag className="h-3.5 w-3.5" />}
                      {remaining <= 0
                        ? "Đã hết lượt mua"
                        : !canAfford
                        ? "Không đủ Tiên Ngọc"
                        : buyingPackage === pkg.id
                        ? "Đang mua..."
                        : "Mua gói phúc lợi"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 2: Nạp Tiên Ngọc */}
      {/* {activeTab === "topup" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-amber-700/40 bg-amber-950/30 p-3 text-sm text-amber-200 font-mono">
            ⚠️ Chức năng nạp tiền hiện đang tạm ngưng bảo trì.
          </div>
          {topupMessage && (
            <div className="rounded-2xl border border-red-700/40 bg-red-950/30 p-3 text-sm text-red-200 font-mono">
              {topupMessage}
            </div>
          )}

          {successMode && (
            <div className="rounded-2xl border border-amber-700/40 bg-amber-950/20 p-4 text-xs text-amber-100 font-mono space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                <ShieldCheck className="h-4 w-4 text-amber-400" /> Đang xác minh thanh toán
              </div>
              <p className="text-zinc-400 leading-relaxed">
                Sau khi chuyển khoản thành công, payOS cần vài giây để đồng bộ trạng thái qua webhook. Hãy nhấn làm mới để cập nhật số dư.
              </p>
              <button
                onClick={() => refreshOrder()}
                className="flex items-center gap-2 rounded-xl border border-amber-600/40 px-3 py-2 text-xs text-amber-200 hover:bg-amber-900/30"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Làm mới trạng thái đơn nạp
              </button>
            </div>
          )}

          {order && (
            <div className="grid gap-3 rounded-2xl border border-emerald-700/30 bg-emerald-950/20 p-4 text-xs font-mono text-left md:grid-cols-2">
              <div>
                <b>Mã đơn:</b> {order.orderCode}
              </div>
              <div>
                <b>Trạng thái đơn:</b>{" "}
                <span className={order.status === "PAID" ? "text-emerald-300 font-bold" : "text-amber-300"}>
                  {order.status === "PAID" ? "ĐÃ THANH TOÁN" : "CHỜ THANH TOÁN"}
                </span>
              </div>
              <div>
                <b>Số tiền VND:</b> {order.amountVnd.toLocaleString()} VND
              </div>
              <div>
                <b>Tiên Ngọc nhận được:</b> +{order.jadeAmount.toLocaleString()}
              </div>
              {order.checkoutUrl && (
                <a className="text-emerald-300 underline font-bold" href={order.checkoutUrl} target="_blank" rel="noreferrer">
                  Mở cổng thanh toán
                </a>
              )}
              {order.qrCode && (
                <div className="flex items-center gap-2 text-zinc-400">
                  <QrCode className="h-4 w-4" /> QR payload đã sẵn sàng trên trang checkout.
                </div>
              )}
            </div>
          )}

          {!successMode && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {topupPackages?.map((pkg) => (
                <div
                  key={pkg.id}
                  className="rounded-2xl border border-zinc-900 bg-zinc-950/60 p-5 hover:border-emerald-600/30 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] text-left flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-serif text-lg font-bold text-zinc-100">{pkg.name}</h3>
                      <Gem className="h-5 w-5 text-emerald-400" />
                    </div>
                    <div className="mt-4 text-3xl font-black text-emerald-300 font-mono">
                      {pkg.jadeAmount.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">Tiên Ngọc</div>
                    <div className="mt-3 font-mono text-amber-300 text-sm font-bold">
                      {pkg.amountVnd.toLocaleString()} VND
                    </div>
                  </div>
                  <button
                    disabled={true}
                    onClick={() => createOrder(pkg.id)}
                    className="mt-5 w-full rounded-xl bg-zinc-800 px-4 py-2 text-xs font-mono font-bold text-zinc-500 cursor-not-allowed opacity-60 transition-colors"
                  >
                    Tạm ngưng nạp
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Đổi Đá */}
      {activeTab === "exchange" && (
        <div className="space-y-6">
          {exchangeMessage && (
            <div
              className={`rounded-2xl border p-3 text-sm font-mono ${
                exchangeError
                  ? "border-red-700/40 bg-red-950/30 text-red-200"
                  : "border-emerald-700/40 bg-emerald-950/30 text-emerald-200"
              }`}
            >
              {exchangeMessage}
            </div>
          )}

          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/50 p-3.5 sm:p-4 text-[11px] sm:text-xs font-mono text-zinc-300 space-y-2">
            <div className="font-bold text-zinc-100 text-sm">Tỷ giá hối đoái</div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-flex items-center gap-1 text-violet-300 whitespace-nowrap">
                <Sparkles className="h-3.5 w-3.5 shrink-0" /> 1 Tiên Nguyên Thạch
              </span>
              <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
              <span className="inline-flex items-center gap-1 text-amber-300 whitespace-nowrap">
                <Coins className="h-3.5 w-3.5 shrink-0" /> 100 Nguyên Thạch
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-flex items-center gap-1 text-amber-300 whitespace-nowrap">
                <Coins className="h-3.5 w-3.5 shrink-0" /> 100.000 Nguyên Thạch
              </span>
              <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
              <span className="inline-flex items-center gap-1 text-violet-300 whitespace-nowrap">
                <Sparkles className="h-3.5 w-3.5 shrink-0" /> 1 Tiên Nguyên Thạch
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ExchangePanel
              title="Đổi Tiên Nguyên Thạch → Nguyên Thạch"
              subtitle="1 Tiên Nguyên Thạch = 100 Nguyên Thạch"
              sourceLabel="Tiên Nguyên Thạch"
              targetLabel="Nguyên Thạch"
              sourceIcon={<Sparkles className="h-3.5 w-3.5 text-violet-300" />}
              targetIcon={<Coins className="h-3.5 w-3.5 text-amber-300" />}
              sourceBalance={wallet?.immortalEssenceStone ?? 0}
              amount={immortalToPrimevalAmount}
              onAmountChange={setImmortalToPrimevalAmount}
              onMax={() => setImmortalToPrimevalAmount(String(wallet?.immortalEssenceStone ?? 0))}
              preview={() => {
                const n = Number(immortalToPrimevalAmount);
                return Number.isInteger(n) && n > 0 ? `+${(n * 100).toLocaleString()} Nguyên Thạch` : "—";
              }}
              canExchange={(() => {
                const n = Number(immortalToPrimevalAmount);
                return Number.isInteger(n) && n > 0 && n <= (wallet?.immortalEssenceStone ?? 0);
              })()}
              blockReason={Number(immortalToPrimevalAmount) > (wallet?.immortalEssenceStone ?? 0) ? "Không đủ Tiên Nguyên Thạch" : undefined}
              isExchanging={exchanging === "IMMORTAL_ESSENCE_STONE"}
              onExchange={() => exchangeStones("IMMORTAL_ESSENCE_STONE", Number(immortalToPrimevalAmount))}
              buttonClass="bg-violet-650 hover:bg-violet-650"
            />

            <ExchangePanel
              title="Đổi Nguyên Thạch → Tiên Nguyên Thạch"
              subtitle="100.000 Nguyên Thạch = 1 Tiên Nguyên Thạch"
              sourceLabel="Nguyên Thạch"
              targetLabel="Tiên Nguyên Thạch"
              sourceIcon={<Coins className="h-3.5 w-3.5 text-amber-300" />}
              targetIcon={<Sparkles className="h-3.5 w-3.5 text-violet-300" />}
              sourceBalance={wallet?.primevalStone ?? 0}
              amount={primevalToImmortalAmount}
              onAmountChange={setPrimevalToImmortalAmount}
              onMax={() =>
                setPrimevalToImmortalAmount(String(Math.floor((wallet?.primevalStone ?? 0) / 100000) * 100000))
              }
              preview={() => {
                const n = Number(primevalToImmortalAmount);
                return Number.isInteger(n) && n > 0 && n % 100000 === 0
                  ? `+${(n / 100000).toLocaleString()} Tiên Nguyên Thạch`
                  : "—";
              }}
              canExchange={(() => {
                const n = Number(primevalToImmortalAmount);
                return Number.isInteger(n) && n > 0 && n <= (wallet?.primevalStone ?? 0) && n % 100000 === 0;
              })()}
              blockReason={
                Number(primevalToImmortalAmount) > (wallet?.primevalStone ?? 0)
                  ? "Không đủ Nguyên Thạch"
                  : Number(primevalToImmortalAmount) % 100000 !== 0
                  ? "Phải là bội số của 100.000"
                  : undefined
              }
              isExchanging={exchanging === "PRIMEVAL_STONE"}
              onExchange={() => exchangeStones("PRIMEVAL_STONE", Number(primevalToImmortalAmount))}
              buttonClass="bg-amber-600 hover:bg-amber-500"
            />
          </div>
        </div>
      )}

      {/* Legal & Payment Disclaimer Banner */}
      <div className="rounded-2xl border border-amber-900/40 bg-amber-950/20 p-4 text-xs text-zinc-300 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-amber-900/30 pb-2">
          <div className="flex items-center gap-2 text-amber-400 font-serif font-bold text-sm">
            <Scale className="h-4 w-4 shrink-0 text-amber-500" />
            <span>Quy Chế Nạp Tiền & Tuyên Bố Bản Quyền</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLegalDocType("PAYMENT");
              setLegalModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 font-serif text-xs transition-colors cursor-pointer self-start sm:self-auto"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Xem Chi Tiết Quy Chế</span>
          </button>
        </div>
        <div className="text-[11px] leading-relaxed text-zinc-400 space-y-1">
          <p>• <b>Ủng hộ máy chủ:</b> Các khoản nạp qua PayOS là sự đóng góp tự nguyện duy trì hạ tầng server, <b>không hoàn lại tiền mặt</b>.</p>
          <p>• <b>Bảo lưu Alpha:</b> Cam kết bảo lưu 100% số lượng Ngọc nếu hệ thống cần reset dữ liệu trong giai đoạn thử nghiệm Alpha.</p>
          <p>• <b>Cấm RMT:</b> Vật phẩm và tiền tệ chỉ phục vụ giải trí trong game, nghiêm cấm mua bán quy đổi ra tiền thật (Nghị định 147/2024/NĐ-CP).</p>
          <p>• <b>Bản quyền:</b> Sản phẩm sáng tạo độc lập của người hâm mộ (Fan-game Fair-Use) từ tiểu thuyết <i>"Cổ Chân Nhân"</i>.</p>
        </div>
      </div>

      <LegalModal
        isOpen={legalModalOpen}
        initialTab={legalDocType}
        onClose={() => setLegalModalOpen(false)}
      />
    </GamePanel>
  );
};

interface ExchangePanelProps {
  title: string;
  subtitle: string;
  sourceLabel: string;
  targetLabel: string;
  sourceIcon: React.ReactNode;
  targetIcon: React.ReactNode;
  sourceBalance: number;
  amount: string;
  onAmountChange: (value: string) => void;
  onMax: () => void;
  preview: () => string;
  canExchange: boolean;
  blockReason?: string;
  isExchanging: boolean;
  onExchange: () => void;
  buttonClass: string;
}

const ExchangePanel: React.FC<ExchangePanelProps> = ({
  title,
  subtitle,
  sourceLabel,
  targetLabel,
  sourceIcon,
  targetIcon,
  sourceBalance,
  amount,
  onAmountChange,
  onMax,
  preview,
  canExchange,
  blockReason,
  isExchanging,
  onExchange,
  buttonClass,
}) => (
  <div className="rounded-2xl border border-zinc-900 bg-zinc-950/60 p-5 hover:border-amber-600/30 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] text-left flex flex-col justify-between">
    <div>
      <h3 className="font-serif text-lg font-bold text-zinc-100">{title}</h3>
      <p className="mt-1 text-xs text-zinc-400 font-mono">{subtitle}</p>

      <div className="mt-4 space-y-3 rounded-xl bg-zinc-900/50 p-3">
        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400 font-mono uppercase tracking-wider">
            <span className="flex items-center gap-1.5">
              {sourceIcon} {sourceLabel}
            </span>
            <span>
              Sở hữu: <b className="text-zinc-300">{formatNumber(sourceBalance, 0)}</b>
            </span>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              placeholder="0"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-sm font-mono text-zinc-100 outline-none focus:border-amber-500/40"
            />
            <button
              onClick={onMax}
              disabled={sourceBalance <= 0}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-mono font-bold text-amber-300 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" /> MAX
            </button>
          </div>
        </div>

      <div className="flex items-center justify-center text-zinc-600">
          <ArrowLeftRight className="h-4 w-4" />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400 font-mono uppercase tracking-wider">
            <span className="flex items-center gap-1.5">
              {targetIcon} {targetLabel}
            </span>
            <span>Nhận</span>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-sm font-mono text-emerald-300">
            {preview()}
          </div>
        </div>
      </div>
    </div>

    <button
      disabled={!canExchange || isExchanging}
      onClick={onExchange}
      className={`mt-4 flex w-full items-center justify-center gap-2 rounded-xl ${buttonClass} px-4 py-2 text-xs font-mono font-bold text-white disabled:bg-zinc-900 disabled:text-zinc-600 transition-colors`}
    >
      {isExchanging ? "Đang đổi..." : !canExchange ? blockReason || "Nhập số lượng" : "Xác nhận đổi"}
    </button>
  </div>
);
