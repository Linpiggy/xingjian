"use client";

import { Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { destinationFor } from "@/lib/destinations";
import { formatDateLabel } from "@/lib/time";
import { useHydrated } from "@/store/use-hydrated";
import { useTrips, type TripRecord } from "@/store/trips";
import { cancelAgent } from "@/features/agent/agent-client";
import { useState } from "react";
import { Button, ButtonLink, IconButton } from "@/components/ui";
import { tripPath } from "@/lib/trip-path";

export function RecentTrips({ full = false }: { full?: boolean }) {
  const hydrated = useHydrated();
  const order = useTrips((state) => state.order);
  const records = useTrips((state) => state.records);
  if (!hydrated) {
    return null;
  }
  const items = order.map((id) => records[id]).filter(Boolean);
  if (!items.length) {
    return full ? (
      <div className="rounded-lg border border-dashed border-line px-6 py-16 text-center">
        <p className="text-ink-soft">还没有行程。</p>
        <ButtonLink href="/new" className="mt-4">
          规划第一次旅行
        </ButtonLink>
      </div>
    ) : null;
  }
  return (
    <div className={full ? "" : "mt-16"}>
      {full ? null : <h2 className="font-display text-2xl text-ink">最近的行程</h2>}
      <ul className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-3 ${full ? "" : "mt-5"}`}>
        {(full ? items : items.slice(0, 3)).map((record) => {
          const photo = destinationFor(record.request.city)?.photo;
          return (
            <li
              key={record.id}
              className="group relative overflow-hidden rounded-lg border border-line bg-card transition-colors hover:border-ink-faint"
            >
              <Link href={tripPath(record.id)} className="block">
                <span className="relative block h-36 overflow-hidden bg-pine-deep paper-grain">
                  {photo ? (
                    <Image
                      src={photo}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 33vw, 100vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  ) : null}
                </span>
                <span className="block p-5">
                  <p className="text-xs text-ink-faint">
                    {formatDateLabel(record.request.startDate)} · {record.request.days} 天
                    · {record.request.travelers} 人
                  </p>
                  <p className="mt-1.5 font-display text-xl text-ink">
                    {record.trip?.title ?? `${record.request.city}之旅`}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-soft">
                    {record.trip?.subtitle ??
                      (record.run === "error" ? (record.error ?? "未完成") : "规划中")}
                  </p>
                </span>
              </Link>
              {full ? <DeleteTrip record={record} /> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 删除不可恢复，需要再确认一次；正在规划的行程同时停止 */
function DeleteTrip({ record }: { record: TripRecord }) {
  const remove = useTrips((state) => state.remove);
  const [asking, setAsking] = useState(false);
  const name = record.trip?.title ?? record.request.city;
  if (!asking) {
    return (
      <IconButton
        tone="danger"
        aria-label={`删除 ${name}`}
        onClick={() => setAsking(true)}
        className="absolute right-3 top-3 bg-card shadow-lift"
      >
        <Trash2 size={16} aria-hidden />
      </IconButton>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label={`确认删除 ${name}`}
      className="absolute inset-0 grid place-content-center gap-4 bg-card/95 p-5 text-center"
    >
      <p className="text-sm text-ink">删除后无法恢复，账本和回忆录也会一起删掉。</p>
      <div className="flex justify-center gap-2">
        <Button size="sm" variant="secondary" autoFocus onClick={() => setAsking(false)}>
          保留
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() => {
            cancelAgent(record.id);
            remove(record.id);
          }}
        >
          删除
        </Button>
      </div>
    </div>
  );
}
