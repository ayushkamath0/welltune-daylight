import { chromium, firefox, webkit } from "playwright-core";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { harness } from "./http.mjs";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const passphrase = crypto.randomUUID();
const demoOnly = !process.argv.includes("--members");
const origin = process.env.WT_HOSTED_ORIGIN;
if (origin) {
  assert.match(origin, /^https:\/\/welltune-daylight[a-z0-9-]*\.vercel\.app$/);
}
const h = origin
    ? { url: origin, close: async () => {} }
    : await harness(false, demoOnly),
  results = {};
try {
  for (const [name, engine] of Object.entries({
    chrome: chromium,
    msedge: chromium,
    firefox,
    webkit,
  })) {
    const result = (results[name] = { errors: [], scans: {}, widths: {} });
    let browser;
    try {
      browser = await engine.launch(
        engine === chromium ? { channel: name } : {},
      );
      result.version = browser.version();
      const p = await browser.newPage({
        viewport: { width: 1440, height: 980 },
        reducedMotion: "reduce",
      });
      p.on("pageerror", (e) => result.errors.push(e.message));
      p.setDefaultTimeout(12000);
      const button = (name) =>
        p.getByRole("button", { name, exact: true }).first();
      const click = async (name) => {
        await button(name).click();
      };
      const see = async (text) =>
        p.getByText(text, { exact: true }).first().waitFor();
      async function check(label) {
        await p.waitForTimeout(200);
        result.widths[label] = await p.evaluate(() => [
          innerWidth,
          document.documentElement.scrollWidth,
        ]);
        assert.equal(...result.widths[label]);
        if (name !== "chrome") return;
        if (
          !origin &&
          demoOnly &&
          ["desktop", "mobile", "player", "journal"].includes(label)
        )
          await p.screenshot({
            path:
              (process.env.WT_REVIEW
                ? process.env.WT_REVIEW + "/wt-"
                : "docs/") +
              label +
              ".png",
            fullPage: true,
          });
        if (!(await p.evaluate(() => !!window.axe)))
          await p.evaluate(require("axe-core").source);
        result.scans[label] = await p.evaluate(async () =>
          (
            await axe.run(document, {
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                ],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.length,
            v.nodes[0].target,
            v.nodes[0].failureSummary,
          ]),
        );
      }
      await p.goto(h.url);
      await see("Try the demo");
      if (demoOnly) assert.equal(await p.locator("input,form").count(), 0);
      await check("welcome");
      await button("Try the demo").focus();
      await p.keyboard.press("Enter");
      await see("Hello, Jamie.");
      await check("desktop");
      await p.setViewportSize({ width: 390, height: 844 });
      await check("mobile");
      await click("Your plan");
      await click("Energy");
      await click("Save plan");
      await see("A change of pace");
      await p.reload();
      await see("A change of pace");
      await click("Library");
      await click("New routine");
      await click("+ Add step");
      await check("editor");
      await p.getByLabel("Seconds").first().fill("5");
      await click("Save routine");
      await see("My morning mix");
      await p.getByText("My morning mix", { exact: true }).first().click();
      await click("Edit");
      assert.equal(await p.getByLabel("Seconds").count(), 2);
      await click("Save routine");
      await see("My morning mix");
      await p.getByText("My morning mix", { exact: true }).first().click();
      await click("Start routine");
      // Remote startup includes the practice transaction. Synchronize on
      // a rendered countdown tick before testing pause and resume.
      await p
        .getByRole("timer")
        .filter({ hasText: /^00:0[1-4]$/ })
        .waitFor({ timeout: 8000 });
      await click("Pause");
      const frozen = await p.getByRole("timer").innerText();
      assert.notEqual(frozen, "00:05");
      await p.waitForTimeout(1050);
      assert.equal(await p.getByRole("timer").innerText(), frozen);
      await check("player");
      await click("Resume");
      await click("Next");
      await click("Previous step");
      await click("Next");
      await click("Finish");
      await click("Good");
      if (!origin && name === "chrome") {
        if (demoOnly) {
          await p.route(
            "**/practices/*",
            async (route) => {
              const response = await route.fetch();
              assert.ok(response.ok());
              await route.abort();
            },
            { times: 1 },
          );
        }
        await p.route("**/state", (route) => route.abort(), { times: 1 });
        await click("Save check-in");
        if (demoOnly) {
          await p.getByText(/Save unconfirmed/).waitFor();
          await p.keyboard.press("Escape");
        }
        await p
          .getByText(/Check-in saved/)
          .first()
          .waitFor();
        await p.locator("dialog").waitFor({ state: "hidden" });
        await p.reload();
        await click("Journal");
        await p.getByText("My morning mix", { exact: true }).first().waitFor();
      } else await click("Save check-in");
      await see("Sessions");
      await check("journal");
      await click("Reset demo");
      await click("Restore demo");
      await see("Morning quiet");
      await p.setViewportSize({ width: 320, height: 700 });
      await check("narrow");
      await click("See steps");
      await p.locator("dialog li").nth(1).waitFor();
      await p.keyboard.press("Escape");
      await p.locator("dialog").waitFor({ state: "hidden" });
      await click("End demo");
      await see("Try the demo");
      if (name === "chrome" && !demoOnly && !origin) {
        await p.setViewportSize({ width: 1280, height: 900 });
        await click("Create account");
        await p.getByLabel("Username").fill("MemberTest");
        await p.getByLabel(/Passphrase/).fill(passphrase);
        await click("Create account");
        const recovery = await p.getByLabel("Recovery code").inputValue();
        assert.match(recovery, /^[a-f0-9]{40}$/);
        await click("I’ve saved it · Continue");
        await click("Save plan");
        await see("Hello, membertest.");
        await click("Library");
        await click("New routine");
        await p.getByLabel("Routine name").fill("My own routine");
        await p.getByLabel("Step title").fill("Pause");
        await click("Save routine");
        await see("My own routine");
        await click("Bookmark My own routine");
        await click("Sign out");
        await see("Try the demo");
        await p.getByLabel("Username").fill("MemberTest");
        await p.getByLabel(/Passphrase/).fill(passphrase);
        await click("Sign in");
        await see("Hello, membertest.");
        await click("Library");
        await click("Saved");
        await see("My own routine");
        await p.getByText("My own routine", { exact: true }).first().click();
        await click("Delete");
        await click("Confirm deletion");
        await p.locator("dialog").waitFor({ state: "hidden" });
        await click("Mine");
        await see("Build your first routine with New routine.");
        await click("Sign out");
        await click("Forgot passphrase?");
        await p.getByLabel("Username").fill("MemberTest");
        await p.getByLabel("Recovery code").fill(recovery);
        await p.getByLabel(/New passphrase/).fill(crypto.randomUUID());
        await click("Reset passphrase");
        await click("I’ve saved it · Continue");
        await see("Hello, membertest.");
        result.member = true;
      }
      if (name === "chrome") {
        result.cold = [];
        for (let i = -1; i < 5; i++) {
          const tab = await browser.newPage();
          await tab.goto(h.url);
          await tab.getByText("Try the demo", { exact: true }).waitFor();
          const m = await tab.evaluate(() => ({
            ready: performance.now(),
            load: performance.getEntriesByType("navigation")[0].loadEventEnd,
          }));
          if (i >= 0) result.cold.push(m);
          await tab.close();
        }
      }
      result.ok = !result.errors.length;
    } catch (e) {
      result.errors.push(String(e).slice(0, 600));
    } finally {
      await browser?.close();
      console.log(name, result.ok, result.errors, result.scans);
      writeFileSync(
        process.env.WT_REVIEW
          ? process.env.WT_REVIEW + (demoOnly ? "/demo.json" : "/members.json")
          : origin
            ? demoOnly
              ? "evidence/hosted-browser.json"
              : "evidence/hosted-members.json"
            : demoOnly
              ? "evidence/release-browser.json"
              : "evidence/member-browser.json",
        JSON.stringify(results, null, 2),
      );
    }
  }
} finally {
  await h.close();
}
if (
  Object.values(results).some(
    (r) => !r.ok || Object.values(r.scans).some((x) => x.length),
  )
)
  process.exitCode = 1;
