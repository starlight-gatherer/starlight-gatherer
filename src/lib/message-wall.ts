// 留言墙（/message-wall）共享逻辑：九九组九色调色板 + Waline 评论 API 封装。
//
// 评论正文统一存储在自部署的 Waline 服务端，按固定 path `/message-wall` 归并。
// 公开 GET 仅返回审核通过（approved）的评论；提交后若被判 waiting/spam 则不在列表中。
//
// 展示元数据（颜色、入坑年份）不再借用 Waline 的 link 字段，而是存在项目自己的
// MessageMeta 表，按 Waline 评论 id 关联，经站内 /api/v1/message-meta 读写。
// 投稿流程：前端先直连 Waline（保留其接口防刷）→ 拿到评论 id → 调站内接口写 meta。

export const WALINE_PATH = "/message-wall";

/** 入坑年份默认值（2018 → 99 期生） */
export const JOIN_YEAR_DEFAULT = 2018;

/** 入坑年份换算为「期生」：期数 = 99 + (年份 − 2018)，越晚入坑期数越大。 */
export function yearToGeneration(year: number | null | undefined): number | null {
  if (typeof year !== "number" || !Number.isFinite(year)) return null;
  return 99 + (year - JOIN_YEAR_DEFAULT);
}

/** Waline 服务端地址，来自环境变量；末尾不带斜杠 */
export function getWalineServerURL(): string {
  const raw = process.env.NEXT_PUBLIC_WALINE_SERVER_URL ?? "";
  return raw.replace(/\/+$/, "");
}

// ── 九九组应援色调色板 ────────────────────────────────────────────────
// key 稳定（写入/读取用），hex 可按需校准。
export interface StarlightColor {
  key: string;
  /** 中文显示名（角色） */
  name: string;
  hex: string;
}

export const STARLIGHT_COLORS: StarlightColor[] = [
  { key: "karen", name: "愛城華恋", hex: "#FB5458" },
  { key: "hikari", name: "神楽光", hex: "#6292E9" },
  { key: "mahiru", name: "露崎真昼", hex: "#61BF99" },
  { key: "maya", name: "天堂真矢", hex: "#CBC6CC" },
  { key: "claudine", name: "西條クロディーヌ", hex: "#FE9952" },
  { key: "junna", name: "星見純那", hex: "#95CAEE" },
  { key: "nana", name: "大場奈々", hex: "#FDD162" },
  { key: "futaba", name: "石動双葉", hex: "#8C67AA" },
  { key: "kaoruko", name: "花柳香子", hex: "#E08696" },
];

const COLOR_BY_KEY: Record<string, StarlightColor> = Object.fromEntries(
  STARLIGHT_COLORS.map((c) => [c.key, c]),
);

/** 取颜色，未知 key 回退到第一个（華恋红） */
export function colorFor(key: string | null | undefined): StarlightColor {
  return (key && COLOR_BY_KEY[key]) || STARLIGHT_COLORS[0];
}

// ── 站内展示用的留言类型 ──────────────────────────────────────────────
export interface WallMessage {
  id: string;
  nick: string;
  content: string;
  colorKey: string;
  /** 入坑年份（来自 MessageMeta，可空） */
  joinYear: number | null;
  /** 创建时间 epoch ms（0 表示未知） */
  time: number;
}

// Waline 公开 GET /api/comment 返回的单条评论（仅用到的字段）
interface WalineComment {
  objectId: string | number;
  nick?: string;
  comment?: string; // 已渲染的 HTML（匿名访客只拿到这个）
  orig?: string; // 原始 markdown 文本（仅登录用户/管理员返回）
  time?: number; // 创建时间 epoch ms（匿名访客拿到的字段）
  insertedAt?: string; // 旧版/deprecated 客户端才有
}

interface WalineListResponse {
  errno: number;
  errmsg?: string;
  data?: {
    page: number;
    pageSize: number;
    count: number;
    data: WalineComment[];
  };
}

// 站内 meta 接口返回的单条
interface MessageMetaItem {
  color: string | null;
  joinYear: number | null;
}

// 把 Waline 评论 + 本地 meta 合并为展示用留言；meta 缺失则兜底默认色 / 年份空。
function toWallMessage(
  c: WalineComment,
  meta?: MessageMetaItem,
): WallMessage {
  // 匿名访客只拿到渲染后的 HTML（comment），去标签得到纯文本；
  // 登录用户/管理员另有 orig 原始文本，优先使用。
  const raw = c.orig ?? (c.comment ? c.comment.replace(/<[^>]*>/g, "") : "");
  const time =
    typeof c.time === "number"
      ? c.time
      : c.insertedAt
        ? new Date(c.insertedAt).getTime()
        : 0;
  return {
    id: String(c.objectId),
    nick: c.nick?.trim() || "舞台创造科",
    content: raw.trim(),
    colorKey: colorFor(meta?.color).key,
    joinYear: meta?.joinYear ?? null,
    time,
  };
}

// 批量拉取本地 meta（颜色 / 入坑年份），按 walineId 索引。失败返回空表（兜底）。
async function fetchMetaMap(
  ids: string[],
): Promise<Record<string, MessageMetaItem>> {
  if (ids.length === 0) return {};
  try {
    const res = await fetch(
      `/api/v1/message-meta?ids=${encodeURIComponent(ids.join(","))}`,
      { cache: "no-store" },
    );
    if (!res.ok) return {};
    const json = (await res.json()) as {
      items?: Record<string, MessageMetaItem>;
    };
    return json.items ?? {};
  } catch {
    return {};
  }
}

export interface FetchMessagesResult {
  messages: WallMessage[];
  count: number;
  pageSize: number;
}

/**
 * 拉取审核通过的留言（公开接口，倒序）。
 * @param page 1-based
 */
export async function fetchApprovedMessages(
  page = 1,
  pageSize = 30,
): Promise<FetchMessagesResult> {
  const base = getWalineServerURL();
  if (!base) {
    return { messages: [], count: 0, pageSize };
  }

  // 默认（无 type）GET 即公开客户端列表：匿名访客只会拿到 status 非 waiting/spam 的评论。
  const url =
    `${base}/api/comment?path=${encodeURIComponent(WALINE_PATH)}` +
    `&page=${page}&pageSize=${pageSize}` +
    `&sortBy=insertedAt_desc`;

  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Waline list failed: ${res.status}`);
  }

  const json = (await res.json()) as WalineListResponse;
  if (json.errno !== 0 || !json.data) {
    throw new Error(`Waline list error: ${json.errmsg ?? "unknown"}`);
  }

  const comments = json.data.data;
  // 批量取本地 meta 并 join；meta 缺失自动兜底默认色 / 年份空。
  const metaMap = await fetchMetaMap(comments.map((c) => String(c.objectId)));

  return {
    messages: comments.map((c) => toWallMessage(c, metaMap[String(c.objectId)])),
    count: json.data.count,
    pageSize: json.data.pageSize,
  };
}

// Waline count 接口（GET /api/comment?type=count）的返回。
// 单个 url 时 data 为数字；多个逗号分隔 url 时为数字数组。
interface WalineCountResponse {
  errno: number;
  errmsg?: string;
  data?: number | number[];
}

/**
 * 仅拉取留言总数（轻量，不带正文）。
 * 走 Waline 的 count 接口：GET /api/comment?type=count&url=<path>。
 * 未配置服务端时返回 0。
 */
export async function fetchMessagesCount(): Promise<number> {
  const base = getWalineServerURL();
  if (!base) return 0;

  const url =
    `${base}/api/comment?type=count` +
    `&url=${encodeURIComponent(WALINE_PATH)}`;

  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Waline count failed: ${res.status}`);
  }

  const json = (await res.json()) as WalineCountResponse;
  if (json.errno !== 0) {
    throw new Error(`Waline count error: ${json.errmsg ?? "unknown"}`);
  }

  // 单 url 直接是数字；数组取首个。
  const data = json.data;
  return Array.isArray(data) ? data[0] ?? 0 : data ?? 0;
}

export interface SubmitMessageInput {
  nick: string;
  content: string;
  colorKey: string;
  joinYear: number | null;
}

export interface SubmitMessageResult {
  /** 提交后该评论的状态：approved 立即可见；waiting/spam 不展示 */
  status: "approved" | "waiting" | "spam" | "unknown";
  message?: WallMessage;
}

// 写入站内 meta（颜色 / 入坑年份）。非关键路径：失败不抛出，仅返回 false。
async function postMessageMeta(
  walineId: string,
  colorKey: string,
  joinYear: number | null,
): Promise<boolean> {
  try {
    const res = await fetch(`/api/v1/message-meta`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ walineId, color: colorKey, joinYear }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * 提交一条留言：
 * 1) 前端直连 Waline 提交评论（保留 Waline 的接口防刷），拿到评论 id 与审核状态。
 * 2) 用该 id 调站内接口写 meta（颜色 / 入坑年份）。meta 失败不影响评论本身。
 */
export async function submitMessage(
  input: SubmitMessageInput,
): Promise<SubmitMessageResult> {
  const base = getWalineServerURL();
  if (!base) {
    throw new Error("留言服务未配置");
  }

  const res = await fetch(`${base}/api/comment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: WALINE_PATH,
      comment: input.content,
      nick: input.nick,
      // Waline 的头像模板要求 mail 是字符串。
      mail: "",
      ua: typeof navigator !== "undefined" ? navigator.userAgent : "",
    }),
  });

  if (!res.ok) {
    throw new Error(`提交失败：${res.status}`);
  }

  const json = (await res.json()) as {
    errno: number;
    errmsg?: string;
    data?: WalineComment & { status?: string };
  };

  if (json.errno !== 0) {
    throw new Error(json.errmsg || "提交失败");
  }

  const status =
    (json.data?.status as SubmitMessageResult["status"]) ?? "unknown";

  // 第二步：写 meta（即便 waiting/spam 也写，待审通过后展示即正确）
  const walineId = json.data ? String(json.data.objectId) : "";
  if (walineId) {
    await postMessageMeta(walineId, input.colorKey, input.joinYear);
  }

  // 用刚写入的 meta 合成展示对象（approved 时前端可乐观使用）
  const message = json.data
    ? toWallMessage(json.data, {
        color: input.colorKey,
        joinYear: input.joinYear,
      })
    : undefined;

  return { status, message };
}

// SWR key 前缀：Form 提交成功后用它匹配并重验证所有分页。
const WALL_SWR_PREFIX = "message-wall";
const PAGE_SIZE = 30;

// 留言总数的 SWR key（独立于分页列表，供计数展示用）。
export const COUNT_SWR_KEY = "message-wall-count";

// useSWRInfinite 的 key 生成器：返回 null 表示没有下一页。
export function getSWRKey(
  pageIndex: number,
  previous: Awaited<ReturnType<typeof fetchApprovedMessages>> | null,
) {
  if (previous && previous.messages.length === 0) return null;
  return [WALL_SWR_PREFIX, pageIndex + 1, PAGE_SIZE] as const;
}
