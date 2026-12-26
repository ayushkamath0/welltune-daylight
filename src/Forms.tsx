import { useState } from "react";
import { ArrowUp, X } from "lucide-react";
import { type Routine, type State, zone } from "./model";
type Props = { state: State; save: (d: object) => void };
export function Plan({ state, save }: Props) {
  const { user: u, options: o } = state;
  const [goal, set] = useState(u.goal),
    [target, days] = useState(u.target),
    [minutes, length] = useState(u.minutes);
  return (
    <>
      <h2>What fits your week?</h2>
      <p>Your focus and time guide today’s pick. Change them anytime.</p>
      <h3>Focus</h3>
      <div className="choices">
        {o.goals.map((g) => (
          <button
            className="outline"
            key={g}
            aria-pressed={goal === g}
            onClick={() => set(g)}
          >
            {g}
          </button>
        ))}
      </div>
      <h3>Time available</h3>
      <div className="choices">
        {[1, 2, 3, 5, 10, 20].map((m) => (
          <button
            className="outline"
            key={m}
            aria-pressed={minutes === m}
            onClick={() => length(m)}
          >
            {m} min
          </button>
        ))}
      </div>
      <h3>Days a week</h3>
      <div className="choices">
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <button
            className="outline"
            key={d}
            aria-pressed={target === d}
            onClick={() => days(d)}
          >
            {d}
          </button>
        ))}
      </div>
      <div className="actions">
        <button
          className="btn"
          onClick={() =>
            save({ goal, target, minutes, zone: u.guest ? "UTC" : zone })
          }
        >
          Save plan
        </button>
      </div>
    </>
  );
}
export function Editor({ state, save, r }: { r?: Routine } & Props) {
  const {
    options: o,
    user: { guest },
  } = state;
  const [title, name] = useState(r?.title || (guest ? o.demoNames[0] : "")),
    [description, desc] = useState(r?.description || ""),
    [goal, set] = useState(r?.goal || state.user.goal),
    [shared, publish] = useState(!!r?.shared);
  const preset = (n: number) => ({
    title: o.prompts[n][0],
    instruction: o.prompts[n][1],
    seconds: 60,
  });
  const [steps, update] = useState(
    r?.steps || [
      guest ? preset(0) : { title: "", instruction: "", seconds: 60 },
    ],
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          title,
          description,
          goal,
          shared,
          steps,
          cover: o.goals.indexOf(goal),
          revision: r?.revision,
        });
      }}
    >
      <h2>{r ? "Edit routine" : "Make a routine"}</h2>
      {guest && (
        <p>
          Use fictional names and steps in the demo. Your mix stays private.
        </p>
      )}
      <label>
        Routine name
        {guest ? (
          <select value={title} onChange={(e) => name(e.target.value)}>
            {o.demoNames.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        ) : (
          <input
            required
            maxLength={100}
            value={title}
            onChange={(e) => name(e.target.value)}
          />
        )}
      </label>
      {!guest && (
        <label>
          Description
          <textarea
            maxLength={500}
            value={description}
            onChange={(e) => desc(e.target.value)}
          />
        </label>
      )}
      <label>
        Focus
        <select value={goal} onChange={(e) => set(e.target.value)}>
          {o.goals.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      {steps.map((s, i) => {
        const patch = (data: Partial<typeof s>) =>
          update(steps.map((x, j) => (i === j ? { ...x, ...data } : x)));
        return (
          <div className="step" key={i}>
            <div className="row">
              <strong>Step {i + 1}</strong>
              <div className="pair">
                <button
                  type="button"
                  aria-label={"Move step " + (i + 1) + " up"}
                  disabled={!i}
                  onClick={() => {
                    const copy = [...steps];
                    copy.splice(i, 1);
                    copy.splice(i - 1, 0, s);
                    update(copy);
                  }}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  type="button"
                  aria-label={"Remove step " + (i + 1)}
                  disabled={steps.length === 1}
                  onClick={() => update(steps.filter((_, j) => i !== j))}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            {guest ? (
              <label>
                Prompt
                <select
                  value={s.title}
                  onChange={(e) =>
                    patch({
                      ...preset(e.target.selectedIndex),
                      seconds: s.seconds,
                    })
                  }
                >
                  {o.prompts.map(([t]) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label>
                  Step title
                  <input
                    required
                    maxLength={80}
                    value={s.title}
                    onChange={(e) => patch({ title: e.target.value })}
                  />
                </label>
                <label>
                  Instruction
                  <textarea
                    maxLength={400}
                    value={s.instruction}
                    onChange={(e) => patch({ instruction: e.target.value })}
                  />
                </label>
              </>
            )}
            <label>
              Seconds
              <input
                type="number"
                required
                min={5}
                max={1800}
                value={s.seconds || ""}
                onChange={(e) => patch({ seconds: Number(e.target.value) })}
              />
            </label>
          </div>
        );
      })}
      <button
        className="link"
        type="button"
        disabled={steps.length >= 20}
        onClick={() =>
          update([
            ...steps,
            guest ? preset(1) : { title: "", instruction: "", seconds: 60 },
          ])
        }
      >
        + Add step
      </button>
      {!guest && !state.user.privateOnly && (
        <label>
          <input
            type="checkbox"
            checked={shared}
            onChange={(e) => publish(e.target.checked)}
          />{" "}
          Share with members. Participants retain a copy of these steps in their
          history.
        </label>
      )}
      <div className="actions">
        <button className="btn">Save routine</button>
      </div>
    </form>
  );
}
