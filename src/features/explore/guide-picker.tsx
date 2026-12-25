"use client";

import { ArrowRight, ArrowUpRight, Check, Plus } from "lucide-react";
import { useState } from "react";
import { INTERESTS } from "@/lib/schema";
import { ButtonLink } from "@/components/ui";

interface Guide {
  id: string;
  title: string;
  tags: string[];
  content: string;
  /** 开放、票务与预约规则的出处 */
  source: { text: string; url: string } | null;
}

/** 城市笔记：勾选感兴趣的内容，把对应的兴趣标签带进规划表单 */
export function GuidePicker({
  city,
  guides,
  general,
}: {
  city: string;
  guides: Guide[];
  general: Pick<Guide, "id" | "title" | "content">[];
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
                    className={`mt-3 inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors ${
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
              <div className="max-w-[68ch]">
                <p className="text-base leading-loose text-ink">{guide.content}</p>
                {guide.source ? (
                  <a
                    href={guide.source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-sm text-pine underline-offset-4 hover:underline"
                  >
                    {guide.source.text}
                    <ArrowUpRight size={14} aria-hidden />
                  </a>
                ) : null}
              </div>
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
          <ButtonLink href={`/new?${params.toString()}`}>
            规划{city}
            <ArrowRight size={17} aria-hidden />
          </ButtonLink>
        </div>
      </div>
    </>
  );
}
