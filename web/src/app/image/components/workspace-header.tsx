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
    <div className="border-b border-stone-200/80 px-5 py-4 sm:px-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-full border-stone-200 bg-white px-4 text-stone-700 shadow-none"
            onClick={onToggleHistory}
          >
            {historyCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            {historyCollapsed ? "展开历史" : "收起历史"}
          </Button>
          <h1 className="text-xl font-semibold tracking-tight text-stone-950 sm:text-[22px]">图片工作台</h1>
          {selectedConversationTitle ? (
            <span className="truncate rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">
              {selectedConversationTitle}
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-2">
          {hasImages ? (
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-full border-stone-200 bg-white px-4 text-stone-700 shadow-none hover:bg-stone-50"
              onClick={onDownloadImages}
            >
              <Download className="size-4" />
              打包下载
            </Button>
          ) : null}

          <div className="flex items-center gap-1 rounded-full border border-stone-200 bg-white p-1 shadow-none">
            <button
              type="button"
              onClick={() => onViewModeChange("grid")}
              className={cn(
                "flex size-8 items-center justify-center rounded-full transition",
                viewMode === "grid" ? "bg-stone-900 text-white" : "text-stone-400 hover:bg-stone-100 hover:text-stone-600"
              )}
              title="网格视图"
            >
              <LayoutGrid className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange("gallery")}
              className={cn(
                "flex size-8 items-center justify-center rounded-full transition",
                viewMode === "gallery" ? "bg-stone-900 text-white" : "text-stone-400 hover:bg-stone-100 hover:text-stone-600"
              )}
              title="画廊视图"
            >
              <LayoutList className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
