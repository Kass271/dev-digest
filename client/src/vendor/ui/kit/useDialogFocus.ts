"use client";

import React from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

/**
 * Keyboard behaviour of a modal dialog: focus moves in (unless a child already
 * took it), Tab stays inside, Escape closes, and focus returns to the opener.
 * Attach the returned ref to the dialog element and give it `tabIndex={-1}`.
 */
export function useDialogFocus(onClose?: () => void) {
  const ref = React.useRef<HTMLDivElement>(null);
  const lastFocused = React.useRef<HTMLElement | null>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  // Read during the first render: a child's autoFocus runs before any effect.
  const [opener] = React.useState(() =>
    typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null),
  );

  React.useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.contains(document.activeElement)) (lastFocused.current ?? dialog).focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      // A dialog opened inside this one is on top: its keys are not meant for us.
      if (dialog.querySelector('[role="dialog"]')) return;
      if (e.key === "Escape") {
        close.current?.();
        return;
      }
      if (e.key !== "Tab") return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !dialog.contains(active);
      let target: HTMLElement | undefined;
      if (!first) target = dialog;
      else if (e.shiftKey && (outside || active === first || active === dialog)) target = last;
      else if (!e.shiftKey && (outside || active === last)) target = first;
      if (target) {
        e.preventDefault();
        target.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const active = document.activeElement as HTMLElement | null;
      const inside = dialog.contains(active);
      lastFocused.current = inside ? active : null;
      // Don't steal focus from an element something else focused on purpose.
      if ((inside || active === document.body) && opener?.isConnected) opener.focus();
    };
  }, [opener]);

  return ref;
}
