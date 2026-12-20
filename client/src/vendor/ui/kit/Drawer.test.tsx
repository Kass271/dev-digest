import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Drawer } from "./Drawer";

afterEach(cleanup);

function Opener({ autoFocusFooter = false, strict = false }) {
  const [open, setOpen] = React.useState(false);
  const tree = (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <Drawer title="Panel" onClose={() => setOpen(false)} footer={<button autoFocus={autoFocusFooter}>Last</button>}>
          <input aria-label="Field" />
        </Drawer>
      )}
    </>
  );
  return strict ? <React.StrictMode>{tree}</React.StrictMode> : tree;
}

function open(props: React.ComponentProps<typeof Opener> = {}) {
  render(<Opener {...props} />);
  const opener = screen.getByRole("button", { name: "Open" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

const press = (key: string, shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key, shiftKey });

describe("Drawer keyboard behaviour", () => {
  it("moves focus into the dialog, closes on Escape and restores the opener", () => {
    const opener = open();
    expect(screen.getByRole("dialog")).toHaveFocus();
    press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it.each([false, true])("keeps a child's autoFocus and restores the opener (strict mode: %s)", (strict) => {
    const opener = open({ autoFocusFooter: true, strict });
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(opener).toHaveFocus();
  });

  it("wraps Tab and Shift+Tab inside the dialog", () => {
    open();
    const close = screen.getByRole("button", { name: "Close" });
    const last = screen.getByRole("button", { name: "Last" });
    press("Tab", true);
    expect(last).toHaveFocus();
    press("Tab");
    expect(close).toHaveFocus();
    press("Tab", true);
    expect(last).toHaveFocus();
  });

  it("pulls focus back in when it has left the dialog", () => {
    open();
    screen.getByRole("button", { name: "Open" }).focus();
    press("Tab");
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });

  it("stays open on Escape while a dialog is open inside it", () => {
    const onClose = vi.fn();
    render(
      <Drawer onClose={onClose}>
        <div role="dialog" aria-label="Nested">
          <button>Inside</button>
        </div>
      </Drawer>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Inside" }), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ignores an Escape that another handler already used", () => {
    const onClose = vi.fn();
    render(
      <Drawer onClose={onClose}>
        <input aria-label="Field" onKeyDown={(e) => e.preventDefault()} />
      </Drawer>,
    );
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Field" }), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
