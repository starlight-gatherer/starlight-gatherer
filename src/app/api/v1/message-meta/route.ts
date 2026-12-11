import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { STARLIGHT_COLORS } from "@/lib/message-wall";

// 留言墙展示元数据接口：颜色 + 入坑年份，按 Waline 评论 id 关联。
//
// 说明：投稿走「前端直连 Waline（保留其接口防刷）→ 拿到评论 id → 调本接口写 meta」。
// 因此 POST 对公众开放（无 API Key），用字段白名单/区间校验做轻量防滥用。
// 非事务：meta 写入失败不影响评论本身，展示时无 meta 自动兜底默认色 / 年份留空。

const VALID_COLOR_KEYS = new Set(STARLIGHT_COLORS.map((c) => c.key));
const MIN_YEAR = 2017;
const MAX_YEAR = new Date().getFullYear();

// GET /api/v1/message-meta?ids=a,b,c → { items: { [walineId]: { color, joinYear } } }
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const idsParam = searchParams.get("ids");
  if (!idsParam) {
    return NextResponse.json({ items: {} });
  }

  const ids = idsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 200); // 上限保护

  if (ids.length === 0) {
    return NextResponse.json({ items: {} });
  }

  const rows = await prisma.messageMeta.findMany({
    where: { walineId: { in: ids } },
    select: { walineId: true, color: true, joinYear: true },
  });

  const items: Record<string, { color: string | null; joinYear: number | null }> =
    {};
  for (const r of rows) {
    items[r.walineId] = { color: r.color, joinYear: r.joinYear };
  }

  return NextResponse.json({ items });
}

// POST /api/v1/message-meta  body { walineId, color?, joinYear? }
export async function POST(req: NextRequest) {
  let body: {
    walineId?: unknown;
    color?: unknown;
    joinYear?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const walineId =
    typeof body.walineId === "string" ? body.walineId.trim() : "";
  if (!walineId) {
    return NextResponse.json({ error: "walineId required" }, { status: 400 });
  }

  // color：必须是九色之一，否则置空（兜底默认色）
  let color: string | null = null;
  if (typeof body.color === "string" && VALID_COLOR_KEYS.has(body.color)) {
    color = body.color;
  }

  // joinYear：合理区间内的整数，否则置空
  let joinYear: number | null = null;
  if (typeof body.joinYear === "number" && Number.isInteger(body.joinYear)) {
    if (body.joinYear >= MIN_YEAR && body.joinYear <= MAX_YEAR) {
      joinYear = body.joinYear;
    }
  }

  // 按 walineId upsert：同一评论重复提交以最后一次为准
  const row = await prisma.messageMeta.upsert({
    where: { walineId },
    create: { walineId, color, joinYear },
    update: { color, joinYear },
    select: { walineId: true, color: true, joinYear: true },
  });

  return NextResponse.json(row, { status: 201 });
}
