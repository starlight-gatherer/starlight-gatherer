"use client";

import useSWRInfinite from "swr/infinite";
import { MasonryGrid } from "@/components/masonry-grid";
import {
  colorFor,
  fetchApprovedMessages,
  type WallMessage,
} from "@/lib/message-wall";

const PAGE_SIZE = 30;

// SWR key 前缀：Form 提交成功后用它匹配并重验证墙的所有分页。
export const WALL_SWR_PREFIX = "message-wall";

// useSWRInfinite 的 key 生成器：返回 null 表示没有下一页。
function getKey(
  pageIndex: number,
  previous: Awaited<ReturnType<typeof fetchApprovedMessages>> | null,
) {
  if (previous && previous.messages.length === 0) return null;
  return [WALL_SWR_PREFIX, pageIndex + 1, PAGE_SIZE] as const;
}

/** 动态从服务端拉取已审核通过的留言 */
export function MessageWall() {
  const { data, size, setSize, isLoading, isValidating } = useSWRInfinite(
    getKey,
    ([, page, pageSize]) => fetchApprovedMessages(page, pageSize),
    { revalidateFirstPage: true, revalidateOnFocus: false },
  );

  const pages = data ?? [];
  const count = pages[0]?.count ?? 0;

  // 跨页去重（审核/新留言导致的位移可能造成重复）
  const seen = new Set<string>();
  const messages: WallMessage[] = [];
  for (const p of pages) {
    for (const m of p.messages) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        messages.push(m);
      }
    }
  }

  const hasMore = messages.length < count;
  const loadingMore = isValidating && !isLoading;

  if (isLoading) {
    return (
      <p className="text-center text-slate-400 font-medium py-16">加载中…</p>
    );
  }

  if (messages.length === 0) {
    return (
      <p className="text-center text-slate-400 font-medium py-16">
        还没有留言，来写下第一条吧。
      </p>
    );
  }

  return (
    <>
      <MasonryGrid>
        {messages.map((m) => (
          <div key={m.id} className="break-inside-avoid mb-5">
            <MessageCard message={m} />
          </div>
        ))}
      </MasonryGrid>

      {hasMore && (
        <div className="text-center mt-12">
          <button
            onClick={() => setSize(size + 1)}
            disabled={loadingMore}
            className="px-6 py-2.5 rounded-full bg-white border border-slate-200 text-sm font-bold text-slate-600 shadow-sm hover:border-rose-300 hover:text-rose-500 transition-colors disabled:opacity-50"
          >
            {loadingMore ? "加载中…" : "加载更多"}
          </button>
        </div>
      )}
    </>
  );
}

// ── 单条留言纸条卡片 ──────────────────────────────────────
function MessageCard({ message }: { message: WallMessage }) {
  const color = colorFor(message.colorKey);
  // 由 id 推导稳定的轻微旋转角度，营造手贴感
  const tilt = (hashCode(message.id) % 5) - 2; // -2..2 deg

  return (
    <article
      className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100 transition-transform hover:-translate-y-0.5"
      style={{
        borderLeft: `4px solid ${color.hex}`,
        transform: `rotate(${tilt}deg)`,
        fontFamily: "var(--font-handwrite)",
      }}
    >
      <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-700">
        {message.content}
      </p>
      <div className="mt-4 flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-bold text-slate-500">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ background: color.hex }}
          />
          {message.nick}
        </span>
        <time className="text-[11px] font-medium text-slate-300">
          {formatTime(message.time)}
        </time>
      </div>
    </article>
  );
}

// ── 工具 ──────────────────────────────────────────────────
function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

function formatTime(ms: number): string {
  if (!ms) return "";
  const diff = Date.now() - ms;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  return new Date(ms).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
