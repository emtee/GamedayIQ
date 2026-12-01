import React, { useRef, useState, useEffect } from "react";
let sdk;
function loadSdk() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!sdk)
    sdk = new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = ok;
      s.onerror = () => {
        sdk = null;
        s.remove();
        no(Error("Google sign-in could not load. Try again."));
      };
      document.head.append(s);
    });
  return sdk;
}
export function GoogleLogin({ call, signIn }) {
  const ref = useRef(null),
    mounted = useRef(false),
    [msg, set] = useState(""),
    [busy, B] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function begin() {
    B(true);
    set("");
    try {
      const { clientId, nonce } = await call("challenge");
      await loadSdk();
      if (!mounted.current) return;
      const google = window.google.accounts.id;
      google.initialize({
        client_id: clientId,
        nonce,
        callback: (r) => mounted.current && signIn(r.credential),
      });
      ref.current.replaceChildren();
      google.renderButton(ref.current, {
        theme: "outline",
        type: "standard",
        text: "continue_with",
      });
    } catch (e) {
      if (mounted.current) set(e.message);
    } finally {
      if (mounted.current) B(false);
    }
  }
  return (
    <div>
      <button disabled={busy} onClick={begin}>
        Sign in with Google
      </button>
      <p>
        <small>
          First sign-in saves this guest session. Returning users resume their
          saved profile.
        </small>
      </p>
      <div ref={ref} />
      {msg && <p role="alert">{msg}</p>}
    </div>
  );
}
