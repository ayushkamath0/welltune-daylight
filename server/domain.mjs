import { z } from "zod";
import { promisify } from "node:util";
import { scrypt, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { goals, moods, prompts, demoNames } from "./catalog.mjs";
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireThat(
  ok,
  status = 404,
  message = "That item is unavailable.",
) {
  if (!ok) throw new Problem(status, message);
}
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("hex");
const derive = promisify(scrypt);
let active = 0;
async function slow(password, salt) {
  requireThat(active < 2, 429, "Sign-in is busy. Please retry in a moment.");
  active++;
  try {
    return await derive(password, salt, 64, {
      N: 131072,
      r: 8,
      p: 1,
      maxmem: 160 * 1024 * 1024,
    });
  } finally {
    active--;
  }
}
export async function encode(password) {
  const salt = randomBytes(16).toString("hex");
  return ["s1", salt, (await slow(password, salt)).toString("hex")].join(":");
}
export async function matches(password, stored) {
  const [v, salt, key] = (stored || "").split(":");
  const calc = await slow(password, salt || "no-such-user");
  return (
    v === "s1" &&
    key?.length === 128 &&
    timingSafeEqual(calc, Buffer.from(key, "hex"))
  );
}
const short = (n) => z.string().trim().min(1).max(n);
const goal = z.enum(goals);
export const zone = z
  .string()
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  });
export const plan = z.strictObject({
  goal,
  minutes: z.number().int().min(1).max(30),
  target: z.number().int().min(1).max(7),
  zone,
});
export const sign = z.strictObject({
  handle: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{3,30}$/)
    .transform((s) => s.toLowerCase()),
  password: z
    .string()
    .max(256)
    .refine((s) => [...s].length >= 15),
  zone,
});
export const routine = z.strictObject({
  title: short(100),
  description: z.string().trim().max(500),
  goal,
  cover: z.number().int().min(0).max(5),
  shared: z.boolean().default(false),
  steps: z
    .array(
      z.strictObject({
        title: short(80),
        instruction: z.string().trim().max(400),
        seconds: z.number().int().min(5).max(1800),
      }),
    )
    .min(1)
    .max(20),
});
export const update = routine.extend({ revision: z.number().int().positive() });
export const finish = z.strictObject({
  seconds: z.number().int().min(0).max(86400),
  mood: z.enum(moods).nullable(),
  note: z.string().trim().max(600),
});
export const numeric = z
  .string()
  .regex(/^[1-9]\d{0,9}$/)
  .transform(Number)
  .refine((n) => n <= 4294967295);
export const uuid = z.string().uuid();
export function guestInput(data) {
  requireThat(
    !data.shared &&
      !data.description &&
      demoNames.includes(data.title) &&
      data.steps.every((s) =>
        prompts.some(
          ([name, instruction]) =>
            s.title === name && s.instruction === instruction,
        ),
      ),
    400,
    "Use the sample names and prompts in the demo.",
  );
}
export function localDay(zoneName, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zoneName,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return [parts.year, parts.month, parts.day].join("-");
}
export function shift(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function monday(day) {
  return shift(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
}
export function recommend(items, user) {
  const matches = items.filter(
    (r) => r.goal === user.goal && r.seconds <= user.minutes * 60,
  );
  const short = items.filter((r) => r.seconds <= user.minutes * 60);
  const options = matches.length
    ? matches
    : short.length
      ? short
      : [...items].sort((a, b) => a.seconds - b.seconds);
  if (!options.length) return null;
  const pick = matches.find((r) => r.saved) || options[0];
  const reason = matches.length
    ? user.goal + " · Fits your " + user.minutes + " min plan"
    : short.length
      ? "A shorter option for your time today"
      : "The shortest available routine";
  return { id: pick.id, reason };
}
