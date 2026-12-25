import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import {
  Play,
  Bookmark,
  SlidersHorizontal,
  Sunrise,
  RotateCcw,
  ChevronRight,
  ArrowRight,
  AudioLines,
  Leaf,
  X,
  Clock,
  Plus,
} from "lucide-react";
import {
  api,
  zone,
  clear,
  duration,
  date,
  label,
  type Week,
  type State,
  type Routine,
  type Entry,
} from "./model";
import { Player } from "./Player";
import { Editor, Plan } from "./Forms";
import "./daylight.css";
import "./styles.css";
const brand = (
  <span className="brand">
    <img width="41" height="36" src="/mark.svg" alt="" />
    WellTune
  </span>
);
const cover = (n: number) => (
  <img className="art" src={"/cover" + n + ".svg"} alt="" />
);
const pages = ["Today", "Library", "Journal"];
function App() {
  const [state, set] = useState<State>(),
    [view, nav] = useState("Today"),
    [modal, show] = useState(""),
    [busy, wait] = useState(true),
    [error, fail] = useState(""),
    [demoOnly, restrict] = useState(true),
    [register, signup] = useState(false);
  const [week, weekSet] = useState<Week>(),
    [offset, index] = useState(0),
    [day, select] = useState(""),
    [filter, choose] = useState("All"),
    [item, detail] = useState<Routine>(),
    [session, key] = useState(""),
    [entry, open] = useState<Entry>();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  async function task(work: () => Promise<unknown>) {
    if (locked.current) return;
    locked.current = true;
    wait(true);
    fail("");
    try {
      await work();
    } catch (e) {
      if (e instanceof Error && e.message !== "anonymous")
        fail(
          e.message === "Failed to fetch"
            ? "Connection lost. Please try again."
            : e.message,
        );
    } finally {
      locked.current = false;
      wait(false);
    }
  }
  function go(page: string) {
    nav(page);
    choose("All");
    index(0);
    select("");
    show("");
    fail("");
    window.scrollTo(0, 0);
  }
  async function refresh(page = view) {
    const next = await api<State>("state");
    set(next);
    weekSet(next.week);
    go(page);
    if (!next.user.onboarded) show("plan");
  }
  useEffect(() => {
    void task(async () => {
      restrict((await api<{ demoOnly: boolean }>("access")).demoOnly);
      await refresh();
    });
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (modal && d) {
      if (!d.open) d.showModal();
      d.scrollTop = 0;
    } else d?.close();
  }, [modal]);
  const warning = error && (
    <p role="alert" className="danger">
      {error}
    </p>
  );
  if (!state || !week)
    return (
      <main className="welcome">
        <section>
          {brand}
          <h1>
            A little time
            <br />
            for yourself.
          </h1>
          <p>
            Find a guided routine, set your own pace and keep a private journal.
          </p>
          {busy ? (
            <p role="status">Opening WellTune…</p>
          ) : (
            <>
              <button
                className="btn"
                onClick={() =>
                  task(async () => {
                    await api("demo", { zone: "UTC" });
                    await refresh("Today");
                  })
                }
              >
                <Play size={16} />
                Try the demo
              </button>
              <p className="minor">Fictional records · No account needed</p>
              {demoOnly ? (
                <p className="minor">
                  Explore Jamie’s week for 45 minutes. Use fictional choices
                  only.
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    void task(async () => {
                      await api(register ? "register" : "login", {
                        ...Object.fromEntries(form),
                        zone,
                      });
                      await refresh("Today");
                    });
                  }}
                >
                  <label>
                    Username
                    <input
                      name="handle"
                      required
                      pattern="[A-Za-z0-9_\-]{3,30}"
                      title="3–30 letters, numbers, underscores or hyphens"
                      autoComplete="username"
                    />
                  </label>
                  <label>
                    Passphrase · 15+ characters
                    <input
                      name="password"
                      required
                      minLength={15}
                      maxLength={256}
                      type="password"
                      autoComplete={
                        register ? "new-password" : "current-password"
                      }
                    />
                  </label>
                  <div className="actions">
                    <button className="outline">
                      {register ? "Create account" : "Sign in"}
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        signup(!register);
                        fail("");
                      }}
                    >
                      {register ? "Back to sign in" : "Create account"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
          {warning}
          {error && <button onClick={() => location.reload()}>Reload</button>}
        </section>
        {cover(0)}
      </main>
    );
  const { user: u, items } = state,
    guest = u.guest;
  const pick = items.find((i) => i.id === state.recommendation.id)!;
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = date(week.from);
    d.setDate(d.getDate() + i);
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  });
  const practiced = new Set(
    week.entries.filter((e) => e.seconds > 0).map((e) => e.day),
  );
  function change(n: number) {
    void task(async () => {
      weekSet(await api<Week>("history?week=" + n));
      index(n);
      select("");
    });
  }
  const calendar = (
    <div className="week">
      {dates.map((d) => (
        <button
          key={d}
          className={
            "day " +
            (practiced.has(d) ? "done " : "") +
            (d === week.today ? "today" : d > week.today ? "future" : "")
          }
          aria-pressed={day === d}
          onClick={() => {
            nav("Journal");
            select(day === d ? "" : d);
          }}
        >
          {date(d).toLocaleDateString("en-US", { weekday: "short" })}{" "}
          <span className="disc">
            {practiced.has(d) ? (
              <>
                ✓<span className="visually"> Practiced {label(d)}</span>
              </>
            ) : (
              date(d).getDate()
            )}
          </span>
        </button>
      ))}
    </div>
  );
  const summary = (
    <>
      {calendar}
      <p className="progress">
        <Leaf size={18} />
        <strong>
          {practiced.size} of {u.target} days
        </strong>{" "}
        · {practiced.size >= u.target ? "Goal reached" : "Your weekly goal"}
      </p>
      <p className="minor">
        {week.entries.length
          ? week.entries.length +
            " sessions · " +
            duration(week.entries.reduce((n, e) => n + e.seconds, 0)) +
            " practiced"
          : "Find a routine whenever you’re ready."}
      </p>
    </>
  );
  const start = (id: number) =>
    task(async () => {
      const r = await api<{ key: string; routine: Routine }>(
        "practices/" + id,
        {},
      );
      detail(r.routine);
      key(r.key);
      show("play");
    });
  function inspect(id: number) {
    void task(async () => {
      detail(await api<Routine>("routines/" + id));
      show("details");
    });
  }
  function edit() {
    detail(undefined);
    show("edit");
  }
  function close() {
    if (modal === "play") {
      void task(async () => {
        await api("practices/" + session, {}, "DELETE");
        show("");
      });
    } else show("");
    fail("");
  }
  function exit(remove = false, password = "") {
    void task(async () => {
      await api(
        remove ? "account" : "logout",
        remove ? { password } : {},
        remove ? "DELETE" : "POST",
      );
      clear();
      location.reload();
    });
  }
  const play = (id: number) => (
    <button className="btn" onClick={() => start(id)}>
      <Play size={16} fill="currentColor" />
      Start routine
    </button>
  );
  const saved = (id: number) => !!items.find((r) => r.id === id)?.saved;
  const bookmark = (r: Routine) => (
    <button
      className="round"
      aria-label={"Bookmark " + r.title}
      aria-pressed={saved(r.id)}
      onClick={() =>
        task(async () => {
          await api("bookmarks/" + r.id, {}, saved(r.id) ? "DELETE" : "PUT");
          set({
            ...state,
            items: items.map((i) =>
              i.id === r.id ? { ...i, saved: !i.saved } : i,
            ),
          });
        })
      }
    >
      <Bookmark fill={saved(r.id) ? "currentColor" : "none"} size={20} />
    </button>
  );
  const filtered = items.filter(
    (i) =>
      filter === "All" ||
      (filter === "Saved" && i.saved) ||
      (filter === "Mine" && i.mine) ||
      (filter === "Short" && i.seconds <= 180),
  );
  const entries = week.entries.filter((e) => !day || day === e.day);
  const planButton = (
    <button
      className="outline"
      aria-label="Your plan"
      onClick={() => show("plan")}
    >
      <SlidersHorizontal size={17} />
      <span className="label">Your plan</span>
    </button>
  );
  return (
    <>
      <header>
        <div className="wrap">
          <button
            className="brandbtn"
            onClick={() => {
              go("Today");
              weekSet(state.week);
            }}
          >
            {brand}
          </button>
          <nav>
            {pages.map((p) => (
              <button
                key={p}
                aria-current={view === p ? "page" : undefined}
                onClick={() => {
                  go(p);
                  weekSet(state.week);
                }}
              >
                {p}
              </button>
            ))}
          </nav>
          <div className="tools">
            {guest && (
              <button aria-label="Reset demo" onClick={() => show("reset")}>
                <RotateCcw />
                Reset
              </button>
            )}
            <button className="sample" onClick={() => show("account")}>
              {guest ? "Demo" : "Account"}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap" aria-busy={busy}>
        {!modal && warning}
        <div className="row heading">
          <div>
            <p className="eyebrow">
              <Sunrise size={18} />
              {date(state.week.today).toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </p>
            <h1>
              {view === "Today"
                ? "Hello, " + (guest ? "Jamie" : u.handle) + "."
                : view}
            </h1>
          </div>
          {view === "Library" ? (
            <button className="btn" onClick={edit}>
              <Plus size={18} />
              New routine
            </button>
          ) : (
            planButton
          )}
        </div>
        {view === "Today" ? (
          <>
            <section
              className={"hero " + (pick.cover === 3 ? "dark" : "")}
              style={{
                background: [
                  "#f8e7c9",
                  "#eedfd5",
                  "#cfe6df",
                  "#303858",
                  "#f2e2eb",
                  "#dee8ed",
                ][pick.cover],
              }}
            >
              <div className="copy">
                <p className="eyebrow">
                  <AudioLines size={19} />
                  Picked for you
                </p>
                <h2>{pick.title}</h2>
                <p>{pick.description}</p>
                <div className="meta">
                  <Clock size={17} />
                  {duration(pick.seconds)} · {pick.stepCount} steps ·{" "}
                  {pick.goal}
                </div>
                <div className="actions">
                  {play(pick.id)}
                  <button onClick={() => inspect(pick.id)}>
                    See steps <ArrowRight size={17} />
                  </button>
                </div>
              </div>
              {cover(pick.cover)}
            </section>
            <div className="under">
              <section>
                <div className="row sub">
                  <h2>Your week</h2>
                  <button className="link" onClick={() => go("Journal")}>
                    View journal <ArrowRight size={16} />
                  </button>
                </div>
                {summary}
              </section>
              <section>
                <div className="row sub">
                  <h2>Try something else</h2>
                  <button className="link" onClick={() => go("Library")}>
                    Library <ArrowRight size={16} />
                  </button>
                </div>
                {items
                  .filter((i) => i.id !== pick.id)
                  .slice(0, 2)
                  .map((r) => (
                    <button
                      className="item"
                      key={r.id}
                      onClick={() => inspect(r.id)}
                    >
                      <span className="thumb">{cover(r.cover)}</span>
                      <span className="info">
                        <span className="title">{r.title}</span>
                        <small>
                          {duration(r.seconds)} · {r.goal}
                        </small>
                      </span>
                      <ChevronRight size={18} />
                    </button>
                  ))}
              </section>
            </div>
          </>
        ) : view === "Library" ? (
          <>
            <div className="filters">
              {["All", "Short", "Saved", "Mine"].map((f) => (
                <button
                  className="outline"
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => choose(f)}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="shelf">
              {filtered.map((r) => (
                <article className="tile" key={r.id}>
                  <button className="tbtn" onClick={() => inspect(r.id)}>
                    <span className="cover">{cover(r.cover)}</span>
                    <span className="title">{r.title}</span>
                    <small>
                      {duration(r.seconds)} · {r.goal} ·{" "}
                      {r.curated ? "WellTune" : r.shared ? "Shared" : "Private"}
                    </small>
                  </button>
                  {bookmark(r)}
                </article>
              ))}
            </div>
            {!filtered.length && (
              <div className="empty">
                {filter === "Mine"
                  ? "Build your first routine with New routine."
                  : "Bookmark a routine to see it here."}
              </div>
            )}
            {state.more && (
              <button
                className="outline"
                onClick={() =>
                  task(async () => {
                    const page = await api<Pick<State, "items" | "more">>(
                      "library?after=" + state.more,
                    );
                    set({
                      ...state,
                      items: [...items, ...page.items],
                      more: page.more,
                    });
                  })
                }
              >
                Load more
              </button>
            )}
          </>
        ) : (
          <div className="jour">
            <section className="sheet">
              <div className="row">
                <h2>
                  {label(dates[0])} – {label(dates[6])}
                </h2>
                <div className="pair">
                  <button
                    aria-label="Previous week"
                    className="round"
                    disabled={offset === 5200}
                    onClick={() => change(offset + 1)}
                  >
                    ←
                  </button>
                  <button
                    aria-label="Next week"
                    disabled={!offset}
                    className="round"
                    onClick={() => change(offset - 1)}
                  >
                    →
                  </button>
                </div>
              </div>
              {summary}
              <div className="track">
                <div
                  style={{
                    width:
                      Math.min(100, (practiced.size * 100) / u.target) + "%",
                  }}
                />
              </div>
              <p>
                {week.entries.filter((e) => e.mood || e.note).length} of{" "}
                {week.entries.length} sessions include a reflection.
              </p>
              <p className="minor">Only you can see this journal.</p>
            </section>
            <section>
              <div className="row">
                <h2>{day ? label(day) : "Sessions"}</h2>
                {day && <button onClick={() => select("")}>Show week</button>}
              </div>
              {entries.map((e) => (
                <button
                  className="item"
                  key={e.id}
                  onClick={() => {
                    open(e);
                    show("entry");
                  }}
                >
                  <span className="thumb">{cover(e.snapshot.cover)}</span>
                  <span className="info">
                    <small>
                      {label(e.day)} · {duration(e.seconds)}
                    </small>
                    <span className="title">{e.snapshot.title}</span>
                    <small>{e.mood || "No mood recorded"}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
              {!entries.length && (
                <div className="empty">
                  <p>No sessions here. Rest days are welcome.</p>
                  <button className="outline" onClick={() => go("Library")}>
                    Explore routines
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
        <footer>
          {guest
            ? "Fictional demo · Sample data expires after 45 minutes."
            : "Your journal stays private."}{" "}
          <button className="link" onClick={() => exit()}>
            {guest ? "End demo" : "Sign out"}
          </button>
        </footer>
      </main>
      {busy && !modal && (
        <div role="status" className="notice">
          One moment…
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label={modal || "WellTune"}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        <div className="row">
          <p className="eyebrow">{guest ? "Fictional demo" : "WellTune"}</p>
          <button
            className="round"
            disabled={busy}
            aria-label="Close"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        {warning}
        {busy && <p role="status">Working…</p>}
        <fieldset disabled={busy}>
          {modal === "plan" && (
            <Plan
              state={state}
              save={(d) =>
                task(async () => {
                  await api("preferences", d, "PUT");
                  await refresh("Today");
                })
              }
            />
          )}
          {modal === "account" && (
            <>
              <h2>{guest ? "Jamie’s demo" : u.handle}</h2>
              <p>
                {guest
                  ? "Fictional records, isolated from other visitors. Reset to start over."
                  : "Keep your passphrase safe. This local version has no recovery service."}
              </p>
              <div className="actions">
                {planButton}
                <button onClick={() => exit()}>
                  {guest ? "End demo" : "Sign out"}
                </button>
                {!guest && (
                  <button className="danger" onClick={() => show("erase")}>
                    Delete account
                  </button>
                )}
              </div>
            </>
          )}
          {modal === "erase" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                exit(
                  true,
                  String(new FormData(e.currentTarget).get("password")),
                );
              }}
            >
              <h2>Delete account?</h2>
              <p>
                This permanently removes your routines and journal. Other
                members keep their historical copies of shared routines.
              </p>
              <label>
                Confirm passphrase
                <input type="password" name="password" required />
              </label>
              <button className="danger">Permanently delete</button>
            </form>
          )}
          {modal === "reset" && (
            <>
              <h2>Start fresh?</h2>
              <p>This replaces your demo changes with Jamie’s sample week.</p>
              <div className="actions">
                <button
                  className="btn"
                  onClick={() =>
                    task(async () => {
                      await api("reset", { zone: "UTC" });
                      clear();
                      await refresh("Today");
                    })
                  }
                >
                  Restore demo
                </button>
              </div>
            </>
          )}
          {modal === "edit" && (
            <Editor
              state={state}
              r={item}
              save={(d) =>
                task(async () => {
                  await api(
                    item ? "routines/" + item.id : "routines",
                    d,
                    item ? "PUT" : "POST",
                  );
                  await refresh("Library");
                  choose("Mine");
                })
              }
            />
          )}
          {modal === "details" && item && (
            <>
              <div className="preview">{cover(item.cover)}</div>
              <h2>{item.title}</h2>
              <p>{item.description}</p>
              <p className="minor">
                {item.id === pick.id
                  ? "Why this pick? " + state.recommendation.reason
                  : duration(item.seconds) + " · " + item.goal}
              </p>
              <ol>
                {item.steps.map((s, i) => (
                  <li key={i}>
                    <span>
                      {s.title}
                      <small>{s.instruction}</small>
                    </span>
                    {duration(s.seconds)}
                  </li>
                ))}
              </ol>
              <div className="actions">
                {play(item.id)}
                {bookmark(item)}
                {item.mine && (
                  <>
                    <button onClick={() => show("edit")}>Edit</button>
                    <button className="danger" onClick={() => show("delete")}>
                      Delete
                    </button>
                  </>
                )}
              </div>
            </>
          )}
          {modal === "entry" && entry && (
            <>
              <h2>{entry.snapshot.title}</h2>
              <p>
                {label(entry.day)} · {duration(entry.seconds)} ·{" "}
                {entry.mood || "No mood recorded"}
              </p>
              <p>{entry.note}</p>
              <ol>
                {entry.snapshot.steps.map((s, i) => (
                  <li key={i}>
                    <span>
                      {s.title}
                      <small>{s.instruction}</small>
                    </span>
                    {duration(s.seconds)}
                  </li>
                ))}
              </ol>
              <div className="actions">
                {entry.routineId && (
                  <button
                    className="outline"
                    onClick={() => inspect(entry.routineId!)}
                  >
                    Current routine
                  </button>
                )}
                <button className="danger" onClick={() => show("remove")}>
                  Delete entry
                </button>
              </div>
            </>
          )}
          {(modal === "delete" || modal === "remove") && (
            <>
              <h2>Remove this {modal === "delete" ? "routine" : "entry"}?</h2>
              <p>
                {modal === "delete"
                  ? "Practice history will stay intact."
                  : "This also deletes the private reflection."}
              </p>
              <button
                className="danger"
                onClick={() =>
                  task(async () => {
                    if (modal === "delete")
                      await api(
                        "routines/" + item!.id,
                        { revision: item!.revision },
                        "DELETE",
                      );
                    else await api("practices/" + entry!.id, {}, "DELETE");
                    await refresh();
                  })
                }
              >
                Confirm deletion
              </button>
            </>
          )}
          {modal === "play" && item && (
            <Player
              routine={item}
              state={state}
              save={(d) =>
                task(async () => {
                  await api("practices/" + session, d, "PUT");
                  await refresh("Journal");
                })
              }
            />
          )}
        </fieldset>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
