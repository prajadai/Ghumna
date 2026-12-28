import { useEffect, useState, useRef } from "react";
import { api, type Trip } from "./data";
import { Button } from "./components/ui/button";

type Poll = {
  id: number;
  question: string;
  selected: number | null;
  options: { id: number; label: string; count: number }[];
};
type Page = {
  polls: Poll[];
  comments: { id: number; name: string; body: string }[];
};
export default function Board({
  trip,
  canEdit,
  sync,
}: {
  trip: Trip;
  canEdit: boolean;
  sync: () => Promise<void>;
}) {
  const [offset, page] = useState(0),
    [data, setData] = useState<Page | null>(null),
    [error, report] = useState(""),
    [saving, save] = useState(false),
    [revision, reload] = useState(0);
  const lock = useRef(false);
  const path = "/trips/" + trip.id;
  useEffect(() => {
    let current = true;
    report("");
    api(path + "/board?offset=" + offset)
      .then((v) => {
        if (current) setData(v);
      })
      .catch((e) => {
        if (current) report(e.message);
      });
    return () => {
      current = false;
    };
  }, [path, offset, trip.version, revision]);
  async function write(
    endpoint: string,
    method: string,
    body?: unknown,
    form?: HTMLFormElement,
  ) {
    if (lock.current) return;
    lock.current = true;
    save(true);
    report("");
    try {
      await api(path + endpoint, method, body, trip.version);
      form?.reset();
      page(0);
      await sync();
      reload((n) => n + 1);
    } catch (e) {
      try {
        await sync();
      } catch {}
      report((e as Error).message);
    } finally {
      lock.current = false;
      save(false);
    }
  }
  return (
    <section className="panel">
      <header>
        <h3>Group board</h3>
        <Button
          variant="outline"
          disabled={saving}
          onClick={() => reload((n) => n + 1)}
        >
          Refresh
        </Button>
      </header>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Loading polls and discussion…</p>}
      {data && (
        <>
          <h4>Polls</h4>
          {data.polls.length === 0 && <p>No polls on this page.</p>}
          {data.polls.map((p) => (
            <fieldset key={p.id}>
              <legend>{p.question}</legend>
              {p.options.map((o) => (
                <Button
                  variant={p.selected === o.id ? "default" : "outline"}
                  key={o.id}
                  aria-pressed={p.selected === o.id}
                  disabled={!canEdit || saving}
                  onClick={() =>
                    write("/polls/" + p.id + "/vote/" + o.id, "PUT")
                  }
                >
                  {o.label} · {o.count}
                </Button>
              ))}
            </fieldset>
          ))}
          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  d = new FormData(form);
                void write(
                  "/polls",
                  "POST",
                  {
                    question: d.get("question"),
                    options: String(d.get("options"))
                      .split("\n")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  },
                  form,
                );
              }}
            >
              <label>
                Poll question
                <input name="question" required maxLength={160} />
              </label>
              <label>
                Options (one per line, 2–8)
                <textarea required name="options" />
              </label>
              <Button disabled={saving}>Create poll</Button>
            </form>
          )}
          <h4 className="subhead">Discussion</h4>
          {!data.comments.length && <p>No comments on this page.</p>}
          {data.comments.map((c) => (
            <article className="line" key={c.id}>
              <div>
                <strong>{c.name}</strong>
                <p>{c.body}</p>
              </div>
            </article>
          ))}
          {canEdit && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                void write(
                  "/comments",
                  "POST",
                  { body: new FormData(form).get("body") },
                  form,
                );
              }}
            >
              <label>
                Comment
                <textarea name="body" required maxLength={1200} />
              </label>
              <Button disabled={saving}>Post comment</Button>
            </form>
          )}
          <div className="manage">
            <Button
              variant="outline"
              disabled={offset === 0 || saving}
              onClick={() => page(offset - 20)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={
                saving || (data.polls.length < 20 && data.comments.length < 20)
              }
              onClick={() => page(offset + 20)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
