import { createElement, type ReactElement } from "react";

// 六瓣花 SVG（留言墙墙底九色装饰）。
// 放在 .ts 文件中，用 React.createElement 构造，避免 JSX 依赖。
const PETAL_ANGLES = [30, 90, 150, 210, 270, 330];

export function Flower({
  color,
  size = 22,
}: {
  color: string;
  size?: number;
}): ReactElement {
  return createElement(
    "svg",
    { width: size, height: size, viewBox: "0 0 24 24", fill: "none" },
    ...PETAL_ANGLES.map((deg) =>
      createElement("ellipse", {
        key: deg,
        cx: 12,
        cy: 6.5,
        rx: 4,
        ry: 5,
        fill: color,
        opacity: 0.85,
        transform: `rotate(${deg} 12 12)`,
      }),
    ),
    createElement("circle", { cx: 12, cy: 12, r: 2.4, fill: "#fff8e1" }),
  );
}
