"use client";

import { useLayoutEffect, useRef } from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import {
  colorFor,
  fetchApprovedMessages,
  fetchMessagesCount,
  yearToGeneration,
  getSWRKey,
  COUNT_SWR_KEY,
  type WallMessage,
} from "@/lib/message-wall";
import "@fontsource/lxgw-wenkai";
import "@fontsource/lxgw-wenkai/700.css";
import "@fontsource/lxgw-wenkai/latin-700.css";


/** 动态从服务端拉取已审核通过的留言 */
export function MessageWall() {
  const { data, size, setSize, isLoading, isValidating } = useSWRInfinite(
    getSWRKey,
    ([, page, pageSize]) => fetchApprovedMessages(page, pageSize),
    { revalidateOnFocus: true, revalidateAll: true },
  );

  // 留言总数：独立的轻量 count 接口，SWR 管理。
  const { data: totalCount } = useSWR(COUNT_SWR_KEY, fetchMessagesCount, {
    revalidateOnFocus: true,
  });

  const pages = data ?? [];
  // 总数优先用 count 接口；未就绪时回退到列表响应里的 count。
  const count = totalCount ?? pages[0]?.count ?? 0;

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
      <MessageStickers messages={messages} />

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

function MessageStickers({ messages }: { messages: WallMessage[] }) {
  const wallRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;

    const stickers = Array.from(wall.children) as HTMLElement[];

    const placeStickers = () => {
      const columnCount = Number(
        getComputedStyle(wall).getPropertyValue("--sticker-columns"),
      );
      if (columnCount < 2) return;

      const columnBottoms = Array<number>(columnCount).fill(0);
      const heights = stickers.map((sticker) => sticker.getBoundingClientRect().height);

      for (const [index, sticker] of stickers.entries()) {
        let column = 0;
        for (let candidate = 1; candidate < columnCount; candidate++) {
          if (columnBottoms[candidate] < columnBottoms[column]) {
            column = candidate;
          }
        }

        sticker.style.setProperty("--sticker-column", String(column + 1));
        sticker.style.setProperty("--sticker-offset", `${columnBottoms[column]}px`);
        columnBottoms[column] += heights[index];
      }
    };

    placeStickers();
    const observer = new ResizeObserver(placeStickers);
    for (const sticker of stickers) {
      observer.observe(sticker, { box: "border-box" });
    }

    return () => observer.disconnect();
  }, [messages]);

  return (
    <div
      ref={wallRef}
      className="grid grid-cols-[repeat(var(--sticker-columns),minmax(0,1fr))] gap-x-4
        [--sticker-columns:1] sm:[--sticker-columns:2] lg:[--sticker-columns:3]"
    >
      {messages.map((message) => (
        <div
          key={message.id}
          className="self-start pb-8 sm:row-start-1 sm:mt-(--sticker-offset)
            sm:col-start-[min(var(--sticker-column,1),var(--sticker-columns))]"
        >
          <MessageCard message={message} />
        </div>
      ))}
    </div>
  );
}

// ── 单条留言纸条卡片 ──────────────────────────────────────
function MessageCard({ message }: { message: WallMessage }) {
  const color = colorFor(message.colorKey);
  // 由 id 推导稳定的轻微旋转角度，营造手贴感
  const tilt = (hashCode(message.id) % 3) - 1; // -1..1 deg
  const generation = yearToGeneration(message.joinYear);

  return (
    <article
      className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100 transition-transform hover:-translate-y-0.5"
      style={{
        borderLeft: `4px solid ${color.hex}`,
        transform: `rotate(${tilt}deg)`,
        fontFamily: "LXGW WenKai",
      }}
    >
      <p className="font-bold whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-700">
        {message.content}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-500">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: color.hex }}
          />
          <span className="wrap-anywhere">{message.nick}</span>
          {generation !== null && (
            <span className="shrink-0 font-medium text-slate-300">· {generation}期生</span>
          )}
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
