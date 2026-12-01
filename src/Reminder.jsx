import React, { useState } from "react";
export function Reminder({ account, call, update }) {
  const [error, E] = useState(""),
    [busy, B] = useState(false);
  async function change(data) {
    B(true);
    try {
      const r = await call("reminder", data);
      update({ ...account, ...r });
      E("");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  if (!account.trial || !account.saved) return null;
  return (
    <details>
      <summary>Trial lineup reminder</summary>
      <p>
        {account.mailEnabled
          ? "Email delivery enabled."
          : "Local delivery preview. Messages stay on this computer."}
      </p>
      {account.reminder ? (
        <>
          <p>
            Deadline {new Date(account.reminder.deadline).toLocaleString()} ·{" "}
            {account.reminderStatus || "Scheduled"}
          </p>
          <button disabled={busy} onClick={() => change({ enabled: false })}>
            Unsubscribe
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            change({
              enabled: true,
              email: f.get("email"),
              deadline: new Date(f.get("deadline")).toISOString(),
              quietFrom: Number(f.get("from")),
              quietUntil: Number(f.get("until")),
            });
          }}
        >
          <label>
            Email
            <input required type="email" name="email" />
          </label>
          <label>
            Lineup deadline in your local time
            <input type="datetime-local" required name="deadline" />
          </label>
          <div className="pair">
            {[
              ["from", 22],
              ["until", 7],
            ].map(([key, v]) => (
              <label key={key}>
                Quiet {key} (UTC hour)
                <input
                  type="number"
                  name={key}
                  min="0"
                  max="23"
                  defaultValue={v}
                  required
                />
              </label>
            ))}
          </div>
          <label>
            <input style={{ width: "auto" }} required type="checkbox" /> Remind
            me within 24 hours of this deadline.
          </label>
          <button disabled={busy}>Save reminder</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
