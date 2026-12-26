import { useState } from "react";
import { api, zone } from "./model";

type Mode = "login" | "register" | "recover";
type Props = {
  received: () => void;
  busy: boolean;
  task: (work: () => Promise<unknown>) => Promise<void>;
  refresh: () => Promise<void>;
  clearError: () => void;
};
export function MemberAccess({
  busy,
  task,
  refresh,
  clearError,

  received,
}: Props) {
  const [mode, select] = useState<Mode>("login");
  const [receipt, save] = useState<{ handle: string; code: string }>();
  const register = mode === "register",
    recover = mode === "recover";
  function switchMode(next: Mode) {
    clearError();
    select(next);
  }
  if (receipt)
    return (
      <section className="recovery" aria-label="Account recovery">
        <h2>Save your recovery code</h2>
        <p role="status">
          Your {recover ? "passphrase has been changed" : "account is ready"}.
          Store this one-time code for <strong>{receipt.handle}</strong> in a
          password manager.
        </p>
        <label>
          Recovery code
          <input
            readOnly
            value={receipt.code}
            onFocus={(e) => e.target.select()}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className="minor">
          This is the only time it’s shown. Anyone with this code and username
          can replace your passphrase. There is no email reset.
        </p>
        <button
          className="btn"
          disabled={busy}
          onClick={() => void task(refresh)}
        >
          I’ve saved it · Continue
        </button>
      </section>
    );
  return (
    <form
      key={mode}
      className="member-access"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void task(async () => {
          const result = await api<{ recoveryCode?: string }>(mode, {
            ...Object.fromEntries(fields),
            zone,
          });
          if (result.recoveryCode) {
            received();
            save({
              handle: String(fields.get("handle")),
              code: result.recoveryCode,
            });
          } else await refresh();
        });
      }}
    >
      <h2>
        {register
          ? "Create your account"
          : recover
            ? "Reset your passphrase"
            : "Sign in"}
      </h2>
      {register && (
        <p className="minor">
          Choose a username unrelated to your real name. Your plan, routines and
          journal stay saved between visits. Avoid sensitive details. Records
          stay until you delete them or your account under Account.
          Administrators can access stored records. Backups may retain deleted
          data for one day.
        </p>
      )}
      {recover && (
        <p className="minor">
          Use your saved code. Resetting signs out every device and replaces the
          code.
        </p>
      )}
      <label>
        Username
        <input
          name="handle"
          required
          pattern="[A-Za-z0-9_\-]{3,30}"
          title="3–30 letters, numbers, underscores or hyphens"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      {recover && (
        <label>
          Recovery code
          <input
            type="password"
            autoComplete="off"
            name="code"
            required
            maxLength={128}
          />
        </label>
      )}
      <label>
        {recover ? "New passphrase" : "Passphrase"} · 15+ characters
        <input
          name="password"
          required
          minLength={15}
          maxLength={256}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
        />
      </label>
      <div className="actions">
        <button disabled={busy} className="btn">
          {register
            ? "Create account"
            : recover
              ? "Reset passphrase"
              : "Sign in"}
        </button>
        <button
          disabled={busy}
          className="link"
          type="button"
          onClick={() => switchMode(mode === "login" ? "register" : "login")}
        >
          {mode === "login" ? "Create account" : "Back to sign in"}
        </button>
        {mode === "login" && (
          <button
            disabled={busy}
            type="button"
            className="link"
            onClick={() => switchMode("recover")}
          >
            Forgot passphrase?
          </button>
        )}
      </div>
    </form>
  );
}
