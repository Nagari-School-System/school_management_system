const { chromium } = require("playwright-core"),
  path = require("path"),
  fs = require("fs"),
  assert = require("assert");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const [i, [role, route, width]] of [
      ["SUPER_ADMIN", "login", 1440],
      ["SUPER_ADMIN", "dashboard", 1440],
      ["STUDENT", "dashboard", 1440],
      ["SUPER_ADMIN", "login", 390],
      ["SUPER_ADMIN", "dashboard", 390],
      ["STUDENT", "dashboard", 390],
      ["STUDENT", "dashboard", 320],
      ["SUPER_ADMIN", "login", 320],
      ["SUPER_ADMIN", "dashboard", 768],
      ["STUDENT", "dashboard", 390],
      ["SUPER_ADMIN", "dashboard", 320],
      ["STUDENT", "dashboard", 768],
    ].entries()) {
      const page = await browser.newPage({
        reducedMotion: "reduce",
        viewport: {
          width,
          height: width < 700 ? 844 : 960,
        },
      });
      await page.clock.setFixedTime(new Date("2026-10-14T07:15:00Z"));
      if (route !== "login")
        await page.addInitScript((role) => {
          localStorage.setItem(
            "school_user",
            JSON.stringify({
              username: "test",
              displayName: role === "STUDENT" ? "Amara Obi" : "Ayo Bello",
              role,
              profileId: 1,
            }),
          );
          localStorage.setItem("school_access_token", "synthetic");
          localStorage.setItem("school_refresh_token", "synthetic");
        }, role);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", async (r) => {
        const req = r.request(),
          p = new URL(req.url()).pathname;
        if (p.startsWith("/api/")) {
          if (p === "/api/token/") {
            if (req.postDataJSON().username === "success")
              return r.fulfill({
                json: {
                  user: {
                    username: "success",
                    full_name: "Test",
                    role: "SUPER_ADMIN",
                    mfa_pending: true,
                  },
                  access: "test",
                  refresh: "test",
                },
              });
            assert.equal(req.postDataJSON().otp, "012345");
            await new Promise((resolve) => setTimeout(resolve, 250));
            return r.fulfill({
              status: 401,
              json: { detail: "Invalid credentials" },
            });
          }
          if (i === 9)
            return r.fulfill({
              json: {
                results: [],
                student: { class: "JSS 1B" },
                attendance: { present: 0, late: 0 },
              },
            });
          if (i === 10) return r.fulfill({ status: 503, json: {} });
          if(p.endsWith("/operations/")) return r.fulfill({json:{leave:[]}});
          let json = { results: [] };
          if (p.endsWith("/terms/"))
            json.results = [{ id: 1, name: "First term" }];
          if (p.endsWith("/announcements/"))
            json.results = [
              {
                id: 1,
                title: "Science fair on Friday",
                body: "Bring your project to the assembly hall by 9 am. Families are welcome from noon.",
              },
              {
                id: 2,
                title: "Library hours extended",
                body: "The library now stays open until 4 pm on weekdays.",
              },
              {
                id: 3,
                title: "Inter-house sports practice",
                body: "Meet on the field after the last lesson on Thursday.",
              },
            ];
          if (p.endsWith("/invoices/"))
            json.results = [{ balance: "24500", due_date: "2026-10-30" }];
          if (p.endsWith("/timetable/1/"))
            json.results = [
              "Mathematics",
              "English language",
              "Basic science",
              "Social studies",
            ].map((subject, j) => ({
              id: j + 1,
              weekday: 3,
              start: String(8 + j).padStart(2, "0") + ":00",
              end: String(8 + j).padStart(2, "0") + ":50",
              subject,
              teacher: ["Mrs Cole", "Mr Ojo", "Ms Musa", "Mr Okoro"][j],
              room: j === 2 ? "Science lab" : "Room 12",
            }));
          if (p.endsWith("/admissions/"))
            json = {
              students: [],
              classes: [],
              sessions: [],
              terms: [],
              subjects: [],
            };
          if (p.endsWith("/portal/"))
            json = {
              student: {
                name: "Test",
                class: "JSS 1B",
                admission_number: "NG-1042",
              },
              attendance: { present: 8, absent: 0, late: 1, excused: 0 },
            };
          return r.fulfill({ json });
        }
        if (!req.url().startsWith("http://localhost:4444/")) return r.abort();
        const file = path.join(
          process.cwd(),
          "frontend",
          "dist",
          req.resourceType() === "document" ? "index.html" : p,
        );
        if (fs.existsSync(file)) return r.fulfill({ path: file });
        return r.abort();
      });
      await page.goto("http://localhost:4444/" + route);
      await page.waitForTimeout(350);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      const short = await page.evaluate(() =>
        Array.from(document.querySelectorAll("button,a,input,select"))
          .filter(
            (a) =>
              a.offsetHeight && (a.offsetHeight < 44 || a.offsetWidth < 44),
          )
          .map((a) => a.className),
      );
      assert.deepEqual(short, []);
      console.log(i, route, width);
      await page.screenshot({
        fullPage: true,
        path: path.join(
          process.env.TEMP || process.env.TMPDIR || "/tmp",
          "redesign" + i + ".png",
        ),
      });
      if (route === "login") {
        const help = page.getByRole("button", { name: "Need help?" });
        await help.press("Enter");
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
        assert(await help.evaluate((e) => e === document.activeElement));
        await page.fill("#username", "synthetic");
        await page.fill("#password", "example");
        await page.getByLabel("Show password").click();
        assert.equal(
          await page.locator("#password").getAttribute("type"),
          "text",
        );
        await page.fill("#otp", "012345");
        await page.locator("#otp").press("Enter");
        await page.locator("button[aria-busy=true]:disabled").waitFor();
        await page.getByRole("alert").waitFor();
        assert.equal(await page.inputValue("#username"), "synthetic");
        assert(await page.locator("button[type=submit]").isEnabled());
        await page.fill("#username", "success");
        await page.fill("#otp", "");
        await page.locator("button[type=submit]").click();
        await page.getByText(/Authenticator setup pending/).waitFor();
      } else if (i === 9)
        await page.getByText("No term is available.").waitFor();
      else if (i === 10) await page.getByText("Retry notices").waitFor();
      else if (role === "STUDENT") {
        await page.getByText("₦24,500").waitFor({ state: "attached" });
        assert.equal(await page.locator("tbody tr").count(), 4);
      } else await page.getByText("Science fair on Friday").waitFor();
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
