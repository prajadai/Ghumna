import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "./components/ui/button";
export type Field = {
  key: string;
  label: string;
  type?: string;
  value?: string | number;
  options?: [string, string][];
  required?: boolean;
  min?: string;
  max?: string;
};
export function Form({
  title,
  fields,
  submit,
  onSave,
  close,
  children,
  draftKey,
  waking,
}: {
  title: string;
  fields: Field[];
  submit: string;
  onSave: (d: Record<string, string>) => Promise<void>;
  close: () => void;
  children?: React.ReactNode;
  draftKey?: string;
  waking?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [saved] = useState<Record<string, string>>(() => {
    try {
      return draftKey
        ? JSON.parse(sessionStorage.getItem(draftKey) || "{}")
        : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="modalhead">
        <h2>{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X size={20} />
        </button>
      </div>
      <form
        onChange={(e) => {
          if (draftKey)
            sessionStorage.setItem(
              draftKey,
              JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))),
            );
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<
            string,
            string
          >;
          setBusy(true);
          setError("");
          try {
            await onSave(d);
            if (draftKey) sessionStorage.removeItem(draftKey);
            close();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {waking && (
          <p role="status" className="offline">
            Waking up the server. This may take a moment.
          </p>
        )}
        {children}
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            {f.options ? (
              <select name={f.key} defaultValue={saved[f.key] ?? f.value}>
                {f.options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea name={f.key} defaultValue={saved[f.key] ?? f.value} />
            ) : (
              <input
                name={f.key}
                type={f.type || "text"}
                required={f.required !== false}
                defaultValue={saved[f.key] ?? f.value}
                min={f.min}
                max={f.max}
                step={f.type === "number" ? "0.01" : undefined}
                minLength={f.type === "password" ? 8 : undefined}
              />
            )}
          </label>
        ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modalactions">
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Saving…" : submit}</Button>
        </div>
      </form>
    </dialog>
  );
}
