import { useEffect, useRef, type KeyboardEvent } from "react";
import communityLogo from "../assets/made-by-the-community-blue.png";
import { APPLICATION_NAVIGATION, MONITORING_NAVIGATION, type Navigation } from "../state/navigation";

interface ViewMenuProps {
  selected: Navigation;
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (view: Navigation) => void;
  onToggleFullscreen: () => void;
  onQuit: () => void;
}

export function ViewMenu({
  selected,
  open,
  busy = false,
  onOpenChange,
  onSelect,
  onToggleFullscreen,
  onQuit,
}: ViewMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        onOpenChange(false);
      }
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onOpenChange(false);
      triggerRef.current?.focus();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onOpenChange]);

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    if (!open) {
      onOpenChange(true);
    } else {
      menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]:not(:disabled), [role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number;
    switch (event.key) {
      case "ArrowDown":
        nextIndex = (currentIndex + 1) % items.length;
        break;
      case "ArrowUp":
        nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = items.length - 1;
        break;
      case "Tab":
        onOpenChange(false);
        triggerRef.current?.focus();
        return;
      default:
        return;
    }
    event.preventDefault();
    items[nextIndex]?.focus();
  }

  function selectView(view: Navigation) {
    onSelect(view);
    onOpenChange(false);
    triggerRef.current?.focus();
  }

  function runMenuAction(action: () => void) {
    onOpenChange(false);
    triggerRef.current?.focus();
    action();
  }

  function renderNavigationItem(item: { id: Navigation; label: string }) {
    const checked = item.id === selected;
    return (
      <button
        key={item.id}
        type="button"
        role="menuitemradio"
        aria-checked={checked}
        className="view-menu-item"
        onClick={() => selectView(item.id)}
      >
        <span>{item.label}</span>
        {checked ? <span className="view-menu-current-dot" aria-hidden="true" /> : null}
      </button>
    );
  }

  return (
    <div className="view-menu-container" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="brand-mark brand-menu-trigger"
        aria-label={open ? "Fermer le menu principal" : "Ouvrir le menu principal"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="view-navigation-menu"
        title="Navigation et actions de l’application"
        onClick={() => onOpenChange(!open)}
        onKeyDown={handleTriggerKeyDown}
      >
        <img className="brand-mark-image" src={communityLogo} alt="" />
      </button>
      {open ? (
        <div
          id="view-navigation-menu"
          ref={menuRef}
          className="view-menu"
          role="menu"
          aria-label="Navigation et application"
          onKeyDown={handleMenuKeyDown}
        >
          <div className="view-menu-title" aria-hidden="true">VUES</div>
          {MONITORING_NAVIGATION.map(renderNavigationItem)}
          <div className="view-menu-separator" role="separator" />
          <div className="view-menu-title" aria-hidden="true">APPLICATION</div>
          {APPLICATION_NAVIGATION.map(renderNavigationItem)}
          <button
            type="button"
            role="menuitem"
            className="view-menu-item view-menu-action"
            disabled={busy}
            onClick={() => runMenuAction(onToggleFullscreen)}
          >
            <span>Basculer le plein écran</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="view-menu-item view-menu-quit"
            onClick={() => runMenuAction(onQuit)}
          >
            <span>Quitter l’application</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
