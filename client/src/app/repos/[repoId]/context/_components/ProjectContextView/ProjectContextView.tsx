/* ProjectContextView — /repos/:repoId/context body: the document list with
   filter and Re-index on the left, the selected document on the right. */
"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { ProjectDocument } from "@devdigest/shared";
import { DocText } from "@/components/project-context/DocText";
import { FilterInput } from "@/components/project-context/FilterInput";
import { errorMessage, filterDocs } from "@/components/project-context/helpers";
import { ApiError } from "@/lib/api";
import { useProjectDocument, useProjectDocuments } from "@/lib/hooks/project-context";
import { estimateDocTokens, fmt } from "@/lib/project-context";
import { indexedAt, shortSha, totalTokens } from "./helpers";
import { useReindexWait } from "./useReindexWait";
import { s } from "./styles";

export function ProjectContextView({ repoId, repoName }: { repoId: string; repoName?: string | null }) {
  const t = useTranslations("context");
  const format = useFormatter();
  const docsQ = useProjectDocuments(repoId);
  const reindex = useReindexWait(repoId);
  const [filter, setFilter] = React.useState("");
  const [picked, setPicked] = React.useState<string | null>(null);

  const reindexLabel = reindex.waiting ? t("page.reindexing") : t("reindex");

  if (!docsQ.data) {
    const code = docsQ.error instanceof ApiError ? docsQ.error.code : undefined;
    return (
      <div style={s.state}>
        {!docsQ.isError ? (
          <Skeleton height={200} />
        ) : code === "repo_not_cloned" ? (
          <p style={s.hint}>{t("notCloned")}</p>
        ) : (
          <ErrorState body={t("loadError")} onRetry={() => void docsQ.refetch()} />
        )}
      </div>
    );
  }

  const { documents: docs, commit_sha, truncated } = docsQ.data;
  const sha = shortSha(commit_sha);

  if (docs.length === 0) {
    return (
      <EmptyState
        icon="FileText"
        title={t("empty.title")}
        body={t("empty.body", { repo: repoName ?? repoId, sha })}
        cta={reindexLabel}
        onCta={reindex.start}
        ctaLoading={reindex.waiting}
      />
    );
  }

  const visible = filterDocs(docs, filter);
  const selected = docs.find((d) => d.path === picked) ?? docs[0]!;
  const indexed = indexedAt(reindex.updatedAt);

  return (
    <div style={s.page}>
      <div style={s.left}>
        <h1 style={s.h1}>{t("title")}</h1>
        <div style={s.toolbar}>
          <span className="mono" style={s.hint}>
            {sha}
          </span>
          <Button kind="secondary" size="sm" icon="RefreshCw" loading={reindex.waiting} onClick={reindex.start}>
            {reindexLabel}
          </Button>
        </div>
        <FilterInput
          aria-label={t("filter.label")}
          placeholder={t("filter.placeholder")}
          value={filter}
          onChange={setFilter}
        />
        {truncated && <p style={s.hint}>{t("truncated")}</p>}
        {visible.length === 0 ? (
          <p style={s.hint}>{t("filter.noMatch", { q: filter })}</p>
        ) : (
          <ul style={s.list} aria-label={t("title")}>
            {visible.map((d) => (
              <li key={d.path}>
                <button
                  type="button"
                  aria-current={d.path === selected.path}
                  style={s.item(d.path === selected.path)}
                  onClick={() => setPicked(d.path)}
                >
                  <span className="mono" style={s.path}>
                    {d.path}
                  </span>
                  {d.source && <span style={s.hint}>{t(`source.${d.source}`)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div style={s.footer}>
          <p>{t("page.indexed", { count: docs.length, tokens: fmt(totalTokens(docs)) })}</p>
          {indexed && <p>{t("page.lastIndexed", { time: format.relativeTime(indexed, new Date()) })}</p>}
        </div>
      </div>
      <DocumentPane repoId={repoId} doc={selected} sha={sha} />
    </div>
  );
}

function DocumentPane({ repoId, doc, sha }: { repoId: string; doc: ProjectDocument; sha: string }) {
  const t = useTranslations("context");
  const tooLarge = doc.chars == null;
  const content = useProjectDocument(repoId, tooLarge ? null : doc.path);
  const error = content.isError ? errorMessage(content.error, "loadError") : null;

  return (
    <section style={s.right} aria-label={doc.path}>
      <h2 className="mono" style={s.docPath}>
        {doc.path}
      </h2>
      <div style={s.meta}>
        <span>
          {doc.chars == null ? t("tooLarge") : t("docTokens", { tokens: fmt(estimateDocTokens(doc.chars)) })}
        </span>
        <span>{t("usedBy", { count: doc.used_by_agents })}</span>
        <span className="mono">{sha}</span>
      </div>
      {content.isLoading && <Skeleton height={200} />}
      {error && <p role="alert">{t(error.key, error.values)}</p>}
      {content.data && <DocText text={content.data.text} />}
    </section>
  );
}
