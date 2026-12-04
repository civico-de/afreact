import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useMarkup } from "./Markup";
import { convert } from "./save";
import type { ShallowNode } from "./tree";

vi.mock("./save", () => ({ convert: vi.fn() }));
vi.mock("./Monaco", () => ({
  Monaco: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => (
    <textarea
      aria-label="Markup"
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  ),
}));

it("shares an in-flight conversion of the same draft and applies it once", async () => {
  const layout = [{ "#tag": "af-form" }];
  const apply = vi.fn<(layout: ShallowNode[]) => void>();
  let resolve!: (value: unknown) => void;
  vi.mocked(window.CRM.checkPerm).mockReturnValue(true);
  vi.mocked(convert)
    .mockResolvedValueOnce("<af-form></af-form>")
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
  function Editor() {
    const markup = useMarkup({ type: "form", title: "Test", layout }, apply);
    return (
      <>
        <button onClick={markup.showMarkup}>Show markup</button>
        <button onClick={() => void markup.applyHtml()}>Apply</button>
        {markup.panel}
      </>
    );
  }
  render(<Editor />);
  fireEvent.click(screen.getByText("Show markup"));
  const input = await screen.findByDisplayValue("<af-form></af-form>");
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(input, { target: { value: "<af-form><div></div></af-form>" } });
  fireEvent.click(screen.getByText("Apply"));
  fireEvent.click(screen.getByText("Apply"));
  expect(convert).toHaveBeenCalledTimes(2);
  resolve(layout);
  await waitFor(() => {
    expect(apply).toHaveBeenCalledExactlyOnceWith(layout);
  });
  expect(window.CRM.alert).not.toHaveBeenCalled();
});
