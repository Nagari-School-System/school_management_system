const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    async function visit(role, route, api = () => undefined, width = 390) {
      const page = await browser.newPage({
        viewport: { width, height: 850 },
        reducedMotion: "reduce",
      });
      page.setDefaultTimeout(3500);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(() => {
        window.layoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries())
            if (!entry.hadRecentInput) window.layoutShift += entry.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.addInitScript((role) => {
        if (role) {
          localStorage.setItem(
            "school_user",
            JSON.stringify({
              username: "test",
              displayName: "Fictional Student",
              role,
              profileId: 1,
            }),
          );
          localStorage.setItem("school_access_token", "fixture");
          localStorage.setItem("school_refresh_token", "fixture");
        }
      }, role);
      await page.route("**/*", async (r) => {
        const req = r.request(),
          u = new URL(req.url()),
          p = u.pathname;
        if (u.origin !== "http://localhost:4444") return r.abort();
        if (p.startsWith("/api/")) {
          const json = await api(p.slice(4), req);
          return r.fulfill(
            json?.statusCode
              ? {
                  status: json.statusCode,
                  json: { error: "Unable to process" },
                }
              : { json: json ?? { results: [] } },
          );
        }
        const file = path.join(
          process.cwd(),
          "frontend",
          "dist",
          req.resourceType() === "document" ? "index.html" : p,
        );
        return fs.existsSync(file) ? r.fulfill({ path: file }) : r.abort();
      });
      await page.goto("http://localhost:4444" + route);
      await page.waitForLoadState("networkidle");
      const check = async () => {
        assert.deepEqual(errors, []);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          width,
          route,
        );
      };
      await check();
      if (process.env.NAGARI_CAPTURE) {
        const name =
          role + "-" + route.replaceAll("/", "-") + "-" + width + ".png";
        await page.screenshot({
          fullPage: true,
          path: path.join(process.env.NAGARI_CAPTURE, name),
        });
      }
      return {
        page,
        check,
        button: (name) => page.getByRole("button", { name, exact: true }),
        see: (t) => page.getByText(t, { exact: true }).first().waitFor(),
      };
    }
    if (!process.argv[2] || process.argv[2] === "32") {
      for (const role of [
        "STUDENT",
        "SUPER_ADMIN",
        "PRINCIPAL",
        "ACCOUNTANT",
        "PARENT",
        "TEACHER",
        "HR",
      ]) {
        const { page, button, check } = await visit(
          role,
          "/announcements",
          (p) =>
            p === "/notifications/"
              ? {
                  results: [
                    { id: 1, title: "News", body: "Update", read: false },
                  ],
                }
              : undefined,
          320,
        );
        const open = button("Open navigation");
        await open.press("Enter");
        await button("Log out").waitFor();
        assert.equal(
          await page
            .getByRole("link", { name: "Admissions", exact: true })
            .count(),
          ["SUPER_ADMIN", "PRINCIPAL"].includes(role) ? 1 : 0,
        );
        await page.keyboard.press("Escape");
        assert(await open.evaluate((e) => e === document.activeElement));
        await button("1 unread notifications").press("Enter");
        await page.keyboard.press("Escape");
        await open.click();
        await page.getByRole("link", { name: "Overview", exact: true }).click();
        await page.waitForURL("**/dashboard");
        await page.goBack();
        await page.reload();
        await check();
        await page.close();
      }
      console.log("Passed #32");
    }
    if (!process.argv[2] || process.argv[2] === "33") {
      let count = 0;
      const { page, button, check } = await visit(
        null,
        "/scheduling",
        (p, r) => {
          if (p != "/token/") return;
          count++;
          if (count === 1) return { statusCode: 503 };
          if (count === 2) return { statusCode: 401 };
          return {
            user: {
              username: "test",
              full_name: "Test",
              role: "STUDENT",
              profile_id: 1,
            },
            access: "test",
            refresh: "test",
          };
        },
        320,
      );
      await page.fill("#username", "test");
      await page.fill("#password", "fiction");
      for (const code of ["", "012345", "R-example"]) {
        await page.fill("#otp", code);
        await button("Sign in").click();
        if (count < 3 && code !== "R-example") {
          await page.getByRole("alert").waitFor();
          assert.equal(await page.inputValue("#otp"), "");
        }
      }
      await page.waitForURL("**/scheduling");
      await check();
      await page.close();
      const signup = await visit(null, "/signup");
      await signup.see("Return to sign in");
      await signup.page.close();
      console.log("Passed #33");
    }
    if (!process.argv[2] || process.argv[2] === "34") {
      for (const [role, title] of [
        ["PRINCIPAL", "Review attendance"],
        ["TEACHER", "Enter grades"],
        ["HR", "Review leave requests"],
        ["ACCOUNTANT", "Review outstanding invoices"],
      ]) {
        let fail = true;
        const { page, see, check } = await visit(role, "/dashboard", (p) =>
          p === "/announcements/" && fail
            ? { statusCode: 503 }
            : p === "/operations/"
              ? { leave: [{ status: "PENDING" }] }
              : p === "/finance/invoices/"
                ? { results: [{ balance: "20", due_date: "2020-01-01" }] }
                : { results: [] },
        );
        await see(title);
        if (role === "HR") await see("1 pending requests");
        if (role === "ACCOUNTANT") await see("1 outstanding, 1 overdue");
        fail = false;
        await page.getByText("Retry notices").click();
        await see("No notices have been published.");
        await check();
        await page.close();
      }
      console.log("Passed #34");
    }
    if (!process.argv[2] || process.argv[2] === "35") {
      const { page, see, check } = await visit(
        "STUDENT",
        "/dashboard",
        (p, r) => {
          if (r.method() === "PATCH") return { statusCode: 503 };
          if (p === "/practice/attempts/")
            return {
              results: [{ status: "IN_PROGRESS", id: 9, title: "Reading" }],
            };
          if (p === "/practice/attempts/9/")
            return {
              id: 9,
              status: "IN_PROGRESS",
              expires_at: new Date(Date.now() + 60000).toISOString(),
              set: { kind: "MOCK", title: "Reading" },
              questions: [{ id: 1, prompt: "Pick one", options: ["A", "B"] }],
            };
          if (p.endsWith("/portal/"))
            return {
              student: { class: "A" },
              attendance: { present: 1, late: 0 },
            };
        },
      );
      await see("No term is available.");
      await page.getByText("Resume Reading").click();
      await see("Pick one");
      await page.getByRole("timer").waitFor();
      await page.getByRole("radio").first().press("Space");
      await page.getByText(/Your answer was not saved/).waitFor();
      await check();
      await page.close();
      console.log("Passed #35");
    }
    if (!process.argv[2] || process.argv[2] === "36") {
      let revoked = false;
      const { page, see, button } = await visit("PARENT", "/dashboard", (p) =>
        p === "/family/portal/"
          ? revoked
            ? { statusCode: 403 }
            : {
                children: ["Amy", "Bea"].map((name, id) => ({
                  id,
                  name,
                  class: "JSS",
                  attendance: { present: 1, late: 0 },
                  grades: [],
                  invoices: [],
                  library: [],
                  calendar: [],
                })),
              }
          : p === "/family/preferences/"
            ? { fees: true }
            : undefined,
      );
      await see("Amy, JSS");
      await page.getByRole("button", { name: /Bea/ }).press("Enter");
      await see("Bea, JSS");
      await page.getByText("Notification preferences").click();
      await page.getByRole("checkbox").click();
      await see("Preferences saved.");
      revoked = true;
      await button("Refresh records").click();
      await page.getByRole("alert").waitFor();
      assert.equal(await page.getByText("Bea, JSS").count(), 0);
      await page.close();
      console.log("Passed #36");
    }
    if (!process.argv[2] || process.argv[2] === "37") {
      const list = [{ id: 1, name: "Test" }];
      let saves = 0;
      const { page, button, see, check } = await visit(
        "PRINCIPAL",
        "/admissions",
        (p, r) => {
          if (p != "/admissions/") return;
          if (r.method() === "GET")
            return {
              sessions: list,
              terms: list,
              classes: list,
              subjects: list,
              students: [
                { id: 1, name: "Student One", active: true, history: [] },
              ],
            };
          if (r.postDataJSON().action === "preview")
            return {
              proof: "test",
              preview: Array.from({ length: 500 }, (_, i) => "Row " + i),
            };
          saves++;
          return { statusCode: 409 };
        },
      );
      await page.getByText("Student One").click();
      await button("Archive student").click();
      await button("Cancel").click();
      assert.equal(saves, 0);
      await page.fill("textarea", "fixture");
      await button("Preview import").click();
      await see("500 accepted, 0 rejected");
      await button("Approve enrolments").click();
      await page.getByRole("status").first().waitFor();
      assert.equal(await page.inputValue("textarea"), "fixture");
      assert.equal(saves, 1);
      await check();
      await page.close();
      console.log("Passed #37");
    }
    if (!process.argv[2] || process.argv[2] === "38") {
      let n = 0;
      const { page, see, check } = await visit(
        "PRINCIPAL",
        "/attendance/scanner",
        (p) =>
          p === "/attendance/scan/"
            ? ++n === 1
              ? { statusCode: 400 }
              : {
                  type: "student",
                  record_id: 1,
                  status: "PRESENT",
                  name: "Test learner",
                  duplicate: true,
                }
            : undefined,
      );
      const field = page.locator("#barcode-token");
      assert.equal(await field.getAttribute("type"), "password");
      for (const v of ["unknown", "valid"]) {
        await field.fill(v);
        await field.press("Enter");
        if (v === "unknown") await page.getByRole("alert").waitFor();
        else await see("Already recorded");
        assert.equal(await field.inputValue(), "");
      }
      await see("Already recorded");
      await page.context().setOffline(true);
      await page.waitForTimeout(200);
      assert(await page.getByText("Verify collector").isDisabled());
      await field.fill("next");
      assert.equal(await page.getByText("Test learner").count(), 0);
      await check();
      await page.close();
      console.log("Passed #38");
    }
    if (!process.argv[2] || process.argv[2] === "39") {
      const { page, button, see, check } = await visit(
        "STUDENT",
        "/scheduling",
        (p) =>
          p === "/timetable/1/"
            ? {
                results: [
                  {
                    id: 1,
                    weekday: 1,
                    start: "09:00",
                    end: "10:00",
                    subject: "English",
                    teacher: "M",
                    room: "Hall",
                    class_id: 1,
                  },
                ],
                periods: [
                  {
                    id: 1,
                    label: "P1",
                    start: "09:00",
                    end: "10:00",
                    type: "TEACHING",
                  },
                ],
              }
            : { results: [{ id: 1, name: "First" }] },
      );
      await page.getByRole("combobox", { name: /Day/ }).selectOption("1");
      await see("09:00 – 10:00 English");
      await button("Show week").click();
      await page.locator(".timetable-cell").waitFor();
      await check();
      await page.close();
      console.log("Passed #39");
    }
    if (!process.argv[2] || process.argv[2] === "40") {
      let writes = 0;
      const { page, button, see, check } = await visit(
        "ACCOUNTANT",
        "/finance",
        (p, r) => {
          if (r.method() === "POST") {
            writes++;
            return { receipt: "NG-123" };
          }
          if (p === "/finance/invoices/")
            return {
              results: [
                {
                  id: 1,
                  number: "F123",
                  status: "PARTIAL",
                  total: "150.25",
                  paid: "50",
                  balance: "100.25",
                  arrears: "0",
                  term: "First",
                  receipts: [{ number: "RC1", amount: "50", reversed: false }],
                  instalments: [],
                  adjustments: [],
                },
              ],
            };
        },
        320,
      );
      await page.locator("summary").click();
      await page.fill("[name=amount]", "20.10");
      await page.fill("[name=reference]", "Ref");
      await button("Review record payment").click();
      await page.getByText(/80.15/).waitFor();
      assert.equal(writes, 0);
      await button("Confirm record payment").dblclick();
      await see("NG-123");
      assert.equal(writes, 1);
      await page.getByLabel("Action").selectOption("reverse");
      assert(await page.locator("[name=reason]").evaluate((e) => e.required));
      await check();
      await page.close();
      console.log("Passed #40");
    }
    if (!process.argv[2] || process.argv[2] === "41") {
      let released = false;
      const { page, button, see, check } = await visit(
        "PRINCIPAL",
        "/academics",
        (p, r) => {
          const assessment = {
            id: 1,
            title: "Quiz",
            class_name: "A",
            subject: "Math",
            term: "First",
            term_id: 3,
            max_score: 10,
          };
          if (p.endsWith("/assessments/")) return { results: [assessment] };
          if (p.includes("roster"))
            return {
              assessment,
              roster: [
                { student_id: 4, name: "Ada", admission_number: "F", score: 0 },
              ],
            };
          if (p.includes("revisions"))
            return { results: [{ version: 1, reason: "", average: "0" }] };
          if (p.includes("publish")) {
            const data = r.postDataJSON();
            if (data.preview)
              return {
                average: "0",
                grades: [
                  {
                    subject: "Math",
                    assessment: "Quiz",
                    score: "0",
                    max_score: "10",
                    weight: "50",
                  },
                ],
              };
            released =
              data.include_rank === false && data.reviewed_grades.length === 1;
            return { revision: 2 };
          }
        },
      );
      await page.getByLabel("Learner").selectOption("4");
      await button("Preview report").click();
      await see("Weighted average 0%");
      assert(await button("Publish report").isDisabled());
      await page.getByLabel("Correction reason").fill("Rechecked");
      page.once("dialog", (d) => d.accept());
      await button("Publish report").click();
      await page.getByText(/Published revision/).waitFor();
      assert(released);
      await page.getByLabel("Score for Ada").fill("11");
      await see("Enter 0 to 10");
      await check();
      await page.close();
      console.log("Passed #41");
    }
    if (!process.argv[2] || process.argv[2] === "42") {
      let writes = 0;
      const { page, button, see, check } = await visit(
        "HR",
        "/operations",
        (p, r) => {
          if (p != "/operations/" && !p.startsWith("/operations/")) return;
          if (r.method() === "POST") {
            writes++;
            return {};
          }
          return {
            leave: [],
            staff: [],
            leaveTypes: [],
            routes: [],
            library: [],
            transport: [],
            inventory: [
              {
                id: 1,
                name: "Chalk",
                sku: "C",
                quantity: 3,
                reorder_level: 2,
                unit: "boxes",
              },
            ],
          };
        },
        320,
      );
      await button("Stock").click();
      await page.getByRole("searchbox").fill("chalk");
      await page.locator("summary").click();
      await page.fill("[name=quantity]", "2");
      page.once("dialog", (d) => d.accept());
      await button("Update stock").click();
      await see("Change saved.");
      assert.equal(writes, 1);
      assert.equal(await page.getByRole("searchbox").inputValue(), "chalk");
      await check();
      await page.close();
      console.log("Passed #42");
    }
    if (!process.argv[2] || process.argv[2] === "43") {
      const missing = await visit(null, "/lost", undefined, 320);
      await missing.see("Page not found");
      await missing.page
        .getByRole("link", { name: "Back to sign in" })
        .press("Enter");
      await missing.page.waitForURL("**/login");
      await missing.page.close();
      const expiry = await visit(
        "TEACHER",
        "/announcements",
        () => ({ statusCode: 401 }),
        390,
      );
      await expiry.page.waitForURL("**/login");
      assert.equal(
        await expiry.page.evaluate(() =>
          localStorage.getItem("school_access_token"),
        ),
        null,
      );
      await expiry.page.close();
      for (const width of [320, 390, 768, 1440]) {
        const { page, check } = await visit(
          "TEACHER",
          "/announcements",
          async (p) => {
            if (p === "/announcements/")
              await new Promise((resolve) => setTimeout(resolve, 250));
            return {
              results: [
                {
                  id: 1,
                  title: "Notice to all classes",
                  body: "School assembly at nine.",
                  read: false,
                  audience: "ALL",
                },
              ],
            };
          },
          width,
        );
        assert(
          await page.evaluate(
            () => matchMedia("(prefers-reduced-motion: reduce)").matches,
          ),
        );
        assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
        const summary = page.locator("summary");
        await summary.press("Enter");
        await page.getByText("School assembly at nine.").waitFor();
        console.log(
          "Notice layout shift",
          width,
          await page.evaluate(() => window.layoutShift),
        );
        await page.evaluate(
          () => (document.documentElement.style.fontSize = "200%"),
        );
        await check();
        await page.close();
      }
      const print = await visit(
        "STUDENT",
        "/scheduling",
        (p) =>
          p === "/timetable/1/"
            ? {
                results: [
                  {
                    id: 1,
                    weekday: 1,
                    start: "09:00",
                    end: "10:00",
                    subject: "Math",
                    teacher: "M",
                    room: "Hall",
                    class_id: 1,
                  },
                ],
                periods: [
                  {
                    id: 1,
                    label: "P1",
                    start: "09:00",
                    end: "10:00",
                    type: "TEACHING",
                  },
                ],
              }
            : { results: [{ id: 1, name: "First" }] },
        390,
      );
      await print.page.emulateMedia({ media: "print" });
      await print.page.locator(".timetable-cell").waitFor();
      assert((await print.page.pdf()).length > 1000);
      await print.page.close();
      const denied = await visit("STUDENT", "/operations", (p) =>
        p.endsWith("/portal/")
          ? { student: { class: "JS" }, attendance: { present: 0, late: 0 } }
          : undefined,
      );
      await denied.page.waitForURL("**/dashboard");
      await denied.page.close();
      console.log("Passed #43");
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
