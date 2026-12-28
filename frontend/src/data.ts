import { whenReady, markReady } from "./connection";
export type Person = {
  id: number;
  name: string;
  picture?: string;
  role: string;
};
export type Activity = {
  id: number;
  title: string;
  date: string;
  time: string;
  departure: string;
  location: string;
  kind: string;
  notes: string;
  cost: number;
  position: number;
  author: number;
  editor: number;
};
export type Task = {
  id: number;
  title: string;
  assignee: number;
  due: string | null;
  done: boolean;
  personal: boolean;
};
export type Expense = {
  id: number;
  title: string;
  amount: number;
  date: string;
  payer: number;
  category: string;
  splits: Record<number, number>;
};
export type Trip = {
  id: number;
  title: string;
  destination: string;
  start: string;
  end: string;
  description: string;
  cover: string;
  budget: number;
  version: number;
  archived: boolean;
  members: Person[];
  activities: Activity[];
  tasks: Task[];
  expenses: Expense[];
};
export const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localDate(d);
};
export const localDate = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const fmt = (d: string, year = false) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
  });
export const money = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n / 100);
export const sample: Trip = {
  id: 1,
  title: "Kathmandu to Pokhara",
  destination: "Pokhara, Nepal",
  start: day(12),
  end: day(16),
  description:
    "A lakeside escape with friends, from Kathmandu to the foothills of Annapurna.",
  cover: "",
  budget: 6000000,
  version: 1,
  archived: false,
  members: ["Aarav Sharma", "Maya Gurung", "Rohan Thapa", "Sita Rai"].map(
    (name, i) => ({ id: i + 1, name, role: i ? "editor" : "owner" }),
  ),
  activities: [
    ["Drive to Pokhara", "07:00", "Transport", "Kathmandu → Pokhara"],
    ["Check in at Lakeside", "14:00", "Stay", "Lakeside, Pokhara"],
    ["Boating on Phewa Lake", "16:00", "Activity", "Phewa Lake"],
    ["Sunrise at Sarangkot", "05:30", "Destination", "Sarangkot"],
  ].map(([title, time, kind, location], i) => ({
    id: i + 1,
    title,
    time,
    kind,
    location,
    date: day(i === 3 ? 13 : 12),
    departure: "",
    cost: 0,
    author: 2,
    editor: 2,
    notes: "",
    position: i,
  })),
  tasks: [
    "Book tourist bus tickets",
    "Confirm hotel reservation",
    "Pack hiking essentials",
    "Download offline maps",
  ].map((title, i) => ({
    id: i + 1,
    title,
    assignee: i + 1,
    due: day(7 + i),
    done: i === 3,
    personal: false,
  })),
  expenses: [
    {
      id: 1,
      title: "Lakeside hotel deposit",
      amount: 1200000,
      date: day(-1),
      payer: 2,
      category: "Stay",
      splits: { 1: 300000, 2: 300000, 3: 300000, 4: 300000 },
    },
    {
      id: 2,
      title: "Bus reservations",
      amount: 480000,
      date: day(0),
      payer: 1,
      category: "Transport",
      splits: { 1: 120000, 2: 120000, 3: 120000, 4: 120000 },
    },
  ],
};
export function loadDemo(): Trip[] {
  try {
    return JSON.parse(localStorage.getItem("tt-demo-v1") || "null") ?? [sample];
  } catch {
    return [sample];
  }
}
let access = "";
export const setAccess = (token: string) => {
  access = token;
};
let renewing: Promise<boolean> | undefined;
export async function api(
  path: string,
  method = "GET",
  body?: unknown,
  version?: number,
): Promise<any> {
  await whenReady();
  const send = () =>
    fetch("/api" + path, {
      method,
      signal: AbortSignal.timeout(35000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + access,
        ...(version ? { "If-Match": String(version) } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let res = await send();
  if (res.status === 401 && access && !path.startsWith("/auth/")) {
    renewing ??= fetch("/api/auth/refresh", { method: "POST" })
      .then(async (r) => {
        if (!r.ok) return false;
        access = (await r.json()).access;
        return true;
      })
      .finally(() => {
        renewing = undefined;
      });
    if (await renewing) res = await send();
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(
      new Error(
        typeof json.detail === "string"
          ? json.detail
          : Array.isArray(json.detail)
            ? json.detail[0]?.msg
            : "The server is unavailable. Try again.",
      ),
      { status: res.status },
    );
  markReady();
  return json;
}
