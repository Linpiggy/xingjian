/** 回忆录长图：Canvas 绘制，先排版求总高再绘制。照片来自本机，不涉及跨域。 */
"use client";

import {
  COLORS,
  drawCover,
  ensureFonts,
  loadImage,
  SANS,
  SERIF,
  wrap,
} from "@/features/share/poster";
import { assertCanvasReadable } from "@/lib/canvas";
import type { MemoirText } from "@/lib/companion";

const WIDTH = 1080;
const PAD = 84;
const INNER = WIDTH - PAD * 2;
const PHOTO_HEIGHT = 620;

export async function renderMemoir(
  text: MemoirText,
  footer: string,
  photos: { day: number; caption: string; data: string }[],
): Promise<Blob> {
  assertCanvasReadable();
  await ensureFonts(
    [
      text.title,
      text.opening,
      text.closing,
      footer,
      ...text.chapters.map((chapter) => `第${chapter.day}天${chapter.text}`),
      ...photos.map((photo) => photo.caption),
      "由行间旅行回忆录生成0123456789",
    ].join(""),
  );
  const images = await Promise.all(photos.map((photo) => loadImage(photo.data)));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("浏览器无法绘制长图");
  }

  // 同一套排版走两遍：第一遍只量高度，第二遍真正绘制
  const layout = (paint: boolean): number => {
    let y = PAD + 40;
    const write = (
      value: string,
      font: string,
      color: string,
      lineHeight: number,
      gap: number,
    ) => {
      context.font = font;
      context.fillStyle = color;
      for (const line of wrap(context, value, INNER)) {
        y += lineHeight;
        if (paint) {
          context.fillText(line, PAD, y);
        }
      }
      y += gap;
    };
    const drawPhotos = (day: number | null) => {
      photos.forEach((photo, index) => {
        const image = images[index];
        const matches =
          day === null
            ? !text.chapters.some((chapter) => chapter.day === photo.day)
            : photo.day === day;
        if (!image || !matches) {
          return;
        }
        if (paint) {
          drawCover(context, image, PAD, y, INNER, PHOTO_HEIGHT, 8);
        }
        y += PHOTO_HEIGHT;
        write(photo.caption, `400 26px ${SANS}`, COLORS.soft, 40, 34);
      });
    };
    write(text.title, `600 76px ${SERIF}`, COLORS.ink, 98, 24);
    write(text.opening, `400 32px ${SANS}`, COLORS.soft, 54, 48);
    drawPhotos(null);
    for (const chapter of text.chapters) {
      write(`第 ${chapter.day} 天`, `600 46px ${SERIF}`, COLORS.pine, 66, 18);
      write(chapter.text, `400 31px ${SANS}`, COLORS.ink, 55, 32);
      drawPhotos(chapter.day);
      y += 20;
    }
    write(text.closing, `400 32px ${SANS}`, COLORS.soft, 54, 44);
    write(footer, `400 24px ${SANS}`, COLORS.faint, 36, 0);
    return y + PAD;
  };

  canvas.width = WIDTH;
  canvas.height = 10;
  const height = Math.ceil(layout(false));
  // 部分浏览器的画布高度上限为 16384
  const ratio = Math.min(1, 16_000 / height);
  canvas.width = Math.round(WIDTH * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);
  context.fillStyle = COLORS.paper;
  context.fillRect(0, 0, WIDTH, height);
  layout(true);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("长图导出失败"))),
      "image/jpeg",
      0.9,
    ),
  );
}
