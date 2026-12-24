/** 飞镖图形，镖尖在左下角 (6, 90)；动画层与地图标记共用同一份 SVG */
export const DART_SIZE = 96;
export const DART_TIP: [number, number] = [6, 90];

export const DART_SVG = `<svg width="${DART_SIZE}" height="${DART_SIZE}" viewBox="0 0 96 96" fill="none" aria-hidden="true" style="display:block;overflow:visible;filter:drop-shadow(0 6px 6px rgb(29 37 33 / .28))"><path d="M6 90 28 68" stroke="#8d9691" stroke-width="2.5" stroke-linecap="round"/><path d="M26 70 52 44" stroke="#1d2521" stroke-width="8" stroke-linecap="round"/><path d="M31 65l4 4M36 60l4 4M41 55l4 4" stroke="#8d9691" stroke-width="1.6"/><path d="M52 44 74 22" stroke="#535e58" stroke-width="3.5" stroke-linecap="round"/><path d="M60 36 60 16 80 0 82 14Z" fill="#b4471f"/><path d="M60 36 80 36 96 16 82 14Z" fill="#d9663a"/><path d="M60 36 90 6" stroke="#fff" stroke-width="1.4"/></svg>`;
