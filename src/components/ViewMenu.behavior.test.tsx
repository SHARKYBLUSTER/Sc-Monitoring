import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Navigation } from "../state/navigation";
import { ViewMenu } from "./ViewMenu";

function renderMenu() {
  const props = {
    selected: "auto" as Navigation,
    open: true,
    busy: false,
    onOpenChange: vi.fn(),
    onSelect: vi.fn(),
    onToggleFullscreen: vi.fn(),
    onQuit: vi.fn(),
  };
  render(<ViewMenu {...props} />);
  return props;
}

afterEach(cleanup);

describe("navigation clavier du menu", () => {
  it("place le focus sur la destination active puis suit les flèches", () => {
    renderMenu();
    expect(document.activeElement?.textContent).toContain("Suivi automatique");
    const menu = screen.getByRole("menu", { name: "Navigation et application" });

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toContain("A pied");
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement?.textContent).toContain("Quitter l’application");
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement?.textContent).toContain("Suivi automatique");
  });

  it("ferme avec Échap et rend le focus au logo", () => {
    const props = renderMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fermer le menu principal" }));
  });

  it("ferme avec Tab sans piéger le focus", () => {
    const props = renderMenu();
    const menu = screen.getByRole("menu", { name: "Navigation et application" });
    fireEvent.keyDown(menu, { key: "Tab" });
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fermer le menu principal" }));
  });

  it("sélectionne une vue et ferme le menu au clic", () => {
    const props = renderMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Combat" }));
    expect(props.onSelect).toHaveBeenCalledWith("combat");
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });
});
