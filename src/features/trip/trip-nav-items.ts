import {
  Activity,
  BookOpen,
  Compass,
  Footprints,
  Images,
  WalletCards,
} from "lucide-react";
import { tripPath } from "@/lib/trip-path";

export const TRIP_VIEWS = [
  { path: "", label: "手册", icon: BookOpen },
  { path: "/preview", label: "预演", icon: Activity },
  { path: "/live", label: "旅途", icon: Footprints },
  { path: "/ledger", label: "账本", icon: WalletCards },
  { path: "/memoir", label: "回忆", icon: Images },
  { path: "/lab", label: "观测台", icon: Compass },
] as const;

export function viewIndex(pathname: string, id: string): number {
  return Math.max(
    0,
    TRIP_VIEWS.findIndex((view) => pathname === tripPath(id, view.path)),
  );
}
