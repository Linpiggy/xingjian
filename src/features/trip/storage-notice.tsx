"use client";

import { useStorageFull } from "@/store/storage";

/** 本地空间已满时提示，避免用户以为改动已经保存 */
export function StorageNotice() {
  const full = useStorageFull();
  return full ? (
    <p
      role="alert"
      className="no-print mx-5 mb-4 rounded-md border border-danger/30 bg-card px-4 py-2.5 text-sm text-danger sm:mx-8"
    >
      浏览器的本地空间已满，最近的改动没有保存。到“我的行程”删掉几份旧行程后会自动恢复。
    </p>
  ) : null;
}
