"use client";

import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Field, inputClass } from "@/components/ui";

interface Hit {
  id: string;
  title: string;
  city: string | null;
  content: string;
  score: number;
  source: string;
  url: string | null;
  terms: { term: string; score: number }[];
}

/** 直接对知识库发问，看每个词为排序贡献了多少分 */
export function RetrievalBench() {
  const [city, setCity] = useState("杭州");
  const [query, setQuery] = useState("灵隐寺要门票吗");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    hits: Hit[];
    covered: boolean;
    elapsedMs: number;
  } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/retrieve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city, query }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.message ?? "检索失败");
      }
      setResult(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "检索失败");
    } finally {
      setBusy(false);
    }
  };
  const top = result?.hits[0]?.score ?? 1;

  return (
    <div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field label="城市" htmlFor="bench-city" className="w-28">
          <input
            id="bench-city"
            required
            maxLength={20}
            value={city}
            onChange={(event) => setCity(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="检索问题" htmlFor="bench-query" className="min-w-52 flex-1">
          <input
            id="bench-query"
            required
            maxLength={60}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Button type="submit" disabled={busy}>
          <Search size={16} aria-hidden />
          检索
        </Button>
      </form>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="mt-5" aria-live="polite">
          <p className="text-sm text-ink-soft">
            {result.hits.length
              ? `命中 ${result.hits.length} 条，用时 ${result.elapsedMs} 毫秒。`
              : "没有命中条目。"}
            {result.covered ? "" : `知识库没有收录${city}，只使用通用知识。`}
          </p>
          <ol className="mt-3 space-y-4">
            {result.hits.map((hit) => (
              <li key={hit.id} className="border-t border-line pt-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-medium text-ink">
                    {hit.title}
                    <span className="ml-2 text-xs font-normal text-ink-soft">
                      {hit.city ?? "通用"}
                    </span>
                  </p>
                  <span className="tabular text-sm text-pine">{hit.score}</span>
                </div>
                <div className="mt-1.5 h-1 rounded-full bg-paper-deep">
                  <div
                    className="h-full rounded-full bg-pine"
                    style={{ width: `${(hit.score / top) * 100}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-ink-soft">{hit.content}</p>
                {hit.url ? (
                  <a
                    href={hit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block text-xs text-pine underline-offset-4 hover:underline"
                  >
                    {hit.source}
                  </a>
                ) : null}
                <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
                  {hit.terms.slice(0, 8).map((item) => (
                    <span key={item.term}>
                      {item.term} <span className="tabular text-pine">+{item.score}</span>
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
