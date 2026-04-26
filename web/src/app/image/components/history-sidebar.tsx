"use client";
 
import { History, LoaderCircle, MessageSquarePlus, Sparkles, Trash2, X } from "lucide-react";
 
import { AppImage as Image } from "@/components/app-image";
import { Button } from "@/components/ui/button";
import type { ImageConversation, ImageConversationTurn, ImageMode } from "@/store/image-conversations";
import { cn } from "@/lib/utils";
 
type HistorySidebarProps = {
  conversations: ImageConversation[];
  selectedConversationId: string | null;
  selectedConversationTurns: ImageConversationTurn[];
  sidebarTab: "history" | "loop";
  isLoadingHistory: boolean;
  hasActiveTasks: boolean;
  activeConversationIds: Set<string>;
  modeLabelMap: Record<ImageMode, string>;
  buildConversationPreviewSource: (conversation: ImageConversation) => string;
  formatConversationTime: (value: string) => string;
  onSidebarTabChange: (tab: "history" | "loop") => void;
  onCreateDraft: () => void;
  onClearHistory: () => Promise<void>;
  onFocusConversation: (id: string) => void;
  onDeleteConversation: (id: string) => Promise<void>;
};
 
export function HistorySidebar({
  conversations,
  selectedConversationId,
  selectedConversationTurns,
  sidebarTab,
  isLoadingHistory,
  hasActiveTasks,
  activeConversationIds,
  modeLabelMap,
  buildConversationPreviewSource,
  formatConversationTime,
  onSidebarTabChange,
  onCreateDraft,
  onClearHistory,
  onFocusConversation,
  onDeleteConversation,
}: HistorySidebarProps) {
  const filteredLoopTurns = selectedConversationTurns.filter((t) => !!t.loopInfo);

  return (
    <aside className="order-2 max-h-[40vh] overflow-hidden rounded-[28px] border border-stone-200 bg-[#f8f8f7] shadow-[0_8px_30px_rgba(15,23,42,0.04)] lg:order-none lg:max-h-none lg:min-h-0">
      <div className="flex h-full min-h-0 flex-col">
        <div className="border-b border-stone-200/80 px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-stone-900">
                {sidebarTab === "history" ? "历史记录" : "循环生图详情"}
              </h2>
            </div>
            <div className="flex items-center gap-1">
              <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-stone-500 shadow-sm">
                {sidebarTab === "history" ? conversations.length : filteredLoopTurns.length}
              </span>
              {sidebarTab === "loop" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="size-8 rounded-full p-0"
                  onClick={() => onSidebarTabChange("history")}
                >
                  <X className="size-4" />
                </Button>
              )}
            </div>
          </div>
 
          {sidebarTab === "history" && (
            <div className="mt-4 flex items-center gap-2">
              <Button className="h-11 flex-1 rounded-2xl bg-stone-950 text-white hover:bg-stone-800" onClick={onCreateDraft}>
                <MessageSquarePlus className="size-4" />
                新建对话
              </Button>
              <Button
                variant="outline"
                className="h-11 rounded-2xl border-stone-200 bg-white px-3 text-stone-600 hover:bg-stone-50"
                onClick={() => void onClearHistory()}
                disabled={conversations.length === 0 || hasActiveTasks}
                title={hasActiveTasks ? "有任务运行中时不能清空历史" : "清空历史记录"}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          )}
        </div>
 
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
          {isLoadingHistory ? (
            <div className="flex items-center gap-2 rounded-2xl px-3 py-3 text-sm text-stone-500">
              <LoaderCircle className="size-4 animate-spin" />
              正在读取会话记录
            </div>
          ) : sidebarTab === "history" ? (
            conversations.length === 0 ? (
              <div className="px-3 py-4 text-sm leading-6 text-stone-500">
                还没有历史记录。创建第一条图片任务后，会在这里保留缩略图和提示词摘要。
              </div>
            ) : (
              <div className="space-y-2">
                {conversations.map((conversation) => {
                  const active = conversation.id === selectedConversationId;
                  const isDeletingDisabled = activeConversationIds.has(conversation.id);
                  const previewSrc = buildConversationPreviewSource(conversation);
                  const hasLoops = conversation.turns?.some((t) => !!t.loopInfo);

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
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-stone-100">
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
                            <div className="mt-2 truncate text-sm font-medium text-stone-800">{conversation.title}</div>
                            <div className="mt-1 line-clamp-2 text-xs leading-5 text-stone-500">
                              {conversation.prompt || "无额外提示词"}
                            </div>
                            {hasLoops && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onFocusConversation(conversation.id);
                                  onSidebarTabChange("loop");
                                }}
                                className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-stone-500 transition hover:text-stone-900"
                              >
                                <Sparkles className="size-3" />
                                查看循环详细
                              </button>
                            )}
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
            )
          ) : filteredLoopTurns.length === 0 ? (
            <div className="px-3 py-4 text-sm leading-6 text-stone-500 text-center">
              该对话还没有循环生图记录。
            </div>
          ) : (
            <div className="space-y-6 px-1">
              {filteredLoopTurns.map((turn) => (
                <div key={turn.id} className="relative pl-6">
                  {/* Timeline Connector */}
                  <div className="absolute bottom-0 left-[7px] top-0 w-0.5 bg-stone-200 last:bottom-auto last:h-3" />
                  {/* Timeline Dot */}
                  <div className="absolute left-0 top-1.5 z-10 size-[16px] rounded-full border-2 border-white bg-stone-950 shadow-sm" />
 
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900">
                        第 {turn.loopInfo?.round}/{turn.loopInfo?.totalRounds} 轮 · {turn.loopInfo?.index}/{turn.loopInfo?.totalPrompts} 张
                      </span>
                      <span className="text-[10px] text-stone-400">{formatConversationTime(turn.createdAt)}</span>
                    </div>
                    <div className="line-clamp-2 text-xs leading-relaxed text-stone-500 italic">{turn.prompt}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {turn.images.map((img, idx) => (
                        <div
                          key={idx}
                          className="size-12 overflow-hidden rounded-lg border border-stone-200 bg-stone-100"
                        >
                          {img.b64_json ? (
                            <img
                              src={`data:image/png;base64,${img.b64_json}`}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <LoaderCircle className="size-3 animate-spin text-stone-300" />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
