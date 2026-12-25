"use client";

import { CalendarDays, Footprints, Users } from "lucide-react";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import { Phrases } from "@/components/ui";
import { PlacePhoto } from "@/components/place-photo";
import { destinationFor } from "@/lib/destinations";
import { PACE_TEXT, TRAVELER_TEXT } from "@/lib/format";
import type { Trip, TripRequest } from "@/lib/schema";
import { addDays, formatDateLabel } from "@/lib/time";

export function TripCover({
  trip,
  request,
  actions,
}: {
  trip: Trip;
  request: TripRequest;
  actions?: ReactNode;
}) {
  const destination = destinationFor(request.city);
  const firstPhoto = trip.days
    .flatMap((day) => day.stops)
    .find((stop) => stop.kind === "sight" && stop.place.photos[0]);
  const [remoteFailed, setRemoteFailed] = useState(false);
  const remote =
    !destination && !remoteFailed ? (firstPhoto?.place.photos[0] ?? null) : null;
  const photo = destination?.photo ?? remote;
  const credit = destination
    ? `摄影 ${destination.credit.author} · ${destination.credit.license}`
    : remote && firstPhoto
      ? `${firstPhoto.place.name} · 图片来自高德地图`
      : null;
  const end = addDays(request.startDate, request.days - 1);

  return (
    <section className="relative mx-5 overflow-hidden rounded-lg bg-ink text-white sm:mx-8 lg:mx-0 lg:-mt-8 lg:rounded-none">
      {photo ? (
        <>
          {destination ? (
            <Image
              src={photo}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          ) : (
            <PlacePhoto
              src={photo}
              alt=""
              onUnavailable={() => setRemoteFailed(true)}
              className="absolute inset-0 size-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/5" />
        </>
      ) : (
        <div className="absolute inset-0 bg-pine-deep paper-grain" />
      )}
      <div className="relative mx-auto flex min-h-[320px] max-w-7xl flex-col justify-end p-6 sm:min-h-[380px] sm:p-8 lg:min-h-[440px] lg:py-10">
        <p className="font-display text-lg text-white/80">{request.city}</p>
        <h1 className="mt-2 max-w-5xl font-display text-3xl sm:text-4xl leading-tight text-balance text-white">
          <Phrases text={trip.title} />
        </h1>
        {trip.subtitle ? (
          <p className="mt-3 max-w-2xl text-base text-white/85">{trip.subtitle}</p>
        ) : null}
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-white/90">
          <span className="flex items-center gap-1.5">
            <CalendarDays size={16} aria-hidden />
            {formatDateLabel(request.startDate)}
            {request.days > 1 ? ` — ${formatDateLabel(end)}` : ""} · {request.days} 天
          </span>
          <span className="flex items-center gap-1.5">
            <Users size={16} aria-hidden />
            {request.travelers} 人 · {TRAVELER_TEXT[request.travelerType]}
          </span>
          <span className="flex items-center gap-1.5">
            <Footprints size={16} aria-hidden />
            {PACE_TEXT[request.pace]}
          </span>
          {actions ? (
            <div className="no-print flex gap-2 lg:ml-auto">{actions}</div>
          ) : null}
        </div>
      </div>
      {credit ? (
        <p className="absolute right-4 top-3 text-xs text-white/60">{credit}</p>
      ) : null}
    </section>
  );
}
