/* BlastRadiusPanel — which callers and endpoints a PR's changed symbols reach,
   from GET /pulls/:id/blast (repo-intel, no LLM). Symbol names and paths come
   from repo code: rendered as plain text; only the caller location becomes a
   github.com link, built from our own repo name + head sha. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Skeleton } from "@devdigest/ui";
import type { BlastResponse, DownstreamImpact } from "@devdigest/shared";
import { usePrBlast } from "@/lib/hooks/blast";
import { githubBlobUrl } from "@/lib/github-urls";
import { MAX_CALLERS_SHOWN, MAX_NO_CALLER_NAMES, MAX_SYMBOLS_SHOWN } from "./constants";
import { s } from "./styles";

interface BlastRadiusPanelProps {
  prId: string;
  /** "owner/repo" — null until the repo is loaded (then callers are not linked). */
  repoFullName: string | null;
  headSha: string | null | undefined;
}

function Counter({ value, label }: { value: number; label: string }) {
  return (
    <div style={s.counter}>
      <span style={s.counterValue}>{value}</span>
      <span style={s.counterLabel}>{label}</span>
    </div>
  );
}

function counts(b: BlastResponse) {
  const callers = b.downstream.flatMap((d) => d.callers);
  return {
    symbols: b.downstream.length,
    // distinct callers, matching the server summary
    callers: new Set(callers.map((c) => `${c.file}|${c.name}`)).size,
    files: new Set(callers.map((c) => c.file)).size,
    endpoints: b.impacted_endpoints.length,
  };
}

function SymbolImpact({
  d,
  repoFullName,
  headSha,
}: {
  d: DownstreamImpact;
  repoFullName: string | null;
  headSha: string | null | undefined;
}) {
  const t = useTranslations("prReview");
  const hidden = d.callers.length - MAX_CALLERS_SHOWN;
  return (
    <div style={s.symbol}>
      <span style={s.symbolName}>{d.symbol}</span>
      <ul style={s.list}>
        {d.callers.slice(0, MAX_CALLERS_SHOWN).map((c) => {
          const loc = `${c.file}:${c.line}`;
          const href = repoFullName && headSha ? githubBlobUrl(repoFullName, headSha, c.file, c.line) : null;
          return (
            <li key={`${loc}|${c.name}`}>
              <span style={s.mono}>{c.name}</span>{" "}
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" style={{ ...s.mono, ...s.link }}>
                  {loc}
                </a>
              ) : (
                <span style={s.mono}>{loc}</span>
              )}
            </li>
          );
        })}
        {hidden > 0 && <li style={s.hint}>{t("blast.more", { count: hidden })}</li>}
      </ul>
      {d.endpoints_affected.length > 0 && (
        <p style={s.endpoints}>
          {t("blast.endpointsAffected")}: <span style={s.mono}>{d.endpoints_affected.join(", ")}</span>
        </p>
      )}
    </div>
  );
}

export function BlastRadiusPanel({ prId, repoFullName, headSha }: BlastRadiusPanelProps) {
  const t = useTranslations("prReview");
  const q = usePrBlast(prId);

  let body: React.ReactNode;
  if (q.isLoading) {
    body = <Skeleton height={64} />;
  } else if (q.isError || !q.data) {
    body = <p style={s.error}>{t("blast.loadError")}</p>;
  } else {
    const b = q.data;
    const c = counts(b);
    const withCallers = b.downstream.filter((d) => d.callers.length > 0);
    const noCallers = b.downstream.filter((d) => d.callers.length === 0).map((d) => d.symbol);
    const hiddenSymbols = withCallers.length - MAX_SYMBOLS_SHOWN;
    // Endpoints not shown under a listed symbol (degraded path, or symbols past the cut).
    const shownEndpoints = new Set(withCallers.slice(0, MAX_SYMBOLS_SHOWN).flatMap((d) => d.endpoints_affected));
    const unlistedEndpoints = b.impacted_endpoints.some((e) => !shownEndpoints.has(e));
    body = (
      <>
        <div style={s.counters}>
          <Counter value={c.symbols} label={t("blast.symbols")} />
          <Counter value={c.callers} label={t("blast.callers")} />
          <Counter value={c.files} label={t("blast.files")} />
          <Counter value={c.endpoints} label={t("blast.endpoints")} />
        </div>
        <p style={s.summary}>{b.summary}</p>
        {unlistedEndpoints && (
          <p style={s.endpoints}>
            {t("blast.endpointsAffected")}: <span style={s.mono}>{b.impacted_endpoints.join(", ")}</span>
          </p>
        )}
        {b.degraded && (
          <p style={s.notice} role="status">
            {t("blast.degraded")} {b.reason ? t(`blast.degradedReason.${b.reason}`) : null}
          </p>
        )}
        {c.symbols === 0 ? (
          <p style={s.hint}>{t("blast.noSymbols")}</p>
        ) : withCallers.length === 0 ? (
          <p style={s.hint}>{t("blast.noCallers")}</p>
        ) : (
          <>
            {withCallers.slice(0, MAX_SYMBOLS_SHOWN).map((d) => (
              <SymbolImpact key={d.symbol} d={d} repoFullName={repoFullName} headSha={headSha} />
            ))}
            {hiddenSymbols > 0 && <p style={s.hint}>{t("blast.more", { count: hiddenSymbols })}</p>}
          </>
        )}
        {withCallers.length > 0 && noCallers.length > 0 && (
          <p style={s.hint}>
            {t("blast.noCallersFor", {
              count: noCallers.length,
              names:
                noCallers.slice(0, MAX_NO_CALLER_NAMES).join(", ") +
                (noCallers.length > MAX_NO_CALLER_NAMES ? ", …" : ""),
            })}
          </p>
        )}
      </>
    );
  }

  return (
    <section>
      <SectionLabel icon="Target">{t("blast.title")}</SectionLabel>
      <div style={s.box}>{body}</div>
    </section>
  );
}
