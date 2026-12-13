"use client";

import React from "react";

const FEEDBACK_MS = 2000;

/**
 * Write text to the clipboard and remember which control did it for 2 s.
 * `copiedKey` stays null when the write fails: never claim a copy that did not happen.
 */
export function useCopyFeedback() {
  const [copiedKey, setCopiedKey] = React.useState<string | number | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => () => clearTimeout(timer.current), []);

  const copy = React.useCallback(async (key: string | number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    clearTimeout(timer.current);
    setCopiedKey(key);
    timer.current = setTimeout(() => setCopiedKey(null), FEEDBACK_MS);
  }, []);

  return { copiedKey, copy };
}
