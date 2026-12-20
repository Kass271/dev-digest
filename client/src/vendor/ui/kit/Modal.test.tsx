import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Drawer } from "./Drawer";
import { Modal } from "./Modal";

afterEach(cleanup);

const press = (key: string, shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key, shiftKey });

function Opener() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open modal</button>
      {open && <Modal title="Full view" onClose={() => setOpen(false)} footer={<button>Done</button>} />}
    </>
  );
}

function openModal() {
  const opener = screen.getByRole("button", { name: "Open modal" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

describe("Modal keyboard behaviour", () => {
  it("moves focus into the dialog, closes on Escape and restores the opener", () => {
    render(<Opener />);
    const opener = openModal();
    expect(screen.getByRole("dialog")).toHaveFocus();
    press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("inside a Drawer keeps Tab to itself and Escape closes only the Modal", () => {
    let drawerClosed = false;
    render(
      <Drawer title="Panel" onClose={() => (drawerClosed = true)}>
        <Opener />
      </Drawer>,
    );
    const opener = openModal();
    const modal = screen.getAllByRole("dialog")[1]!;
    expect(modal).toHaveFocus();
    const done = screen.getByRole("button", { name: "Done" });
    done.focus();
    press("Tab");
    expect(modal).toContainElement(document.activeElement as HTMLElement);
    expect(done).not.toHaveFocus();
    press("Tab", true);
    expect(done).toHaveFocus();

    press("Escape");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(drawerClosed).toBe(false);
    expect(opener).toHaveFocus();
  });
});
