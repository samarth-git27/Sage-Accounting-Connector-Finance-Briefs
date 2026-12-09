import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Search } from "lucide-react";
import type { BriefResponse } from "../types/api";
import { fmtDateTime } from "../lib/format";

interface BriefsViewProps {
  financeSyncedAt: string | null;
  hrSyncedAt: string | null;
}

const FOUNDER_PROMPTS = [
  "Who owes us money?",
  "What did we spend on software last month?",
  "How much cash do we have?",
  "What did we invoice last month?",
  "Biggest customers",
  "How many people?",
  "What does Engineering cost?",
];

export function BriefsView({ financeSyncedAt, hrSyncedAt }: BriefsViewProps) {
  const [query, setQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BriefResponse[]>([]);
  const [loadingDefaults, setLoadingDefaults] = useState(true);

  const askQuestion = async (questionText: string, prepend = true) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      if (!res.ok) throw new Error(`Brief request failed (HTTP ${res.status})`);
      const data = (await res.json()) as BriefResponse;
      setResults((prev) => {
        const filtered = prev.filter(
          (item) => item.question.toLowerCase() !== data.question.toLowerCase(),
        );
        return prepend ? [data, ...filtered] : [...filtered, data];
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  // Refresh the two core headline briefs automatically whenever synced data updates
  useEffect(() => {
    let active = true;
    const loadCoreBriefs = async () => {
      setLoadingDefaults(true);
      try {
        const coreQuestions = [
          "Who owes us money?",
          "What did we spend on software last month?",
        ];
        const fetched = await Promise.all(
          coreQuestions.map(async (q) => {
            const res = await fetch("/api/brief", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ question: q }),
            });
            return (await res.json()) as BriefResponse;
          }),
        );
        if (!active) return;
        setResults((prev) => {
          const custom = prev.filter(
            (item) =>
              !coreQuestions.some(
                (cq) => cq.toLowerCase() === item.question.toLowerCase(),
              ),
          );
          return [...custom, ...fetched];
        });
      } catch {
        // Keep current results if background refresh fails
      } finally {
        if (active) setLoadingDefaults(false);
      }
    };
    loadCoreBriefs();
    return () => {
      active = false;
    };
  }, [financeSyncedAt, hrSyncedAt]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    await askQuestion(query, true);
    setQuery("");
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-neutral-900 text-balance">
            Ask Buki about your books and team
          </h2>
          <p className="text-sm text-neutral-600 max-w-2xl">
            Every brief is computed deterministically from your canonical Sage and BambooHR store,
            citing exact record counts and preserving native currencies without conversion.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <label htmlFor="brief-question-input" className="sr-only">
            Ask a founder brief question
          </label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
            <input
              id="brief-question-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Try "Who owes us money?" or "What did we spend on software last month?"'
              className="w-full h-11 pl-10 pr-4 text-sm bg-white border border-neutral-300 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !query.trim()}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-medium text-white bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{submitting ? "Checking..." : "Ask Buki"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-neutral-500 mr-1">Founder prompts:</span>
          {FOUNDER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => askQuestion(prompt, true)}
              className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 hover:border-teal-700 hover:text-teal-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}
      </section>

      <section aria-label="Brief answers" className="space-y-4">
        {loadingDefaults && results.length === 0 ? (
          <div className="space-y-4">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="bg-white border border-neutral-200 rounded-xl p-6 animate-pulse space-y-3"
              >
                <div className="h-4 w-48 bg-neutral-200 rounded" />
                <div className="h-5 w-3/4 bg-neutral-100 rounded" />
                <div className="h-4 w-1/2 bg-neutral-100 rounded" />
              </div>
            ))}
          </div>
        ) : (
          results.map((item) => {
            const sourceName =
              item.cited.source === "sage"
                ? "Sage Accounting"
                : item.cited.source === "bamboohr"
                  ? "BambooHR"
                  : "No source";
            return (
              <article
                key={item.question}
                className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1.5">
                  <h3 className="font-display text-base font-semibold text-neutral-900">
                    {item.question}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutral-500 font-mono tabular-nums">
                    <span>{sourceName}</span>
                    {item.cited.syncedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Synced {fmtDateTime(item.cited.syncedAt)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{item.cited.records} records</span>
                  </div>
                </div>

                <p className="text-[15px] leading-relaxed text-neutral-800">{item.answer}</p>

                {item.figures.length > 0 && (
                  <div className="pt-3 border-t border-neutral-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-2.5">
                    {item.figures.map((fig, idx) => (
                      <div
                        key={`${fig.label}-${idx}`}
                        className="flex items-baseline justify-between gap-3 py-1 border-b border-neutral-100 last:border-b-0 sm:border-b-0"
                      >
                        <span className="text-xs text-neutral-500 truncate">{fig.label}</span>
                        <span className="font-mono text-sm font-medium text-neutral-900 tabular-nums whitespace-nowrap">
                          {fig.value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
