import type { Skill } from "@devdigest/shared";

/** Client-side search on name + description (case-insensitive). Keeps server order (name asc). */
export function filterSkills(skills: Skill[], q: string): Skill[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return skills;
  return skills.filter(
    (sk) => sk.name.toLowerCase().includes(needle) || sk.description.toLowerCase().includes(needle),
  );
}
