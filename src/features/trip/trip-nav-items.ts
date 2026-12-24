import {
  Activity,
  BookOpen,
  Compass,
  Footprints,
  Images,
  WalletCards,
} from "lucide-react";

/** panel 为桌面端左侧面板的宽度；null 表示占满，不显示地图 */
export const TRIP_VIEWS = [
  { path: "", label: "手册", icon: BookOpen, panel: "600px" },
  { path: "/preview", label: "预演", icon: Activity, panel: "1040px" },
  { path: "/live", label: "旅途", icon: Footprints, panel: "600px" },
  { path: "/ledger", label: "账本", icon: WalletCards, panel: "880px" },
  { path: "/memoir", label: "回忆", icon: Images, panel: "920px" },
  { path: "/lab", label: "观测台", icon: Compass, panel: null },
] as const;

export function viewIndex(pathname: string, id: string): number {
  return Math.max(
    0,
    TRIP_VIEWS.findIndex((view) => pathname === `/plan/${id}${view.path}`),
  );
}
