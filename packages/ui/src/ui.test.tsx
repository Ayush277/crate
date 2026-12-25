import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button, CommandPalette, Dialog, IconButton, Kbd, Segmented, ToastProvider, useToast, nameEnd, NameText } from "./index.ts";

describe("Button", () => {
  it("defaults to type=button so it never submits forms by accident", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("type", "button");
  });

  it("IconButton exposes its label as the accessible name", async () => {
    const onClick = vi.fn();
    render(
      <IconButton label="Close tab" onClick={onClick}>
        <svg />
      </IconButton>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Close tab" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("Kbd", () => {
  it("renders each key", () => {
    render(<Kbd keys={["⌘", "K"]} />);
    expect(screen.getByText("⌘")).toBeInTheDocument();
    expect(screen.getByText("K")).toBeInTheDocument();
  });
});

function SegmentedHarness() {
  const [v, setV] = useState<"a" | "b" | "c">("a");
  return (
    <>
      <Segmented label="Pick" value={v} onValueChange={setV} options={[{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "c", label: "C" }]} />
      <output>{v}</output>
    </>
  );
}

describe("Segmented", () => {
  it("is a labelled radio group that changes on click and arrow keys", async () => {
    render(<SegmentedHarness />);
    expect(screen.getByRole("radiogroup", { name: "Pick" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "B" }));
    expect(screen.getByRole("status")).toHaveTextContent("b");
    expect(screen.getByRole("radio", { name: "B" })).toBeChecked();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("status")).toHaveTextContent("c");
    expect(screen.getByRole("radio", { name: "C" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("status")).toHaveTextContent("a");
    expect(screen.getAllByRole("radio").filter((r) => r.tabIndex === 0)).toHaveLength(1);
  });
});

describe("CommandPalette", () => {
  it("filters items and runs the chosen one, then closes", async () => {
    const run = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        items={[
          { id: "a", group: "Go to", label: "Library", run },
          { id: "b", group: "Appearance", label: "Use dark theme", run: vi.fn() },
        ]}
      />,
    );
    await userEvent.type(screen.getByRole("combobox"), "libr");
    expect(screen.queryByText("Use dark theme")).not.toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(run).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("says when nothing matches", async () => {
    render(<CommandPalette open onOpenChange={() => {}} items={[{ id: "a", group: "G", label: "Library", run: () => {} }]} />);
    await userEvent.type(screen.getByRole("combobox"), "zzz");
    expect(screen.getByText(/No commands match/)).toBeInTheDocument();
  });

  it("renders only a few of thousands of files, searches all of them and runs the best match", async () => {
    const run = vi.fn();
    const files = Array.from({ length: 3000 }, (_, i) => ({ id: `f${i}`, group: "Files", label: `note-${i}.txt`, bulk: true, run: i === 2750 ? run : vi.fn() }));
    const commands = [
      { id: "add", group: "Files", label: "Add files…", run: vi.fn() },
      // A weak fuzzy match in an earlier group must not win over an exact file name.
      { id: "theme", group: "Appearance", label: "Use note-taking theme 2 7 5 0", run: vi.fn() },
    ];
    render(<CommandPalette open onOpenChange={() => {}} items={[...commands, ...files]} />);
    // Commands in a group are never hidden by the cap on bulk items.
    expect(screen.getByText("Add files…")).toBeInTheDocument();
    expect(screen.getAllByRole("option").length).toBeLessThanOrEqual(14);
    await userEvent.type(screen.getByRole("combobox"), "note-2750");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("note-2750.txt");
    await userEvent.keyboard("{Enter}");
    expect(run).toHaveBeenCalledOnce();
  });
});

describe("Dialog", () => {
  it("closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(<Dialog open onOpenChange={onOpenChange} title="Reset preferences?" />);
    expect(screen.getByRole("dialog", { name: "Reset preferences?" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

function ToastHarness() {
  const t = useToast();
  return <Button onClick={() => t.show({ message: "Saved", action: { label: "Undo", onClick: () => {} } })}>Go</Button>;
}

describe("Toast", () => {
  it("announces messages in a live region", async () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
  });
});

describe("NameText", () => {
  it("keeps the end of a long name: its number and extension", () => {
    const end = (n: string) => n.slice(nameEnd(n) || n.length);
    expect(end("Interview preparation 3")).toBe(" 3");
    expect(end("Interview preparation 3.docx")).toBe(" 3.docx");
    expect(end("Q3 vendor invoices.csv")).toBe(".csv");
    expect(end("report_final_version_2.pdf")).toBe("_2.pdf");
    expect(end("Invoice for December (3).pdf")).toBe(" (3).pdf");
    expect(end("IMG_20261224_101523.jpg")).toBe("101523.jpg");
    expect(end("Interview preparation")).toBe("");
    expect(nameEnd("orders.json")).toBe(0);
  });
  it("is read as one name", () => {
    render(<button type="button"><NameText name="Interview preparation 3.docx" /></button>);
    expect(screen.getByRole("button", { name: "Interview preparation 3.docx" })).toHaveTextContent("Interview preparation 3.docx");
  });
});
