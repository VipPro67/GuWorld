"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useShallow } from "zustand/react/shallow";
import { useGameStore } from "@/store/useGameStore";
import { useUIStore } from "@/store/useUIStore";
import { Registration } from "@/components/Registration";
import { OnboardingModal } from "@/components/OnboardingModal";
import { LevelZeroView } from "@/components/LevelZeroView";
import { Sparkles, Handshake, Store, HelpCircle, LogOut, Compass, Gem, Swords, ShieldCheck } from "@/lib/icons";
import { FeatureViewShell } from "@/components/FeatureViewShell";
import { GameModal } from "@/components/ui/GameModal";
import { LegalModal, LegalDocType } from "@/components/legal/LegalModal";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { PlaytimeWarningModal } from "@/components/legal/PlaytimeWarningModal";
import { AccountDeletionModal } from "@/components/legal/AccountDeletionModal";
import { usePlaytimeWarning } from "@/hooks/usePlaytimeWarning";
import { GlobalChatOverlay } from "@/components/GlobalChatOverlay";
import { NotificationBell } from "@/components/NotificationBell";
import { RespawnChoiceModal } from "@/components/RespawnChoiceModal";
import { MaintenanceView } from "@/components/MaintenanceView";
import { PlayerProfileModal } from "@/components/PlayerProfileModal";
import { DivinationModal } from "@/components/DivinationModal";
import { TrackingRadarDrawer } from "@/components/TrackingRadarDrawer";
import { TradeRoomModal } from "@/components/TradeRoomModal";
import { GameLoadingScreen } from "@/components/GameLoadingScreen";
import { ClearCacheButton } from "@/components/ClearCacheModal";
import { installPlayerLifecycleReconciliation } from "@/lib/player-reconciliation";
import { APERTURE_NOTICE_VERSION, updateUiPreferences } from "@/lib/ui-preferences";
import { uiRealtimeManager } from "@/lib/realtime/UIRealtimeManager";
import { installHttpFallbackPolling } from "@/lib/http-fallback";

const subscribeConnection = (notify: () => void) => uiRealtimeManager.onConnectionChange(notify);
const getConnection = () => uiRealtimeManager.getConnectionState();
const getServerConnection = () => "disconnected" as const;

const Aperture = dynamic(() => import("@/components/Aperture").then(m => m.Aperture), { ssr: false });
const GuInventory = dynamic(() => import("@/components/GuInventory").then(m => m.GuInventory), { ssr: false });
const RefiningFurnace = dynamic(() => import("@/components/RefiningFurnace").then(m => m.RefiningFurnace), { ssr: false });
const RefineSessionPanel = dynamic(() => import("@/components/RefineSessionPanel").then(m => m.RefineSessionPanel), { ssr: false });
const CaravanShop = dynamic(() => import("@/components/CaravanShop").then(m => m.CaravanShop), { ssr: false });
const MerchantTradeView = dynamic(() => import("@/components/MerchantTradeView").then(m => m.MerchantTradeView), { ssr: false });
const PremiumStoreView = dynamic(() => import("@/components/PremiumStoreView").then(m => m.PremiumStoreView), { ssr: false });
const BaoHoangMarket = dynamic(() => import("@/components/BaoHoangMarket").then(m => m.BaoHoangMarket), { ssr: false });
const ArenaView = dynamic(() => import("@/components/ArenaView").then(m => m.ArenaView), { ssr: false });
const InfiniteTowerView = dynamic(() => import("@/components/InfiniteTowerView").then(m => m.InfiniteTowerView), { ssr: false });
const DeathArenaView = dynamic(() => import("@/components/DeathArena/DeathArenaView"), { ssr: false });
const MartialArenaView = dynamic(() => import("@/components/MartialArena/MartialArenaView"), { ssr: false });
const EntertainmentPanel = dynamic(() => import("@/components/EntertainmentPanel").then(m => m.EntertainmentPanel), { ssr: false });
const AchievementsPanel = dynamic(() => import("@/components/AchievementsPanel"), { ssr: false });
const ImmortalApertureView = dynamic(() => import("@/components/ImmortalApertureView").then(m => m.ImmortalApertureView), { ssr: false });
const DungeonView = dynamic(() => import("@/components/DungeonView").then(m => m.DungeonView), { ssr: false });
const DreamRealmView = dynamic(() => import("@/components/DreamRealmView").then(m => m.DreamRealmView), { ssr: false });
const PetPanel = dynamic(() => import("@/components/PetPanel").then(m => m.PetPanel), { ssr: false });
const SectView = dynamic(() => import("@/components/SectView").then(m => m.SectView), { ssr: false });
const PartyView = dynamic(() => import("@/components/PartyView").then(m => m.PartyView), { ssr: false });
const CombatHistoryView = dynamic(() => import("@/components/CombatHistoryView").then(m => m.CombatHistoryView), { ssr: false });
const CombatScreen = dynamic(() => import("@/components/CombatScreen").then(m => m.CombatScreen), { ssr: false });
const FeedbackView = dynamic(() => import("@/components/FeedbackView").then(m => m.FeedbackView), { ssr: false });
const AuditLogsView = dynamic(() => import("@/components/AuditLogsView").then(m => m.AuditLogsView), { ssr: false });
const LeaderboardView = dynamic(() => import("@/components/LeaderboardView").then(m => m.LeaderboardView), { ssr: false });
const TrainingRoom = dynamic(() => import("@/components/TrainingRoom").then(m => m.TrainingRoom), { ssr: false });
const UtilitiesView = dynamic(() => import("@/components/UtilitiesView").then(m => m.UtilitiesView), { ssr: false });
const ExplorationMap = dynamic(() => import("@/components/ExplorationMap").then(m => m.ExplorationMap), { ssr: false });
const LobbyView = dynamic(() => import("@/components/LobbyView").then(m => m.LobbyView), { ssr: false });

export default function Home() {
  const router = useRouter();
  const [worldConnected, setWorldConnected] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalDocType, setLegalDocType] = useState<LegalDocType>("TOS");
  const [accountDeletionOpen, setAccountDeletionOpen] = useState(false);
  const connection = useSyncExternalStore(subscribeConnection, getConnection, getServerConnection);
  const [
    player,
    isLoading,
    actionLoading,
    error,
    login,
    register,
    sendOTP,
    completeOnboarding,
    completeTutorial,
    fetchPlayerStatus,
    initializeSession,
    reconcilePlayer,
    feedGu,
    feedGuGroup,
    feedAllGu,
    clearError,
    guDictionary,
    itemDictionary,
    fetchDictionary,
    refineGu,
    buyShopItem,
    sellShopItem,
    sellShopItemsBulk,
    equipGu,
    updateGuStatus,
    useItem,
    useItems,
    setVitalGu,
    useGu,
    useSupportGu,
    useGus,
    dropGu,
    dropGus,
    marketplaceListings,
    fetchMarketplaceListings,
    createMarketplaceListing,
    placeMarketplaceBid,
    cancelMarketplaceListing,
    buyMarketplaceListing,
    inspectedProfile,
    activeTrade,
    subscribeTradeEvents,
    unsubscribeTradeEvents,
    acceptTrade,
    declineTrade,
    cancelTrade,
    playerPets,
    monsterDictionary,
    dictionaryLoaded,
    dictionaryError,
  ] = useGameStore(
    useShallow((state) => [
      state.player,
      state.isLoading,
      state.actionLoading,
      state.error,
      state.login,
      state.register,
      state.sendOTP,
      state.completeOnboarding,
      state.completeTutorial,
      state.fetchPlayerStatus,
      state.initializeSession,
      state.reconcilePlayer,
      state.feedGu,
      state.feedGuGroup,
      state.feedAllGu,
      state.clearError,
      state.guDictionary,
      state.itemDictionary,
      state.fetchDictionary,
      state.refineGu,
      state.buyShopItem,
      state.sellShopItem,
      state.sellShopItemsBulk,
      state.equipGu,
      state.updateGuStatus,
      state.useItem,
      state.useItems,
      state.setVitalGu,
      state.useGu,
      state.useSupportGu,
      state.useGus,
      state.dropGu,
      state.dropGus,
      state.marketplaceListings,
      state.fetchMarketplaceListings,
      state.createMarketplaceListing,
      state.placeMarketplaceBid,
      state.cancelMarketplaceListing,
      state.buyMarketplaceListing,
      state.inspectedProfile,
      state.activeTrade,
      state.subscribeTradeEvents,
      state.unsubscribeTradeEvents,
      state.acceptTrade,
      state.declineTrade,
      state.cancelTrade,
      state.playerPets,
      state.monsterDictionary,
      state.dictionaryLoaded,
      state.dictionaryError,
    ])
  );

  const unequipAllGu = useGameStore((s) => s.unequipAllGu);
  const logout = useGameStore((s) => s.logout);
  const merchantAtVillage = useGameStore((s) => s.merchantAtVillage);
  const nearbyMerchants = useGameStore((s) => s.merchants);
  const fetchMerchants = useGameStore((s) => s.fetchMerchants);
  const activeCombatReplay = useGameStore((s) => s.activeCombatReplay);
  const fleeCombat = useGameStore((s) => s.fleeCombat);

  const requestedView = useUIStore((s) => s.currentView);
  const aperture = useGameStore((s) => s.aperture);
  const fetchAperture = useGameStore((s) => s.fetchAperture);
  const setView = useUIStore((s) => s.setView);
  useEffect(() => {
    if (player?.current_region === "aperture_interior" && player.map_instance_id && aperture?.id !== player.map_instance_id) {
      void fetchAperture(true);
    }
  }, [aperture?.id, fetchAperture, player?.current_region, player?.map_instance_id]);
  const isApertureInstanceInside = Boolean(
    player?.current_region === "aperture_interior" && aperture?.id && player.map_instance_id === aperture.id
  );
  const isExploreView = !isApertureInstanceInside && ["explore", "mmo-world"].includes(requestedView);
  const currentView = isApertureInstanceInside && ["explore", "mmo-world"].includes(requestedView)
    ? "aperture"
    : requestedView;

  useEffect(() => {
    if (isApertureInstanceInside && ["explore", "mmo-world"].includes(requestedView)) setView("aperture");
  }, [isApertureInstanceInside, requestedView, setView]);
  const showChangelog = useUIStore((s) => s.showChangelog);
  const setShowChangelog = useUIStore((s) => s.setShowChangelog);
  const { playtimeMinutes, show180Modal, dismiss180Modal } = usePlaytimeWarning(Boolean(player));
  const featureDialogOpen = Boolean(
    player && !player.active_combat && !activeCombatReplay && player.rank !== 0 && !player.needs_onboarding &&
    currentView !== "dashboard" && currentView !== "practice-room"
  );

  useEffect(() => {
    if (currentView === "wiki") router.replace("/wiki");
  }, [currentView, router]);

  // Vô tab Luyện Cổ khi đang có phiên luyện → tự mở panel phiên (WF-REF-07).
  const hasActiveRefineView = useGameStore((s) => !!s.refineSession && s.refineSession.status === "ACTIVE");
  const openRefinePanel = useGameStore((s) => s.openRefinePanel);
  useEffect(() => {
    if (currentView === "refine" && hasActiveRefineView) {
      openRefinePanel();
    }
  }, [currentView, hasActiveRefineView, openRefinePanel]);

  const [dontShowToday, setDontShowToday] = useState(false);

  const handleCloseChangelog = useCallback(() => {
    updateUiPreferences({ apertureNoticeVersion: APERTURE_NOTICE_VERSION });
    if (dontShowToday) {
      const today = new Date().toISOString().split('T')[0];
      updateUiPreferences({ changelogHideUntil: today });
    }
    setDontShowToday(false);
    setShowChangelog(false);
  }, [dontShowToday, setShowChangelog]);

  // 1. Session Restoration on Mount
  useEffect(() => {
    void fetchDictionary();
    void initializeSession();
  }, [initializeSession, fetchDictionary]);

  const playerId = player?.id;
  useEffect(() => { setWorldConnected(false); }, [playerId]);
  useEffect(() => {
    if (!playerId) return;
    return installPlayerLifecycleReconciliation(window, document, () => void reconcilePlayer(true));
  }, [playerId, reconcilePlayer]);

  // 2. Authoritative status reconciliation is event-driven (`player` channel)
  // with an HTTP fallback poller while the realtime session is down, so no
  // timer is needed while WebTransport is connected.

  // Push outages must not strand business screens or incoming trade updates.
  useEffect(() => {
    if (!playerId) return;
    let nextPlayerRefresh = 0;
    return installHttpFallbackPolling({
      connection: uiRealtimeManager,
      activityTarget: window,
      visibilityTarget: document,
      isOnline: () => navigator.onLine !== false,
      refresh: async () => {
        const state = useGameStore.getState();
        if (state.player?.id !== playerId || !state.token) return;
        const tasks: Promise<unknown>[] = [state.fetchActiveTrade()];
        if (Date.now() >= nextPlayerRefresh) {
          nextPlayerRefresh = Date.now() + 15000;
          tasks.push(state.reconcilePlayer(true), state.fetchUnreadNotificationsCount());
        }
        if (state.chatOpen) {
          if (state.activeChannel === "private") {
            tasks.push(state.fetchPrivateConversations());
            if (state.activePrivateUsername) tasks.push(state.fetchPrivateThread(state.activePrivateUsername));
          } else {
            tasks.push(state.fetchBaoHoangMessages(state.activeChannel));
          }
        }
        await Promise.allSettled(tasks);
      },
    });
  }, [playerId]);

  // 3. Trade realtime subscription. This replaces the old /api/trade/active polling loop.
  const isPlayerReady = !!player;
  useEffect(() => {
    if (!isPlayerReady) return;

    subscribeTradeEvents();
    return () => unsubscribeTradeEvents();
    // Only subscribe once when player becomes available, not on every player state change

  }, [isPlayerReady]);

  // Load merchant proximity when entering/changing world region, or when viewing shop.
  // The merchant panel refreshes its own list while open; polling here duplicated requests
  // for players standing idle on the world page.
  useEffect(() => {
    if (!playerId) return;
    if (isExploreView || currentView === "shop") {
      void fetchMerchants();
    }
  }, [playerId, player?.current_region, isExploreView, currentView, fetchMerchants]);

  const IS_MAINTENANCE = process.env.NEXT_PUBLIC_MAINTENANCE_MODE === "true";

  if (IS_MAINTENANCE) {
    return (
      <div className="min-h-screen flex flex-col py-2 sm:py-8 px-1 sm:px-6 lg:px-8 relative bg-[var(--bg-primary)]">
        <header className="w-full max-w-[1600px] px-2 sm:px-8 mx-auto flex justify-between items-center pb-4 border-b border-[var(--border-default)] mb-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[var(--brand-dim)] border border-[var(--brand-primary)] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-emerald-400" />
              </div>
              <h1 className="text-lg sm:text-xl font-bold font-serif tracking-wider text-[var(--text-primary)]">
                Cổ Giới
              </h1>
            </div>
          </div>
        </header>

        <a href="#main-content" className="skip-link">Bỏ qua đến nội dung chính</a>
        <main id="main-content" tabIndex={-1} className="flex-grow flex items-center justify-center w-full max-w-[1600px] px-2 sm:px-8 mx-auto">
          <MaintenanceView />
        </main>

        <footer className="w-full max-w-[1600px] px-2 sm:px-8 mx-auto text-center mt-2 sm:mt-4 pt-2 sm:pt-3 border-t border-zinc-950 flex flex-col items-center gap-1">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <a href="https://www.facebook.com/profile.php?id=61587628762458" target="_blank" rel="noopener noreferrer" aria-label="Fanpage Cổ Giới" className="inline-flex min-h-11 items-center gap-0 sm:gap-1.5 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
              <span className="hidden sm:inline">Fanpage</span>
            </a>
            <a href="https://www.facebook.com/groups/2036276400523995" target="_blank" rel="noopener noreferrer" aria-label="Cộng đồng Cổ Giới" className="inline-flex min-h-11 items-center gap-0 sm:gap-1.5 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-400 hover:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
              <span className="hidden sm:inline">Cộng Đồng</span>
            </a>
            <a href="https://discord.gg/pTMuYUFngg" target="_blank" rel="noopener noreferrer" aria-label="Nhóm Discord Cổ Giới" className="inline-flex min-h-11 items-center gap-0 sm:gap-1.5 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.094 13.094 0 0 1-1.873-.894.077.077 0 0 1-.008-.128c.126-.093.252-.19.372-.287a.075.075 0 0 1 .077-.011c3.92 1.793 8.18 1.793 12.061 0a.073.073 0 0 1 .078.009c.12.099.246.195.373.289a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.156-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.156 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.156-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.156 2.418z"/>
              </svg>
              <span className="hidden sm:inline">Nhóm Discord</span>
            </a>
            <ClearCacheButton showLabel={true} className="!text-amber-500 dark:!text-amber-400 !bg-amber-500/10 hover:!bg-amber-500/20 !border-amber-500/20" />
            <button
              type="button"
              onClick={() => {
                setLegalDocType("TOS");
                setLegalModalOpen(true);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Pháp Lý & Điều Khoản</span>
            </button>
          </div>
          <p className="text-xs text-zinc-400 font-mono">Cổ Chân Nhân Web Game © 2026 • Thiết Kế Trực Quan Sinh Động</p>
        </footer>
        <LegalModal
          isOpen={legalModalOpen}
          initialTab={legalDocType}
          onClose={() => setLegalModalOpen(false)}
        />
      </div>
    );
  }

  if (!dictionaryLoaded) {
    return (
      <GameLoadingScreen
        error={dictionaryError}
        onRetry={() => void fetchDictionary(true)}
      />
    );
  }

  return (
    <div className="mmo-paper-theme h-[100dvh] min-h-[100dvh] max-h-[100dvh] flex flex-col overflow-hidden p-0 relative">
      <a href="#main-content" className="skip-link">Bỏ qua đến nội dung chính</a>
      {/* Top Header Navigation */}
      <header
        inert={showChangelog}
        className="w-full max-w-[1600px] px-2 sm:px-6 mx-auto py-2 sm:py-3 border-b border-[var(--border-default)] flex justify-between items-center gap-3 shrink-0 bg-zinc-950/80 backdrop-blur-md sticky top-0 z-30"
      >
        <div className="flex items-center gap-3 sm:gap-6">
          <button
            type="button"
            onClick={() => {
              if (player) {
                setView("dashboard");
              } else {
                router.push("/");
              }
            }}
            aria-label="Cổ Giới - về trang chủ"
            className="flex items-center gap-2 rounded cursor-pointer hover:opacity-80 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
            title="Về trang chủ"
          >
            <div className="w-8 h-8 rounded-lg bg-[var(--brand-dim)] border border-[var(--brand-primary)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-400" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold font-serif tracking-wider text-[var(--text-primary)]">
              Cổ Giới
            </h1>
          </button>

        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {player && (
            <Link
              href="/wiki"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Mở Wiki trong tab mới"
              className="min-h-11 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs text-emerald-400 hover:text-emerald-300 font-serif transition-colors border border-zinc-800 inline-flex items-center gap-1"
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">Wiki</span>
            </Link>
          )}

          {player && (
            <button
              type="button"
              onClick={() => {
                setLegalDocType("TOS");
                setLegalModalOpen(true);
              }}
              aria-label="Điều khoản & Pháp lý"
              className="min-h-11 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs text-amber-400 hover:text-amber-300 font-serif transition-colors border border-zinc-800 inline-flex items-center gap-1 cursor-pointer"
              title="Điều khoản & Pháp lý"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="hidden sm:inline">Pháp Lý</span>
            </button>
          )}

          {player && <NotificationBell />}

          {player && (
            <button
              onClick={logout}
              aria-label="Đăng xuất"
              className="min-h-11 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-red-950/30 text-xs text-red-400 hover:text-red-300 font-serif transition-colors border border-zinc-800 hover:border-red-900/30 cursor-pointer inline-flex items-center gap-1"
              title="Đăng Xuất"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đăng Xuất</span>
            </button>
          )}

          <ClearCacheButton />
        </div>
      </header>

      {/* Main Content Area */}
      <main id="main-content" inert={showChangelog} tabIndex={-1} className={`w-full flex-1 min-h-0 max-w-none px-0 mx-0 flex flex-col ${player ? "overflow-hidden" : "overflow-y-auto"}`}>
        {!player ? (
          <div className="relative isolate flex-1 min-h-full w-full overflow-x-clip bg-[#101814]">
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-45"
              style={{
                backgroundImage: "linear-gradient(90deg, rgba(10, 18, 14, 0.3), rgba(10, 18, 14, 0.86)), url('/assets/world/great-regions-atlas.png')",
                backgroundSize: "cover, 700% 100%",
                backgroundPosition: "center, left center",
              }}
            />
            <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_24%_42%,rgba(72,113,80,0.28),transparent_44%),linear-gradient(180deg,rgba(8,13,11,0.16),#101814_100%)]" />

            <div className="relative z-10 mx-auto grid min-h-full w-full max-w-[1440px] grid-cols-1 items-center gap-8 px-4 py-7 sm:px-8 sm:py-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(390px,0.78fr)] lg:gap-10 lg:px-12">
              <section className="relative hidden min-h-[580px] flex-col justify-between overflow-hidden rounded-[2rem] border border-emerald-100/10 bg-[#111a15]/45 p-8 shadow-[0_28px_90px_rgba(0,0,0,0.38)] backdrop-blur-[2px] lg:flex xl:min-h-[640px] xl:p-10">
                <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-emerald-950/25 via-transparent to-black/35" />
                <div aria-hidden="true" className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(244,232,203,0.18)_1px,transparent_1px),linear-gradient(90deg,rgba(244,232,203,0.18)_1px,transparent_1px)] [background-size:52px_52px] [mask-image:linear-gradient(90deg,black,transparent_85%)]" />

                <div className="relative z-10 flex items-center gap-3 text-[10px] font-mono uppercase tracking-[0.28em] text-emerald-100/75">
                  <span className="h-px w-8 bg-amber-300/75" />
                  Thiên địa rộng lớn · Đạo hữu tự chọn đường đi
                </div>

                <div className="relative z-10 max-w-[540px] pb-20 pt-10">
                  <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-200/20 bg-black/25 px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.2em] text-amber-100/85">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    Web game nhập vai tu tiên
                  </div>
                  <h2 className="font-serif text-5xl font-bold leading-[1.08] tracking-wide text-[#fff3d8] drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)] xl:text-6xl">
                    Khai mở
                    <span className="mt-2 block text-amber-300">Không Khiếu.</span>
                  </h2>
                  <p className="mt-5 max-w-md text-sm leading-7 text-stone-200/80">
                    Bước vào thế giới Cổ Trùng, tự mình tu luyện, thám hiểm và viết nên con đường nghịch thiên của đạo hữu.
                  </p>

                  <div className="mt-8 flex flex-wrap gap-2.5">
                    <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs text-stone-100/90">
                      <Compass className="h-4 w-4 text-emerald-300" /> Khám phá thế giới
                    </span>
                    <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs text-stone-100/90">
                      <Gem className="h-4 w-4 text-sky-300" /> Thu thập Cổ Trùng
                    </span>
                    <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs text-stone-100/90">
                      <Swords className="h-4 w-4 text-rose-300" /> Giao đấu
                    </span>
                  </div>
                </div>

                <Image
                  src="/assets/world/cultivator.webp"
                  alt=""
                  width={494}
                  height={511}
                  priority
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-4 right-0 z-[1] w-[48%] max-w-[360px] object-contain drop-shadow-[0_12px_42px_rgba(0,0,0,0.65)] xl:right-4 xl:w-[45%]"
                />

                <div className="relative z-10 grid max-w-[580px] grid-cols-3 gap-3 border-t border-white/10 pt-5">
                  <div>
                    <p className="font-serif text-lg font-bold text-amber-200">Tu luyện</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-stone-300/60">Từng bước đột phá</p>
                  </div>
                  <div className="border-l border-white/10 pl-4">
                    <p className="font-serif text-lg font-bold text-amber-200">Luyện Cổ</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-stone-300/60">Tìm kiếm cơ duyên</p>
                  </div>
                  <div className="border-l border-white/10 pl-4">
                    <p className="font-serif text-lg font-bold text-amber-200">Tranh đấu</p>
                    <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-stone-300/60">Định đoạt thắng bại</p>
                  </div>
                </div>
              </section>

              <div className="flex w-full justify-center lg:justify-end">
                <Registration
                  onRegister={register}
                  onLogin={login}
                  onSendOTP={sendOTP}
                  isLoading={isLoading}
                  error={error}
                  onClearError={clearError}
                />
              </div>
            </div>

            <LegalFooter
              onOpenDoc={(doc) => {
                setLegalDocType(doc);
                setLegalModalOpen(true);
              }}
            />
          </div>
        ) : player.active_combat || activeCombatReplay ? (
          <div className="w-full flex-1 min-h-0 overflow-y-auto overscroll-contain pb-20 sm:pb-4">
            <CombatScreen
              player={player}
              enemy={player.active_combat || activeCombatReplay!.enemy}
              guDictionary={guDictionary}
              actionLoading={actionLoading}
              isPracticeMode={((player.active_combat || activeCombatReplay?.enemy)?.enemy_type === "PRACTICE")}
              onRetreat={fleeCombat}
            />
          </div>
        ) : player.rank === 0 ? (
          <div className="flex-1 min-h-0 w-full overflow-y-auto overscroll-contain flex flex-col items-stretch sm:items-center sm:justify-start sm:px-4 sm:py-8">
            <LevelZeroView onComplete={completeTutorial} />
          </div>
        ) : player.needs_onboarding ? (
          <OnboardingModal onComplete={completeOnboarding} />
        ) : (
            <div className="relative isolate w-full h-full min-h-0 flex-1 overflow-hidden bg-zinc-950">
            <div inert={featureDialogOpen} className="w-full h-full overflow-y-auto py-2 pb-20 sm:py-4 sm:pb-6 px-2 sm:px-6">
              <LobbyView />
            </div>
            {currentView !== "dashboard" && (
              <FeatureViewShell currentView={currentView} onClose={() => setView("dashboard")}>
        {isExploreView ? (
          <div className="w-full h-full min-h-0 overflow-y-auto">
            <ExplorationMap player={player} />
          </div>
        ) : currentView === "practice-room" ? (
          <div className="w-full">
            <TrainingRoom onClose={() => setView("dashboard")} />
          </div>
        ) : currentView === "character" || currentView === "cultivation" ? (
          <div className="mmo-paper-aperture w-full">
              <Aperture
                key={currentView}
                player={player}
                guDictionary={guDictionary}
              />
          </div>
        ) : currentView === "inventory" || currentView === "inventory-gu" ? (
          <div className="w-full">
            <GuInventory
              player={player}
              initialTab={currentView === "inventory-gu" ? "gu" : "material"}
              onFeed={feedGu}
              onFeedGroup={feedGuGroup}
              onFeedAll={feedAllGu}
              onUnequipAll={unequipAllGu}
              actionLoading={actionLoading}
              guDictionary={guDictionary}
              itemDictionary={itemDictionary}
              onEquipToggle={equipGu}
              onUseItem={useItem}
              onUseItems={useItems}
              onUpdateStatus={updateGuStatus}
              onSetVital={setVitalGu}
              onUseGu={useGu}
              onUseSupportGu={useSupportGu}
              onUseGus={useGus}
              onDropGu={dropGu}
              onDropGus={dropGus}
            />
          </div>
        ) : currentView === "refine" ? (
          <div className="w-full">
            <RefiningFurnace
              player={player}
              guDictionary={guDictionary}
              itemDictionary={itemDictionary}
              actionLoading={actionLoading}
              onRefine={refineGu}
            />
          </div>
        ) : currentView === "topup" ? (
          <div className="w-full">
            <PremiumStoreView defaultTab="topup" />
          </div>
        ) : (currentView === "premium-shop" || currentView === "premium-store") ? (
          <div className="w-full">
            <PremiumStoreView defaultTab="packages" />
          </div>
        ) : currentView === "shop" ? (
          <div className="w-full space-y-6">
            {merchantAtVillage && (
              <CaravanShop
                player={player}
                actionLoading={actionLoading}
                onBuy={buyShopItem}
                onSell={sellShopItem}
                onSellBulk={sellShopItemsBulk}
              />
            )}
            {nearbyMerchants.length > 0 && <MerchantTradeView player={player} actionLoading={actionLoading} />}
            {!merchantAtVillage && nearbyMerchants.length === 0 && (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-500">
                <Store className="w-10 h-10 text-zinc-700" />
                <span className="text-sm font-mono text-center">
                  Bạn không ở gần thương nhân nào.
                  <br />
                  Hãy tới <span className="text-amber-400">thành trấn / thôn làng</span> để mua bán, hoặc tìm <span className="text-amber-400">Thương Nhân Lang Thang</span> ngoài hoang dã.
                </span>
              </div>
            )}
          </div>
        ) : currentView === "auction" ? (
          <BaoHoangMarket
            player={player}
            guInventory={player.gu_inventory || []}
            materials={player.materials_inventory || {}}
            actionLoading={actionLoading}
            listings={marketplaceListings as ApiResponseData[]}
            onRefresh={fetchMarketplaceListings}
            onCreate={createMarketplaceListing}
            onBid={placeMarketplaceBid}
            onCancel={cancelMarketplaceListing}
            onBuy={buyMarketplaceListing}
            guDictionary={guDictionary}
            itemDictionary={itemDictionary}
          />
        ) : currentView === "arena" ? (
          <ArenaView />
        ) : currentView === "infinite-tower" ? (
          <InfiniteTowerView />
        ) : currentView === "death-arena" ? (
          <div className="w-full">
            <DeathArenaView />
          </div>
        ) : currentView === "martial-arena" ? (
          <div className="w-full">
            <MartialArenaView />
          </div>
        ) : currentView === "leaderboard" ? (
          <div className="w-full">
            <LeaderboardView />
          </div>
        ) : currentView === "gacha" ? (
          <div className="w-full">
            <EntertainmentPanel />
          </div>
        ) : currentView === "achievements" ? (
          <div className="w-full">
            <AchievementsPanel />
          </div>
        ) : currentView === "pets" ? (
          <div className="w-full">
            <PetPanel
              player={player}
              pets={playerPets}
              itemDictionary={itemDictionary}
              monsterDictionary={monsterDictionary}
              actionLoading={actionLoading}
            />
          </div>
        ) : currentView === "aperture" ? (
          <div className="w-full">
            <ImmortalApertureView />
          </div>
        ) : currentView === "dream-realm" ? (
          <div className="w-full">
            <DreamRealmView />
          </div>
        ) : currentView === "dungeon" ? (
          <div className="w-full">
            <DungeonView />
          </div>
        ) : currentView === "sect" ? (
          <div className="w-full">
            <SectView />
          </div>
        ) : currentView === "party" ? (
          <div className="w-full">
            <PartyView />
          </div>
        ) : currentView === "combat-history" ? (
          <div className="w-full">
            <CombatHistoryView />
          </div>
        ) : currentView === "feedback" ? (
          <div className="w-full">
            <FeedbackView />
          </div>
        ) : currentView === "audit-logs" ? (
          <div className="w-full">
            <AuditLogsView />
          </div>
        ) : currentView === "utilities" ? (
          <div className="w-full">
            <UtilitiesView />
          </div>
        ) : (
          <div className="py-12 text-center font-mono text-zinc-500">Giao diện không khả dụng</div>
        )}
              </FeatureViewShell>
            )}
          </div>
        )}
      </main>

      {/* Phiên Luyện Cổ chạy nền — HUD nổi toàn cục (WF-REF-07) */}
      {player && <RefineSessionPanel />}

      {/* Footer Details */}
      {!player && (
        <footer inert={showChangelog} className="w-full max-w-[1600px] px-2 sm:px-8 mx-auto text-center mt-2 sm:mt-4 pt-2 sm:pt-3 border-t border-primary flex flex-col items-center gap-1">
        <div className="flex flex-wrap items-center justify-center gap-2">
            <a href="https://www.facebook.com/profile.php?id=61587628762458" target="_blank" rel="noopener noreferrer" aria-label="Fanpage Cổ Giới" className="inline-flex min-h-11 items-center gap-0 sm:gap-1.5 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-400 hover:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
              <span className="hidden sm:inline">Fanpage</span>
            </a>
            <a href="https://www.facebook.com/groups/2036276400523995" target="_blank" rel="noopener noreferrer" aria-label="Cộng đồng Cổ Giới" className="inline-flex min-h-11 items-center gap-0 sm:gap-1.5 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-400 hover:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
              <span className="hidden sm:inline">Cộng Đồng</span>
            </a>
            <a href="https://discord.gg/pTMuYUFngg" target="_blank" rel="noopener noreferrer" aria-label="Nhóm Discord Cổ Giới" className="inline-flex min-h-11 items-center gap-0 sm:gap-1.5 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.094 13.094 0 0 1-1.873-.894.077.077 0 0 1-.008-.128c.126-.093.252-.19.372-.287a.075.075 0 0 1 .077-.011c3.92 1.793 8.18 1.793 12.061 0a.073.073 0 0 1 .078.009c.12.099.246.195.373.289a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.156-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.156 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.156-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.156 2.418z"/>
              </svg>
              <span className="hidden sm:inline">Nhóm Discord</span>
            </a>
            <ClearCacheButton showLabel={true} className="!text-amber-500 dark:!text-amber-400 !bg-amber-500/10 hover:!bg-amber-500/20 !border-amber-500/20" />
          </div>
          <p className="text-xs text-zinc-400 font-mono">Cổ Chân Nhân Web Game © 2026 • Thiết Kế Trực Quan Sinh Động</p>
        </footer>
      )}

      {/* Changelog Modal */}
      <GameModal
        open={Boolean(player && showChangelog)}
        onClose={handleCloseChangelog}
        title="Cập Nhật Mới!"
        size="xl"
        presentation="sheet"
        layer="elevated"
        footer={
          <div className="flex w-full flex-col gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dontShowToday}
                onChange={e => setDontShowToday(e.target.checked)}
                className="rounded border-zinc-600 bg-zinc-800 text-amber-500 focus:ring-amber-500"
              />
              Không hiển thị lại hôm nay
            </label>
            <div className="flex gap-2.5">
              <Link
                href="/wiki"
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-600/30 py-2 text-center text-xs font-semibold text-amber-400 transition-colors hover:border-amber-500/50 hover:text-amber-300 cursor-pointer"
              >
                📖 Xem Game Wiki
              </Link>
              <button
                type="button"
                onClick={handleCloseChangelog}
                className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-amber-600 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-500 cursor-pointer"
              >
                Đã hiểu!
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          <section className="relative isolate overflow-hidden rounded-2xl border border-amber-300/20 bg-gradient-to-br from-amber-950/70 via-zinc-950/80 to-emerald-950/50 p-4 sm:p-5">
            <img src="/assets/world/form-six-arm-ice-demon.webp" alt="" aria-hidden="true" className="pointer-events-none absolute -right-4 -top-8 h-36 w-40 object-contain opacity-35 sm:h-44 sm:w-48" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-r from-zinc-950/10 via-zinc-950/30 to-zinc-950/75" />
            <div className="relative z-[1] max-w-[78%]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-1 text-[9px] font-mono uppercase tracking-[.18em] text-amber-200"><Sparkles className="h-3 w-3" /> Bản cập nhật mới</span>
              <h4 className="mt-2 font-serif text-xl font-bold text-amber-100">Môn Hộ Tiên Khiếu xuất thế</h4>
              <p className="mt-1 text-xs leading-relaxed text-stone-300/80">Dấu tích của những phúc địa và động thiên cổ vừa hiện trên bản đồ Ngũ Vực.</p>
            </div>
            <span className="absolute bottom-3 right-4 font-mono text-[10px] text-amber-100/50">Tân cơ duyên</span>
          </section>
          <div className="grid gap-2 sm:grid-cols-2">
            <article className="rounded-xl border border-amber-400/30 bg-amber-950/35 p-3 sm:col-span-2">
              <span className="text-lg">🧪</span><h4 className="mt-1 text-xs font-bold text-amber-200">Mới: Cổ Tự Sáng Tạo &amp; 9 Bậc Cảnh Giới Lưu Phái</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-200/85">Mở tab <strong>Sáng Tạo Cổ</strong> trong Lò Luyện để nghiền Cổ mẫu mở khóa mảnh effect chiến đấu, tự lắp ghép Cổ Trùng trong trần <em>Power Budget</em> và chia sẻ vào kho chung toàn server. Hệ thống Cảnh Giới Lưu Phái nay chia làm <strong>9 bậc</strong> (thêm 4 bậc <em>Chuẩn Đại Sư, Chuẩn Tông Sư, Chuẩn Đại Tông Sư, Chuẩn Vô Thượng</em>) và Đạo Ngân Luyện Đạo chuyển sang khuếch đại phần Cảnh giới khi luyện cổ.</p>
            </article>
            <article className="rounded-xl border border-sky-400/20 bg-sky-950/30 p-3">
              <span className="text-lg">⚔️</span><h4 className="mt-1 text-xs font-bold text-sky-200">Giao chiến theo lượt</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/75">Chạm trán quái khi bước vào ô có quái.</p>
            </article>
            <article className="rounded-xl border border-rose-400/20 bg-rose-950/30 p-3">
              <span className="text-lg">💀</span><h4 className="mt-1 text-xs font-bold text-rose-200">Tử đạo có giá</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/75">Một phần chiến lợi phẩm bị hủy; phần còn lại rơi tại chỗ.</p>
            </article>
            <article className="rounded-xl border border-orange-400/20 bg-orange-950/30 p-3">
              <span className="text-lg">🔥</span><h4 className="mt-1 text-xs font-bold text-orange-200">Sát khí & vùng an toàn</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/75">Sát khí cao ảnh hưởng bảo hộ và nguy cơ rơi Cổ khi bại trận.</p>
            </article>
            <article className="rounded-xl border border-emerald-400/20 bg-emerald-950/30 p-3">
              <span className="text-lg">🛡️</span><h4 className="mt-1 text-xs font-bold text-emerald-200">Hồi sinh & miễn chiến</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/75">Hồi sinh gần khu an toàn; nạn nhân PvP được miễn chiến 10 phút.</p>
            </article>
            <article className="rounded-xl border border-violet-400/20 bg-violet-950/30 p-3 sm:col-span-2">
              <span className="text-lg">🌀</span><h4 className="mt-1 text-xs font-bold text-violet-200">Phúc địa và động thiên vô chủ</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/75">Hãy thám sát bản đồ để tìm Môn Hộ các Động Thiên & Phúc Địa công cộng rải rác khắp Ngũ Vực (Hồ Tiên, Hắc Phàm, Lạc Thiên, Khí Hải, Thất Tinh, Vương Đình, Bồng Lai, Huyết Hải...). Khi đã dò ra, đạo hữu có thể bước vào khám phá, tranh đoạt và thu hoạch tài nguyên chung. Người đủ cảnh giới lưu phái mới có thể hấp thụ một khiếu; khi chủ nhân thọ tận, Tiên Khiếu của họ cũng có thể hóa thành cơ duyên vô chủ.</p>
            </article>
          </div>
        </div>
      </GameModal>

      {/* Inspect Player Profile Modal */}
      {inspectedProfile && <PlayerProfileModal />}

      {/* Scouting & Divination Modals */}
      <DivinationModal />
      <TrackingRadarDrawer />

      {/* Direct Trade Overlays */}
      <GameModal
        open={Boolean(activeTrade && activeTrade.status === "PENDING")}
        onClose={() => {
          if (activeTrade) {
            if (player?.username === activeTrade.receiver_username) void declineTrade(activeTrade.id);
            else void cancelTrade(activeTrade.id);
          }
        }}
        title={player?.username === activeTrade?.receiver_username ? "Yêu Cầu Giao Dịch" : "Đang Kết Nối"}
        size="md"
        presentation="dialog"
        layer="elevated"
        showCloseButton={false}
        closeOnOverlayClick={false}
        footer={
          activeTrade ? (
            <div className="flex w-full justify-center gap-3">
              {player?.username === activeTrade.receiver_username ? (
                <>
                  <button
                    type="button"
                    onClick={() => declineTrade(activeTrade.id)}
                    className="min-h-11 px-5 py-2.5 rounded-xl text-xs font-serif font-bold bg-zinc-900 hover:bg-red-950/20 text-zinc-400 hover:text-red-400 border border-zinc-800 hover:border-red-900/10 transition-colors cursor-pointer"
                  >
                    Từ Chối
                  </button>
                  <button
                    type="button"
                    onClick={() => acceptTrade(activeTrade.id)}
                    className="min-h-11 px-5 py-2.5 rounded-xl text-xs font-serif font-bold bg-emerald-600 hover:bg-emerald-500 text-zinc-100 transition-colors cursor-pointer shadow-lg shadow-emerald-950/20 border border-emerald-500/25"
                  >
                    Chấp Nhận
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => cancelTrade(activeTrade.id)}
                  className="min-h-11 px-5 py-2.5 rounded-xl text-xs font-serif font-bold bg-zinc-900 hover:bg-red-950/20 text-zinc-400 hover:text-red-400 border border-zinc-800 hover:border-red-900/10 transition-colors cursor-pointer"
                >
                  Hủy Yêu Cầu
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {activeTrade && (
          <div className="text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-950/50 border border-emerald-500/20 flex items-center justify-center mx-auto">
              <Handshake className="w-6 h-6 text-emerald-400 animate-pulse" />
            </div>
            <p className="text-xs text-[var(--text-secondary)] font-serif leading-relaxed">
              {player?.username === activeTrade.receiver_username ? (
                <>
                  Cổ sư <span className="text-emerald-400 font-bold">{activeTrade.sender_username}</span> đang phát tín hiệu Thông Thiên Cổ muốn giao dịch trực tiếp với đạo hữu.
                </>
              ) : (
                <>
                  Đang thiết lập tần số giao dịch với cổ sư <span className="text-emerald-400 font-bold">{activeTrade.receiver_username}</span> qua Thông Thiên Cổ...
                </>
              )}
            </p>
          </div>
        )}
      </GameModal>

      {activeTrade && activeTrade.status === "ACCEPTED" && <TradeRoomModal />}

      <RespawnChoiceModal />

      {/* Dead Player Overlay — cõi chết is derived from lifespan on the server */}
      <GameModal
        open={Boolean(player && player.lifespan <= 0)}
        onClose={() => {}}
        title="Thọ Nguyên Đã Cạn!"
        size="md"
        variant="danger"
        presentation="dialog"
        layer="critical"
        showCloseButton={false}
        closeOnOverlayClick={false}
        closeOnEscape={false}
      >
        {player && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-red-950/50 border border-red-800/40 rounded-full flex items-center justify-center mx-auto text-red-500 text-3xl font-extrabold animate-pulse">
              ☠️
            </div>
            <p className="text-xs text-zinc-400 font-serif leading-relaxed">
              Tuổi thọ của cổ sư <span className="text-red-400 font-bold">{player.username}</span> đã giảm về 0. Thể xác và thần hồn của đạo hữu đã rơi vào cõi chết.
            </p>
            <div className="p-3 bg-red-950/20 border border-red-900/20 rounded-xl text-xs text-red-300 font-mono">
              Mọi hoạt động tu luyện, giao tranh và đi săn đã bị phong ấn. Hãy tìm kiếm sự hỗ trợ hoặc phương pháp tái sinh để hồi sinh bản thể!
            </div>
          </div>
        )}
      </GameModal>

      {/* Global Floating Chat Box */}
      {player && !isExploreView && player.rank !== 0 && !player.needs_onboarding && <GlobalChatOverlay />}

      {/* Statutory Playtime Warning Modal (Nghị định 147/2024/NĐ-CP) */}
      <PlaytimeWarningModal
        isOpen={show180Modal}
        playtimeMinutes={playtimeMinutes}
        onDismiss={dismiss180Modal}
      />

      {/* Legal & Terms Modal (Nghị định 147/2024/NĐ-CP & Nghị định 13/2023/NĐ-CP) */}
      <LegalModal
        isOpen={legalModalOpen}
        initialTab={legalDocType}
        onClose={() => setLegalModalOpen(false)}
        onRequestDeleteAccount={() => setAccountDeletionOpen(true)}
      />

      {/* Account Deletion Modal (Right to be Forgotten - Nghị định 13/2023/NĐ-CP) */}
      <AccountDeletionModal
        isOpen={accountDeletionOpen}
        onClose={() => setAccountDeletionOpen(false)}
      />
    </div>
  );
}
