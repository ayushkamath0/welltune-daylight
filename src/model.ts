export type Step = { title: string; instruction: string; seconds: number };
export type Routine = {
  id: number;
  title: string;
  description: string;
  goal: string;
  cover: number;
  seconds: number;
  shared: boolean;
  revision: number;
  saved: boolean;
  curated: boolean;
  mine: boolean;
  steps: Step[];
  stepCount: number;
};
export type Entry = {
  id: string;
  snapshot: Routine;
  routineId: number | null;
  note: string;
  mood: string;
  day: string;
  seconds: number;
};
export type Week = { from: string; today: string; entries: Entry[] };
export type State = {
  items: Routine[];
  more: number | null;
  week: Week;
  user: {
    id: number;
    handle: string;
    guest: boolean;
    privateOnly: boolean;
    goal: string;
    target: number;
    minutes: number;
    onboarded: boolean;
  };
  options: {
    goals: string[];
    moods: string[];
    demoNames: string[];
    prompts: string[][];
  };
  recommendation: null | { id: number; reason: string };
};
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const duration = (s: number) =>
  s < 60
    ? s + " sec"
    : Math.floor(s / 60) + " min" + (s % 60 ? " " + (s % 60) + " sec" : "");
export const date = (s: string) => new Date(s + "T12:00:00");
export const label = (s: string) =>
  date(s).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export let actor = "start";
const changes = new BroadcastChannel("wt-access");
changes.onmessage = () => location.reload();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
export function clear() {
  changes.postMessage("changed");
  actor = "start";
}
export async function api<T = void>(
  path: string,
  data?: unknown,
  method = data ? "POST" : "GET",
): Promise<T> {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", "X-WellTune": actor },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 401 && path !== "login") {
    if (actor !== "start") location.reload();
    throw Error("anonymous");
  }
  const value = await res.json();
  if (!res.ok) throw Error(value.error || "Try again.");
  if (value.user) {
    if (actor !== "start" && actor !== String(value.user.id)) {
      location.reload();
      throw Error("Account changed");
    }
    actor = String(value.user.id);
  }
  return value;
}
