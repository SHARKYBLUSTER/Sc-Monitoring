import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { APPLICATION_NAVIGATION, MONITORING_NAVIGATION, NAVIGATION, type Navigation } from "../state/navigation";
import { ViewMenu } from "./ViewMenu";

function renderMenu(open: boolean, selected: Navigation = "auto", busy = false): string {
  return renderToStaticMarkup(
    createElement(ViewMenu, {
      selected,
      open,
      busy,
      onOpenChange: () => undefined,
      onSelect: () => undefined,
      onToggleFullscreen: () => undefined,
      onQuit: () => undefined,
    }),
  );
}

describe("menu de vues du logo communautaire", () => {
  it("affiche uniquement le déclencheur image lorsque le menu est fermé", () => {
    const html = renderMenu(false);
    expect(html).toContain("brand-mark brand-menu-trigger");
    expect(html).toContain("brand-mark-image");
    expect(html).toContain("made-by-the-community-blue");
    expect(html).toContain('alt=""');
    expect(html).not.toContain(">SC</button>");
    expect(html).toContain('aria-label="Ouvrir le menu principal"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menu"');
  });

  it("sépare les vues de la section Application et expose les deux actions", () => {
    const html = renderMenu(true);
    expect(html).toContain('aria-label="Fermer le menu principal"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('class="view-menu"');
    expect(html).toContain('role="menu"');
    expect(html).toContain('aria-label="Navigation et application"');
    expect(html).toContain(">VUES</div>");
    expect(html).toContain(">APPLICATION</div>");
    expect(html.match(/role="menuitemradio"/g)).toHaveLength(NAVIGATION.length);
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
    expect(html.match(/role="separator"/g)).toHaveLength(1);
    for (const item of MONITORING_NAVIGATION) expect(html).toContain(`<span>${item.label}</span>`);
    for (const item of APPLICATION_NAVIGATION) expect(html).toContain(`<span>${item.label}</span>`);
    expect(html).toContain("<span>Combat</span>");
    expect(html).not.toContain("Combat / Gunner");
    expect(html).not.toContain("Tourelle");
    expect(html).not.toContain("Équipage");
    expect(html.indexOf("view-menu-separator")).toBeLessThan(html.indexOf("APPLICATION"));
    expect(html.indexOf("APPLICATION")).toBeLessThan(html.indexOf("Connexion"));
    expect(html.indexOf("Connexion")).toBeLessThan(html.indexOf("Réglages"));
    expect(html.indexOf("Réglages")).toBeLessThan(html.indexOf("Basculer le plein écran"));
    expect(html.indexOf("Basculer le plein écran")).toBeLessThan(html.indexOf("Quitter l’application"));
  });

  it("désactive le plein écran pendant une action sans bloquer Quitter", () => {
    const html = renderMenu(true, "auto", true);
    expect(html).toContain('class="view-menu-item view-menu-action" disabled=""');
    expect(html).toContain('class="view-menu-item view-menu-quit"><span>Quitter l’application</span>');
  });

  it("identifie une seule destination comme sélectionnée", () => {
    const html = renderMenu(true, "pilot");
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).toContain(
      'aria-checked="true" class="view-menu-item"><span>Scanning</span><span class="view-menu-current-dot"',
    );
    expect(html).toContain(
      'aria-checked="false" class="view-menu-item"><span>A pied</span>',
    );
  });
});
