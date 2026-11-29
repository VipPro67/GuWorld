export type FloatingHudSlot = "chat" | "chat-toggle" | "radar" | "refine";
export type FloatingChatWidth = "sm" | "md" | "lg";
export type FloatingHudPlacement = "default" | "mmo";

const CHAT_WIDTH_CLASSES: Record<FloatingChatWidth, string> = {
  sm: "w-[min(22rem,calc(100vw-1rem))] sm:w-[380px] md:w-[440px]",
  md: "w-[min(26rem,calc(100vw-1rem))] sm:w-[500px] md:w-[560px]",
  lg: "w-[min(30rem,calc(100vw-1rem))] sm:w-[620px] md:w-[720px] lg:w-[820px]",
};

export function getFloatingChatWidthClass(width: FloatingChatWidth): string {
  return CHAT_WIDTH_CLASSES[width];
}

export function getFloatingHudSlotClass(
  slot: FloatingHudSlot,
  placement: FloatingHudPlacement = "default",
  options?: { refinePanelVisible?: boolean }
): string {
  switch (slot) {
    case "chat":
      return placement === "mmo"
        ? "fixed bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] left-2 sm:left-[calc(env(safe-area-inset-left)+0.75rem)] z-40"
        : "fixed bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] right-2 sm:bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] sm:right-[calc(env(safe-area-inset-right)+1.5rem)] z-40";
    case "chat-toggle": {
      if (placement === "mmo") {
        // Keep chat toggle clear of the bottom-left mobile MMO action/joystick area without overlapping refine sheet.
        const mobileBottom = options?.refinePanelVisible
          ? "bottom-[calc(env(safe-area-inset-bottom)+12.5rem)]"
          : "bottom-[calc(env(safe-area-inset-bottom)+9.5rem)]";
        return `fixed ${mobileBottom} left-[calc(env(safe-area-inset-left)+0.75rem)] md:bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40`;
      }
      const mobileBottom = options?.refinePanelVisible
        ? "bottom-[calc(env(safe-area-inset-bottom)+11rem)] md:bottom-[calc(env(safe-area-inset-bottom)+1.5rem)]"
        : "bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] sm:bottom-[calc(env(safe-area-inset-bottom)+1.5rem)]";
      return `fixed ${mobileBottom} right-2 sm:right-[calc(env(safe-area-inset-right)+1.5rem)] z-40`;
    }
    case "radar":
      return "fixed bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] right-2 sm:bottom-[calc(env(safe-area-inset-bottom)+1rem)] sm:right-[calc(env(safe-area-inset-right)+1rem)] z-[46] w-[min(24rem,calc(100vw-1rem))]";
    case "refine":
      return "fixed bottom-0 left-0 right-0 z-[90] md:bottom-4 md:right-4 md:left-auto md:w-[380px]";
  }
}
