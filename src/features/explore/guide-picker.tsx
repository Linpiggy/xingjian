"use client";

import { ArrowRight, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { INTERESTS } from "@/lib/schema";

interface Guide {
  id: string;
  title: string;
  tags: string[];
  content: string;
}

/** 城市笔记：勾选感兴趣的内容，把对应的兴趣标签带进规划表单 */
export function GuidePicker({
  city,
  guides,
  general,
}: {
  city: string;
  guides: Guide[];
  general: Omit<Guide, "tags">[];
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const interests = [
    ...new Set(
      guides.filter((guide) => picked.includes(guide.id)).flatMap((guide) => guide.tags),
    ),
  ]
    .filter((tag) => (INTERESTS as readonly string[]).includes(tag))
    .slice(0, 6);
  const params = new URLSearchParams({ city });
  if (interests.length) {
    params.set("interests", interests.join(","));
  }
  const toggle = (id: string) =>
    setPicked((state) =>
      state.includes(id) ? state.filter((item) => item !== id) : [...state, id],
    );

  return (
    <>
      <div className="mt-10 divide-y divide-line">
        {guides.map((guide) => {
          const active = picked.includes(guide.id);
          const selectable = guide.tags.some((tag) =>
            (INTERESTS as readonly string[]).includes(tag),
          );
          return (
            <article
              key={guide.id}
              className="grid gap-x-10 gap-y-3 py-8 first:pt-0 lg:grid-cols-[280px_minmax(0,1fr)]"
            >
              <div>
                <h2 className="font-display text-2xl leading-snug text-ink">
                  {guide.title}
                </h2>
                {selectable ? (
                  <button
                    type="button"
                    aria-pressed={active}
                    aria-label={`对“${guide.title}”感兴趣`}
                    onClick={() => toggle(guide.id)}
                    className={`mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition-colors ${
                      active
                        ? "border-pine bg-pine-soft text-pine-deep"
                        : "border-line bg-card text-ink-soft hover:border-ink-faint hover:text-ink"
                    }`}
                  >
                    {active ? (
                      <Check size={15} aria-hidden />
                    ) : (
                      <Plus size={15} aria-hidden />
                    )}
                    感兴趣
                  </button>
                ) : null}
              </div>
              <p className="max-w-[68ch] text-[16px] leading-loose text-ink">
                {guide.content}
              </p>
            </article>
          );
        })}
      </div>

      <section className="mt-8 border-t border-line pt-8">
        <h2 className="font-display text-2xl text-ink">去哪都用得上</h2>
        <div className="mt-4 grid gap-x-10 sm:grid-cols-2">
          {general.map((guide) => (
            <details key={guide.id} className="border-b border-line-soft py-3">
              <summary className="cursor-pointer text-ink">{guide.title}</summary>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {guide.content}
              </p>
            </details>
          ))}
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card px-5 py-3 shadow-float sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:px-8">
          <p className="min-w-0 truncate text-sm text-ink-soft" aria-live="polite">
            {interests.length
              ? `会带上：${interests.join("、")}`
              : "勾选感兴趣的笔记，规划时会优先安排"}
          </p>
          <Link
            href={`/?${params.toString()}#planner`}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-pine px-5 font-medium text-white hover:bg-pine-deep"
          >
            规划{city}
            <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
      </div>
    </>
  );
}
