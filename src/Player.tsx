import { useEffect, useRef, useState } from "react";
import { Pause, Play, ChevronLeft } from "lucide-react";
import { duration, type Routine, type State } from "./model";
export function Player({
  routine: r,
  state,
  save,
}: {
  routine: Routine;
  state: State;
  save: (data: object) => void;
}) {
  const [idx, set] = useState(0),
    [running, run] = useState(true),
    [elapsed, time] = useState(0),
    [mood, pick] = useState(""),
    [note, write] = useState("");
  const total = useRef(0),
    spent = useRef(0),
    step = r.steps[idx];
  function move(next: number) {
    spent.current = 0;
    time(0);
    set(next);
  }
  useEffect(() => {
    if (!running || !step) return;
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now(),
        delta = Math.min(step.seconds - spent.current, (now - last) / 1000);
      last = now;
      spent.current += delta;
      total.current += delta;
      time(spent.current);
      if (spent.current >= step.seconds) {
        clearInterval(tick);
        move(idx + 1);
      }
    }, 100);
    const hide = () => {
      if (document.hidden) run(false);
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [running, idx, step]);
  const seconds = Math.min(r.seconds, Math.floor(total.current + 0.001));
  if (!step)
    return (
      <>
        <p className="eyebrow">End of routine</p>
        <h2>A moment for you.</h2>
        <p>
          {r.title} · {duration(seconds)} practiced
        </p>
        <h3>How do you feel?</h3>
        <p>
          Optional ·{" "}
          {state.user.guest
            ? "Choose a fictional answer for Jamie."
            : "Only you can see this."}
        </p>
        <div className="choices">
          {state.options.moods.map((m) => (
            <button
              key={m}
              className="outline"
              aria-pressed={m === mood}
              onClick={() => pick(m === mood ? "" : m)}
            >
              {m}
            </button>
          ))}
        </div>
        {!state.user.guest && (
          <label>
            Private note
            <textarea
              maxLength={600}
              value={note}
              onChange={(e) => write(e.target.value)}
            />
          </label>
        )}
        <div className="actions">
          <button
            className="btn"
            onClick={() => save({ seconds, mood: mood || null, note })}
          >
            {mood || note ? "Save check-in" : "Skip check-in"}
          </button>
        </div>
      </>
    );
  const left = Math.ceil(step.seconds - elapsed);
  return (
    <div className="player">
      <p className="eyebrow">
        {r.title} · Step {idx + 1} of {r.steps.length}
      </p>
      <div className="dial">
        <svg viewBox="0 0 110 110" aria-hidden="true">
          <circle
            cx="55"
            cy="55"
            r="50"
            fill="none"
            stroke="#dce7dc"
            strokeWidth="4"
          />
          <circle
            cx="55"
            cy="55"
            r="50"
            fill="none"
            stroke="#215c59"
            strokeWidth="4"
            pathLength="100"
            strokeDasharray={100 * (1 - elapsed / step.seconds) + " 100"}
          />
        </svg>
        <span role="timer">
          {String(Math.floor(left / 60)).padStart(2, "0")}:
          {String(left % 60).padStart(2, "0")}
        </span>
      </div>
      <h2 aria-live="polite">{step.title}</h2>
      <p>{step.instruction}</p>
      <div className="actions">
        <button
          aria-label="Previous step"
          className="round"
          disabled={!idx}
          onClick={() => move(idx - 1)}
        >
          <ChevronLeft />
        </button>
        <button className="btn" onClick={() => run(!running)}>
          {running ? (
            <>
              <Pause size={16} />
              Pause
            </>
          ) : (
            <>
              <Play size={16} />
              Resume
            </>
          )}
        </button>
        <button className="outline" onClick={() => move(idx + 1)}>
          {idx === r.steps.length - 1 ? "Finish" : "Next"}
        </button>
      </div>
    </div>
  );
}
