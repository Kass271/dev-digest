"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { OnboardingTour } from "@devdigest/shared";
import { s as shared } from "../../styles";
import { s } from "./styles";

/** Starter tasks as cards: title, scope (when known) and complexity. */
export function FirstTasks({ tasks }: { tasks: OnboardingTour["first_tasks"]["tasks"] }) {
  const t = useTranslations("onboarding");
  if (tasks.length === 0) return <p style={shared.hint}>{t("empty.first_tasks")}</p>;

  return (
    <ul style={s.grid}>
      {tasks.map((task, i) => (
        <li key={i} style={s.card}>
          <div style={s.title}>{task.title}</div>
          {task.scope !== null && (
            <div className="mono" style={s.scope}>
              {task.scope}
            </div>
          )}
          <Badge color={task.complexity === "low" ? "var(--ok)" : "var(--warn)"} bg="transparent" style={s.badge}>
            {t("complexity", { level: task.complexity })}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
