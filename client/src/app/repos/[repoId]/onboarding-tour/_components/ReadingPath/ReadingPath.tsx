"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { OnboardingTour } from "@devdigest/shared";
import { githubFileUrl } from "@/lib/github-urls";
import type { Repo } from "@/lib/types";
import { s as shared } from "../../styles";
import { s } from "./styles";

/** Guided reading path, numbered in the order the server returns. */
export function ReadingPath({
  files,
  repo,
}: {
  files: OnboardingTour["guided_reading"]["files"];
  repo: Pick<Repo, "full_name" | "default_branch"> | null;
}) {
  const t = useTranslations("onboarding");
  if (files.length === 0) return <p style={shared.hint}>{t("empty.guided_reading")}</p>;

  return (
    <ol style={shared.list}>
      {files.map((f, i) => (
        <li key={f.path} style={s.row}>
          <span className="tnum" style={s.number}>
            {i + 1}
          </span>
          <div>
            {repo ? (
              <a
                className="mono"
                href={githubFileUrl(repo.full_name, repo.default_branch, f.path)}
                target="_blank"
                rel="noopener noreferrer"
                style={shared.link}
              >
                {f.path}
              </a>
            ) : (
              <span className="mono" style={shared.link}>
                {f.path}
              </span>
            )}
            {f.why && <div style={s.why}>{f.why}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}
