# Feature Notes: `auto-gen` Branch

> **用途**：此文档用于辅助将 `auto-gen` 分支的功能合并回主线时识别和恢复冲突代码。  
> 文件记录了本分支相对于主线新增的全部功能，按模块分区，包含关键代码片段以便冲突恢复时比对。

---

## 一、每会话公共 Prompt（Common Prompt）

### 功能描述

在图片工作台的输入区域中，每个会话可以独立配置一段"公共 Prompt"。提交生成/编辑/放大请求时，公共 Prompt 会自动拼接在用户提示词的**前方**，形成最终发往模型的完整提示词。

- 公共 Prompt 是 **per-session** 的：切换对话时会自动加载该对话保存的公共 Prompt；
- 编辑公共 Prompt 后会**立即持久化**到该会话存储中（`updateConversation`）；
- 循环生图（Loop）模式下，公共 Prompt 同样会随每次生图一起传递。

---

### 涉及文件和改动

#### 1. `web/src/store/image-conversations.ts`

`ImageConversation` 和 `ImageConversationTurn` 类型均新增可选字段：

```ts
// ImageConversationTurn
commonPrompt?: string;

// ImageConversation
commonPrompt?: string;
```

`normalizeConversation` 函数中，`latestTurn.commonPrompt` 会被同步到顶层 conversation：

```ts
commonPrompt: latestTurn.commonPrompt,
```

---

#### 2. `web/src/lib/api.ts`

`generateImage`、`editImage`、`upscaleImage` 三个 API 函数均新增 `commonPrompt` 参数，并作为 `common_prompt` 字段传给后端：

```ts
// generateImage 签名
export async function generateImage(
  prompt: string,
  commonPrompt?: string,
  model: ImageModel = "gpt-image-2",
  count = 1,
  retries = 0
)
// body 中包含：
body: { prompt, common_prompt: commonPrompt, model, n, response_format }

// editImage 签名（新增 commonPrompt 可选参数）
export async function editImage({ prompt, commonPrompt, images, mask, ... })
// FormData 中追加：
if (commonPrompt) formData.append("common_prompt", commonPrompt);

// upscaleImage 签名（新增 commonPrompt 可选参数）
export async function upscaleImage({ image, prompt, commonPrompt, scale, ... })
// FormData 中追加：
if (commonPrompt) formData.append("common_prompt", commonPrompt);
```

---

#### 3. `backend/api/server.go`

新增辅助函数，用于将公共 Prompt 拼接到用户 Prompt 前方：

```go
func (s *Server) resolveFinalPrompt(userPrompt, commonPrompt string) string {
    common := strings.TrimSpace(commonPrompt)
    if common == "" {
        return userPrompt
    }
    return common + " " + userPrompt
}
```

三个请求处理器均使用此函数：

- `handleImageGenerations`：从 JSON body 读取 `common_prompt` 字段（`CommonPrompt string \`json:"common_prompt"\``），调用 `s.resolveFinalPrompt(req.Prompt, req.CommonPrompt)`
- `handleImageEdits`：从 multipart form 读取 `r.FormValue("common_prompt")`，调用 `s.resolveFinalPrompt(prompt, commonPrompt)`（包括普通编辑和选区编辑两条路径）
- `handleImageUpscale`：从 multipart form 读取 `r.FormValue("common_prompt")`，组合进最终 prompt 后调用 `s.resolveFinalPrompt(prompt, commonPrompt)`

---

#### 4. `web/src/app/image/page.tsx`（主要前端逻辑）

**State 声明**（在 `ImagePage` 组件中）：

```ts
const [commonPrompt, setCommonPrompt] = useState("");
```

**会话切换时同步公共 Prompt**：

```ts
useEffect(() => {
  setCommonPrompt(selectedConversation?.commonPrompt || "");
}, [selectedConversationId, selectedConversation?.commonPrompt]);
```

**公共 Prompt 输入框 UI**（在主输入区 `div.overflow-hidden.rounded-[28px]` 内，textarea 之上）：

```tsx
<div
  className="flex items-center gap-2 border-b border-stone-100 bg-stone-200 px-4 py-2 text-[13px]"
  onClick={(e) => e.stopPropagation()}
>
  <span className="shrink-0 font-medium text-stone-500">公共 Prompt</span>
  <Input
    value={commonPrompt ?? ""}
    onChange={(event) => {
      const next = event.target.value;
      setCommonPrompt(next);
      if (selectedConversationId) {
        void updateConversation(selectedConversationId, (current) => ({
          ...current!,
          commonPrompt: next || undefined,
        }));
      }
    }}
    placeholder="该会话所有提示词的前缀（可选）"
    className="h-8 border-0 bg-transparent px-1 text-stone-700 shadow-none focus-visible:ring-0"
  />
</div>
```

> **注意**：该输入框有 `onClick={(e) => e.stopPropagation()}`，防止点击时触发外层 div 的 `textareaRef.current?.focus()` 导致焦点跳到 Textarea。

**提交时传递 commonPrompt**（handleSubmit / loop 模式）：

```ts
// 普通生成（generate）
const data = await generateImage(prompt, commonPrompt, imageModel, parsedCount, 2);

// 参考图生成（edit with images）
const data = await editImage({ prompt, commonPrompt, images: files, model: imageModel, retries: 2 });

// 编辑（edit）
const data = await editImage({ prompt, commonPrompt, images: files, mask, model: imageModel, retries: 2 });

// 放大（upscale）
const data = await upscaleImage({ image: file, prompt, commonPrompt, scale: upscaleScale, model: imageModel, retries: 2 });

// 循环生图（loop）
const data = await generateImage(p, commonPrompt, imageModel, expectedCount, 2);
```

**保存到会话 turn**：

```ts
const draftTurn = createConversationTurn({
  ...
  commonPrompt: commonPrompt || undefined,
});
// persistConversation / updateConversation 调用时同样携带：
commonPrompt: draftTurn.commonPrompt,
```

**重试时读取历史 turn 的 commonPrompt**：

```ts
// handleRetryTurn 中
const data = await generateImage(prompt, turn.commonPrompt, turn.model, expectedCount, 2);
const data = await editImage({ prompt, commonPrompt: turn.commonPrompt, ... });
const data = await upscaleImage({ ..., commonPrompt: turn.commonPrompt, ... });
```

---

## 二、循环生图（Loop Mode）

### 功能描述

模式列表新增 `loop` 类型（`ImageMode`），用户可在 Prompt 中用 `---` 分隔多段提示词，配合"循环次数"设置，让程序依次、多轮循环地调用生图 API。每次生图间随机等待 **10~20 秒**以规避频率限制。

### 关键实现

**modeOptions 配置**（`page.tsx`）：

```ts
{ label: "循环生图", value: "loop", description: "使用 --- 分隔多个提示词并设置循环次数，依次生图" }
```

**State 声明**：

```ts
const [loopCount, setLoopCount] = useState("1");
const [loopProgress, setLoopProgress] = useState<{
  round: number;
  totalRounds: number;
  promptIndex: number;
  totalPrompts: number;
} | null>(null);
const [isLoopStopping, setIsLoopStopping] = useState(false);
const loopAbortRef = useRef(false);
```

**中止信号**：`loopAbortRef.current = true` 时跳出循环，配合 `isLoopStopping` 显示"正在停止"状态。

**等待状态标记**：循环生图每轮间等待时，向 `activeRequest` 传入 `turnId: "waiting"`，`buildProcessingStatus` 函数检测到后显示特殊提示：

```ts
if (turnId === "waiting") {
  return {
    title: "正在等待下一次生图",
    detail: "根据频率限制，程序正在进行随机等待 (10s-20s)",
  };
}
```

**进度条 UI**：生图过程中顶部展示粘性进度条 banner，显示轮次/张数，提供"停止任务"和"查看详细"按钮。

**侧边栏 Loop Tab**：历史记录侧边栏增加 `loop` tab，展示当前选中会话中所有 `loopInfo` turn 的时间轴缩略图。

**`loopInfo` 字段**（在 turn 上）：

```ts
loopInfo?: {
  round: number;
  index: number;
  totalRounds: number;
  totalPrompts: number;
}
```

---

## 三、批量下载（Batch Download）

### 功能描述

工作台顶部 header 右侧新增"批量下载"按钮，支持将当前会话所有成功生成的图片批量导出为 PNG 文件，支持自定义文件名前缀。

### 关键实现

**State 声明**：

```ts
const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
const [downloadPrefix, setDownloadPrefix] = useState("");
```

**触发按钮**（在 header 右侧）：

```tsx
<Button onClick={() => {
  setDownloadPrefix(new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14) + "-");
  setIsDownloadModalOpen(true);
}}>
  <Download className="mr-1.5 size-3.5" />
  批量下载
</Button>
```

**下载逻辑**（遍历当前会话所有 turns 中 `status === "success"` 的图片）：

```ts
for (let i = 0; i < images.length; i++) {
  const dataUrl = `data:image/png;base64,${img.b64_json}`;
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `${downloadPrefix}${i + 1}.png`;
  // append → click → remove，并 await sleep(300) 防止浏览器拦截
}
```

---

## 四、图库视图（Gallery View）

### 功能描述

工作台 header 新增视图切换按钮（列表 / 网格），切换为"画廊模式"时，将当前会话所有 turns 的图片展平，以网格形式展示，hover 后显示提示词浮层，点击图片可打开选区编辑器。

### 关键实现

**State 声明**：

```ts
const [viewMode, setViewMode] = useState<"standard" | "gallery">("standard");
```

**切换 UI**（header 右侧，仅在选中会话时展示）：

```tsx
<Button variant={viewMode === "standard" ? "default" : "ghost"} onClick={() => setViewMode("standard")}>
  <List className="size-4" />
</Button>
<Button variant={viewMode === "gallery" ? "default" : "ghost"} onClick={() => setViewMode("gallery")}>
  <LayoutGrid className="size-4" />
</Button>
```

**Gallery 渲染**（条件判断：`viewMode === "gallery"`）：

```tsx
// 展平所有 turns 的图片
selectedConversationTurns.flatMap((turn) =>
  turn.images.map((img, idx) => ({ ...img, turnId: turn.id, prompt: turn.prompt, index: idx }))
)
// 以 grid 网格渲染，hover 显示 prompt 浮层
```

---

## 五、网络错误自动重试（Retry）

### 功能描述

所有生图 API 调用均新增 `retries: 2` 参数，底层 `httpRequest` 函数在遇到网络错误或 5xx 时会自动重试最多 2 次，有效减少临时网络抖动导致的失败。

### 关键实现

所有 `generateImage`、`editImage`、`upscaleImage` 的调用处均携带 `retries: 2`：

```ts
await generateImage(prompt, commonPrompt, imageModel, parsedCount, 2);
await editImage({ ..., retries: 2 });
await upscaleImage({ ..., retries: 2 });
```

API 函数签名中 `retries` 参数默认值为 `0`，调用时显式传 `2`。

---

## 六、循环生图详情（Loop Sidebar Tab）

### 功能描述

当某个对话有循环生图记录（turn 含 `loopInfo`）时，历史记录列表项下方会出现「查看循环详细」按钮，点击后左侧边栏切换至 `loop` Tab，以时间线形式展示当前对话所有循环 Turn 的进度、提示词和缩略图预览。

### 触发入口

历史记录列表项：

```tsx
{conversation.turns?.some((t) => t.loopInfo) && (
  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation();
      focusConversation(conversation.id);
      setSidebarTab("loop");
    }}
    className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-stone-500 transition hover:text-stone-900"
  >
    <Sparkles className="size-3" />
    查看循环详细
  </button>
)}
```

### 关键实现

**`sidebarTab` State**：

```ts
const [sidebarTab, setSidebarTab] = useState<"history" | "loop">("history");
```

**Loop Tab 渲染**：筛选 `selectedConversationTurns.filter(t => t.loopInfo)`，以带时间线连接线的卡片列表展示；每个卡片包含：
- 轮次与提示词序号（`第 X/Y 轮 · Z/W 张`）
- Turn 创建时间
- 提示词摘要（`line-clamp-2`）
- 图片缩略图网格（`size-12`），加载中显示 Spinner，成功后显示 `b64_json` base64 图

**关闭方式**：侧边栏右上角 `X` 按钮点击后执行 `setSidebarTab("history")` 返回历史记录。

**循环进度 Banner**：`loopProgress` 非空时，在主内容区顶部渲染粘性横幅，包含进度文字、停止按钮、「查看详细」快捷跳转（同时展开侧边栏并切换 Tab）。

---

## 七、请求日志持久化（Request Log）

后端新增 `imageRequestLogStore`，将每次生图请求记录到 `data/logs/` 目录下，可通过 `GET /api/requests` 接口查看日志（前端"请求记录"页面展示）。

`newImageRequestLogStore(cfg.ResolvePath("data/logs"))` 在 `NewServer` 中初始化。

---

## Merge 时的关键注意点

| 位置 | 需要保留的内容 |
|------|---------------|
| `image-conversations.ts` | `ImageConversationTurn.commonPrompt?`, `ImageConversation.commonPrompt?`, `normalizeConversation` 中的 `commonPrompt: latestTurn.commonPrompt` |
| `api.ts` → `generateImage` | 签名需有 `commonPrompt?: string` 参数，body 中含 `common_prompt: commonPrompt` |
| `api.ts` → `editImage` | 参数中有 `commonPrompt?: string`，FormData 中追加 `common_prompt` |
| `api.ts` → `upscaleImage` | 参数中有 `commonPrompt?: string`，FormData 中追加 `common_prompt` |
| `server.go` → `handleImageGenerations` | 结构体字段 `CommonPrompt string \`json:"common_prompt"\`` + `resolveFinalPrompt(req.Prompt, req.CommonPrompt)` |
| `server.go` → `handleImageEdits` | `r.FormValue("common_prompt")` + 两条路径都用 `resolveFinalPrompt` |
| `server.go` → `handleImageUpscale` | `r.FormValue("common_prompt")` + `resolveFinalPrompt(prompt, commonPrompt)` |
| `server.go` → `resolveFinalPrompt` | 该函数本身需要完整保留（约 1258 行附近） |
| `page.tsx` → State | `commonPrompt`, `loopCount`, `loopProgress`, `isLoopStopping`, `loopAbortRef`, `isDownloadModalOpen`, `downloadPrefix`, `viewMode`, `editorTarget`, `sidebarTab` |
| `page.tsx` → useEffect | 切换会话同步 commonPrompt 的 `useEffect` |
| `page.tsx` → 公共 Prompt 输入框 | `bg-stone-200` 背景的 Input 容器（`onClick stopPropagation`） |
| `page.tsx` → handleSubmit | 所有 API 调用携带 `commonPrompt`，loop 模式整体逻辑，`turnId: "waiting"` 等待状态 |
| `page.tsx` → handleRetryTurn | 重试时从 `turn.commonPrompt` 读取并传给 API |
| `page.tsx` → UI | 循环进度条 banner、批量下载按钮+弹窗、gallery 视图切换、loop 侧边栏 tab |
