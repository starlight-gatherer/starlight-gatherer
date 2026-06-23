// 留言墙（/message-wall）共享逻辑：九九组九色调色板 + Waline 评论 API 封装。
//
// 评论统一存储在自部署的 Waline 服务端，按固定 path `/message-wall` 归并。
// 公开 GET 仅返回审核通过（approved）的评论；提交后若被判 waiting/spam 则不在列表中。
//
// 颜色：用户在表单选择的应援色 key 写入评论的 `link` 字段（Waline 的自由文本字段），
// 随公开 API 原样返回，用于卡片描边着色。

export const WALINE_PATH = "/message-wall";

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
  /** 创建时间 epoch ms（0 表示未知） */
  time: number;
}

// Waline 公开 GET /api/comment 返回的单条评论（仅用到的字段）
interface WalineComment {
  objectId: string | number;
  nick?: string;
  link?: string;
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

function toWallMessage(c: WalineComment): WallMessage {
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
    colorKey: colorFor(c.link).key,
    time,
  };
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

  return {
    messages: json.data.data.map(toWallMessage),
    count: json.data.count,
    pageSize: json.data.pageSize,
  };
}

export interface SubmitMessageInput {
  nick: string;
  content: string;
  colorKey: string;
}

export interface SubmitMessageResult {
  /** 提交后该评论的状态：approved 立即可见；waiting/spam 不展示 */
  status: "approved" | "waiting" | "spam" | "unknown";
  message?: WallMessage;
}

/** 提交一条留言到 Waline（客户端调用） */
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
      link: input.colorKey, // 应援色 key 随评论保存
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

  const status = (json.data?.status as SubmitMessageResult["status"]) ?? "unknown";
  return {
    status,
    message: json.data ? toWallMessage(json.data) : undefined,
  };
}
