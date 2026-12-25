import { AppError } from "./errors";

/** 进程内滑动窗口限流（单实例部署足够；多实例需换成共享存储） */
export function createLimiter(limit: number, windowMs: number) {
  const history = new Map<string, number[]>();
  return (client: string) => {
    const now = Date.now();
    // 访问者很多时清掉窗口外的记录，避免内存只增不减
    if (history.size > 1000) {
      for (const [key, times] of history) {
        if (now - times[times.length - 1] >= windowMs) {
          history.delete(key);
        }
      }
    }
    const recent = (history.get(client) ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= limit) {
      throw new AppError("rate_limited", "操作太频繁了，请稍后再试", 60);
    }
    history.set(client, [...recent, now]);
  };
}
