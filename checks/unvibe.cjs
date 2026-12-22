const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    async function visit(role, route, api = () => undefined, width = 390) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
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
      await page.evaluate(() => document.fonts.ready);
      const check = async () => {
        assert.deepEqual(errors, []);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          width,
          route,
        );
      };

      if (process.env.NAGARI_CAPTURE) {
        fs.mkdirSync(process.env.NAGARI_CAPTURE, { recursive: true });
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

    const pairs = new Map(),
      issues = new Set();
    let primary = 0;
    const list = [{ id: 1, name: "First" }];
    const invoice = {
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
    };
    const assessment = {
      id: 1,
      title: "Quiz",
      class_name: "JSS 1",
      subject: "Math",
      term: "First",
      term_id: 3,
      max_score: 10,
    };
    const child = {
      id: 1,
      name: "Ada Obi",
      class: "JSS 1",
      admission_number: "F001",
      attendance: { present: 12, late: 2, absent: 0 },
      grades: [],
      invoices: [],
      library: [],
      calendar: [],
    };
    async function api(p) {
      if (p === "/practice/admin/sets/")
        return { sets: [], subjects: [], topics: [] };
      if (p === "/practice/weekly-plan/")
        return { suggestions: [], focus_topics: [], exam_dates: [] };
      if (p === "/practice/sets/")
        return {
          results: [
            {
              id: 1,
              title: "Fractions",
              kind: "PRACTICE",
              version: 1,
              subject: "Mathematics",
              question_count: 4,
            },
          ],
        };
      if (p === "/announcements/") {
        await new Promise((r) => setTimeout(r, 250));
        return {
          results: [
            {
              id: 1,
              title: "Parent meeting",
              audience: "ALL",
              body: "Join us at the library on Friday morning.",
            },
          ],
        };
      }
      if (p === "/attendance/review/")
        return {
          results: [
            {
              id: 1,
              student: "Ada Obi",
              admission_number: "F001",
              status: "PRESENT",
              method: "SCAN",
              date: "2026-10-14",
              notes: "",
            },
          ],
        };
      if (p === "/operations/")
        return {
          leave: [],
          library: [],
          inventory: [],
          routes: [],
          staff: [],
          leaveTypes: [],
          transport: [],
        };
      if (p === "/admissions/")
        return {
          sessions: list,
          terms: list,
          classes: list,
          students: [],
          subjects: [],
        };
      if (p === "/finance/invoices/") return { results: [invoice] };
      if (p === "/academics/assessments/") return { results: [assessment] };
      if (p.includes("roster"))
        return {
          assessment,
          roster: [
            {
              student_id: 1,
              name: "Ada Obi",
              admission_number: "F001",
              score: 0,
            },
          ],
        };
      if (p === "/family/portal/") return { children: [child] };
      if (p.endsWith("/portal/"))
        return {
          student: child,
          attendance: child.attendance,
          grades: [],
          library_loans: [],
          transport: null,
        };
      if (p === "/terms/" || p === "/classes/") return { results: list };
      if (p === "/timetable/1/")
        return {
          periods: [
            {
              id: 1,
              label: "Lesson 1",
              type: "TEACHING",
              start: "09:00",
              end: "09:50",
            },
          ],
          results: Array.from({ length: 5 }, (_, j) => ({
            id: j + 1,
            subject: "Mathematics",
            teacher: "Mrs Cole",
            room: "Hall",
            weekday: j + 1,
            class_id: 1,
            start: "09:00",
            end: "09:50",
          })),
        };
    }
    for (const [role, route] of [
      ["PRINCIPAL", "dashboard"],
      ["STUDENT", "practice"],
      ["PRINCIPAL", "practice/question-bank"],
      ["PRINCIPAL", "attendance/review"],
      ["STUDENT", "my-records"],
      [null, "signup"],
      [null, "missing"],
      ["PRINCIPAL", "admissions"],
      ["PRINCIPAL", "academics"],
      ["TEACHER", "attendance/scanner"],
      ["STUDENT", "scheduling"],
      ["ACCOUNTANT", "finance"],
      ["PARENT", "parent-portal"],
      ["HR", "operations"],
      ["TEACHER", "announcements"],
      ["STUDENT", "dashboard"],
      [null, "login"],
    ]) {
      for (const width of [390, 1440]) {
        const { page, check } = await visit(role, "/" + route, api, width);
        await check();
        const stats = await page.evaluate(() => {
          const problems = [],
            colors = [];
          const rgb = (c) =>
            c
              .match(/[\d.]+/g)
              .slice(0, 3)
              .map(Number);
          const hex = (c) =>
            rgb(c)
              .map((n) => n.toString(16).padStart(2, "0"))
              .join("");
          const lum = (c) =>
            rgb(c).reduce((a, b, i) => {
              let n = b / 255;
              return (
                a +
                [0.2126, 0.7152, 0.0722][i] *
                  (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
              );
            }, 0.05);
          let primary = 0;
          if (document.documentElement.scrollWidth > innerWidth)
            problems.push("overflow");
          if (!document.body.innerText.trim()) problems.push("blank");
          for (const e of document.querySelectorAll("body *")) {
            if (
              !e.offsetWidth ||
              !e.offsetHeight ||
              getComputedStyle(e).visibility === "hidden"
            )
              continue;
            const css = getComputedStyle(e),
              id = e.localName + "." + e.className;
            if (
              innerWidth === 390 &&
              e.matches("button,input,select,a,summary,textarea") &&
              (e.offsetHeight < 44 || e.offsetWidth < 44)
            )
              problems.push(
                "target " + id + " " + e.offsetWidth + "x" + e.offsetHeight,
              );
            if (
              ![...e.childNodes].some(
                (n) => n.nodeType === 3 && n.textContent.trim(),
              ) &&
              !e.matches("input,select,textarea")
            )
              continue;
            let bg = e;
            while (
              bg &&
              getComputedStyle(bg).backgroundColor === "rgba(0, 0, 0, 0)"
            )
              bg = bg.parentElement;
            const c = css.color,
              b = bg
                ? getComputedStyle(bg).backgroundColor
                : "rgb(255,255,255)",
              ratio = lum(c) / lum(b),
              r = Math.max(ratio, 1 / ratio);
            const key = hex(c) + "/" + hex(b);
            colors.push([key, +r.toFixed(2)]);
            if (key.includes("104638")) primary++;
            if (r < 4.5 && !e.matches(":disabled"))
              problems.push("contrast " + id + " " + key);
            if (parseFloat(css.fontSize) < 14)
              problems.push(
                "small " +
                  id +
                  " " +
                  e.parentElement.className +
                  " " +
                  css.fontSize +
                  " " +
                  e.innerText.slice(0, 20),
              );
          }
          return { problems, colors, primary };
        });
        primary += stats.primary;
        for (const row of stats.colors) pairs.set(...row);
        for (const problem of stats.problems)
          issues.add(route + " " + width + " " + problem);
        await page.close();
      }
    }
    console.log("Problems", Array.from(issues));
    console.log("Primary", primary, JSON.stringify(Object.fromEntries(pairs)));
    if (issues.size) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
