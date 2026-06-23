import { Yuji_Syuku, Klee_One } from "next/font/google";

// 手写/毛笔风日文字体，仅用于留言墙卡片，呼应实景手写留言质感。
export const yujiSyuku = Yuji_Syuku({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-handwrite",
});

// 备用：偏圆润手写体（可用于 Hero 标题）
export const kleeOne = Klee_One({
  weight: ["400", "600"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-klee",
});
