"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";

/**
 * A bottom sheet on phones and a centered dialog on larger screens. Escape and a tap on the
 * backdrop close it (unless `locked`, used while a transaction is in flight).
 */
export function Sheet({
  title,
  onClose,
  locked = false,
  children,
}: {
  title: string;
  onClose: () => void;
  locked?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  // Read the latest props from refs so the effect below runs once per opening.
  const latest = useRef({ onClose, locked });
  latest.current = { onClose, locked };

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !latest.current.locked) latest.current.onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="scrim"
      onClick={(event) => {
        if (event.target === event.currentTarget && !locked) onClose();
      }}
    >
      <div ref={panel} className="sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <span className="grabber" aria-hidden="true" />
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
