"use client";

import React from "react";
import { Lock, Pin, Search } from "lucide-react";
import { GameModal } from "@/components/ui/GameModal";
import { LobbySettingsPanel } from "./LobbySettingsPanel";
import { LobbyGridSettingsEditor } from "./LobbyGridSettingsEditor";
import {
  CORE_LOBBY_FEATURE_IDS,
  LOBBY_FEATURE_IDS,
  LOBBY_MENU_GROUPS,
  type LobbyMenuGroupSpec,
} from "@/lib/lobby-menu";
import { QuestDef, STORY_CHAPTER_NAMES, formatRewards } from "@/data/quests";

export interface LobbyModalItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  gradient?: string;
  glow?: string;
  borderColor?: string;
  iconColor?: string;
  artwork?: string;
  locked?: boolean;
  lockLabel?: string;
  lockDesc?: string;
  desc?: string;
}

interface GroupModalTheme {
  modalClassName: string;
  headerClassName: string;
  badgeClassName: string;
  dotClassName: string;
}

const DEFAULT_GROUP_THEME: GroupModalTheme = {
  modalClassName: "border-amber-500/30",
  headerClassName:
    "bg-gradient-to-r from-amber-950/60 via-zinc-950/90 to-orange-950/35 border-b border-amber-500/25",
  badgeClassName: "border-amber-400/35 bg-amber-950/60 text-amber-200",
  dotClassName: "bg-amber-400",
};

const GROUP_MODAL_THEMES: Record<string, GroupModalTheme> = {
  "combat-hub": {
    modalClassName: "border-rose-500/35",
    headerClassName:
      "bg-gradient-to-r from-rose-950/70 via-zinc-950/90 to-orange-950/45 border-b border-rose-500/30",
    badgeClassName: "border-rose-400/40 bg-rose-950/65 text-rose-200",
    dotClassName: "bg-rose-400",
  },
  "commerce-hub": {
    modalClassName: "border-amber-500/35",
    headerClassName:
      "bg-gradient-to-r from-amber-950/70 via-zinc-950/90 to-emerald-950/40 border-b border-amber-500/30",
    badgeClassName: "border-amber-400/40 bg-amber-950/65 text-amber-200",
    dotClassName: "bg-amber-400",
  },
  "adventure-hub": {
    modalClassName: "border-purple-500/35",
    headerClassName:
      "bg-gradient-to-r from-purple-950/70 via-zinc-950/90 to-indigo-950/45 border-b border-purple-500/30",
    badgeClassName: "border-purple-400/40 bg-purple-950/65 text-purple-200",
    dotClassName: "bg-purple-400",
  },
  "system-hub": {
    modalClassName: "border-sky-500/35",
    headerClassName:
      "bg-gradient-to-r from-sky-950/70 via-zinc-950/90 to-indigo-950/40 border-b border-sky-500/30",
    badgeClassName: "border-sky-400/40 bg-sky-950/65 text-sky-200",
    dotClassName: "bg-sky-400",
  },
};

export interface LobbyNavigationModalsProps {
  combatSettingsOpen: boolean;
  onCloseCombatSettings: () => void;
  activeGroup: LobbyMenuGroupSpec | null;
  onCloseGroup: () => void;
  allFeaturesOpen: boolean;
  onCloseAllFeatures: () => void;
  allFeaturesQuery: string;
  onChangeAllFeaturesQuery: (query: string) => void;
  gridSettingsOpen: boolean;
  onCloseGridSettings: () => void;
  roadmapOpen: boolean;
  onCloseRoadmap: () => void;
  selectedChapter: number;
  onSelectChapter: (chapter: number) => void;
  lockedModalItem: LobbyModalItem | null;
  onCloseLockedModal: () => void;
  entryById: Map<string, LobbyModalItem>;
  lobbyGridItems: string[];
  onTogglePinFeature: (id: string) => void;
  onItemClick: (item: LobbyModalItem) => void;
  typedQuests: QuestDef[];
  completedQuestCount: number;
  currentQuest?: QuestDef | null;
  actionLoading: boolean;
  onCompleteQuest: (questId: string) => Promise<unknown> | void;
  onNavigateView: (view: string) => void;
}

export const LobbyNavigationModals: React.FC<LobbyNavigationModalsProps> = ({
  combatSettingsOpen,
  onCloseCombatSettings,
  activeGroup,
  onCloseGroup,
  allFeaturesOpen,
  onCloseAllFeatures,
  allFeaturesQuery,
  onChangeAllFeaturesQuery,
  gridSettingsOpen,
  onCloseGridSettings,
  roadmapOpen,
  onCloseRoadmap,
  selectedChapter,
  onSelectChapter,
  lockedModalItem,
  onCloseLockedModal,
  entryById,
  lobbyGridItems,
  onTogglePinFeature,
  onItemClick,
  typedQuests,
  completedQuestCount,
  currentQuest,
  actionLoading,
  onCompleteQuest,
  onNavigateView,
}) => {
  return (
    <>
      <GameModal
        open={combatSettingsOpen}
        onClose={onCloseCombatSettings}
        title="Cài Đặt"
        size="2xl"
        presentation="sheet"
        layer="elevated"
        headerExtra={
          <p className="mt-0.5 text-xs text-text-muted">Menu lobby, giao diện và chiến thuật turn-based</p>
        }
      >
        <LobbySettingsPanel />
      </GameModal>

      {(() => {
        const activeGroupTheme = activeGroup
          ? GROUP_MODAL_THEMES[activeGroup.id] || DEFAULT_GROUP_THEME
          : DEFAULT_GROUP_THEME;
        const activeGroupEntry = activeGroup ? entryById.get(activeGroup.id) : undefined;
        const activeGroupChildren = activeGroup
          ? activeGroup.children
              .map((childId) => entryById.get(childId))
              .filter((child): child is LobbyModalItem => Boolean(child))
          : [];
        const unlockedCount = activeGroupChildren.filter((child) => !child.locked).length;

        return (
          <GameModal
            open={Boolean(activeGroup)}
            onClose={onCloseGroup}
            title={activeGroup?.label}
            size="xl"
            presentation="sheet"
            layer="elevated"
            artwork={activeGroupEntry?.artwork}
            className={activeGroup ? activeGroupTheme.modalClassName : undefined}
            headerClassName={activeGroup ? activeGroupTheme.headerClassName : undefined}
            headerExtra={
              activeGroup ? (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {activeGroup.desc && (
                    <p className="text-xs text-zinc-300/85">{activeGroup.desc}</p>
                  )}
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${activeGroupTheme.badgeClassName}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${activeGroupTheme.dotClassName}`} />
                    {unlockedCount}/{activeGroupChildren.length} đã mở
                  </span>
                </div>
              ) : undefined
            }
          >
            {activeGroup && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {activeGroupChildren.map((child) => {
                  const ChildIcon = child.icon;
                  const isPinned = lobbyGridItems.includes(child.id);
                  const gradientClass = child.gradient || "from-amber-500 to-orange-600";
                  const borderClass = child.locked
                    ? "border-zinc-800/90"
                    : child.borderColor || "border-zinc-700/80";
                  const glowClass = child.locked ? "" : child.glow || "";

                  return (
                    <div
                      key={child.id}
                      className={`group relative flex items-center justify-between gap-2.5 overflow-hidden rounded-xl border p-2.5 transition-all duration-200 ${
                        child.locked
                          ? "bg-zinc-950/75"
                          : "bg-zinc-900/80 hover:bg-zinc-900/95"
                      } ${borderClass} ${glowClass}`}
                    >
                      {!child.locked && (
                        <>
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${gradientClass} opacity-[0.09] transition-opacity duration-200 group-hover:opacity-[0.18]`}
                          />
                          {child.artwork && (
                            <img
                              src={child.artwork}
                              alt=""
                              aria-hidden="true"
                              loading="lazy"
                              className="pointer-events-none absolute inset-y-0 right-0 h-full w-24 object-cover object-center opacity-15 transition duration-300 group-hover:scale-105 group-hover:opacity-25"
                            />
                          )}
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r ${gradientClass} opacity-45`}
                          />
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => onItemClick(child)}
                        className={`relative z-[1] flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left cursor-pointer ${
                          child.locked ? "opacity-60 hover:opacity-85" : ""
                        }`}
                      >
                        <div
                          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border shadow-sm transition-transform duration-200 ${
                            child.locked
                              ? "border-zinc-800 bg-zinc-900/90"
                              : `border-white/15 bg-gradient-to-br ${gradientClass} group-hover:scale-105`
                          }`}
                        >
                          {child.locked ? (
                            <Lock className="h-4 w-4 text-zinc-500" />
                          ) : (
                            <ChildIcon className="h-4 w-4 text-white drop-shadow-sm" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span
                            className={`block truncate font-serif text-sm font-semibold transition-colors ${
                              child.locked
                                ? "text-zinc-400"
                                : "text-zinc-100 group-hover:text-white"
                            }`}
                          >
                            {child.label}
                          </span>
                          {child.locked && child.lockLabel ? (
                            <span className="block truncate text-[11px] text-zinc-500">
                              {child.lockLabel}
                            </span>
                          ) : child.desc ? (
                            <span className="block truncate text-[11px] text-zinc-400">
                              {child.desc}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onTogglePinFeature(child.id)}
                        className={`relative z-[1] inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          isPinned
                            ? "border-amber-400/60 bg-amber-950/70 text-amber-200 hover:bg-amber-900/70"
                            : "border-zinc-700/80 bg-zinc-950/85 text-zinc-300 hover:border-zinc-500 hover:text-white"
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                        <span>{isPinned ? "Đã ghim" : "Ghim"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </GameModal>
        );
      })()}

      <GameModal
        open={allFeaturesOpen}
        onClose={onCloseAllFeatures}
        title={`Tất Cả Chức Năng (${LOBBY_FEATURE_IDS.length})`}
        size="2xl"
        presentation="sheet"
        layer="elevated"
        headerExtra={
          <p className="mt-0.5 text-xs text-text-muted">Truy cập nhanh mọi tính năng dù đã ẩn khỏi Lưới Lobby</p>
        }
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={allFeaturesQuery}
              onChange={(event) => onChangeAllFeaturesQuery(event.target.value)}
              placeholder="Tìm nhanh tính năng..."
              className="min-h-11 w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
            />
          </div>

          {[
            { title: "Cốt Lõi", ids: CORE_LOBBY_FEATURE_IDS as readonly string[] },
            ...LOBBY_MENU_GROUPS.map((group) => ({ title: group.label, ids: group.children })),
          ].map((section) => {
            const q = allFeaturesQuery.trim().toLowerCase();
            const matched = section.ids
              .map((id) => entryById.get(id))
              .filter((item): item is LobbyModalItem => Boolean(item && (!q || item.label.toLowerCase().includes(q))));
            if (matched.length === 0) return null;
            return (
              <div key={section.title}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-amber-300/80">
                  {section.title}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                  {matched.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={item.locked}
                        onClick={() => onItemClick(item)}
                        className={`flex min-h-11 items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-left text-xs font-semibold transition ${
                          item.locked
                            ? "cursor-not-allowed opacity-50 text-zinc-500"
                            : "cursor-pointer text-zinc-200 hover:border-amber-500/50 hover:bg-zinc-900"
                        }`}
                      >
                        <ItemIcon className="h-4 w-4 shrink-0 text-amber-300" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </GameModal>

      <GameModal
        open={gridSettingsOpen}
        onClose={onCloseGridSettings}
        title="Cài Đặt Lưới Lobby"
        size="2xl"
        presentation="sheet"
        layer="elevated"
        headerExtra={
          <p className="mt-0.5 text-xs text-text-muted">Chỉnh số lượng, thứ tự và ghim tính năng ra Lobby</p>
        }
      >
        <LobbyGridSettingsEditor />
      </GameModal>

      <GameModal
        open={roadmapOpen}
        onClose={onCloseRoadmap}
        title="Lộ Trình Tu Hành (Nhất Chuyển → Cửu Chuyển Cổ Tôn)"
        size="4xl"
        presentation="sheet"
        layer="elevated"
        headerExtra={
          <p className="mt-0.5 text-xs text-zinc-400">
            Tiến độ: {completedQuestCount}/{typedQuests.length} bước
          </p>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[220px_1fr] sm:gap-4">
          <div className="flex gap-2 overflow-x-auto pb-1 sm:block sm:space-y-2 sm:overflow-visible sm:pb-0">
            {[1, 2, 3, 4, 5, 6, 7].map((ch) => {
              const chQuests = typedQuests.filter((q) => (q.chapter || 1) === ch);
              const chDone = chQuests.length > 0 && chQuests.every((q) => q.status === "COMPLETED");
              const isCurrentCh = currentQuest?.chapter === ch;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => onSelectChapter(ch)}
                  className={`min-h-11 min-w-[148px] shrink-0 rounded-xl border px-3 py-2 text-left transition cursor-pointer sm:w-full sm:min-w-0 sm:py-2.5 ${
                    selectedChapter === ch
                      ? "border-amber-500/70 bg-amber-950/35 text-amber-100"
                      : "border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  <div className="text-xs font-serif font-bold truncate sm:whitespace-normal">
                    {STORY_CHAPTER_NAMES[ch]}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono text-zinc-400">
                    {chDone
                      ? "✓ Đã hoàn thành"
                      : isCurrentCh
                        ? "★ Đang thực hiện"
                        : `${chQuests.filter((q) => q.status === "COMPLETED").length}/${chQuests.length} bước`}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="space-y-2.5">
            {typedQuests
              .filter((q) => (q.chapter || 1) === selectedChapter)
              .map((q) => {
                const isDone = q.status === "COMPLETED";
                const isCurrent = currentQuest?.id === q.id;
                return (
                  <div
                    key={q.id}
                    className={`rounded-xl border p-3 ${
                      isDone
                        ? "border-emerald-900/50 bg-emerald-950/15 opacity-75"
                        : isCurrent
                          ? "border-amber-500/60 bg-amber-950/20"
                          : "border-zinc-800 bg-zinc-900/50"
                    }`}
                  >
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                      <span
                        className={`font-serif text-sm font-bold ${
                          isDone ? "text-emerald-400 line-through" : "text-zinc-100"
                        }`}
                      >
                        {isDone ? "✓ " : isCurrent ? "★ " : ""}
                        {q.title}
                      </span>
                      <span className="text-[11px] font-mono text-amber-300/80 sm:text-zinc-400">
                        {q.req_desc}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-300">{q.guide_tip || q.desc}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-emerald-400">
                        {q.rewards?.length ? `Thưởng: ${formatRewards(q.rewards)}` : ""}
                      </span>
                      {!isDone && q.can_claim && (
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => void onCompleteQuest(q.id)}
                          className="min-h-10 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                        >
                          Nhận thưởng
                        </button>
                      )}
                      {!isDone && !q.can_claim && isCurrent && q.target_route && (
                        <button
                          type="button"
                          onClick={() => {
                            onCloseRoadmap();
                            const targetItem = entryById.get(q.target_route!);
                            if (targetItem) onItemClick(targetItem);
                            else onNavigateView(q.target_route!);
                          }}
                          className="min-h-10 rounded-lg border border-amber-500/50 bg-amber-950/40 px-3.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/40 cursor-pointer"
                        >
                          Đi tới →
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </GameModal>

      <GameModal
        open={Boolean(lockedModalItem)}
        onClose={onCloseLockedModal}
        title={lockedModalItem ? `${lockedModalItem.label} (Chưa mở khóa)` : undefined}
        size="md"
        presentation="dialog"
        layer="critical"
        footer={
          lockedModalItem ? (
            <>
              <button
                type="button"
                onClick={onCloseLockedModal}
                className="min-h-11 rounded-xl border border-zinc-700 px-4 py-2 text-xs text-zinc-300 hover:bg-zinc-900 cursor-pointer"
              >
                Đóng
              </button>
              {currentQuest?.target_route && (
                <button
                  type="button"
                  onClick={() => {
                    const route = currentQuest.target_route!;
                    onCloseLockedModal();
                    onCloseGroup();
                    const targetItem = entryById.get(route);
                    if (targetItem && !targetItem.locked) onItemClick(targetItem);
                    else onNavigateView(route);
                  }}
                  className="min-h-11 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:from-amber-400 hover:to-yellow-400 cursor-pointer"
                >
                  Đi tới bước hiện tại →
                </button>
              )}
            </>
          ) : undefined
        }
      >
        {lockedModalItem && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-zinc-300">
              {lockedModalItem.lockDesc ||
                lockedModalItem.desc ||
                "Tính năng này sẽ mở khóa khi bạn tiến xa hơn trên Lộ Trình Tu Hành."}
            </p>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2.5 text-xs text-amber-300 font-mono">
              Điều kiện mở: {lockedModalItem.lockLabel || "Hoàn thành Lộ Trình Tu Hành tương ứng"}
            </div>
          </div>
        )}
      </GameModal>
    </>
  );
};
