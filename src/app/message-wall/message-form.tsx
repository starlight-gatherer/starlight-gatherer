"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { STARLIGHT_COLORS, submitMessage } from "@/lib/message-wall";
import { WALL_SWR_PREFIX } from "./message-wall";
import { cn } from "@/lib/utils";

const NICK_MAX = 24;
const CONTENT_MAX = 140;
const NICK_DEFAULT = "舞台创造科";


export function MessageForm() {
  const { mutate } = useSWRConfig();

  const [nick, setNick] = useState("");
  const [content, setContent] = useState("");
  const [colorKey, setColorKey] = useState(STARLIGHT_COLORS[0].key);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<
    { type: "ok" | "pending" | "error"; text: string } | null
  >(null);
  // honeypot：正常用户看不到、不会填；被填即丢弃
  const [trap, setTrap] = useState("");

  const nickTrim = nick.trim();
  const contentTrim = content.trim();
  const canSubmit =
    !!contentTrim &&
    nickTrim.length <= NICK_MAX &&
    contentTrim.length <= CONTENT_MAX &&
    !submitting;

  // 让 MessageWall 的所有 SWR 分页失效并重新拉取
  const refreshWall = () =>
    mutate(
      (key) => Array.isArray(key) && key[0] === WALL_SWR_PREFIX,
      undefined,
      { revalidate: true },
    );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    if (trap) {
      // 机器人，假装成功
      setNotice({ type: "ok", text: "留言已提交。" });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const result = await submitMessage({
        nick: nickTrim || NICK_DEFAULT,
        content: contentTrim,
        colorKey,
      });

      if (result.status === "approved") {
        await refreshWall();
        setNotice({ type: "ok", text: "留言已上墙，谢谢你的心声！" });
        setContent("");
      } else if (result.status === "spam") {
        setNotice({
          type: "error",
          text: "留言未通过内容审核，请调整后再试。",
        });
      } else {
        // waiting / unknown：进入人工审核队列
        setNotice({
          type: "pending",
          text: "留言已提交，通过审核后会展示在墙上。",
        });
        setContent("");
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "提交失败，请稍后再试。",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl bg-white p-6 sm:p-8 shadow-sm ring-1 ring-slate-100"
    >
      {/* 昵称 */}
      <label className="block text-sm font-bold text-slate-600 mb-2">
        你的 ID / 昵称
      </label>
      <input
        value={nick}
        onChange={(e) => setNick(e.target.value)}
        maxLength={NICK_MAX}
        placeholder={NICK_DEFAULT}
        className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-slate-700 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
      />

      {/* 内容 */}
      <div className="mt-5 flex items-center justify-between">
        <label className="text-sm font-bold text-slate-600">留言内容</label>
        <span
          className={cn(
            "text-xs font-medium",
            contentTrim.length > CONTENT_MAX
              ? "text-rose-500"
              : "text-slate-300",
          )}
        >
          {contentTrim.length}/{CONTENT_MAX}
        </span>
      </div>
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={4}
        placeholder="あなたにとって「スタァライト」とは……?"
        className="mt-2 w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-slate-700 outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
      />

      {/* 应援色 */}
      <div className="mt-5 flex flex-wrap gap-3">
        {STARLIGHT_COLORS.map((c) => {
          const active = c.key === colorKey;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setColorKey(c.key)}
              title={c.name}
              aria-label={c.name}
              className={cn(
                "h-8 w-8 rounded-full ring-2 ring-offset-2 transition-transform",
                active
                  ? "scale-110 ring-slate-400"
                  : "ring-transparent hover:scale-105",
              )}
              style={{ background: c.hex }}
            />
          );
        })}
      </div>

      {/* honeypot：屏外隐藏 */}
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={trap}
        onChange={(e) => setTrap(e.target.value)}
        className="absolute left-[-9999px] h-0 w-0 opacity-0"
        aria-hidden
      />

      <div className="mt-6 flex items-center gap-4">
        <button
          type="submit"
          disabled={!canSubmit}
          className="rounded-full bg-rose-500 px-7 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-rose-600 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {submitting ? "提交中…" : "投稿"}
        </button>
        {notice && (
          <p
            className={cn(
              "text-sm font-medium",
              notice.type === "ok" && "text-emerald-600",
              notice.type === "pending" && "text-amber-600",
              notice.type === "error" && "text-rose-500",
            )}
          >
            {notice.text}
          </p>
        )}
      </div>
    </form>
  );
}
