import React, { useEffect, useState, useRef } from "react";
import { uiRealtimeManager } from "@/lib/realtime/UIRealtimeManager";
import { useGameStore } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { getFloatingChatWidthClass, getFloatingHudSlotClass } from "@/lib/floating-hud";
import {
  MessageSquare,
  Send,
  Loader2,
  X,
  ArrowLeftRight,
  ArrowUpDown,
  CornerUpLeft,
  Clock,
} from "lucide-react";

const rankNameColors: Record<number, string> = {
  1: "text-emerald-400",
  2: "text-red-400",
  3: "text-blue-400",
  4: "text-amber-400",
  5: "text-violet-400",
  6: "text-cyan-400",
  7: "text-pink-400",
  8: "text-stone-400",
  9: "text-yellow-400",
};

const formatRelativeTime = (createdAtStr: string): string => {
  if (!createdAtStr) return "";
  const date = new Date(createdAtStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  if (diffSec < 60) return "vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}p trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h trước`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} ngày trước`;
};

export const GlobalChatOverlay: React.FC<{ placement?: "default" | "mmo" }> = ({ placement = "default" }) => {
  const {
    player,
    baoHoangMessages,
    privateConversations,
    activePrivateUsername,
    achievements,
    sendBaoHoangChat,
    actionLoading,
    fetchPlayerProfile,
    addToast,
    activeChannel,
    setActiveChannel,
    chatOpen,
    setChatOpen,
    unreadChannels,
    subscribeAllBaoHoangMessages,
    fetchBaoHoangMessages,
    subscribeRegionChat,
    getCurrentRegionChatChannel,
    fetchPrivateConversations,
    fetchPrivateThread,
    sendPrivateChat,
    onPrivateChatEvent,
  } = useGameStore(
    useShallow((s) => ({
      player: s.player,
      baoHoangMessages: s.baoHoangMessages,
      privateConversations: s.privateConversations,
      activePrivateUsername: s.activePrivateUsername,
      achievements: s.achievements,
      sendBaoHoangChat: s.sendBaoHoangChat,
      actionLoading: s.actionLoading,
      fetchPlayerProfile: s.fetchPlayerProfile,
      addToast: s.addToast,
      activeChannel: s.activeChannel,
      setActiveChannel: s.setActiveChannel,
      chatOpen: s.chatOpen,
      setChatOpen: s.setChatOpen,
      unreadChannels: s.unreadChannels,
      subscribeAllBaoHoangMessages: s.subscribeAllBaoHoangMessages,
      fetchBaoHoangMessages: s.fetchBaoHoangMessages,
      subscribeRegionChat: s.subscribeRegionChat,
      getCurrentRegionChatChannel: s.getCurrentRegionChatChannel,
      fetchPrivateConversations: s.fetchPrivateConversations,
      fetchPrivateThread: s.fetchPrivateThread,
      sendPrivateChat: s.sendPrivateChat,
      onPrivateChatEvent: s.onPrivateChatEvent,
    }))
  );

  const [chatInput, setChatInput] = useState("");
  const [privateRecipient, setPrivateRecipient] = useState("");
  const [showTimeIds, setShowTimeIds] = useState<Record<string, boolean>>({});

  const toggleTimeVisibility = (id: string) => {
    setShowTimeIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const [chatWidth, setChatWidth] = useState<"sm" | "md" | "lg">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("guworld_chat_width");
      if (saved === "sm" || saved === "md" || saved === "lg") return saved;
    }
    return "md";
  });

  const [chatHeight, setChatHeight] = useState<"sm" | "md" | "lg">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("guworld_chat_height");
      if (saved === "sm" || saved === "md" || saved === "lg") return saved;
    }
    return "md";
  });

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const regionChatSubscription = useRef<{ key: string; unsubscribe: () => void } | null>(null);

  useEffect(() => {
    if (activeChannel === "private" && activePrivateUsername) {
      setPrivateRecipient(activePrivateUsername);
    }
  }, [activeChannel, activePrivateUsername]);

  const handleReply = (username: string) => {
    setChatInput((prev) => {
      const mention = `@${username} `;
      if (prev.includes(`@${username}`)) return prev;
      if (!prev.trim()) return mention;
      return prev.endsWith(" ") ? prev + mention : prev + " " + mention;
    });
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  // Persist width and height adjustments locally
  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("guworld_chat_width", chatWidth);
    }
  }, [chatWidth]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("guworld_chat_height", chatHeight);
    }
  }, [chatHeight]);

  // Auto scroll to bottom
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [baoHoangMessages, chatOpen]);

  // Handle SSE subscriptions on mount
  useEffect(() => {
    subscribeAllBaoHoangMessages();
  }, [subscribeAllBaoHoangMessages]);

  useEffect(() => {
    let active = true;
    const syncRegion = async () => {
      if (document.visibilityState !== "visible") return;
      const key = await getCurrentRegionChatChannel();
      if (!active || !key || regionChatSubscription.current?.key === key) return;
      regionChatSubscription.current?.unsubscribe();
      regionChatSubscription.current = { key, unsubscribe: subscribeRegionChat(key) };
      if (activeChannel === "region") void fetchBaoHoangMessages("region");
    };
    void syncRegion();
    const onVisible = () => { if (document.visibilityState === "visible") void syncRegion(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      regionChatSubscription.current?.unsubscribe();
      regionChatSubscription.current = null;
    };
  }, [activeChannel, fetchBaoHoangMessages, getCurrentRegionChatChannel, subscribeRegionChat, player?.current_region]);

  useEffect(() => {
    if (!player?.id) return;
    return uiRealtimeManager.subscribe(`chat:private:${player.id}`, (payload: ApiResponseData) => onPrivateChatEvent(payload));
  }, [player?.id, onPrivateChatEvent]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || actionLoading) return;
    if (activeChannel === "private") {
      if (!privateRecipient.trim()) {
        addToast("Chọn hoặc nhập tên người nhận trước khi gửi.", "error");
        return;
      }
      const success = await sendPrivateChat(privateRecipient, chatInput.trim());
      if (success) setChatInput("");
      return;
    }
    const success = await sendBaoHoangChat(chatInput.trim(), activeChannel);
    if (success) {
      setChatInput("");
    }
  };

  const toggleWidth = () => {
    setChatWidth((prev) => (prev === "sm" ? "md" : prev === "md" ? "lg" : "sm"));
  };

  const toggleHeight = () => {
    setChatHeight((prev) => (prev === "sm" ? "md" : prev === "md" ? "lg" : "sm"));
  };

  const refinePanelVisible = useGameStore((s) => Boolean(s.refineSession && s.refinePanelOpen));
  const widthClasses = getFloatingChatWidthClass(chatWidth);

  const heightClasses = {
    sm: "h-[min(32dvh,240px)] sm:h-[420px] md:h-[500px]",
    md: "h-[min(38dvh,290px)] sm:h-[520px] md:h-[600px]",
    lg: "h-[min(50dvh,380px)] sm:h-[640px] md:h-[720px] lg:h-[820px]",
  }[chatHeight];

  const chatSlotClass = getFloatingHudSlotClass("chat", placement);
  const toggleSlotClass = getFloatingHudSlotClass("chat-toggle", placement, { refinePanelVisible });

  return (
    <>
      {/* Toggle Button */}
      {!chatOpen && (
        <div className={toggleSlotClass}>
          <button
            onClick={() => {
              setChatOpen(true);
              subscribeAllBaoHoangMessages();
              fetchBaoHoangMessages(activeChannel);
            }}
            aria-label="Mở kênh trò chuyện"
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center shadow-[0_4px_20px_rgba(0,0,0,0.6)] transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 border relative bg-gradient-to-br from-[#4a321f] via-[#2c1d12] to-[#17120d] border-[#b89a66]/70 text-[#f6d99f] hover:border-[#f4d894] hover:text-white hover:scale-105 hover:shadow-[0_0_18px_rgba(202,163,91,0.45)] active:scale-95 cursor-pointer backdrop-blur-md"
          >
            <MessageSquare className="w-5 h-5 text-[#f6d99f]" />

            {/* Red dot notification */}
            {(unreadChannels.world || unreadChannels.general || unreadChannels.sect || unreadChannels.region || unreadChannels.private) && (
              <span className="absolute top-0 right-0 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500 border border-[#17120d]"></span>
              </span>
            )}
          </button>
        </div>
      )}

      {/* Chat Overlay Panel */}
      {chatOpen && (
        <div className={`${placement === "mmo" ? "mmo-panel-theme" : ""} ${chatSlotClass} ${widthClasses} ${heightClasses} max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-3rem)] overflow-hidden flex flex-col bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl sm:rounded-3xl p-2 sm:p-3.5 gap-2 sm:gap-3 shadow-2xl animate-in fade-in slide-in-from-bottom-5 duration-200`}>
          {/* Channel Tabs */}
          <div className="flex min-w-0 items-center justify-between gap-1 border-b border-[var(--border-default)] pb-1.5">
            <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto whitespace-nowrap scrollbar-hide">
              {[
                { id: "world", label: "Thế Giới" },
                { id: "general", label: "Bảo Hoàng" },
                { id: "sect", label: "Bang Hội" },
                { id: "region", label: "Khu Vực" },
                { id: "private", label: "Riêng" },
              ].map((ch) => {
                const isSectActive = ch.id === "sect";
                const isGeneralActive = ch.id === "general";
                const label = isSectActive
                  ? "Bang Hội"
                  : isGeneralActive
                  ? "Bảo Hoàng"
                  : ch.id === "region" ? "Khu Vực" : ch.id === "private" ? "Riêng" : "Thế Giới";

                return (
                  <button
                    key={ch.id}
                    onClick={() => {
                      if (ch.id === "general") {
                        const hasConnectingHeaven = player?.gu_inventory?.some(g => g.gu_id === "GU_CONNECTING_HEAVEN" && g.status !== "DEAD") ?? false;
                        const hasDivineSense = player?.gu_inventory?.some(g => g.gu_id === "GU_DIVINE_SENSE" && g.status !== "DEAD") ?? false;
                        if (!hasConnectingHeaven || !hasDivineSense) {
                          addToast("Đạo hữu cần sở hữu Thông Thiên Cổ và Thần Niệm Cổ để xem tin nhắn kênh Bảo Hoàng Thiên!", "error");
                          return;
                        }
                      }
                      if (ch.id === "private") {
                        setActiveChannel("private");
                        void fetchPrivateConversations();
                        if (privateRecipient || activePrivateUsername) {
                          const username = privateRecipient || activePrivateUsername;
                          setPrivateRecipient(username);
                          void fetchPrivateThread(username);
                        }
                        return;
                      }
                      setActiveChannel(ch.id as ApiResponseData);
                      subscribeAllBaoHoangMessages();
                      fetchBaoHoangMessages(ch.id);
                    }}
                    className={`shrink-0 whitespace-nowrap px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl font-serif text-[10px] sm:text-[11px] font-semibold transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] border cursor-pointer flex items-center gap-1 ${
                      activeChannel === ch.id
                        ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-default)]"
                        : "bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-default)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span>{label}</span>
                    {/* Channel specific red dot */}
                    {unreadChannels[ch.id as "world" | "general" | "sect" | "region" | "private"] && (
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={toggleWidth}
                title="Thay đổi chiều rộng"
                className="hidden sm:flex p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer items-center justify-center"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleHeight}
                title="Thay đổi chiều cao"
                className="p-1.5 sm:p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer flex items-center justify-center"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Đóng chat"
                className="p-1.5 sm:p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          </div>

          {activeChannel === "private" && (
            <div className="flex flex-col gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1.5 sm:p-2">
              <div className="flex gap-1.5">
                <input
                  value={privateRecipient}
                  onChange={(event) => setPrivateRecipient(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      if (privateRecipient.trim()) void fetchPrivateThread(privateRecipient.trim());
                    }
                  }}
                  list="private-chat-players"
                  placeholder="Tên người chơi để nhắn riêng"
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] sm:text-xs text-[var(--text-primary)] outline-none"
                />
                <datalist id="private-chat-players">
                  {privateConversations.map((conversation: ApiResponseData) => <option key={conversation.username} value={conversation.username} />)}
                </datalist>
                <button type="button" onClick={() => privateRecipient.trim() && void fetchPrivateThread(privateRecipient.trim())} className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] px-2.5 py-1 text-[11px] sm:text-xs text-[var(--text-primary)] shrink-0">Mở</button>
              </div>
              {privateConversations.length > 0 && (
                <div className="flex gap-1 overflow-x-auto">
                  {privateConversations.map((conversation: ApiResponseData) => (
                    <button key={conversation.username} type="button" onClick={() => {
                      setPrivateRecipient(conversation.username);
                      void fetchPrivateThread(conversation.username);
                    }} className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] ${privateRecipient === conversation.username ? "bg-amber-700 text-white" : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"}`}>
                      {conversation.username}{Number(conversation.unread_count) > 0 ? ` · ${conversation.unread_count}` : ""}
                    </button>
                  ))}
                </div>
              )}
              <div className="text-[9px] text-[var(--text-muted)] leading-tight">Phí: 1 NT/tin; tin đầu tiên thêm 1 NT phí kết nối.</div>
            </div>
          )}

          {/* Message View Area */}
          <div
            ref={chatContainerRef}
            className="bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl sm:rounded-2xl p-1.5 sm:p-2 flex-grow overflow-y-auto flex flex-col gap-1 font-mono text-[10.5px] sm:text-[11px] md:text-xs"
          >
            {baoHoangMessages.length === 0 ? (
              <div className="text-zinc-400 dark:text-zinc-650 text-center py-8 sm:py-14">
                Kênh chat trống. Hãy gửi tin nhắn đầu tiên!
              </div>
            ) : (
              baoHoangMessages.map((msg, index) => {
                const isMe = msg.sender_username === player?.username;
                const isSystem = msg.sender_id === "11111111-1111-1111-1111-111111111111";
                // Card container styles
                const cardClass = isSystem
                  ? "w-full bg-[#2a1b10] border border-[#a8793d] rounded-lg p-1.5 sm:p-2"
                  : "w-full bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg p-1.5 sm:p-2 group";

                const nameColorClass = isSystem
                  ? "text-[#f2c65f] font-bold"
                  : `${rankNameColors[Number(msg.sender_rank)] || (isMe ? "text-sky-600 dark:text-sky-400" : "text-zinc-500 dark:text-zinc-400")} font-bold ${!isMe ? "cursor-pointer hover:brightness-125 hover:underline decoration-dotted transition-colors" : ""}`;

                const contentColorClass = isSystem ? "text-[#f1dfbd]" : "text-zinc-800 dark:text-zinc-200";

                return (
                  <div key={msg.id || index} className={`${cardClass} leading-snug sm:leading-relaxed break-words flex items-start gap-1.5`}>
                    <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full shrink-0 overflow-hidden bg-zinc-300 dark:bg-zinc-800 flex items-center justify-center text-[6px] sm:text-[7px] font-bold text-zinc-500 mt-0.5">
                      {msg.sender_avatar ? (
                        <img src={msg.sender_avatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        msg.sender_username.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1 leading-relaxed break-words">
                      <span className="mr-1.5">
                        {!isSystem ? (
                          <button
                            type="button"
                            onClick={() => void fetchPlayerProfile(msg.sender_username)}
                            className={`${nameColorClass} rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300`}
                            title="Xem hồ sơ người chơi"
                          >
                            {msg.sender_username}
                          </button>
                        ) : (
                          <span className={nameColorClass}>{msg.sender_username}</span>
                        )}
                        {msg.sender_title && (
                          <span className="mr-1" title={(achievements.find((a: ApiResponseData) => a.id === msg.sender_title) as ApiResponseData)?.name || msg.sender_title}>
                            {(achievements.find((a: ApiResponseData) => a.id === msg.sender_title) as ApiResponseData)?.icon || "🏆"}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleTimeVisibility(msg.id || index.toString())}
                          aria-label={`Thời gian gửi tin nhắn của ${msg.sender_username}`}
                          aria-expanded={Boolean(showTimeIds[msg.id || index.toString()])}
                          title="Hiện thời gian gửi"
                          className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-sm align-middle text-left text-zinc-400 hover:text-zinc-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
                        >
                          {showTimeIds[msg.id || index.toString()] ? (
                            <span className="whitespace-nowrap text-[8.5px] font-normal normal-case text-zinc-400">{formatRelativeTime(msg.created_at)}</span>
                          ) : (
                            <Clock aria-hidden="true" className="h-3 w-3" />
                          )}
                        </button>
                        {!isSystem && (
                          <button
                            type="button"
                            onClick={() => handleReply(msg.sender_username)}
                            aria-label={`Nhắc tên ${msg.sender_username}`}
                            title="Nhắc tên"
                            className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-sm align-middle text-zinc-400 opacity-60 transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
                          >
                            <CornerUpLeft aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        )}
                        :
                      </span>
                      <span className={`${contentColorClass} ml-0.5`}>{msg.content}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Chat input form */}
          <form onSubmit={handleSendChat} className="flex gap-2">
            <input
              ref={inputRef}
              name="chat-message"
              autoComplete="off"
              aria-label={activeChannel === "private" ? `Tin nhắn riêng${privateRecipient ? ` tới ${privateRecipient}` : ""}` : `Tin nhắn kênh ${activeChannel}`}
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                activeChannel === "world"
                  ? "Kênh Thế Giới (tốn 10 NT)..."
                  : activeChannel === "general"
                  ? "Bảo Hoàng Thiên..."
                  : activeChannel === "private"
                  ? `Nhắn riêng${privateRecipient ? ` cho ${privateRecipient}` : ""}...`
                  : activeChannel === "region"
                  ? "Khu vực hiện tại..."
                  : "Nội bộ Bang Hội..."
              }
              maxLength={500}
              className="min-w-0 flex-grow bg-[var(--bg-surface)] border border-[var(--border-default)] focus:border-[var(--border-hover)] rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs md:text-sm text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-none transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] font-mono"
            />
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              disabled={actionLoading || !chatInput.trim()}
              className="h-9 w-9 sm:min-h-10 sm:min-w-10 bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:bg-[var(--bg-surface)] hover:border-[var(--border-hover)] disabled:bg-[var(--bg-elevated)] disabled:text-zinc-400 text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2.5 sm:px-4 rounded-xl transition-colors flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
            >
              {actionLoading ? (
                <Loader2 className="w-3.5 h-3.5 md:w-4 md:h-4 animate-spin text-zinc-400 dark:text-zinc-500" />
              ) : (
                <Send className="w-3.5 h-3.5 md:w-4 md:h-4" />
              )}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
