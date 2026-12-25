import {
  Activity,
  BookOpen,
  Compass,
  Footprints,
  Images,
  WalletCards,
} from "lucide-react";
import { tripPath } from "@/lib/trip-path";

/** map 表示桌面端右侧是否保留常驻地图；保留时各页面板宽度一致 */
export const TRIP_VIEWS = [
  { path: "", label: "手册", icon: BookOpen, map: true },
  { path: "/preview", label: "预演", icon: Activity, map: true },
  { path: "/live", label: "旅途", icon: Footprints, map: true },
  { path: "/ledger", label: "账本", icon: WalletCards, map: true },
  { path: "/memoir", label: "回忆", icon: Images, map: true },
  { path: "/lab", label: "观测台", icon: Compass, map: false },
] as const;

export function viewIndex(pathname: string, id: string): number {
  return Math.max(
    0,
    TRIP_VIEWS.findIndex((view) => pathname === tripPath(id, view.path)),
  );
}
