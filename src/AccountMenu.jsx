import React, { useEffect, useRef, useState } from "react";

export function AccountMenu({ account, busy, signOut }) {
  const [open, setOpen] = useState(false);
  const disclosure = useRef(null);
  const trigger = useRef(null);
  const { name, email } = account || {};
  const initials = (name || email || "Account").split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!disclosure.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div
      className="accountDisclosure"
      ref={disclosure}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        className="roundControl"
        ref={trigger}
        aria-label="Account"
        aria-expanded={open}
        aria-controls="account-details"
        onClick={() => setOpen(!open)}
      >
        {initials}
      </button>
      <div id="account-details" className="accountPopover" hidden={!open}>
        <strong>{name || "Google account"}</strong>
        {email && <small>{email}</small>}
        <button disabled={busy} onClick={signOut}>Sign out</button>
      </div>
    </div>
  );
}
