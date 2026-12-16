import React, { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";

export function MainNavigation({ current, navigate }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null),
    toggle = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!root.current.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div
      className="navDisclosure"
      ref={root}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        className="navToggle"
        ref={toggle}
        aria-label="Main navigation"
        title="Main navigation"
        aria-controls="main-links"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="menu" />
      </button>
      <nav id="main-links" aria-label="Main navigation" hidden={!open}>
        {["Companion", "Insights", "This week", "My roster", "Players", "Practice scenarios"].map((label) => (
          <button
            key={label}
            aria-current={current === label ? "page" : undefined}
            onClick={() => {
              setOpen(false);
              navigate(label);
              toggle.current.focus();
            }}
          >
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
