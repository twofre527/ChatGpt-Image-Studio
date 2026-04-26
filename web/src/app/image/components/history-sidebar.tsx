"use client";

import { useState } from "react";

import { History, LoaderCircle, MessageSquarePlus, Trash2 } from "lucide-react";

import { AppImage as Image } from "@/components/app-image";
import { Button } from "@/components/ui/button";
import type { ImageConversation, ImageMode } from "@/store/image-conversations";
import { cn } from "@/lib/utils";

type HistorySidebarProps = {
  conversations: ImageConversation[];
  selectedConversationId: string | null;
  isLoadingHistory: boolean;
  hasActiveTasks: boolean;
  activeConversationIds: Set<string>;
  modeLabelMap: Record<ImageMode, string>;
  buildConversationPreviewSource: (conversation: ImageConversation) => string;
  formatConversationTime: (value: string) => string;
  onCreateDraft: () => void;
  onClearHistory: () => Promise<void>;
  onFocusConversation: (id: string) => void;
  onDeleteConversation: (id: string) => Promise<void>;
};

export function HistorySidebar({
  conversations,
  selectedConversationId,
  isLoadingHistory,
  hasActiveTasks,
  activeConversationIds,
  modeLabelMap,
  buildConversationPreviewSource,
  formatConversationTime,
  onCreateDraft,
  onClearHistory,
  onFocusConversation,
  onDeleteConversation,
}: HistorySidebarProps) {
  const [historyTab, setHistoryTab] = useState<"all" | "loop">("all");

  const filteredConversations = conversations.filter((item) => {
    if (historyTab === "loop") {
      return item.mode === "loop" || item.turns?.some((t) => t.mode === "loop" || !!t.loopInfo);
    }
    return true;
  });
  return (
    <aside className="order-2 max-h-[36vh] overflow-hidden rounded-[28px] border border-stone-200 bg-[#f8f8f7] shadow-[0_8px_30px_rgba(15,23,42,0.04)] lg:order-none lg:max-h-none lg:min-h-0">
      <div className="flex h-full min-h-0 flex-col">
        <div className="border-b border-stone-200/80 px-3 py-3 sm:px-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-stone-900">历史记录</h2>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-stone-500 shadow-sm">
              {filteredConversations.length}
            </span>
          </div>

          <div className="mt-4 flex items-center gap-1 rounded-2xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setHistoryTab("all")}
              className={cn(
                "flex-1 rounded-[14px] py-1.5 text-xs font-bold tracking-wider transition uppercase",
                historyTab === "all" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500 hover:text-stone-700"
              )}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab("loop")}
              className={cn(
                "flex-1 rounded-[14px] py-1.5 text-xs font-bold tracking-wider transition uppercase",
                historyTab === "loop" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500 hover:text-stone-700"
              )}
            >
              Loop
            </button>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <Button className="h-11 flex-1 rounded-2xl bg-stone-950 text-white hover:bg-stone-800" onClick={onCreateDraft}>
              <MessageSquarePlus className="size-4" />
              新建对话
            </Button>
            <Button
              variant="outline"
              className="h-11 rounded-2xl border-stone-200 bg-white px-3 text-stone-600 hover:bg-stone-50"
              onClick={() => void onClearHistory()}
              disabled={filteredConversations.length === 0 || hasActiveTasks}
              title={hasActiveTasks ? "有任务运行中时不能清空历史" : "清空历史记录"}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
          {isLoadingHistory ? (
            <div className="flex items-center gap-2 rounded-2xl px-3 py-3 text-sm text-stone-500">
              <LoaderCircle className="size-4 animate-spin" />
              正在读取会话记录
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-3 py-4 text-sm leading-6 text-stone-500">
              {historyTab === "loop" ? "还没有循环生图记录。" : "还没有历史记录。创建第一条图片任务后，会在这里保留缩略图和提示词摘要。"}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredConversations.map((conversation) => {
                const active = conversation.id === selectedConversationId;
                const isDeletingDisabled = activeConversationIds.has(conversation.id);
                const previewSrc = buildConversationPreviewSource(conversation);
                return (
                  <div
                    key={conversation.id}
                    className={cn(
                      "group rounded-[22px] border p-2 transition",
                      active
                        ? "border-stone-200 bg-white shadow-sm"
                        : "border-transparent bg-transparent hover:border-stone-200/80 hover:bg-white/70",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onFocusConversation(conversation.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100">
                          {previewSrc ? (
                            <Image
                              src={previewSrc}
                              alt={conversation.title}
                              width={56}
                              height={56}
                              unoptimized
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <History className="size-4 text-stone-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-500">
                              {modeLabelMap[conversation.mode]}
                            </span>
                            <span className="truncate text-xs text-stone-400">
                              {formatConversationTime(conversation.createdAt)}
                            </span>
                          </div>
                          <div className="mt-1 truncate text-sm font-medium text-stone-800">{conversation.title}</div>
                          <div className="mt-1 line-clamp-1 text-xs leading-5 text-stone-500">
                            {conversation.prompt || "无额外提示词"}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteConversation(conversation.id)}
                        disabled={isDeletingDisabled}
                        title={isDeletingDisabled ? "当前会话仍在处理中，暂时不能删除" : "删除会话"}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl text-stone-400 opacity-100 transition hover:bg-stone-100 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-stone-400 lg:opacity-0 lg:group-hover:opacity-100 lg:disabled:opacity-40"
                        aria-label="删除会话"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
