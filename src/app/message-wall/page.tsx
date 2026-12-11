import { STARLIGHT_COLORS } from "@/lib/message-wall";
import { Flower } from "@/lib/svg";
import { yujiSyuku, kleeOne } from "./fonts";
import { cn } from "@/lib/utils";
import { MessageForm } from "./message-form";
import { MessageWall } from "./message-wall";

export const metadata = {
  title: "留言墙 - Starlight Gatherer",
  description: "あなたにとって「スタァライト」とは……? — 写下你与少女歌剧的故事",
};

// 留言墙页面：Hero、留言表单、留言墙三块平级组合。
// 表单只负责提交；留言墙用 SWR 动态从服务端拉取，二者通过 SWR 缓存解耦。
export default function MessageWallPage() {
  return (
    <main
      className={cn(
        "min-h-screen bg-slate-50",
        yujiSyuku.variable,
        kleeOne.variable,
      )}
    >
      {/* ── Hero ───────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        {/* 顶部聚光灯光晕 */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[120%] -translate-x-1/2 rounded-full bg-gradient-to-b from-amber-100/60 via-rose-50/40 to-transparent blur-3xl"
        />
        <div className="relative max-w-6xl mx-auto px-6 pt-20 pb-10 text-center">
          <h1
            className="text-3xl sm:text-5xl font-black tracking-tight text-slate-800 leading-snug"
            style={{ fontFamily: "var(--font-klee)" }}
          >
            あなたにとって
            <br />
            「スタァライト」とは……?
          </h1>
        </div>
      </section>

      {/* ── 留言表单 ─────────────────────────────────────── */}
      <section className="max-w-2xl mx-auto px-6">
        <MessageForm />
      </section>

      {/* ── 留言墙 ───────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-6 py-16">
        <MessageWall />
      </section>

      <div
        className="mt-10 flex items-center justify-center gap-3 sm:gap-4 pb-16"
        aria-hidden
      >
        {STARLIGHT_COLORS.map((c) => (
          <Flower key={c.key} color={c.hex} />
        ))}
      </div>
    </main>
  );
}
