/** 演示行程的卡片；full 时同时列出各功能的直达入口 */
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { TRIP_VIEWS } from "@/features/trip/trip-nav-items";
import { destinationFor } from "@/lib/destinations";
import { demoId, tripPath } from "@/lib/trip-path";
import { DEMOS } from "./demos";

export function DemoCards({ full = false }: { full?: boolean }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {DEMOS.map((demo) => {
        const photo = destinationFor(demo.city)?.photo;
        const id = demoId(demo.key);
        return (
          <li
            key={demo.key}
            className="overflow-hidden rounded-lg border border-line bg-card"
          >
            <Link
              href={tripPath(id)}
              className="group relative flex min-h-[300px] flex-col justify-end overflow-hidden bg-ink p-6 text-white sm:min-h-[340px] sm:p-8"
            >
              {photo ? (
                <Image
                  src={photo}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 50vw, 100vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                />
              ) : null}
              <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
              <span className="relative">
                <span className="block font-display text-2xl">{demo.title}</span>
                <span className="mt-1.5 flex items-center justify-between gap-4 text-sm text-white/90">
                  {demo.meta}
                  <ArrowRight
                    size={18}
                    aria-hidden
                    className="shrink-0 transition-transform group-hover:translate-x-1"
                  />
                </span>
              </span>
            </Link>
            {full ? (
              <ul className="grid grid-cols-3 gap-1 p-2 sm:grid-cols-6">
                {TRIP_VIEWS.map((view) => (
                  <li key={view.path}>
                    <Link
                      href={tripPath(id, view.path)}
                      aria-label={`${demo.city}演示：${view.label}`}
                      className="flex flex-col items-center gap-1.5 rounded-md py-3 text-xs font-medium text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink"
                    >
                      <view.icon size={20} aria-hidden />
                      {view.label}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
