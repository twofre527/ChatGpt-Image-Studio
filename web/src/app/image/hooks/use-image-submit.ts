"use client";

import { useCallback } from "react";
import { toast } from "sonner";

import {
  editImage,
  generateImageWithOptions,
  upscaleImage,
  type ImageModel,
  type ImageQuality,
} from "@/lib/api";
import {
  finishImageTask,
  startImageTask,
} from "@/store/image-active-tasks";
import type {
  ImageConversation,
  ImageConversationTurn,
  ImageMode,
  StoredImage,
  StoredSourceImage,
} from "@/store/image-conversations";

import type { EditorTarget } from "./use-image-source-inputs";
import {
  buildConversationTitle,
  buildInpaintSourceReference,
  countFailures,
  createConversationTurn,
  createLoadingImages,
  dataUrlToFile,
  formatImageError,
  mergeResultImages,
  shouldFallbackSelectionEdit,
} from "../submit-utils";

type ActiveRequestState = {
  conversationId: string;
  turnId: string;
  mode: ImageMode;
  count: number;
  variant: "standard" | "selection-edit";
};

type UseImageSubmitOptions = {
  mode: ImageMode;
  imagePrompt: string;
  commonPrompt: string;
  imageModel: ImageModel;
  imageSources: StoredSourceImage[];
  maskSource: StoredSourceImage | null;
  sourceImages: StoredSourceImage[];
  parsedCount: number;
  imageSize: string;
  imageQuality: ImageQuality;
  upscaleScale: string;
  loopCount: string;
  loopAbortRef: React.MutableRefObject<boolean>;
  selectedConversationId: string | null;
  editorTarget: EditorTarget | null;
  isSubmitting: boolean;
  makeId: () => string;
  focusConversation: (conversationId: string) => void;
  closeSelectionEditor: () => void;
  setImagePrompt: (value: string) => void;
  setSourceImages: (value: StoredSourceImage[]) => void;
  setIsSubmitting: (value: boolean) => void;
  setActiveRequest: (value: ActiveRequestState | null) => void;
  setSubmitElapsedSeconds: (value: number) => void;
  setSubmitStartedAt: (value: number | null) => void;
  setLoopProgress: (value: { round: number; totalRounds: number; promptIndex: number; totalPrompts: number } | null) => void;
  setIsLoopStopping: (value: boolean) => void;
  persistConversation: (conversation: ImageConversation) => Promise<void>;
  updateConversation: (
    conversationId: string,
    updater: (current: ImageConversation | null) => ImageConversation,
  ) => Promise<void>;
  resetComposer: (nextMode?: ImageMode) => void;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function buildConversationBase(conversationId: string, draftTurn: ImageConversationTurn): ImageConversation {
  return {
    id: conversationId,
    title: draftTurn.title,
    mode: draftTurn.mode,
    prompt: draftTurn.prompt,
    model: draftTurn.model,
    count: draftTurn.count,
    size: draftTurn.size,
    quality: draftTurn.quality,
    scale: draftTurn.scale,
    sourceImages: draftTurn.sourceImages,
    images: draftTurn.images,
    createdAt: draftTurn.createdAt,
    status: draftTurn.status,
    commonPrompt: draftTurn.commonPrompt,
    error: draftTurn.error,
    turns: [draftTurn],
  };
}

export function useImageSubmit({
  mode,
  imagePrompt,
  commonPrompt,
  imageModel,
  imageSources,
  maskSource,
  sourceImages,
  parsedCount,
  imageSize,
  imageQuality,
  upscaleScale,
  loopCount,
  loopAbortRef,
  selectedConversationId,
  editorTarget,
  isSubmitting,
  makeId,
  focusConversation,
  closeSelectionEditor,
  setImagePrompt,
  setSourceImages,
  setIsSubmitting,
  setActiveRequest,
  setSubmitElapsedSeconds,
  setSubmitStartedAt,
  setLoopProgress,
  setIsLoopStopping,
  persistConversation,
  updateConversation,
  resetComposer,
}: UseImageSubmitOptions) {
  const handleSelectionEditSubmit = useCallback(async ({
    prompt,
    mask,
  }: {
    prompt: string;
    mask: {
      file: File;
      previewDataUrl: string;
    };
  }) => {
    if (!editorTarget) {
      return;
    }

    const sourceReference = buildInpaintSourceReference(editorTarget.image);
    const conversationId = editorTarget.conversationId;
    const turnId = makeId();
    const now = new Date().toISOString();
    const draftTurn = createConversationTurn({
      turnId,
      title: buildConversationTitle("edit", prompt, upscaleScale),
      mode: "edit",
      prompt,
      commonPrompt: commonPrompt || undefined,
      model: imageModel,
      count: 1,
      sourceImages: [
        {
          id: makeId(),
          role: "image",
          name: editorTarget.imageName,
          dataUrl: editorTarget.sourceDataUrl,
        },
        {
          id: makeId(),
          role: "mask",
          name: "mask.png",
          dataUrl: mask.previewDataUrl,
        },
      ],
      images: createLoadingImages(1, turnId),
      createdAt: now,
      status: "generating",
    });

    const startedAt = Date.now();
    setIsSubmitting(true);
    setActiveRequest({
      conversationId,
      turnId,
      mode: "edit",
      count: 1,
      variant: "selection-edit",
    });
    setSubmitElapsedSeconds(0);
    setSubmitStartedAt(startedAt);
    focusConversation(conversationId);
    setImagePrompt("");
    setSourceImages([]);
    closeSelectionEditor();
    startImageTask({
      conversationId,
      turnId,
      mode: "edit",
      count: 1,
      variant: "selection-edit",
      startedAt,
    });

    try {
      await updateConversation(conversationId, (current) => {
        if (!current) {
          return buildConversationBase(conversationId, draftTurn);
        }
        return {
          ...current,
          turns: [...(current.turns ?? []), draftTurn],
        };
      });

      let fallbackImageFile = sourceReference
        ? null
        : await dataUrlToFile(editorTarget.sourceDataUrl, editorTarget.imageName || "source.png");
      let data;
      try {
        data = await editImage({
          prompt,
          commonPrompt,
          images: fallbackImageFile ? [fallbackImageFile] : [],
          mask: mask.file,
          sourceReference,
          model: imageModel,
        });
      } catch (error) {
        if (!sourceReference || !shouldFallbackSelectionEdit(error)) {
          throw error;
        }
        fallbackImageFile =
          fallbackImageFile ??
          (await dataUrlToFile(editorTarget.sourceDataUrl, editorTarget.imageName || "source.png"));
        data = await editImage({
          prompt,
          commonPrompt,
          images: [fallbackImageFile],
          mask: mask.file,
          model: imageModel,
        });
      }
      const resultItems = mergeResultImages(turnId, data.data || [], 1);
      const failedCount = countFailures(resultItems);

      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: (current?.turns ?? [draftTurn]).map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                images: resultItems,
                status: failedCount > 0 ? "error" : "success",
                error: failedCount > 0 ? `其中 ${failedCount} 张处理失败` : undefined,
              }
            : turn,
        ),
      }));

      if (failedCount > 0) {
        toast.error(`已返回结果，但有 ${failedCount} 张处理失败`);
      } else {
        toast.success("图片已按选区编辑");
      }
    } catch (error) {
      const message = formatImageError(error);
      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: (current?.turns ?? [draftTurn]).map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                status: "error",
                error: message,
                images: turn.images.map((image) => ({
                  ...image,
                  status: "error" as const,
                  error: message,
                })),
              }
            : turn,
        ),
      }));
      toast.error(message);
    } finally {
      finishImageTask(conversationId, turnId);
      setIsSubmitting(false);
      setActiveRequest(null);
      setSubmitStartedAt(null);
    }
  }, [
    closeSelectionEditor,
    commonPrompt,
    editorTarget,
    focusConversation,
    imageModel,
    makeId,
    setActiveRequest,
    setImagePrompt,
    setIsSubmitting,
    setSourceImages,
    setSubmitElapsedSeconds,
    setSubmitStartedAt,
    updateConversation,
    upscaleScale,
  ]);

  const handleRetryTurn = useCallback(async (conversationId: string, turn: ImageConversationTurn) => {
    if (isSubmitting) {
      toast.error("正在处理中，请稍后再试");
      return;
    }

    const prompt = turn.prompt?.trim() ?? "";
    const turnMode = turn.mode || "generate";
    const turnSourceImages = Array.isArray(turn.sourceImages) ? turn.sourceImages : [];
    const turnImageSources = turnSourceImages.filter((item) => item.role === "image");
    const turnMaskSource = turnSourceImages.find((item) => item.role === "mask") ?? null;
    const turnScale = turnMode === "upscale" ? turn.scale || "2x" : undefined;
    const turnQuality = turn.quality || "high";
    const expectedCount = Math.max(1, turn.count || 1);

    if (turnMode === "generate" && !prompt) {
      toast.error("该记录缺少提示词，无法重试");
      return;
    }
    if ((turnMode === "edit" || turnMode === "upscale") && turnImageSources.length === 0) {
      toast.error("该记录缺少源图，无法重试");
      return;
    }

    const turnId = turn.id;
    const now = new Date().toISOString();
    const draftTurn = createConversationTurn({
      turnId,
      title: buildConversationTitle(turnMode, prompt, turnScale || upscaleScale),
      mode: turnMode,
      prompt,
      commonPrompt: turn.commonPrompt,
      model: turn.model,
      count: expectedCount,
      size: turn.size,
      quality: turnMode === "generate" && turnImageSources.length === 0 ? turnQuality : undefined,
      scale: turnScale,
      sourceImages: turnSourceImages,
      images: createLoadingImages(expectedCount, turnId),
      createdAt: now,
      status: "generating",
    });

    const startedAt = Date.now();
    setIsSubmitting(true);
    setActiveRequest({
      conversationId,
      turnId,
      mode: turnMode,
      count: expectedCount,
      variant: "standard",
    });
    setSubmitElapsedSeconds(0);
    setSubmitStartedAt(startedAt);
    focusConversation(conversationId);
    startImageTask({
      conversationId,
      turnId,
      mode: turnMode,
      count: expectedCount,
      variant: "standard",
      startedAt,
    });

    try {
      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: current?.turns?.map((item) => (item.id === turnId ? draftTurn : item)) ?? [draftTurn],
      }));

      let resultItems: StoredImage[] = [];
      if (turnMode === "generate") {
        if (turnImageSources.length > 0) {
          const files = await Promise.all(
            turnImageSources.map((item, index) => dataUrlToFile(item.dataUrl, item.name || `reference-${index + 1}.png`)),
          );
          const data = await editImage({ prompt, commonPrompt: turn.commonPrompt, images: files, model: turn.model });
          resultItems = mergeResultImages(turnId, data.data || [], 1);
        } else {
          const data = await generateImageWithOptions(prompt, {
            commonPrompt: turn.commonPrompt,
            model: turn.model,
            count: expectedCount,
            size: turn.size,
            quality: turnQuality,
          });
          resultItems = mergeResultImages(turnId, data.data || [], expectedCount);
        }
      }

      if (turnMode === "edit") {
        const files = await Promise.all(
          turnImageSources.map((item, index) => dataUrlToFile(item.dataUrl, item.name || `image-${index + 1}.png`)),
        );
        const mask = turnMaskSource ? await dataUrlToFile(turnMaskSource.dataUrl, turnMaskSource.name || "mask.png") : null;
        const data = await editImage({ prompt, commonPrompt: turn.commonPrompt, images: files, mask, model: turn.model });
        resultItems = mergeResultImages(turnId, data.data || [], 1);
      }

      if (turnMode === "upscale") {
        const file = await dataUrlToFile(turnImageSources[0].dataUrl, turnImageSources[0].name || "upscale.png");
        const data = await upscaleImage({ image: file, prompt, commonPrompt: turn.commonPrompt, scale: turnScale || "2x", model: turn.model });
        resultItems = mergeResultImages(turnId, data.data || [], 1);
      }

      const failedCount = countFailures(resultItems);
      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: (current?.turns ?? [draftTurn]).map((item) =>
          item.id === turnId
            ? {
                ...item,
                images: resultItems,
                status: failedCount > 0 ? "error" : "success",
                error: failedCount > 0 ? `其中 ${failedCount} 张处理失败` : undefined,
              }
            : item,
        ),
      }));

      if (failedCount > 0) {
        toast.error(`已返回结果，但有 ${failedCount} 张处理失败`);
      } else {
        toast.success(turnMode === "generate" ? "图片已生成" : turnMode === "edit" ? "图片已编辑" : "图片已放大");
      }
    } catch (error) {
      const message = formatImageError(error);
      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: (current?.turns ?? [draftTurn]).map((item) =>
          item.id === turnId
            ? {
                ...item,
                status: "error",
                error: message,
                images: item.images.map((image) => ({
                  ...image,
                  status: "error" as const,
                  error: message,
                })),
              }
            : item,
        ),
      }));
      toast.error(message);
    } finally {
      finishImageTask(conversationId, turnId);
      setIsSubmitting(false);
      setActiveRequest(null);
      setSubmitStartedAt(null);
    }
  }, [focusConversation, isSubmitting, setActiveRequest, setIsSubmitting, setSubmitElapsedSeconds, setSubmitStartedAt, updateConversation, upscaleScale]);

  const handleSubmit = useCallback(async () => {
    const prompt = imagePrompt.trim();
    if (mode === "generate" && !prompt) {
      toast.error("请输入提示词");
      return;
    }
    if (mode === "edit" && imageSources.length === 0) {
      toast.error("编辑模式至少需要一张源图");
      return;
    }
    if (mode === "edit" && !prompt) {
      toast.error("编辑模式需要提示词");
      return;
    }
    if (mode === "upscale" && imageSources.length === 0) {
      toast.error("放大模式需要一张源图");
      return;
    }
    if (mode === "loop" && !prompt) {
      toast.error("循环生图模式需要提示词");
      return;
    }

    const conversationId = selectedConversationId ?? makeId();
    const now = new Date().toISOString();

    if (mode === "loop") {
      const prompts = prompt
        .split("---")
        .map((p) => p.trim())
        .filter(Boolean);
      if (prompts.length === 0) {
        toast.error("请使用 --- 分隔多个提示词");
        return;
      }

      const totalRounds = parseInt(loopCount, 10) || 1;
      const totalPrompts = prompts.length;

      loopAbortRef.current = false;
      setIsLoopStopping(false);
      setIsSubmitting(true);
      focusConversation(conversationId);
      setLoopProgress({ round: 1, totalRounds, promptIndex: 1, totalPrompts });
      setImagePrompt("");

      try {
        for (let r = 0; r < totalRounds; r++) {
          for (let pIdx = 0; pIdx < prompts.length; pIdx++) {
            if (loopAbortRef.current) break;

            const p = prompts[pIdx];
            setLoopProgress({ round: r + 1, totalRounds, promptIndex: pIdx + 1, totalPrompts });

            const turnId = makeId();
            const startedAt = Date.now();
            const expectedCount = parsedCount;
            const draftTurn = createConversationTurn({
              turnId,
              title: buildConversationTitle("generate", p, upscaleScale),
              mode: "generate",
              prompt: p,
              commonPrompt: commonPrompt || undefined,
              model: imageModel,
              count: expectedCount,
              size: imageSize,
              quality: imageQuality,
              images: createLoadingImages(expectedCount, turnId),
              createdAt: new Date().toISOString(),
              status: "generating",
              loopInfo: {
                round: r + 1,
                index: pIdx + 1,
                totalRounds,
                totalPrompts,
              },
            });

            setActiveRequest({ conversationId, turnId, mode: "generate", count: expectedCount, variant: "standard" });
            setSubmitElapsedSeconds(0);
            setSubmitStartedAt(startedAt);
            startImageTask({ conversationId, turnId, mode: "generate", count: expectedCount, variant: "standard", startedAt });

            if (r === 0 && pIdx === 0 && !selectedConversationId) {
              await persistConversation(buildConversationBase(conversationId, draftTurn));
            } else {
              await updateConversation(conversationId, (current) => ({
                ...(current ?? buildConversationBase(conversationId, draftTurn)),
                turns: [...(current?.turns ?? []), draftTurn],
              }));
            }

            try {
              const data = await generateImageWithOptions(p, {
                commonPrompt,
                model: imageModel,
                count: expectedCount,
                size: imageSize,
                quality: imageQuality,
              });
              const resultItems = mergeResultImages(turnId, data.data || [], expectedCount);
              const failedCount = countFailures(resultItems);

              await updateConversation(conversationId, (current) => ({
                ...(current ?? buildConversationBase(conversationId, draftTurn)),
                turns: (current?.turns ?? [draftTurn]).map((turn) =>
                  turn.id === turnId
                    ? {
                        ...turn,
                        images: resultItems,
                        status: failedCount > 0 ? "error" : "success",
                        error: failedCount > 0 ? `其中 ${failedCount} 张处理失败` : undefined,
                      }
                    : turn,
                ),
              }));
            } catch (error) {
              const message = formatImageError(error);
              await updateConversation(conversationId, (current) => ({
                ...(current ?? buildConversationBase(conversationId, draftTurn)),
                turns: (current?.turns ?? [draftTurn]).map((turn) =>
                  turn.id === turnId
                    ? {
                        ...turn,
                        status: "error",
                        error: message,
                        images: turn.images.map((image) => ({
                          ...image,
                          status: "error" as const,
                          error: message,
                        })),
                      }
                    : turn,
                ),
              }));
            } finally {
              finishImageTask(conversationId, turnId);
              setActiveRequest(null);
              setSubmitStartedAt(null);
            }

            if (loopAbortRef.current) break;
            
            // Random wait 10-20s unless it's the last prompt of the last round
            if (r < totalRounds - 1 || pIdx < prompts.length - 1) {
              const waitMs = 10000 + Math.random() * 10000;
              setActiveRequest({ conversationId, turnId: "waiting", mode: "generate", count: 0, variant: "standard" });
              await sleep(waitMs);
              setActiveRequest(null);
            }
          }
          if (loopAbortRef.current) break;
        }
      } finally {
        setIsSubmitting(false);
        setLoopProgress(null);
        setIsLoopStopping(false);
      }
      return;
    }

    const turnId = makeId();
    const expectedCount = mode === "generate" && imageSources.length === 0 ? parsedCount : 1;
    const draftTurn = createConversationTurn({
      turnId,
      title: buildConversationTitle(mode, prompt, upscaleScale),
      mode,
      prompt,
      commonPrompt: commonPrompt || undefined,
      model: imageModel,
      count: expectedCount,
      size: mode === "generate" ? imageSize : undefined,
      quality: mode === "generate" && imageSources.length === 0 ? imageQuality : undefined,
      scale: mode === "upscale" ? upscaleScale : undefined,
      sourceImages,
      images: createLoadingImages(expectedCount, turnId),
      createdAt: now,
      status: "generating",
    });

    const startedAt = Date.now();
    setIsSubmitting(true);
    setActiveRequest({
      conversationId,
      turnId,
      mode,
      count: expectedCount,
      variant: "standard",
    });
    setSubmitElapsedSeconds(0);
    setSubmitStartedAt(startedAt);
    focusConversation(conversationId);
    setImagePrompt("");
    setSourceImages([]);
    startImageTask({
      conversationId,
      turnId,
      mode,
      count: expectedCount,
      variant: "standard",
      startedAt,
    });

    try {
      if (selectedConversationId) {
        await updateConversation(conversationId, (current) => ({
          ...(current ?? buildConversationBase(conversationId, draftTurn)),
          turns: [...(current?.turns ?? []), draftTurn],
        }));
      } else {
        await persistConversation(buildConversationBase(conversationId, draftTurn));
      }

      let resultItems: StoredImage[] = [];
      if (mode === "generate") {
        if (imageSources.length > 0) {
          const files = await Promise.all(
            imageSources.map((item, index) => dataUrlToFile(item.dataUrl, item.name || `reference-${index + 1}.png`)),
          );
          const data = await editImage({ prompt, commonPrompt, images: files, model: imageModel });
          resultItems = mergeResultImages(turnId, data.data || [], 1);
        } else {
          const data = await generateImageWithOptions(prompt, {
            commonPrompt,
            model: imageModel,
            count: parsedCount,
            size: imageSize,
            quality: imageQuality,
          });
          resultItems = mergeResultImages(turnId, data.data || [], parsedCount);
        }
      }

      if (mode === "edit") {
        const files = await Promise.all(
          imageSources.map((item, index) => dataUrlToFile(item.dataUrl, item.name || `image-${index + 1}.png`)),
        );
        const mask = maskSource ? await dataUrlToFile(maskSource.dataUrl, maskSource.name || "mask.png") : null;
        const data = await editImage({ prompt, commonPrompt, images: files, mask, model: imageModel });
        resultItems = mergeResultImages(turnId, data.data || [], 1);
      }

      if (mode === "upscale") {
        const file = await dataUrlToFile(imageSources[0].dataUrl, imageSources[0].name || "upscale.png");
        const data = await upscaleImage({ image: file, prompt, commonPrompt, scale: upscaleScale, model: imageModel });
        resultItems = mergeResultImages(turnId, data.data || [], 1);
      }

      const failedCount = countFailures(resultItems);
      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: (current?.turns ?? [draftTurn]).map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                images: resultItems,
                status: failedCount > 0 ? "error" : "success",
                error: failedCount > 0 ? `其中 ${failedCount} 张处理失败` : undefined,
              }
            : turn,
        ),
      }));

      resetComposer(mode === "generate" ? "generate" : mode);
      if (failedCount > 0) {
        toast.error(`已返回结果，但有 ${failedCount} 张处理失败`);
      } else {
        toast.success(
          mode === "generate"
            ? imageSources.length > 0
              ? "参考图生成已完成"
              : "图片已生成"
            : mode === "edit"
              ? "图片已编辑"
              : "图片已放大",
        );
      }
    } catch (error) {
      const message = formatImageError(error);
      await updateConversation(conversationId, (current) => ({
        ...(current ?? buildConversationBase(conversationId, draftTurn)),
        turns: (current?.turns ?? [draftTurn]).map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                status: "error",
                error: message,
                images: turn.images.map((image) => ({
                  ...image,
                  status: "error" as const,
                  error: message,
                })),
              }
            : turn,
        ),
      }));
      toast.error(message);
    } finally {
      finishImageTask(conversationId, turnId);
      setIsSubmitting(false);
      setActiveRequest(null);
      setSubmitStartedAt(null);
    }
  }, [
    focusConversation,
    imageModel,
    imagePrompt,
    commonPrompt,
    imageSources,
    makeId,
    maskSource,
    mode,
    imageSize,
    imageQuality,
    parsedCount,
    persistConversation,
    resetComposer,
    selectedConversationId,
    setActiveRequest,
    setImagePrompt,
    setIsSubmitting,
    setSourceImages,
    setSubmitElapsedSeconds,
    setSubmitStartedAt,
    sourceImages,
    updateConversation,
    upscaleScale,
    loopCount,
    loopAbortRef,
    setLoopProgress,
    setIsLoopStopping,
  ]);

  return {
    handleSelectionEditSubmit,
    handleRetryTurn,
    handleSubmit,
  };
}
