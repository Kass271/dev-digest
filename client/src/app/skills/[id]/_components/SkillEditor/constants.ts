import type { IconName } from "@devdigest/ui";
import type { SkillTab } from "../../../constants";

/** Editor tab descriptor. `labelKey` resolves under the `skills` namespace. */
export interface SkillEditorTab {
  key: SkillTab;
  labelKey: string;
  icon: IconName;
}

/** Skill editor tabs (mirrors AgentEditor TABS). No Evals tab (out of scope D4/D7). */
export const TABS: readonly SkillEditorTab[] = [
  { key: "config", labelKey: "editor.tabs.config", icon: "Settings" },
  { key: "context", labelKey: "editor.tabs.context", icon: "FileText" },
  { key: "preview", labelKey: "editor.tabs.preview", icon: "Eye" },
  { key: "stats", labelKey: "editor.tabs.stats", icon: "BarChart" },
  { key: "versions", labelKey: "editor.tabs.versions", icon: "History" },
];
