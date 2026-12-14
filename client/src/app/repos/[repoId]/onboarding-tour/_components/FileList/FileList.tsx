"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { OnboardingTour } from "@devdigest/shared";
import { githubFileUrl } from "@/lib/github-urls";
import type { Repo } from "@/lib/types";
import { s as shared } from "../../styles";
import { s } from "./styles";

/** Critical paths: one row per file with its note and a link to GitHub. */
export function FileList({
  files,
  repo,
}: {
  files: OnboardingTour["critical_paths"]["files"];
  repo: Pick<Repo, "full_name" | "default_branch"> | null;
}) {
  const t = useTranslations("onboarding");
  if (files.length === 0) return <p style={shared.hint}>{t("empty.critical_paths")}</p>;

  return (
    <ul style={shared.list}>
      {files.map((f) => (
        <li key={f.path} style={s.row}>
          <Icon.FileText size={13} style={s.icon} />
          <span className="mono" style={s.path}>
            {f.path}
          </span>
          <span style={s.note}>{f.note ? `— ${f.note}` : null}</span>
          {repo && (
            <a
              href={githubFileUrl(repo.full_name, repo.default_branch, f.path)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("actions.openFile", { path: f.path })}
              style={shared.link}
            >
              {t("actions.open")}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
