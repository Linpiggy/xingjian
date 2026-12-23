import { AppError } from "./errors";

/** 进程内滑动窗口限流（单实例部署足够；多实例需换成共享存储） */
export function createLimiter(limit: number, windowMs: number) {
  const history = new Map<string, number[]>();
  return (client: string) => {
    const now = Date.now();
    const recent = (history.get(client) ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= limit) {
      throw new AppError("rate_limited", "操作太频繁了，请稍后再试", 60);
    }
    history.set(client, [...recent, now]);
  };
}
