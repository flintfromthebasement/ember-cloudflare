// Watches the staging Worker's own hourly refresh change badges: an admin tab records each user.updated
// frame its workspace socket hears, and /api/users is read once a minute. Nobody signs in as the test users.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";

const BASE = "https://pmpro-chat-staging.bitter-truth-8702.workers.dev";
const OUT = "/home/flint/projects/ember-badge-mocks/staging";
const UNTIL = Date.parse(process.argv[2] ?? new Date(Date.now() + 60 * 60 * 1000).toISOString());
const WATCHED = ["Maxine Tester", "Morgan Tester", "Vera Tester", "Fran Tester"];
const admin = Object.fromEntries(
  fs.readFileSync(`${os.homedir()}/logs/ember-staging/admin.env`, "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)),
);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const label = (b) => (b ? b.label : "none");

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
const headers = { Origin: BASE, "Sec-Fetch-Site": "same-origin" };
try {
  const signIn = await context.request.post(`${BASE}/api/session`, { data: { emailAddress: admin.EMBER_STAGING_ADMIN_EMAIL, password: admin.EMBER_STAGING_ADMIN_PASSWORD }, headers });
  log("admin sign-in", signIn.status());
  const page = await context.newPage();
  page.on("websocket", (ws) => {
    ws.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string" || !payload.includes('"user.updated"')) return;
      const { user } = JSON.parse(payload);
      if (WATCHED.includes(user.name)) log("SOCKET user.updated", user.name, "badge:", label(user.badge));
    });
  });
  await page.goto(BASE);
  let last = "";
  let done = false;
  while (Date.now() < UNTIL && !done) {
    const { users } = await (await context.request.get(`${BASE}/api/users`)).json();
    const now = WATCHED.map((name) => `${name}=${label(users.find((u) => u.name === name)?.badge)}`).join(" ");
    if (now !== last) log("DIRECTORY", now);
    last = now;
    done = process.env.STOP_WHEN ? new RegExp(process.env.STOP_WHEN).test(now) : false;
    if (done) {
      await page.reload();
      await page.waitForTimeout(4000);
      await page.screenshot({ path: `${OUT}/after-refresh-messages.png` });
    } else await page.waitForTimeout(60_000);
  }
  log(done ? "ALL CHANGED" : "TIMED OUT");
} finally {
  await context.request.delete(`${BASE}/api/session`, { headers });
  await browser.close();
}
