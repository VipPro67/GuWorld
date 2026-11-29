"use client";

import React, { useEffect, useRef, forwardRef, useImperativeHandle, useId } from "react";
import { createPortal } from "react-dom";
import { GameButton } from "./GameButton";
import { GameDisclosure } from "./GameDisclosure";

let activeGameModalCount = 0;
let bodyOverflowBeforeGameModal = "";

export type GameModalSize =
  | "sm"
  | "md"
  | "lg"
  | "xl"
  | "2xl"
  | "3xl"
  | "4xl"
  | "5xl"
  | "6xl"
  | "7xl"
  | "full";

export type GameModalPresentation = "dialog" | "sheet" | "fullscreen-mobile";
export type GameModalLayer = "base" | "elevated" | "critical";

export interface GameModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  size?: GameModalSize;
  variant?: "default" | "danger" | "success" | "warning";
  presentation?: GameModalPresentation;
  layer?: GameModalLayer;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  showCloseButton?: boolean;
  artwork?: string;
  className?: string;
  bodyClassName?: string;
  headerClassName?: string;
  headerExtra?: React.ReactNode;
  portalContainer?: HTMLElement | null;
}

const focusableSelector = [
  "button:not(:disabled)",
  "a[href]",
  "input:not(:disabled):not([type=hidden])",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "[contenteditable=true]",
  "summary",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getVisibleFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter((element) => {
    const style = window.getComputedStyle(element);
    return (
      element.getClientRects().length > 0 &&
      style.visibility !== "hidden" &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]')
    );
  });
}

const layerClasses: Record<GameModalLayer, string> = {
  base: "z-50",
  elevated: "z-[110]",
  critical: "z-[200]",
};

const presentationContainerClasses: Record<GameModalPresentation, string> = {
  dialog:
    "items-center justify-center px-3 sm:px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)]",
  sheet:
    "items-end sm:items-center justify-center px-0 sm:px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-0 sm:pb-[calc(env(safe-area-inset-bottom)+1rem)]",
  "fullscreen-mobile":
    "items-stretch sm:items-center justify-center p-0 sm:p-4",
};

const presentationPanelClasses: Record<GameModalPresentation, string> = {
  dialog: "rounded-2xl sm:rounded-3xl max-h-[90dvh]",
  sheet: "rounded-t-2xl rounded-b-none sm:rounded-3xl max-h-[92dvh] sm:max-h-[90dvh]",
  "fullscreen-mobile": "h-full sm:h-auto sm:max-h-[90dvh] rounded-none sm:rounded-3xl",
};

const sizeClasses: Record<GameModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
  "3xl": "max-w-3xl",
  "4xl": "max-w-4xl",
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
  "7xl": "max-w-7xl",
  full: "max-w-[95vw]",
};

const variantClasses = {
  default: "border-border",
  danger: "border-red-500/30 shadow-[0_0_30px_rgba(239,68,68,0.15)]",
  success: "border-emerald-500/30 shadow-[0_0_30px_rgba(16,185,129,0.15)]",
  warning: "border-amber-500/30 shadow-[0_0_30px_rgba(245,158,11,0.15)]",
};

export const GameModal = forwardRef<HTMLDivElement, GameModalProps>(
  (
    {
      open,
      onClose,
      title,
      description,
      size = "md",
      variant = "default",
      presentation = "dialog",
      layer = "base",
      children,
      footer,
      closeOnOverlayClick = true,
      closeOnEscape = true,
      showCloseButton = true,
      artwork,
      className = "",
      bodyClassName = "",
      headerClassName = "",
      headerExtra,
      portalContainer,
      ...props
    },
    ref
  ) => {
    const titleId = useId();
    const modalRef = useRef<HTMLDivElement>(null);
    const previouslyFocusedRef = useRef<HTMLElement | null>(null);
    useImperativeHandle(ref, () => modalRef.current as HTMLDivElement, [open]);

    useEffect(() => {
      if (!open) return;
      previouslyFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (activeGameModalCount === 0) bodyOverflowBeforeGameModal = document.body.style.overflow;
      activeGameModalCount += 1;
      document.body.style.overflow = "hidden";
      const frame = requestAnimationFrame(() => {
        const firstControl = modalRef.current ? getVisibleFocusableElements(modalRef.current)[0] : undefined;
        (firstControl || modalRef.current)?.focus();
      });
      return () => {
        cancelAnimationFrame(frame);
        activeGameModalCount = Math.max(0, activeGameModalCount - 1);
        if (activeGameModalCount === 0) document.body.style.overflow = bodyOverflowBeforeGameModal;
        if (previouslyFocusedRef.current?.isConnected) previouslyFocusedRef.current.focus();
      };
    }, [open]);

    const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const controls = modalRef.current ? getVisibleFocusableElements(modalRef.current) : [];
      if (!controls.length) {
        event.preventDefault();
        modalRef.current?.focus();
        return;
      }
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    if (!open) return null;

    const hasHeader = Boolean(title || description || headerExtra || showCloseButton);

    const modalContent = (
      <div
        className={[
          "mmo-paper-theme fixed inset-0 h-[100dvh] flex",
          layerClasses[layer],
          presentationContainerClasses[presentation],
        ].join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : "Hộp thoại"}
        onKeyDown={handleDialogKeyDown}
      >
        <div
          className="absolute inset-0 bg-zinc-950/65 backdrop-blur-[2px] transition-opacity"
          onClick={closeOnOverlayClick ? onClose : undefined}
          aria-hidden="true"
        />
        <div
          ref={modalRef}
          tabIndex={-1}
          className={[
            "relative w-full animate-in fade-in zoom-in-95 duration-200",
            "mmo-game-modal bg-surface",
            "shadow-2xl",
            "flex flex-col overflow-hidden",
            presentationPanelClasses[presentation],
            sizeClasses[size],
            variantClasses[variant],
            className,
          ].join(" ")}
          {...props}
        >
          {hasHeader && (
            <div className={["mmo-paper-heading relative isolate flex items-start justify-between gap-3 sm:gap-4 overflow-hidden p-3.5 sm:p-5 shrink-0", headerClassName].filter(Boolean).join(" ")}>
              {artwork && <img src={artwork} alt="" aria-hidden="true" loading="lazy" className="pointer-events-none absolute right-14 top-1/2 h-20 w-28 -translate-y-1/2 object-contain opacity-25" />}
              <div className="relative z-[1] min-w-0 flex-1">
                {title && (
                  <h2
                    id={titleId}
                    className="text-base sm:text-lg font-bold font-serif text-text-primary leading-snug"
                  >
                    {title}
                  </h2>
                )}
                {description && (
                  <GameDisclosure className="mt-1" summary="Thông tin">
                    {description}
                  </GameDisclosure>
                )}
                {headerExtra}
              </div>
              {showCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  className="relative z-[1] flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center p-1.5 rounded-xl text-text-muted hover:text-text-primary hover:bg-zinc-900/50 transition-colors"
                  aria-label="Đóng"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          )}
          <div
            className={[
              "flex-1 min-h-0 overflow-y-auto overscroll-contain",
              presentation === "sheet" ? "pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-5" : "",
              bodyClassName || "p-3 sm:p-5",
            ].filter(Boolean).join(" ")}
          >
            {children}
          </div>
          {footer && (
            <div
              className={[
                "flex items-center justify-end gap-2.5 sm:gap-3 p-3.5 sm:p-5 border-t border-border/50 bg-zinc-900/20 shrink-0",
                presentation === "sheet" ? "pb-[calc(env(safe-area-inset-bottom)+0.875rem)] sm:pb-5" : "",
              ].filter(Boolean).join(" ")}
            >
              {footer}
            </div>
          )}
        </div>
      </div>
    );

    if (portalContainer) {
      return createPortal(modalContent, portalContainer);
    }

    if (typeof document !== "undefined") {
      return createPortal(modalContent, document.body);
    }

    return null;
  }
);

GameModal.displayName = "GameModal";

export interface GameConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "success";
  loading?: boolean;
}

export const GameConfirmModal = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = "Xác nhận",
  cancelText = "Hủy",
  variant = "danger",
  loading = false,
}: GameConfirmModalProps) => (
  <GameModal
    open={open}
    onClose={onClose}
    title={title}
    variant={variant}
    size="sm"
    footer={
      <>
        <GameButton variant="ghost" onClick={onClose} disabled={loading}>
          {cancelText}
        </GameButton>
        <GameButton variant={variant} onClick={onConfirm} loading={loading}>
          {confirmText}
        </GameButton>
      </>
    }
  >
    <p className="text-text-secondary">{message}</p>
  </GameModal>
);

GameConfirmModal.displayName = "GameConfirmModal";

export interface GameAlertModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  message: string;
  variant?: "success" | "error" | "warning" | "info";
  actionText?: string;
  onAction?: () => void;
}

export const GameAlertModal = ({
  open,
  onClose,
  title,
  message,
  variant = "info",
  actionText = "Đóng",
  onAction,
}: GameAlertModalProps) => {
  const variantIcon = {
    success: (
      <svg className="w-12 h-12 text-success mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    error: (
      <svg className="w-12 h-12 text-error mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    warning: (
      <svg className="w-12 h-12 text-warning mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
    info: (
      <svg className="w-12 h-12 text-info mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  };

  return (
    <GameModal
      open={open}
      onClose={onClose}
      title={title}
      variant={variant === "error" ? "danger" : (variant === "info" ? "default" : variant)}
      size="sm"
      showCloseButton={false}
      footer={
        <div className="w-full">
          <GameButton variant="primary" className="w-full" onClick={() => { onAction?.(); onClose(); }}>
            {actionText}
          </GameButton>
        </div>
      }
    >
      <div className="text-center">
        {variantIcon[variant]}
        <p className="text-text-secondary">{message}</p>
      </div>
    </GameModal>
  );
};

GameAlertModal.displayName = "GameAlertModal";
