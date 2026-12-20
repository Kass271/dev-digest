"use client";

import React from "react";

/**
 * Id of the section nearest the top of the viewport, for the table of contents.
 * `ready` says the sections are in the DOM. Falls back to the first id.
 */
export function useActiveSection<T extends string>(ids: readonly T[], ready: boolean): T | undefined {
  const [active, setActive] = React.useState<T | undefined>(ids[0]);

  React.useEffect(() => {
    if (!ready || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        const top = ids.find((id) => visible.has(id));
        if (top) setActive(top);
      },
      // Only the upper part of the viewport counts as "being read".
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [ids, ready]);

  return active;
}
