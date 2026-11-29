"use client";

import React from "react";
import { X } from "lucide-react";
import { useAccessibleDialog } from "@/hooks/useAccessibleDialog";
import { getFeatureViewMeta } from "@/lib/view-registry";

export interface FeatureViewShellProps {
  currentView: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const FeatureViewShell: React.FC<FeatureViewShellProps> = ({
  currentView,
  onClose,
  children,
}) => {
  const { title, artwork, wide, fullBleed } = getFeatureViewMeta(currentView);
  const { dialogRef, onKeyDown } = useAccessibleDialog<HTMLElement>(onClose, true, currentView);

  return (
    <div
      className={`absolute inset-0 z-[45] flex items-center justify-center ${
        fullBleed ? "" : "bg-black/55 backdrop-blur-[2px] md:p-4"
      }`}
    >
      <section
        ref={dialogRef}
        onKeyDown={onKeyDown}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`mmo-panel-theme mmo-paper-theme mmo-paper-surface relative flex h-full w-full flex-col overflow-hidden text-[var(--text-primary,#f4e8cb)] ${
          fullBleed
            ? ""
            : `md:h-[min(90dvh,900px)] md:max-h-[90dvh] md:rounded-2xl ${
                wide ? "md:w-[min(76vw,1100px)]" : "md:w-[min(64vw,820px)]"
              }`
        }`}
      >
        {!fullBleed && (
          <div className="mmo-paper-heading relative isolate flex min-h-12 sm:min-h-14 shrink-0 items-center justify-between gap-3 overflow-hidden px-3.5 sm:px-5">
            {artwork && (
              <img
                src={artwork}
                alt=""
                aria-hidden="true"
                loading="lazy"
                className="pointer-events-none absolute right-12 top-0 h-full w-20 object-contain opacity-25 sm:right-16 sm:w-24"
              />
            )}
            <div className="relative z-[1] min-w-0">
              <div className="truncate font-serif text-base font-semibold text-[var(--text-primary,#f4e8cb)]">
                {title}
              </div>
              <div className="hidden text-[10px] uppercase tracking-[.2em] text-[#795a34] sm:block">
                Cổ Giới · Bảng điều khiển
              </div>
            </div>
            <div className="relative z-[1] flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng bảng điều khiển"
                className="mmo-bamboo-action grid h-11 w-11 shrink-0 place-items-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${
            fullBleed ? "p-0" : "p-2 pb-24 sm:p-4 sm:pb-8"
          }`}
        >
          {children}
        </div>
      </section>
    </div>
  );
};
