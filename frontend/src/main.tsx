import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Mountain,
  LayoutDashboard,
  Compass,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Plus,
  MapPin,
  CalendarDays,
  Clock3,
  Users,
  Wallet,
  ListChecks,
  Route,
  Bus,
  Hotel,
  Sailboat,
  Utensils,
  Check,
  UserRound,
  LogIn,
  LogOut,
  Pencil,
  Trash2,
  Archive,
  X,
  Ticket,
} from "lucide-react";
import { Button } from "./components/ui/button";
import type { Field } from "./Form";
const Form = lazy(() => import("./Form").then(m=>({default:m.Form})));
import {
  api,
  setAccess,
  loadDemo,
  day,
  fmt,
  money,
  type Trip,
  type Person,
  type Activity,
  type Task,
} from "./data";
import "./style.css";
const Board = lazy(() => import("./Board"));
const icons = {
  Transport: Bus,
  Stay: Hotel,
  Activity: Sailboat,
  Food: Utensils,
  Destination: MapPin,
};
const opts = (values: string[]): [string, string][] =>
  values.map((x) => [x, x]);
const initials = (s: string) =>
  s
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
const days = (a: string, b: string) =>
  Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const id = () => Date.now();
function Avatar({ p, small = false }: { p: Person; small?: boolean }) {
  return (
    <span
      title={p.name}
      className={"avatar a" + (p.id % 5) + (small ? " small" : "")}
    >
      {p.picture ? <img src={p.picture} alt="" /> : initials(p.name)}
    </span>
  );
}
function Logo() {
  return (
    <span className="brand">
      <span className="brandicon">
        <Mountain size={28} strokeWidth={2.3} />
      </span>
      TripTogether<span className="branddot">.</span>
    </span>
  );
}
type Modal = {
  title: string;
  fields: Field[];
  submit: string;
  save: (d: Record<string, string>) => Promise<void>;
  children?: React.ReactNode;
  draftKey?: string;
};
function App() {
  const [trips, setTrips] = useState<Trip[]>(loadDemo),
    [uid, setUid] = useState(1),
    [user, setUser] = useState<Person | null>(null),
    [page, setPage] = useState("Dashboard"),
    [selected, select] = useState<number | null>(null),
    [tab, setTab] = useState("Overview"),
    [menu, setMenu] = useState(false),
    [modal, setModal] = useState<Modal | null>(null),
    [toast, setToast] = useState(""),
    [filter, setFilter] = useState("All"),
    [dark, setDark] = useState(
      () => localStorage.getItem("tt-dark") === "true",
    ),
    [online, setOnline] = useState(navigator.onLine),
    [loading, setLoading] = useState(
      () => localStorage.getItem("tt-session") === "1",
    ),
    [inviteLink, setInviteLink] = useState(""),
    [authMode, auth] = useState(""),
    [dayFilter, setDayFilter] = useState("");
  const [verification,setVerification] = useState<{email:string;challenge:string} | null>(null);
  const [startupError, setStartupError] = useState("");
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    const slow = () => setWaking(true),
      ready = () => setWaking(false);
    window.addEventListener("tt-waking", slow);
    window.addEventListener("tt-ready", ready);
    return () => {
      window.removeEventListener("tt-waking", slow);
      window.removeEventListener("tt-ready", ready);
    };
  }, []);
  const drag = useRef<number | null>(null),
    busy = useRef(false),
    demoRef = useRef(trips);
  const [invite] = useState(() =>
    new URLSearchParams(location.search).get("invite"),
  );
  const syncVersion = useRef(0);
  const sync = async () => {
    const request = ++syncVersion.current;
    let rows: Trip[] = [],
      batch: Trip[];
    do {
      batch = await api("/trips?offset=" + rows.length);
      rows = rows.concat(batch);
    } while (batch.length === 50);
    if (request === syncVersion.current) setTrips(rows);
  };
  async function enter(r: any) {
    setAccess(r.access);
    setUser(r.user);
    setUid(r.user.id);
    localStorage.setItem("tt-session", "1");
    await sync();
    if (invite) {
      try {
        const v = await api("/invitations/" + invite + "/accept", "POST");
        await sync();
        select(v.id);
        setPage("Workspace");
        history.replaceState({}, "", location.pathname);
      } catch (e) {
        setToast((e as Error).message);
      }
    }
  }
  useEffect(() => {
    if (loading)
      api("/auth/refresh", "POST")
        .then(enter)
        .catch((error) => {
          if (error.status === 401) localStorage.removeItem("tt-session");
          else setStartupError(error.message);
          if (invite) auth("Sign in");
        })
        .finally(() => setLoading(false));
    else if (invite) auth("Sign in");
    const change = () => setOnline(navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("tt-dark", String(dark));
  }, [dark]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 4000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (!user) return;
    let last = Date.now(),
      running = false;
    const update = async () => {
      if (
        Date.now() - last < 30000 ||
        document.hidden ||
        busy.current ||
        modal ||
        running
      )
        return;
      last = Date.now();
      running = true;
      try {
        await sync();
      } catch (e) {
        setToast((e as Error).message);
      } finally {
        running = false;
      }
    };
    window.addEventListener("focus", update);
    window.addEventListener("pointerdown", update);
    window.addEventListener("keydown", update);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("pointerdown", update);
      window.removeEventListener("keydown", update);
    };
  }, [user, modal]);
  const active = trips
    .filter((t) => !t.archived && t.end >= day(0))
    .sort((a, b) => a.start.localeCompare(b.start));
  const trip =
    page === "Workspace" ? trips.find((t) => t.id === selected) : active[0];
  const me = user || { id: 1, name: "Aarav Sharma", role: "owner" };
  const role = trip?.members.find((m) => m.id === uid)?.role,
    can = role === "owner" || role === "editor";
  const open = (t: Trip, section = "Overview") => {
    select(t.id);
    setPage("Workspace");
    setTab(section);
    setDayFilter("");
    setMenu(false);
    window.scrollTo(0, 0);
  };
  function persist(rows: Trip[]) {
    localStorage.setItem("tt-demo-v1", JSON.stringify(rows));
    demoRef.current = rows;
    setTrips(rows);
  }
  async function change(
    t: Trip,
    path: string,
    method: string,
    body: unknown,
    local: (v: Trip) => void,
  ) {
    if (busy.current) throw Error("Another change is being saved");
    busy.current = true;
    try {
      if (user) {
        try {
          await api("/trips/" + t.id + path, method, body, t.version);
        } catch (e) {
          await sync();
          throw e;
        }
        await sync();
      } else {
        const rows = structuredClone(demoRef.current);
        const item = rows.find((x) => x.id === t.id);
        if (!item || item.version !== t.version)
          throw Error("Trip changed. Reopen this form.");
        local(item);
        item.version++;
        persist(rows);
      }
    } finally {
      busy.current = false;
    }
  }
  function tripForm(t?: Trip) {
    setModal({
      title: t ? "Edit trip" : "Create a trip",
      submit: t ? "Save trip" : "Create trip",
      draftKey: "tt-trip-" + (user?.id || "demo") + "-" + (t?.id || "new"),
      fields: [
        { key: "title", label: "Trip name", value: t?.title },
        { key: "destination", label: "Destination", value: t?.destination },
        {
          key: "start",
          label: "Departure date",
          type: "date",
          value: t?.start || day(0),
        },
        {
          key: "end",
          label: "Return date",
          type: "date",
          value: t?.end || day(1),
        },
        {
          key: "budget",
          label: "Estimated budget (NPR)",
          type: "number",
          min: "0",
          value: (t?.budget || 0) / 100,
        },
        {
          key: "description",
          label: "Description",
          type: "textarea",
          value: t?.description,
        },
        {
          key: "cover",
          label: "Cover image URL",
          type: "url",
          value: t?.cover,
          required: false,
        },
      ],
      save: async (d) => {
        if (d.end < d.start) throw Error("Return date must follow departure");
        if (d.cover && !d.cover.startsWith("https://"))
          throw Error("Use an HTTPS image URL");
        const data = { ...d, budget: Math.round(+d.budget * 100) };
        if (t) {
          if (t.activities.some((a) => a.date < d.start || a.date > d.end))
            throw Error("Existing activities must fall within the trip dates");
          await change(t, "", "PUT", data, (v) => Object.assign(v, data));
        } else {
          const v = user
            ? await api("/trips", "POST", data)
            : {
                ...data,
                id: id(),
                members: [me],
                activities: [],
                expenses: [],
                tasks: [],
                version: 1,
                archived: false,
              };
          if (user) await sync();
          else persist([...trips, v]);
          open(v);
        }
        setToast(t ? "Trip updated" : "Trip created");
      },
    });
  }
  function activityForm(t: Trip, a?: Activity) {
    setModal({
      title: a ? "Edit activity" : "Add activity",
      submit: "Save activity",
      fields: [
        { key: "title", label: "Activity name", value: a?.title },
        {
          key: "kind",
          label: "Type",
          options: opts(Object.keys(icons)),
          value: a?.kind,
        },
        {
          key: "date",
          label: "Day",
          type: "date",
          min: t.start,
          max: t.end,
          value: a?.date || dayFilter || t.start,
        },
        {
          key: "time",
          label: "Arrival time",
          type: "time",
          value: a?.time || "09:00",
        },
        {
          key: "departure",
          label: "Departure time",
          type: "time",
          required: false,
          value: a?.departure,
        },
        { key: "location", label: "Location", value: a?.location },
        {
          key: "cost",
          label: "Estimated cost (NPR)",
          type: "number",
          min: "0",
          value: (a?.cost || 0) / 100,
        },
        { key: "notes", label: "Notes", type: "textarea", value: a?.notes },
        {
          key: "position",
          label: "Order within day",
          type: "number",
          min: "1",
          value: (a?.position ?? t.activities.length) + 1,
        },
      ],
      save: async (d) => {
        const data = {
          ...d,
          cost: Math.round(+d.cost * 100),
          position: Math.max(0, Math.trunc(+d.position) - 1),
        };
        await change(
          t,
          "/activities" + (a ? "/" + a.id : ""),
          a ? "PUT" : "POST",
          data,
          (v) => {
            const row = {
              ...data,
              id: a?.id || id(),
              editor: uid,
              author: a?.author || uid,
            } as Activity;
            v.activities = a
              ? v.activities.map((x) => (x.id === a.id ? row : x))
              : [...v.activities, row];
          },
        );
        setToast("Activity saved");
      },
    });
  }
  function taskForm(t: Trip) {
    setModal({
      title: "Add checklist item",
      submit: "Add task",
      fields: [
        { key: "title", label: "Task" },
        {
          key: "assignee",
          label: "Assigned to",
          options: t.members.map((p) => [String(p.id), p.name]),
          value: uid,
        },
        {
          key: "due",
          label: "Due date",
          type: "date",
          required: false,
          value: t.start,
        },
        {
          key: "visibility",
          label: "Visibility",
          options: opts(["Shared", "Personal"]),
        },
      ],
      save: async (d) => {
        if (d.visibility === "Personal" && +d.assignee !== uid)
          throw Error("Assign personal tasks to yourself");
        const data = {
          title: d.title,
          assignee: +d.assignee,
          due: d.due || null,
          personal: d.visibility === "Personal",
          done: false,
        };
        await change(t, "/tasks", "POST", data, (v) =>
          v.tasks.push({ ...data, id: id() }),
        );
        setToast("Task added");
      },
    });
  }
  async function toggle(t: Trip, k: Task) {
    try {
      await change(t, "/tasks/" + k.id, "PUT", { ...k, done: !k.done }, (v) => {
        v.tasks.find((x) => x.id === k.id)!.done = !k.done;
      });
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  function expenseForm(t: Trip) {
    const request_id = crypto.randomUUID();
    setModal({
      title: "Add expense",
      submit: "Split expense equally",
      fields: [
        { key: "title", label: "Expense name" },
        { key: "amount", label: "Amount (NPR)", type: "number", min: "0.01" },
        {
          key: "category",
          label: "Category",
          options: opts([
            "Transport",
            "Stay",
            "Food",
            "Activity",
            "Miscellaneous",
          ]),
        },
        {
          key: "payer",
          label: "Paid by",
          options: t.members.map((p) => [String(p.id), p.name]),
          value: uid,
        },
        { key: "date", label: "Date", type: "date", value: day(0) },
      ],
      save: async (d) => {
        const amount = Math.round(+d.amount * 100);
        const data = {
          title: d.title,
          date: d.date,
          category: d.category,
          amount,
          payer: +d.payer,
          request_id,
        };
        await change(t, "/expenses", "POST", data, (v) =>
          v.expenses.unshift({
            ...data,
            id: id(),
            splits: Object.fromEntries(
              v.members.map((p, i) => [
                p.id,
                Math.floor(amount / v.members.length) +
                  (i < amount % v.members.length ? 1 : 0),
              ]),
            ),
          }),
        );
        setToast("Expense recorded");
      },
    });
  }
  function inviteForm(t: Trip) {
    if (!user) {
      auth("Create account");
      return;
    }
    setModal({
      title: "Invite travellers",
      fields: [
        {
          key: "role",
          label: "Invitation role",
          options: [
            ["editor", "Editor"],
            ["viewer", "Viewer"],
          ],
        },
      ],
      submit: "Create invitation link",
      save: async (d) => {
        const { token } = await api(
          "/trips/" + t.id + "/invitations",
          "POST",
          d,
        );
        setInviteLink(location.origin + "/?invite=" + token);
      },
    });
  }
  const spent = (t: Trip) => t.expenses.reduce((s, e) => s + e.amount, 0);
  function hero(t: Trip) {
    const diff = days(t.start, day(0));
    return (
      <section
        className="hero"
        style={
          t.cover
            ? { backgroundImage: "url(" + JSON.stringify(t.cover) + ")" }
            : {}
        }
      >
        <div className="herobody">
          <span className="glass">
            <span className="statusdot" />
            {t.archived
              ? "Archived trip"
              : diff > 0
                ? "Upcoming trip"
                : t.end < day(0)
                  ? "Completed trip"
                  : "Ongoing trip"}
          </span>
          <h2>{t.title}</h2>
          <div className="heroMeta">
            <span>
              <MapPin /> {t.destination}
            </span>
            <i />
            <span>
              <CalendarDays />
              {fmt(t.start)} – {fmt(t.end, true)}
            </span>
          </div>
          <div className="herobottom">
            {page === "Workspace" ? (
              <Button variant="light" onClick={() => setTab("Itinerary")}>
                View itinerary <ArrowRight size={16} />
              </Button>
            ) : (
              <Button variant="light" onClick={() => open(t)}>
                Open workspace <ArrowRight size={16} />
              </Button>
            )}
            <div className="people">
              {t.members.slice(0, 4).map((p) => (
                <Avatar p={p} small key={p.id} />
              ))}
              <span>{t.members.length} travellers</span>
            </div>
          </div>
        </div>
        <div className="countdown">
          <Clock3 size={15} />
          {diff > 0
            ? "In " + diff + " days"
            : days(t.end, t.start) + 1 + " day trip"}
        </div>
      </section>
    );
  }
  function stats(t: Trip) {
    const done = t.tasks.filter((k) => k.done).length;
    return (
      <div className="stats">
        {[
          [
            Wallet,
            "Trip budget",
            "NPR " + money(t.budget),
            "Estimated total",
            "mint",
            "Expenses",
          ],
          [
            Ticket,
            "Group spending",
            "NPR " + money(spent(t)),
            "Across " + t.expenses.length + " expenses",
            "peach",
            "Expenses",
          ],
          [
            ListChecks,
            "Checklist",
            done + " / " + t.tasks.length,
            "Tasks completed",
            "lavender",
            "Checklist",
          ],
          [
            Users,
            "Travel group",
            String(t.members.length),
            "Travellers on this trip",
            "blue",
            "Overview",
          ],
        ].map(([I, title, value, sub, color, target]) => {
          const Icon = I as typeof Wallet;
          return (
            <button
              className="stat"
              key={String(title)}
              onClick={() => open(t, String(target))}
            >
              <span className={"iconbox " + color}>
                <Icon size={20} />
              </span>
              <span className="stattext">
                <span>{String(title)}</span>
                <strong>{String(value)}</strong>
                <small>{String(sub)}</small>
              </span>
            </button>
          );
        })}
      </div>
    );
  }
  const action = (text: string, fn: () => void) => (
    <button className="textlink" onClick={fn}>
      {text}
      <ArrowRight size={15} />
    </button>
  );
  function itinerary(t: Trip, preview = false) {
    const sorted = [...t.activities].sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.position - b.position || a.id - b.id,
    );
    const date = preview ? sorted[0]?.date : dayFilter;
    const list = sorted.filter((a) => !date || a.date === date);
    return (
      <section className="panel">
        <header>
          <h3>
            <Route /> {preview ? "Itinerary preview" : "Itinerary"}
          </h3>
          {preview
            ? action("View itinerary", () => open(t, "Itinerary"))
            : can && action("Add activity", () => activityForm(t))}
        </header>
        {!preview && (
          <label className="dayselect">
            Day{" "}
            <select
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
            >
              <option value="">All days</option>
              {[...new Set(sorted.map((a) => a.date))].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
        )}
        {preview && date && (
          <div className="dayline">
            <b>Day {days(date, t.start) + 1}</b>
            <span>
              {new Date(date + "T12:00").toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </span>
          </div>
        )}
        <div className="timeline">
          {(preview ? list.slice(0, 3) : list).map((a) => {
            const Icon = icons[a.kind as keyof typeof icons] || MapPin;
            return (
              <div
                className="activity"
                key={a.id}
                draggable={!preview && can}
                onDragStart={() => (drag.current = a.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={async (e) => {
                  e.preventDefault();
                  const source = sorted.find((x) => x.id === drag.current);
                  if (!source || source.id === a.id || !can || preview) return;
                  const order = list
                    .filter((x) => x.date === a.date && x.id !== source.id)
                    .map((x) => x.id);
                  order.splice(order.indexOf(a.id), 0, source.id);
                  try {
                    await change(
                      t,
                      "/reorder",
                      "POST",
                      { date: a.date, ids: order },
                      (v) => {
                        order.forEach((k, i) =>
                          Object.assign(
                            v.activities.find((x) => x.id === k)!,
                            { position: i, date: a.date, editor: uid },
                          ),
                        );
                      },
                    );
                  } catch (err) {
                    setToast((err as Error).message);
                  }
                }}
              >
                <div
                  className={
                    "activityicon " +
                    {
                      Transport: "mint",
                      Stay: "peach",
                      Activity: "blue",
                      Food: "peach",
                      Destination: "mint",
                    }[a.kind]
                  }
                >
                  <Icon size={19} />
                </div>
                <div className="activityinfo">
                  <h4>{a.title}</h4>
                  <p>
                    <MapPin size={12} />
                    {a.location || a.kind}
                  </p>
                  {!preview && (
                    <small>
                      {fmt(a.date)} · Updated by{" "}
                      {t.members.find((x) => x.id === a.editor)?.name}
                      {a.notes && " · " + a.notes}
                    </small>
                  )}
                </div>
                <time>{a.time || "Anytime"}</time>
                {!preview && can && (
                  <button
                    aria-label={"Edit " + a.title}
                    onClick={() => activityForm(t, a)}
                  >
                    <Pencil size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {!list.length && (
          <p className="empty">
            Your itinerary starts with the first activity.
          </p>
        )}
      </section>
    );
  }
  function checklist(t: Trip, preview = false) {
    return (
      <section className="panel">
        <header>
          <h3>
            <ListChecks /> Trip checklist
          </h3>
          {preview
            ? action("View all", () => open(t, "Checklist"))
            : can && action("Add task", () => taskForm(t))}
        </header>
        <div className="tasks">
          {(preview ? t.tasks.slice(0, 4) : t.tasks).map((k) => {
            const p = t.members.find((m) => m.id === k.assignee)!;
            return (
              <div key={k.id} className={"task " + (k.done ? "done" : "")}>
                <button
                  role="checkbox"
                  aria-checked={k.done}
                  aria-label={k.title}
                  disabled={!can}
                  className="check"
                  onClick={() => toggle(t, k)}
                >
                  {k.done && <Check size={13} />}
                </button>
                <div>
                  <h4>{k.title}</h4>
                  <small>
                    {p.name.split(" ")[0]}
                    {k.due && " · Due " + fmt(k.due)}
                    {k.personal && " · Personal"}
                  </small>
                </div>
                <Avatar p={p} small />
              </div>
            );
          })}
        </div>
        {!t.tasks.length && (
          <p className="empty">Add the first task for your group.</p>
        )}
      </section>
    );
  }
  function expenses(t: Trip) {
    return (
      <section className="panel">
        <header>
          <h3>
            <Wallet />
            Expenses
          </h3>
          {can && action("Add expense", () => expenseForm(t))}
        </header>
        {t.expenses.map((e) => (
          <div className="line" key={e.id}>
            <div>
              <h4>{e.title}</h4>
              <small>
                {e.category} · {fmt(e.date)} · Paid by{" "}
                {t.members.find((p) => p.id === e.payer)?.name}
              </small>
            </div>
            <b>NPR {money(e.amount)}</b>
          </div>
        ))}
        {!t.expenses.length && (
          <p className="empty">Group expenses will appear here.</p>
        )}
        <h4 className="subhead">Member balances</h4>
        {t.members.map((p) => {
          const n = t.expenses.reduce(
            (s, e) =>
              s + (e.payer === p.id ? e.amount : 0) - (e.splits[p.id] || 0),
            0,
          );
          return (
            <div className="line" key={p.id}>
              <span>{p.name}</span>
              <span>
                {n === 0
                  ? "Even"
                  : (n > 0 ? "Is owed " : "Owes ") +
                    "NPR " +
                    money(Math.abs(n))}
              </span>
            </div>
          );
        })}
      </section>
    );
  }
  function nav(p: string) {
    setPage(p);
    setMenu(false);
    setFilter("All");
  }
  function personalSummary() {
    const pending = trips
      .filter((t) => !t.archived)
      .flatMap((t) =>
        t.tasks
          .filter((k) => !k.done && k.assignee === uid)
          .map((k) => ({ t, k })),
      );
    const owed = trips
      .filter((t) => !t.archived)
      .map((t) => ({
        t,
        n: t.expenses.reduce(
          (s, e) => s + (e.splits[uid] || 0) - (e.payer === uid ? e.amount : 0),
          0,
        ),
      }))
      .filter((x) => x.n !== 0);
    return (
      <div className="panels">
        <section className="panel">
          <header>
            <h3>
              <ListChecks />
              My pending tasks
            </h3>
          </header>
          {pending.map(({ t, k }) => (
            <button
              className="line summaryrow"
              key={t.id + "-" + k.id}
              onClick={() => open(t, "Checklist")}
            >
              <div>
                <h4>{k.title}</h4>
                <small>{t.title}</small>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
          {!pending.length && <p className="empty">You’re all caught up.</p>}
        </section>
        <section className="panel">
          <header>
            <h3>
              <Wallet />
              My balances
            </h3>
          </header>
          {owed.map(({ t, n }) => (
            <button
              className="line summaryrow"
              key={t.id}
              onClick={() => open(t, "Expenses")}
            >
              <div>
                <h4>
                  {n > 0 ? "You owe " : "You are owed "}NPR {money(Math.abs(n))}
                </h4>
                <small>{t.title}</small>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
          {!owed.length && <p className="empty">Your balances are even.</p>}
        </section>
      </div>
    );
  }
  const dashboard = page === "Dashboard",
    workspace = page === "Workspace",
    overview = !workspace || tab === "Overview";
  return (
    <>
      <nav>
        <div className="navinner">
          <button
            aria-label="TripTogether dashboard"
            onClick={() => nav("Dashboard")}
          >
            <Logo />
          </button>
          <div className="navlinks">
            {(["Dashboard", "My trips"] as const).map((p, i) => {
              const Icon = i ? Compass : LayoutDashboard;
              return (
                <button
                  className={p === page || (workspace && i) ? "selected" : ""}
                  key={p}
                  onClick={() => nav(p)}
                >
                  <Icon size={16} />
                  {p}
                </button>
              );
            })}
          </div>
          <div className="navright">
            <button
              className="theme"
              aria-label="Toggle color theme"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <span className="divider" />
            <button
              aria-expanded={menu}
              aria-label="Account menu"
              className="account"
              onClick={() => setMenu(!menu)}
            >
              <Avatar p={me} small />
              <span>{me.name.split(" ")[0]}</span>
              <ChevronDown size={14} />
            </button>
          </div>
          {menu && (
            <div className="dropdown">
              <strong>{user ? me.name : "Sample workspace"}</strong>
              {user ? (
                <>
                  <button
                    onClick={() => {
                      setMenu(false);
                      setModal({
                        title: "Edit profile",
                        submit: "Save profile",
                        fields: [
                          { key: "name", label: "Name", value: me.name },
                          {
                            key: "picture",
                            label: "Profile photo URL",
                            type: "url",
                            value: me.picture,
                            required: false,
                          },
                        ],
                        save: async (d) => {
                          await api("/profile", "PUT", d);
                          setUser({ ...me, ...d });
                          await sync();
                        },
                      });
                    }}
                  >
                    <UserRound />
                    Edit profile
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await api("/auth/logout", "POST");
                        localStorage.removeItem("tt-session");
                        ++syncVersion.current;
                        setAccess("");
                        setUser(null);
                        setUid(1);
                        setTrips(loadDemo());
                        nav("Dashboard");
                      } catch (e) {
                        setToast((e as Error).message);
                      }
                    }}
                  >
                    <LogOut />
                    Sign out
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    setMenu(false);
                    auth("Sign in");
                  }}
                >
                  <LogIn />
                  Sign in or register
                </button>
              )}
            </div>
          )}
        </div>
      </nav>
      {!online && (
        <div className="offline">
          You’re offline. Shared updates will resume when you reconnect.
        </div>
      )}
      {waking && !modal && !authMode && (
        <div role="status" className="offline">
          Waking up the server. This may take a moment.
        </div>
      )}
      <main>
        {startupError ? (
          <section className="panel empty">
            <h3>Couldn’t load your workspace</h3>
            <p>{startupError}</p>
            <Button onClick={() => location.reload()}>Try again</Button>
          </section>
        ) : loading ? (
          <div className="skeleton" aria-label="Loading trips" />
        ) : (
          <>
            <div className="pagehead">
              <div>
                <div className="eyebrow">
                  <span />
                  {workspace ? "TRIP WORKSPACE" : "YOUR WORKSPACE"}
                </div>
                <h1>
                  {dashboard
                    ? "Travel dashboard"
                    : workspace
                      ? tab
                      : "My trips"}
                </h1>
                <p>
                  {dashboard
                    ? "Your trips, plans, and people in one place."
                    : workspace
                      ? trip?.title
                      : "All your shared adventures, past and upcoming."}
                </p>
              </div>
              {workspace && trip ? (
                role === "owner" && (
                  <Button onClick={() => inviteForm(trip)}>
                    <Users size={16} />
                    Invite friends
                  </Button>
                )
              ) : (
                <Button onClick={() => tripForm()}>
                  <Plus size={17} />
                  Create trip
                </Button>
              )}
            </div>
            {page === "My trips" ? (
              <>
                <div className="tabs">
                  {["All", "Upcoming", "Ongoing", "Completed", "Archived"].map(
                    (f) => (
                      <button
                        key={f}
                        className={filter === f ? "active" : ""}
                        onClick={() => setFilter(f)}
                      >
                        {f}
                      </button>
                    ),
                  )}
                </div>
                {trips
                  .filter(
                    (t) =>
                      filter === "All" ||
                      filter ===
                        (t.archived
                          ? "Archived"
                          : t.end < day(0)
                            ? "Completed"
                            : t.start > day(0)
                              ? "Upcoming"
                              : "Ongoing"),
                  )
                  .map((t) => (
                    <div key={t.id} className="tripentry">
                      {hero(t)}
                    </div>
                  ))}
                {!trips.some(
                  (t) =>
                    filter === "All" ||
                    filter ===
                      (t.archived
                        ? "Archived"
                        : t.end < day(0)
                          ? "Completed"
                          : t.start > day(0)
                            ? "Upcoming"
                            : "Ongoing"),
                ) && <div className="panel empty">No trips in this view.</div>}
              </>
            ) : trip ? (
              <>
                {(dashboard || tab === "Overview") && hero(trip)}
                {workspace && (
                  <div className="tabs">
                    {[
                      "Overview",
                      "Itinerary",
                      "Expenses",
                      "Checklist",
                      ...(user ? ["Group board"] : []),
                    ].map((s) => (
                      <button
                        key={s}
                        className={tab === s ? "active" : ""}
                        onClick={() => setTab(s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                {overview ? (
                  <>
                    <div className="sectiontitle">
                      <h2>Trip at a glance</h2>
                      <span className="hairline" />
                    </div>
                    {stats(trip)}
                    <div className="panels">
                      {itinerary(trip, true)}
                      {checklist(trip, true)}
                    </div>
                    {dashboard && personalSummary()}
                    {workspace && (
                      <section className="panel">
                        <header>
                          <h3>
                            <Users />
                            Travel group
                          </h3>
                          {role === "owner" &&
                            action("Edit trip", () => tripForm(trip))}
                        </header>
                        {trip.description && (
                          <p className="description">{trip.description}</p>
                        )}
                        {trip.members.map((p) => (
                          <div className="line" key={p.id}>
                            <span className="row">
                              <Avatar p={p} small />
                              {p.name}
                            </span>
                            <small>{p.role}</small>
                          </div>
                        ))}
                        {role === "owner" && (
                          <div className="manage">
                            <Button
                              variant="outline"
                              onClick={async () => {
                                try {
                                  await change(
                                    trip,
                                    "",
                                    "PUT",
                                    { ...trip, archived: !trip.archived },
                                    (v) => (v.archived = !v.archived),
                                  );
                                  setToast("Trip updated");
                                } catch (e) {
                                  setToast((e as Error).message);
                                }
                              }}
                            >
                              <Archive size={15} />
                              {trip.archived ? "Restore" : "Archive"}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() =>
                                setModal({
                                  title: "Delete this trip?",
                                  fields: [],
                                  children: (
                                    <p>
                                      This permanently deletes the itinerary,
                                      tasks, and expenses for {trip.title}.
                                    </p>
                                  ),
                                  submit: "Delete trip",
                                  save: async () => {
                                    if (user) {
                                      await api(
                                        "/trips/" + trip.id,
                                        "DELETE",
                                        undefined,
                                        trip.version,
                                      );
                                      await sync();
                                    } else
                                      persist(
                                        trips.filter((t) => t.id !== trip.id),
                                      );
                                    nav("My trips");
                                  },
                                })
                              }
                            >
                              <Trash2 size={15} />
                              Delete
                            </Button>
                          </div>
                        )}
                      </section>
                    )}
                  </>
                ) : tab === "Group board" ? (
                  <Suspense fallback={<p>Loading group board…</p>}>
                    <Board
                      key={trip.id}
                      trip={trip}
                      canEdit={can}
                      sync={sync}
                    />
                  </Suspense>
                ) : tab === "Itinerary" ? (
                  itinerary(trip)
                ) : tab === "Expenses" ? (
                  expenses(trip)
                ) : (
                  checklist(trip)
                )}
              </>
            ) : (
              <section className="panel empty">
                <Compass />
                <h3>No upcoming trips</h3>
                <p>Create a trip to start planning with your group.</p>
                <Button onClick={() => tripForm()}>Create trip</Button>
              </section>
            )}
          </>
        )}
      </main>
      <Suspense fallback={<div className="toast" role="status">Opening form…</div>}>
      {modal && (
        <Form
          waking={waking}
          {...modal}
          onSave={modal.save}
          close={() => setModal(null)}
        />
      )}
      {authMode && (
        <Form
          waking={waking}
          key={authMode}
          title={authMode}
          submit={authMode}
          fields={[
            ...(authMode === "Create account"
              ? [{ key: "name", label: "Your name" }]
              : []),
            { key: "email", label: "Email", type: "email" },
            { key: "password", label: "Password", type: "password" },
          ]}
          close={() => auth("")}
          onSave={async (d) => {
            if (authMode === "Create account") {
              const {challenge} = await api("/auth/register","POST",d);
              setVerification({email:d.email,challenge});
              return;
            }
            await enter(await api("/auth/login","POST",d));
            setToast("Signed in");
            if (!invite) nav("Dashboard");
          }}
        >
          <p className="authswitch">
            Plan with your group in a shared account.{" "}
            <button
              type="button"
              onClick={() =>
                auth(authMode === "Sign in" ? "Create account" : "Sign in")
              }
            >
              {authMode === "Sign in" ? "Create account" : "Sign in"}
            </button>
          </p>
        </Form>
      )}
      {verification && (
        <Form title="Verify your email" submit="Verify and sign in"
          fields={[{key:"code",label:"Verification code"}]}
          waking={waking} close={()=>setVerification(null)}
          onSave={async d=>{
            await enter(await api("/auth/verify","POST",{challenge:verification.challenge,code:d.code.trim()}));
            setToast("Email verified");
            if (!invite) nav("Dashboard");
          }}>
          <p>Enter the code sent to {verification.email}. It expires in 15 minutes.</p>
          <p>Need a new code? Close this window and register again after one minute.</p>
        </Form>
      )}
      {inviteLink && (
        <Form
          title="Share invitation"
          submit="Copy link"
          fields={[
            {
              key: "url",
              label: "Link valid for seven days",
              value: inviteLink,
            },
          ]}
          close={() => setInviteLink("")}
          onSave={async () => {
            await navigator.clipboard.writeText(inviteLink);
            setToast("Invitation copied");
          }}
        />
      )}
      </Suspense>
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button aria-label="Dismiss message" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
