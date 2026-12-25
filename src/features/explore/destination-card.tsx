import Image from "next/image";
import Link from "next/link";
import { QUICK_CITIES, type Destination } from "@/lib/destinations";

/** 有城市笔记的先看玩法，其余直接带着城市去规划 */
export function destinationHref(city: string): string {
  return QUICK_CITIES.includes(city)
    ? `/explore/${encodeURIComponent(city)}`
    : `/new?city=${encodeURIComponent(city)}`;
}

export function DestinationCard({
  item,
  className = "",
  sizes = "(min-width: 1024px) 25vw, 50vw",
}: {
  item: Destination;
  className?: string;
  sizes?: string;
}) {
  return (
    <Link
      href={destinationHref(item.city)}
      className={`group relative block overflow-hidden rounded-lg bg-paper-deep ${className}`}
    >
      <Image
        src={item.photo}
        alt={`${item.city}风光`}
        fill
        sizes={sizes}
        className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent p-4 pt-14 text-white">
        <span className="block font-display text-xl">{item.city}</span>
        <span className="block truncate text-sm text-white/90">{item.tagline}</span>
      </span>
    </Link>
  );
}
