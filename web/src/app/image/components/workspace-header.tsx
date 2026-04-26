"use client";

import { Download, LayoutGrid, LayoutList, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type WorkspaceHeaderProps = {
  historyCollapsed: boolean;
  selectedConversationTitle?: string | null;
  viewMode: "grid" | "gallery";
  hasImages: boolean;
  onToggleHistory: () => void;
  onViewModeChange: (mode: "grid" | "gallery") => void;
  onDownloadImages: () => void;
};

export function WorkspaceHeader({
  historyCollapsed,
  selectedConversationTitle,
  viewMode,
  hasImages,
  onToggleHistory,
  onViewModeChange,
  onDownloadImages,
}: WorkspaceHeaderProps) {
  return (
    <div className="border-b border-stone-200/80 px-4 py-2 sm:px-5 sm:py-2.5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <Button
            type="button"
            variant="ghost"
            className="h-9 shrink-0 rounded-full px-2 text-stone-600 hover:bg-stone-100 hover:text-stone-900 sm:h-10 sm:px-3"
            onClick={onToggleHistory}
            title={historyCollapsed ? "展开历史" : "收起历史"}
          >
            {historyCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            <span className="ml-1.5 hidden text-sm font-medium sm:inline">{historyCollapsed ? "展开" : "收起"}</span>
          </Button>

          <h1 className="shrink-0 text-base font-semibold tracking-tight text-stone-950 sm:text-lg">图片工作台</h1>

          {selectedConversationTitle ? (
            <span className="hidden min-w-0 max-w-[120px] truncate rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-500 md:inline-block lg:max-w-[240px]">
              {selectedConversationTitle}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {hasImages ? (
            <Button
              type="button"
              variant="outline"
              className="h-8 rounded-full border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 shadow-none hover:bg-stone-50 sm:h-9 sm:px-4 sm:text-sm"
              onClick={onDownloadImages}
            >
              <Download className="mr-1.5 size-3.5" />
              打包下载
            </Button>
          ) : null}

          <div className="flex items-center gap-0.5 rounded-full border border-stone-200 bg-white p-0.5 shadow-none">
            <button
              type="button"
              onClick={() => onViewModeChange("grid")}
              className={cn(
                "flex size-7 items-center justify-center rounded-full transition sm:size-8",
                viewMode === "grid" ? "bg-stone-900 text-white" : "text-stone-400 hover:bg-stone-100 hover:text-stone-600"
              )}
              title="网格视图"
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("gallery")}
              className={cn(
                "flex size-7 items-center justify-center rounded-full transition sm:size-8",
                viewMode === "gallery" ? "bg-stone-900 text-white" : "text-stone-400 hover:bg-stone-100 hover:text-stone-600"
              )}
              title="画廊视图"
            >
              <LayoutList className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
