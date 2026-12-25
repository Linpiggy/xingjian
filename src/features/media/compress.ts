/** 上传前在浏览器里缩放并重新编码为 JPEG：减小体积，同时去掉 EXIF 中的拍摄位置等隐私信息 */
"use client";

import { assertCanvasReadable } from "@/lib/canvas";

const MAX_FILE_BYTES = 15 * 1024 * 1024;

export async function compressImage(file: File, maxSide = 1280): Promise<string> {
  if (
    !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) ||
    file.size > MAX_FILE_BYTES
  ) {
    throw new Error("请选择 15MB 以内的 JPG、PNG 或 WebP 图片");
  }
  assertCanvasReadable();
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("这张图片无法读取，换一张试试");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}
