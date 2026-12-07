import { useEffect, useRef, useState, type ReactNode } from "react";

/** Top-bar dropdown: button + popover; closes on outside click / Escape. */
export function TopMenu({
  label,
  children,
  align = "right",
  testId,
  open: controlledOpen,
  onOpenChange,
  ariaLabel,
}: {
  label: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  testId?: string;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  ariaLabel?: string;
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (o: boolean) => (onOpenChange ? onOpenChange(o) : setInnerOpen(o));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <div className="cd-menu" ref={ref}>
      <button
        type="button"
        className={`cd-topbtn${open ? " cd-topbtn--open" : ""}`}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={ariaLabel}
        data-testid={testId}
        onClick={() => setOpen(!open)}
      >
        {label}
        <span className="cd-caret" aria-hidden="true">▾</span>
      </button>
      {open && <div className={`cd-pop cd-pop--${align}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
