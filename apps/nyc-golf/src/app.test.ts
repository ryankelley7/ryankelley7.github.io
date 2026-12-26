// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type AppEnv } from "./app";
import { COURSES, type Course } from "./courses";
import { initials, logoOf, logoTile } from "./logos";
import { CORRUPT_PREFIX, RECORD_KEY } from "./record";
import { MemoryStorage } from "./test-helpers";
import { ORIGIN_KEY } from "./trips";

// 17 December 2026, 9:30 in the morning, local time.
const NOW = new Date(2026, 11, 17, 9, 30);

// The page reaches storage only through the store module, which gets it from AppEnv. In these tests
// any use of the browser's own localStorage throws and is counted, so code that goes around the
// store fails them even if it catches the error.
const directUse = vi.fn((): never => {
  throw new Error("The page used localStorage directly instead of going through src/record.ts.");
});
beforeAll(() => {
  const traps = { get: directUse, set: directUse, has: directUse, ownKeys: directUse, deleteProperty: directUse };
  vi.stubGlobal("localStorage", new Proxy({}, traps));
});
afterEach(() => {
  expect(directUse).not.toHaveBeenCalled();
});
afterAll(() => {
  vi.unstubAllGlobals();
});

function setup(options: { wide?: boolean; saved?: unknown; storage?: MemoryStorage } = {}) {
  const storage = options.storage ?? new MemoryStorage();
  if (options.saved !== undefined) {
    storage.setItem(RECORD_KEY, typeof options.saved === "string" ? options.saved : JSON.stringify(options.saved));
  }
  let wide = options.wide ?? false;
  const layoutListeners: (() => void)[] = [];
  const env = {
    storage: () => storage,
    now: () => NOW,
    confirm: vi.fn<(message: string) => boolean>(() => true),
    alert: vi.fn<(message: string) => void>(),
    download: vi.fn<(filename: string, text: string) => void>(),
    loadDrives: vi.fn<(zip: string) => Promise<unknown>>(() => Promise.reject(new Error("No file."))),
    wide: {
      get matches() {
        return wide;
      },
      addEventListener: (_type: "change", listener: () => void) => void layoutListeners.push(listener),
    },
  } satisfies AppEnv;
  document.body.innerHTML = '<main id="app"></main>';
  const root = document.getElementById("app") as HTMLElement;
  const app = mountApp(root, env);

  const all = <T extends Element = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const one = <T extends Element = HTMLElement>(selector: string) => {
    const el = root.querySelector<T>(selector);
    if (!el) throw new Error(`Nothing matches ${selector}`);
    return el;
  };
  const byText = (selector: string, text: string) => {
    const el = all(selector).find((candidate) => candidate.textContent?.trim() === text);
    if (!el) throw new Error(`No ${selector} reads "${text}"`);
    return el;
  };
  const toggleFor = (name: string) => {
    const el = all("button.toggle").find((b) => b.getAttribute("aria-label")?.endsWith(`: ${name}`));
    if (!el) throw new Error(`No toggle for ${name}`);
    return el;
  };
  const listed = () => all("button.name").map((b) => b.textContent);
  const count = () => one('[data-part="count"]').textContent;
  const saved = () => JSON.parse(storage.getItem(RECORD_KEY) ?? "null");
  const search = (text: string) => {
    const input = one<HTMLInputElement>("#search");
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const logRound = (values: { date?: string; score?: string; notes?: string }) => {
    const form = one<HTMLFormElement>("form.round-form");
    for (const [name, value] of Object.entries(values)) {
      (form.querySelector(`[name="${name}"]`) as HTMLInputElement).value = value;
    }
    (form.querySelector('button[type="submit"]') as HTMLButtonElement).click();
  };
  const importText = async (text: string) => {
    const input = one<HTMLInputElement>('[data-part="import-file"]');
    Object.defineProperty(input, "files", { value: [new File([text], "record.json")], configurable: true });
    input.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(env.confirm.mock.calls.length + env.alert.mock.calls.length).toBeGreaterThan(0));
  };
  const setWide = (next: boolean) => {
    wide = next;
    layoutListeners.forEach((listener) => listener());
  };
  return { root, app, env, storage, all, one, byText, toggleFor, listed, count, saved, search, logRound, importText, setWide };
}

const round = (date: string, score: number | null = 90, notes = "") => ({ date, score, notes });
// Every round is saved with an id.
const anId = expect.stringMatching(/^[0-9a-f]{32}$/);

describe("page text", () => {
  it("keeps the prototype's intro, storage notice and data sources, and says how to mark and open a course", () => {
    const { root } = setup();
    const text = root.textContent ?? "";
    expect(text).toContain("The top 50 golf courses anyone can book within 2 hours of Grand Central");
    expect(text).toContain("Tap Mark played once you've played a course. Tap a course name for details and to log rounds.");
    expect(text).not.toContain("Click");
    expect(text).toContain("Your record is saved in this browser.");
    expect(text).toContain("Before booking, check each course's residency rules and current status.");
    expect(text).toContain("Drive times are estimates for leaving between 8 and 10 AM, not live traffic");
  });

  it("says below the data sources that the logos belong to their owners", () => {
    const notes = setup().all("footer p").map((p) => p.textContent);
    expect(notes.at(-1)).toBe("Course logos belong to their owners. This site isn't affiliated with any course.");
    expect(notes.at(-2)).toContain("Drive times are estimates");
  });
});

describe("course list", () => {
  it("lists the top 50 as cards on a phone, with a count", () => {
    const { all, count } = setup();
    expect(all("li.card")).toHaveLength(50);
    expect(count()).toBe("50 of 50 courses");
  });

  it("shows logo, name, town, access type, rank, drive, cost, yards, slope, record and toggle on each card", () => {
    const { one } = setup({ saved: { version: 1, courses: { "bethpage-black": { played: true, rounds: [round("2026-10-01", 88)] } } } });
    const card = one("li.card");
    expect(card.querySelector("button.toggle")?.textContent).toBe("✓ Played");
    expect(card.querySelector(".logo")?.innerHTML).toBe(logoTile(document, COURSES[0] as Course).outerHTML);
    expect(card.querySelector(".name")?.textContent).toBe("Bethpage Black");
    expect([...card.querySelectorAll(".card-title .town")].map((line) => line.textContent)).toEqual(["Farmingdale, NY", "State park"]);
    expect(card.querySelector(".rank")?.textContent).toBe("No. Rank 1");
    expect(card.querySelector('.rank [aria-hidden="true"]')?.textContent).toBe("No. ");
    expect([...card.querySelectorAll(".card-meta div")].map((d) => d.textContent)).toEqual([
      "Drive53m",
      "All-in$116golf $85",
      "Yards7,465",
      "Slope155",
    ]);
    expect(card.querySelector(".record")?.textContent).toBe("1 rd · best 88");
  });

  it("works out stats over the top 50, ignoring filters", () => {
    const { one, all, byText } = setup({
      saved: {
        version: 1,
        courses: {
          "bethpage-black": { played: true, rounds: [round("2026-10-01"), round("2026-10-02")] },
          "great-river": { played: true, rounds: [] },
          "hominy-hill": { played: true, rounds: [round("2026-10-03")] },
        },
      },
    });
    byText("button.chip", "Still to play").click();
    expect(one("h2").textContent).toBe("3 of 50 played 6% of the list");
    const stats = all('[data-part="stats"] div').map((stat) => [...stat.children].map((line) => line.textContent));
    expect(stats).toEqual([
      ["Top 10", "2 of 10"],
      ["Top 25", "3 of 25"],
      ["Rounds logged", "3"],
      ["Closest unplayed", "Bally's Golf Links at Ferry Point", "Bronx, NY, 28m"],
    ]);
  });

  it("says All done when all 50 are played", () => {
    const { one } = setup({ saved: { version: 1, courses: Object.fromEntries(COURSES.map((c) => [c.id, { played: true }])) } });
    expect(one('[data-part="stats"]').textContent).toContain("Closest unplayedAll done");
  });

  it("orders region chips after All by best rank, each with its colour and played/total", () => {
    const { all } = setup({ saved: { version: 1, courses: { "harbor-links": { played: true } } } });
    expect(all('[data-action="region"]').map((b) => b.textContent)).toEqual([
      "All regions",
      "Long Island 1/10",
      "New Jersey 0/19",
      "Connecticut 0/8",
      "NYC 0/1",
      "Hudson Valley 0/10",
      "Pennsylvania 0/2",
    ]);
    expect(all('[data-action="region"] .dot').map((dot) => dot.getAttribute("style"))).toEqual(
      ["accent", "region-long-island", "region-new-jersey", "region-connecticut", "region-nyc", "region-hudson-valley", "region-pennsylvania"].map(
        (name) => `background: var(--${name})`,
      ),
    );
  });

  it("combines the status filter, region filter and search, and chips report which is selected", () => {
    const { byText, listed, count, search } = setup({ saved: { version: 1, courses: { "bethpage-black": { played: true } } } });
    const todo = byText("button.chip", "Still to play");
    todo.click();
    expect(byText("button.chip", "Still to play").getAttribute("aria-pressed")).toBe("true");
    expect(byText('[data-action="status"]', "All").getAttribute("aria-pressed")).toBe("false");
    byText("button.chip", "Long Island 1/10").click();
    search("beth");
    expect(listed()).toEqual(["Bethpage Red"]);
    expect(count()).toBe("1 of 50 courses · 3 more past the top 50");
  });

  it("finds Bally's from a curly apostrophe, ignores a trailing space, and can list nothing", () => {
    const { listed, count, search } = setup();
    search("Bally’s ");
    expect(listed()).toEqual(["Bally's Golf Links at Ferry Point"]);
    search("no such course");
    expect(listed()).toEqual([]);
    expect(count()).toBe("0 of 50 courses");
  });

  it("shows the record summary: rounds and best score, Played, or nothing", () => {
    const { all } = setup({
      saved: {
        version: 1,
        courses: {
          "bethpage-black": { played: true, rounds: [round("2026-10-01", 92), round("2026-10-02", 84)] },
          ballyowen: { played: true, rounds: [] },
        },
      },
    });
    const records = all("li.card").slice(0, 3).map((card) => card.querySelector(".record")?.textContent ?? "");
    expect(records).toEqual(["2 rds · best 84", "Played", ""]);
  });
});

describe("the top 50 and the rest", () => {
  it("opens on the top 50, and lists every course when asked, with a dash for a rank it does not have", () => {
    const { byText, listed, count, search, one } = setup();
    expect(byText("button.chip", "Top 50").getAttribute("aria-pressed")).toBe("true");
    search("kissena");
    expect(listed()).toEqual([]);
    expect(count()).toBe("0 of 50 courses · 1 more past the top 50");
    byText("button.chip", "All 205 courses").click();
    expect(listed()).toEqual(["Kissena"]);
    expect(count()).toBe("1 of 205 courses");
    expect(one("li.card .rank").textContent).toBe("–Not in the top 50");
  });

  it("counts a course past the top 50 in the rounds, and beside the 50 instead of in it", () => {
    const { one, all, byText } = setup({
      saved: { version: 1, courses: { "royce-brook": { played: true, rounds: [round("2026-10-01")] }, ballyowen: { played: true, rounds: [] } } },
    });
    expect(one("h2").textContent).toBe("1 of 50 played 2% of the list");
    expect(all('[data-part="stats"] div')[2]?.textContent).toBe("Rounds logged11 course played past the top 50");
    expect(all('[data-part="wall"] li')).toHaveLength(50);
    byText("button.chip", "All 205 courses").click();
    byText("button.chip", "Played").click();
    expect(all("button.name").map((b) => b.textContent)).toEqual(["Ballyowen", "Royce Brook"]);
    expect(byText("button.chip", "New Jersey 2/86")).toBeDefined();
  });

  it("closes a course past the top 50 when going back to it", () => {
    const { byText, all } = setup();
    byText("button.chip", "All 205 courses").click();
    byText("button.name", "Kissena").click();
    expect(all(".details")).toHaveLength(1);
    byText("button.chip", "Top 50").click();
    expect(all(".details")).toHaveLength(0);
  });
});

describe("drives and costs", () => {
  const metaOf = (page: ReturnType<typeof setup>, name: string) =>
    [...(page.byText("button.name", name).closest("li")?.querySelectorAll(".card-meta div") ?? [])].map((div) => div.textContent);
  const table = (minutes: number) => Object.fromEntries(COURSES.map(({ id }) => [id, [minutes, minutes - 5, 28, 0]]));
  const useZip = (page: ReturnType<typeof setup>, zip: string) => {
    page.one<HTMLInputElement>("#zip").value = zip;
    page.byText("button", "Use ZIP").click();
  };
  const note = (page: ReturnType<typeof setup>) => page.one('[data-part="origin-note"]').textContent;
  const from = (page: ReturnType<typeof setup>) => page.one('[data-part="origin"]').textContent;
  const choose = (page: ReturnType<typeof setup>, selector: string, value: string) => {
    const select = page.one<HTMLSelectElement>(selector);
    select.value = value;
    select.dispatchEvent(new Event("change"));
  };

  it("change with the day", () => {
    const page = setup();
    expect(metaOf(page, "Bethpage Black")[0]).toBe("Drive53m");
    page.byText("button.chip", "Sunday").click();
    expect(metaOf(page, "Bethpage Black")[0]).toBe("Drive49m");
    expect(page.byText("button.chip", "Sunday").getAttribute("aria-pressed")).toBe("true");
  });

  it("say when a price is not published, or is not the course's own", () => {
    const page = setup();
    expect(metaOf(page, "Ballyowen")[1]).toBe("All-inPrice not published");
    expect(metaOf(page, "Great River")[1]).toBe("All-in$171golf $130, unofficial price");
    expect(metaOf(page, "Yale Golf Course")[1]).toBe("All-in$394golf $350, older price");
    page.byText("button.chip", "All 205 courses").click();
    expect(metaOf(page, "Montauk Downs").slice(0, 2)).toEqual(["Drive–", "All-in–golf $58"]);
  });

  it("break the cost down in the details, and name what is not known", () => {
    const page = setup();
    page.byText("button.name", "Bethpage Red").click();
    const text = page.one(".details").textContent ?? "";
    expect(text).toContain("Golf$53 walking, $75 with a cartNYS resident rate. Non-NYS residents pay $100");
    expect(text).toContain("Getting there$22.42 tolls, $8.82 gas, round trip");
    expect(text).toContain("All-in$84 on your own · $69 each for two sharing the drive · $61 each for four");
    expect(text).toContain("Checked December 25, 2026.");
    expect(text).toContain("Not foundSingles policy. Ask the course.");
    page.byText("button.name", "Ballyowen").click();
    expect(page.one(".details").textContent).toContain("GolfPrice not published");
    expect(page.one(".details").textContent).not.toContain("on your own");
  });

  it("have limits, and the count says how many courses have no cost to compare", () => {
    const page = setup();
    choose(page, "#max-cost", "100");
    expect(page.all("li.card").every((card) => /All-in\$\d+/.test(card.textContent ?? ""))).toBe(true);
    expect(page.count()).toMatch(/^\d+ of 50 courses · 16 more with no all-in cost$/);
    choose(page, "#max-cost", "");
    choose(page, "#max-drive", "60");
    expect(page.listed()).toContain("Bethpage Black");
    expect(page.listed()).not.toContain("Ballyowen");
    expect(page.count()).toMatch(/^\d+ of 50 courses$/);
  });

  it("start from a ZIP code, which is remembered, and go back to Grand Central", async () => {
    const page = setup();
    page.env.loadDrives.mockResolvedValue(table(33));
    useZip(page, "11222");
    expect(note(page)).toBe("Loading drives from 11222…");
    await vi.waitFor(() => expect(from(page)).toBe("11222"));
    expect(page.env.loadDrives).toHaveBeenCalledWith("11222");
    expect(note(page)).toBe("");
    // 28 miles is a gallon, and there are no tolls.
    expect(metaOf(page, "Bethpage Black").slice(0, 2)).toEqual(["Drive33m", "All-in$89golf $85"]);
    page.byText("button.name", "Bethpage Black").click();
    expect(page.one(".details").textContent).toContain("About 33m on Saturday, 28m on Sunday from 11222");
    expect(page.storage.getItem(ORIGIN_KEY)).toBe("11222");
    page.byText("button", "Use Grand Central").click();
    expect(from(page)).toBe("Grand Central");
    expect(metaOf(page, "Bethpage Black")[0]).toBe("Drive53m");
    expect(page.storage.getItem(ORIGIN_KEY)).toBeNull();
    expect(page.one('[data-part="grand-central"]').hidden).toBe(true);
  });

  it("change the intro with the starting point, and count what is within 2 hours of it on the chosen day", async () => {
    const page = setup();
    const intro = () => page.one(".intro").textContent;
    const fromGrandCentral = intro();
    expect(fromGrandCentral).toContain("anyone can book within 2 hours of Grand Central, ranked");
    // Bethpage Black is 2 hours and 1 minute away on Saturday, and 5 minutes less on Sunday.
    page.env.loadDrives.mockResolvedValue({ ...table(120), "bethpage-black": [121, 116, 28, 0] });
    useZip(page, "11222");
    await vi.waitFor(() => expect(intro()).toContain("anyone can book around New York, 49 of them within 2 hours of 11222, ranked"));
    page.byText("button.chip", "Sunday").click();
    expect(intro()).toContain("around New York, all within 2 hours of 11222, ranked");
    page.byText("button", "Use Grand Central").click();
    expect(intro()).toBe(fromGrandCentral);
  });

  it("refuse a ZIP code outside the city, and keep what is shown when a file cannot be had or read", async () => {
    const page = setup();
    useZip(page, "07030");
    expect(note(page)).toBe("Only New York City ZIP codes have estimates.");
    expect(page.env.loadDrives).not.toHaveBeenCalled();
    for (const answer of [Promise.reject(new Error("404")), Promise.resolve({ ballyowen: [1, 2, 3, 4] })]) {
      page.env.loadDrives.mockReturnValueOnce(answer);
      useZip(page, "11222");
      await vi.waitFor(() => expect(note(page)).toBe("The drives from 11222 could not be loaded, so these start from Grand Central. Try again later."));
      expect(metaOf(page, "Bethpage Black")[0]).toBe("Drive53m");
    }
    expect(page.storage.getItem(ORIGIN_KEY)).toBeNull();
  });

  it("follow only the last choice when an earlier file arrives late", async () => {
    const page = setup();
    let arrive: (data: unknown) => void = () => undefined;
    page.env.loadDrives.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve))).mockResolvedValueOnce(table(44));
    useZip(page, "11222");
    useZip(page, "10025");
    await vi.waitFor(() => expect(from(page)).toBe("10025"));
    arrive(table(33));
    await new Promise((resolve) => setTimeout(resolve));
    expect([from(page), metaOf(page, "Bethpage Black")[0]]).toEqual(["10025", "Drive44m"]);
  });

  it("forget a ZIP code on its way when Grand Central or a ZIP code outside the city is chosen", async () => {
    for (const next of ["", "07030"]) {
      const page = setup();
      let arrive: (data: unknown) => void = () => undefined;
      page.env.loadDrives.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
      useZip(page, "11222");
      expect(page.one('[data-part="grand-central"]').hidden).toBe(false);
      if (next) useZip(page, next);
      else page.byText("button", "Use Grand Central").click();
      const said = note(page);
      arrive(table(33));
      await new Promise((resolve) => setTimeout(resolve));
      expect([from(page), note(page), page.storage.getItem(ORIGIN_KEY)]).toEqual(["Grand Central", said, null]);
      expect(page.one('[data-part="grand-central"]').hidden).toBe(true);
    }
  });

  it("follow another tab back to Grand Central while a file is on its way", async () => {
    const page = setup();
    let arrive: (data: unknown) => void = () => undefined;
    page.env.loadDrives.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    page.storage.setItem(ORIGIN_KEY, "11222");
    window.dispatchEvent(new StorageEvent("storage", { key: ORIGIN_KEY }));
    page.storage.removeItem(ORIGIN_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: ORIGIN_KEY }));
    arrive(table(33));
    await new Promise((resolve) => setTimeout(resolve));
    expect(from(page)).toBe("Grand Central");
  });

  it("start from the saved ZIP code on the next visit, and follow another tab's choice", async () => {
    const storage = new MemoryStorage();
    storage.setItem(ORIGIN_KEY, "11222");
    const page = setup({ storage });
    expect(note(page)).toBe("Loading drives from 11222…");
    await vi.waitFor(() => expect(note(page)).toContain("could not be loaded"));
    expect(storage.getItem(ORIGIN_KEY)).toBe("11222");
    // A saved ZIP code that cannot be had can still be given up.
    page.byText("button", "Use Grand Central").click();
    expect(storage.getItem(ORIGIN_KEY)).toBeNull();
    page.env.loadDrives.mockResolvedValue(table(33));
    storage.setItem(ORIGIN_KEY, "10025");
    window.dispatchEvent(new StorageEvent("storage", { key: ORIGIN_KEY }));
    await vi.waitFor(() => expect(from(page)).toBe("10025"));
    storage.removeItem(ORIGIN_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: ORIGIN_KEY }));
    expect(from(page)).toBe("Grand Central");
  });
});

describe("sorting on a phone", () => {
  it("uses a select with seven options and a direction button that names the direction", () => {
    const { one, all, listed } = setup();
    expect(one('[data-part="sort-bar"]').hidden).toBe(false);
    expect(all("#sort option").map((o) => o.textContent)).toEqual(["Rank", "Name", "Drive time", "All-in cost", "Yards", "Slope", "Your record"]);
    const dir = one<HTMLButtonElement>(".sort-dir");
    expect(dir.textContent).toBe("↑ Ascending");
    expect(dir.querySelector('[aria-hidden="true"]')?.textContent).toBe("↑");
    const select = one<HTMLSelectElement>("#sort");
    select.value = "slope";
    select.dispatchEvent(new Event("change"));
    expect(listed().slice(0, 2)).toEqual(["Old Bridge", "Hendricks Field"]);
    expect(listed().slice(-3)).toEqual(["Monster at Resorts World Catskills", "Mountain View", "The VUE"]);
    dir.click();
    expect(dir.textContent).toBe("↓ Descending");
    expect(listed()[0]).toBe("Bethpage Black");
    expect(listed().slice(-3)).toEqual(["Monster at Resorts World Catskills", "Mountain View", "The VUE"]);
    select.value = "name";
    select.dispatchEvent(new Event("change"));
    expect(dir.textContent).toBe("↑ Ascending");
  });
});

describe("table at 768px and wider", () => {
  it("shows a table with sortable headers; the active one reports its direction", () => {
    const { one, all, listed, byText } = setup({ wide: true });
    expect(one('[data-part="sort-bar"]').hidden).toBe(true);
    expect(all("tr.course")).toHaveLength(50);
    expect(all("th button.sort").map((b) => b.textContent?.trim())).toEqual([
      "Rank ↑",
      "Course",
      "Drive",
      "All-in",
      "Yards",
      "Slope",
      "Your record",
    ]);
    expect(one("th[aria-sort]").textContent?.trim()).toBe("Rank ↑");
    expect(one("th[aria-sort]").getAttribute("aria-sort")).toBe("ascending");
    byText("th button.sort", "Course").click();
    expect(one("th[aria-sort]").textContent?.trim()).toBe("Course ↑");
    expect(listed()[0]).toBe("Bally's Golf Links at Ferry Point");
    byText("th button.sort", "Course ↑").click();
    expect(one("th[aria-sort]").getAttribute("aria-sort")).toBe("descending");
    expect(one("th[aria-sort]").textContent?.trim()).toBe("Course ↓");
    expect(listed()[0]).toBe("Yale Golf Course");
  });

  it("shows the logo beside the name, the town and access under it, and the toggle at the end of the row", () => {
    const { one } = setup({ wide: true });
    const cells = [...one("tr.course").children];
    expect(cells[1]?.tagName).toBe("TH");
    expect(cells[1]?.getAttribute("scope")).toBe("row");
    expect(cells[1]?.querySelector(".logo + div button.name")?.textContent).toBe("Bethpage Black");
    expect(cells[1]?.querySelector(".logo")?.innerHTML).toBe(logoTile(document, COURSES[0] as Course).outerHTML);
    expect(cells[1]?.querySelector(".town")?.textContent).toBe("Farmingdale, NY · State park");
    expect(cells.at(-1)?.querySelector("button.toggle:last-child")?.textContent).toBe("Mark played");
  });

  it("keeps focus on a header button after sorting", () => {
    const { byText } = setup({ wide: true });
    const drive = byText("th button.sort", "Drive");
    drive.focus();
    drive.click();
    expect((document.activeElement as HTMLElement).dataset.focus).toBe("sort:drive");
  });

  it("switches between cards and the table as the width crosses 768px", () => {
    const { all, one, setWide, byText } = setup();
    byText("button.name", "Ballyowen").click();
    setWide(true);
    expect(all("li.card")).toHaveLength(0);
    expect(all("tr.course")).toHaveLength(50);
    expect(one("tr.detail").textContent).toContain("crystalgolfresort.com/golf/courses/ballyowen");
    expect(byText("button.name", "Ballyowen").closest("tr")?.nextElementSibling).toBe(one("tr.detail"));
    setWide(false);
    expect(all("li.card")).toHaveLength(50);
  });
});

describe("course details", () => {
  it("opens below the course name and closes on a second tap, one course at a time", () => {
    const { byText, one, all } = setup();
    const name = byText("button.name", "Bethpage Black");
    expect(name.getAttribute("aria-expanded")).toBe("false");
    name.click();
    const opened = byText("button.name", "Bethpage Black");
    expect(opened.getAttribute("aria-expanded")).toBe("true");
    const details = one(`#${opened.getAttribute("aria-controls")}`);
    expect(opened.closest("li.card")?.contains(details)).toBe(true);
    const text = details.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text).toContain("RankingsGolfweek NY #1");
    expect(text).toContain("Back tees7,465 yds · slope 155");
    expect(text).toContain("DriveAbout 53m on Saturday, 49m on Sunday from Grand Central · 69 mi round trip");
    expect(text).toContain("AccessState park · 18 holes");
    expect(text).toContain("No rounds logged yet.");
    const site = "parks.ny.gov/visit/golf-courses/bethpage-state-park-golf-courses";
    expect(one<HTMLAnchorElement>('[data-focus="site"]').href).toBe(`https://${site}`);
    expect(one('[data-focus="site"]').textContent).toBe(site);

    byText("button.name", "Ballyowen").click();
    expect(all(".details")).toHaveLength(1);
    expect(byText("button.name", "Bethpage Black").getAttribute("aria-expanded")).toBe("false");
    byText("button.name", "Ballyowen").click();
    expect(all(".details")).toHaveLength(0);
  });

  it("shows a note when the course has one, and a dash for missing yardage", () => {
    const { byText, one } = setup();
    byText("button.name", "West Point").click();
    expect(one(".details").textContent).toContain("Army course, open to the public");
    byText("button.name", "The VUE").click();
    expect(one(".details").textContent?.replace(/\s+/g, " ")).toContain("Back tees–");
  });

  it("lists rounds newest first, same-date rounds most recently logged first", () => {
    const { byText, all } = setup({
      saved: {
        version: 1,
        courses: {
          ballyowen: {
            played: true,
            rounds: [round("2026-09-01", 95, "first"), round("2026-10-05", null, "second"), round("2026-09-01", 91, "third")],
          },
        },
      },
    });
    byText("button.name", "Ballyowen").click();
    const rows = all(".rounds li").map((li) => [...li.querySelectorAll("span")].map((s) => s.textContent));
    expect(rows).toEqual([
      ["–", "2026-10-05", "second"],
      ["91", "2026-09-01", "third"],
      ["95", "2026-09-01", "first"],
    ]);
    expect(all(".rounds .del").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Delete round on 2026-10-05",
      "Delete round on 2026-09-01",
      "Delete round on 2026-09-01",
    ]);
  });
});

describe("logging a round", () => {
  it("defaults the date to today, saves the round, marks the course played and resets the form", () => {
    const { byText, one, logRound, saved, toggleFor } = setup();
    byText("button.name", "Ballyowen").click();
    expect(one<HTMLInputElement>('[name="date"]').value).toBe("2026-12-17");
    logRound({ date: "2026-10-12", score: " 84 ", notes: "  Blue tees " });
    expect(saved().courses.ballyowen).toEqual({ played: true, rounds: [{ id: anId, date: "2026-10-12", score: 84, notes: "Blue tees" }] });
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    expect(byText("button.name", "Ballyowen").getAttribute("aria-expanded")).toBe("true");
    expect(one<HTMLInputElement>('[name="date"]').value).toBe("2026-12-17");
    expect(one<HTMLInputElement>('[name="score"]').value).toBe("");
    expect(one<HTMLInputElement>('[name="notes"]').value).toBe("");
    expect(one(".rounds").textContent).toContain("Blue tees");
  });

  it("saves a round with no score", () => {
    const { byText, logRound, saved } = setup();
    byText("button.name", "Ballyowen").click();
    logRound({ score: "" });
    expect(saved().courses.ballyowen.rounds).toEqual([{ id: anId, date: "2026-12-17", score: null, notes: "" }]);
  });

  it.each([
    ["17", "the score must be a whole number from 18 to 200"],
    ["201", "the score must be a whole number from 18 to 200"],
    ["85.5", "the score must be a whole number from 18 to 200"],
    ["eighty", "the score must be a whole number from 18 to 200"],
  ])("rejects a score of %s with a message and saves nothing", (score, message) => {
    const { byText, one, logRound, storage } = setup();
    byText("button.name", "Ballyowen").click();
    logRound({ score, notes: "keep me" });
    expect(one(".form-error").textContent).toBe(`Round not saved: ${message}.`);
    expect(one(".form-error").getAttribute("role")).toBe("alert");
    expect(storage.getItem(RECORD_KEY)).toBeNull();
    expect(one<HTMLInputElement>('[name="notes"]').value).toBe("keep me");
  });

  it("rejects a missing date", () => {
    const { byText, one, logRound, storage } = setup();
    byText("button.name", "Ballyowen").click();
    logRound({ date: "" });
    expect(one(".form-error").textContent).toBe("Round not saved: the date is missing.");
    expect(storage.getItem(RECORD_KEY)).toBeNull();
  });

  it("keeps a course listed and counted while open, even under Still to play", () => {
    const { byText, listed, count, logRound } = setup();
    byText("button.chip", "Still to play").click();
    byText("button.name", "Ballyowen").click();
    logRound({ score: "90" });
    expect(listed()).toContain("Ballyowen");
    expect(count()).toBe("50 of 50 courses");
    byText("button.name", "Ballyowen").click();
    expect(listed()).not.toContain("Ballyowen");
    expect(count()).toBe("49 of 50 courses");
  });

  it("keeps typed values when another tab's change re-renders the list", () => {
    const { byText, one, storage } = setup();
    byText("button.name", "Ballyowen").click();
    one<HTMLInputElement>('[name="notes"]').value = "half typed";
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: { "rock-spring": { played: true } } }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(one<HTMLInputElement>('[name="notes"]').value).toBe("half typed");
  });
});

describe("open course and filters", () => {
  it("stays open after toggling, and closes when a filter change hides it", () => {
    const { byText, toggleFor, listed, all, search } = setup();
    byText("button.chip", "Still to play").click();
    byText("button.name", "Rock Spring").click();
    toggleFor("Rock Spring").click();
    expect(listed()).toContain("Rock Spring");
    expect(all(".details")).toHaveLength(1);
    search("rock spring");
    expect(listed()).toEqual([]);
    expect(all(".details")).toHaveLength(0);
  });

  it.each([
    ["status", "Played"],
    ["region", "NYC 0/1"],
  ])("closes when a new %s filter hides it", (_, chip) => {
    const { byText, all, listed } = setup();
    byText("button.name", "Rock Spring").click();
    byText("button.chip", chip).click();
    expect(listed()).not.toContain("Rock Spring");
    expect(all(".details")).toHaveLength(0);
  });

  it("stays open when the selected chip is tapped again, since the filter has not changed", () => {
    const { byText, all, toggleFor } = setup();
    byText("button.chip", "Still to play").click();
    byText("button.name", "Rock Spring").click();
    toggleFor("Rock Spring").click();
    byText("button.chip", "Still to play").click();
    expect(all(".details")).toHaveLength(1);
  });

  it("stays open when a search change still matches it", () => {
    const { byText, all, search } = setup();
    byText("button.name", "Rock Spring").click();
    search("rock");
    expect(all(".details")).toHaveLength(1);
  });
});

describe("played toggle", () => {
  it("reads Mark played or ✓ Played, starts its label with those words, and toggles in one tap", () => {
    const { toggleFor, saved } = setup();
    const toggle = toggleFor("Richter Park");
    expect(toggle.getAttribute("aria-label")).toBe("Mark played: Richter Park");
    expect(toggle.textContent).toBe("Mark played");
    toggle.click();
    expect(toggleFor("Richter Park").getAttribute("aria-label")).toBe("Played: Richter Park");
    expect(toggleFor("Richter Park").textContent).toBe("✓ Played");
    expect(saved().courses["richter-park"]).toEqual({ played: true, rounds: [] });
    toggleFor("Richter Park").click();
    expect(saved().courses["richter-park"]).toEqual({ played: false, rounds: [] });
  });

  it("keeps keyboard focus on the toggle after it re-renders", () => {
    const { toggleFor } = setup();
    toggleFor("Richter Park").focus();
    toggleFor("Richter Park").click();
    expect(document.activeElement).toBe(toggleFor("Richter Park"));
  });

  it("will not unmark a course with rounds, and says why", () => {
    const { toggleFor, env, saved } = setup({
      saved: { version: 1, courses: { "richter-park": { played: true, rounds: [round("2026-10-01")] } } },
    });
    toggleFor("Richter Park").click();
    expect(env.alert).toHaveBeenCalledWith(
      "Richter Park has rounds logged, so it stays played. Delete its rounds first to mark it not played.",
    );
    expect(toggleFor("Richter Park").getAttribute("aria-label")).toBe("Played: Richter Park");
    expect(saved().courses["richter-park"].played).toBe(true);
  });
});

describe("deleting a round", () => {
  it("asks first, deletes only on confirmation, and keeps the course played", () => {
    const { byText, one, all, env, saved } = setup({
      saved: { version: 1, courses: { ballyowen: { played: true, rounds: [round("2026-09-01")] } } },
    });
    byText("button.name", "Ballyowen").click();
    env.confirm.mockReturnValueOnce(false);
    one(".rounds .del").click();
    expect(env.confirm).toHaveBeenCalledWith("Delete the round on 2026-09-01 with a score of 90?");
    expect(all(".rounds li")).toHaveLength(1);
    const del = one(".rounds .del");
    del.focus();
    del.click();
    expect(all(".rounds li")).toHaveLength(0);
    expect(saved().courses.ballyowen).toEqual({ played: true, rounds: [] });
  });
});

describe("a tap on a control drawn before the record changed", () => {
  const twoRounds = [
    { id: "r1", ...round("2026-09-01", 95) },
    { id: "r2", ...round("2026-09-01", null) },
  ];
  /** Saves a record as another tab would, and has this tab's store read it without drawing the page again. */
  const changeUnderneath = ({ storage, app }: ReturnType<typeof setup>, courses: unknown) => {
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses }));
    expect(app.store.refresh()).toBe(true);
  };

  it("deletes the round it was drawn beside, and names its score when it has one", () => {
    const page = setup({ saved: { version: 1, courses: { ballyowen: { played: true, rounds: twoRounds } } } });
    page.byText("button.name", "Ballyowen").click();
    const [second, first] = page.all(".rounds .del");
    changeUnderneath(page, { ballyowen: { played: true, rounds: [{ id: "new", ...round("2026-09-01", 77) }, ...twoRounds] } });
    page.env.confirm.mockReturnValueOnce(false);
    first?.click();
    expect(page.env.confirm).toHaveBeenLastCalledWith("Delete the round on 2026-09-01 with a score of 95?");
    second?.click();
    expect(page.env.confirm).toHaveBeenLastCalledWith("Delete the round on 2026-09-01?");
    expect(page.saved().courses.ballyowen.rounds.map((r: { id: string }) => r.id)).toEqual(["new", "r1"]);
  });

  it("deletes nothing, asks nothing and shows the record as it is when that round is gone", () => {
    const page = setup({ saved: { version: 1, courses: { ballyowen: { played: true, rounds: twoRounds } } } });
    page.byText("button.name", "Ballyowen").click();
    changeUnderneath(page, { ballyowen: { played: true, rounds: twoRounds.slice(0, 1) } });
    page.one(".rounds .del").click();
    expect(page.env.confirm).not.toHaveBeenCalled();
    expect(page.saved().courses.ballyowen.rounds).toHaveLength(1);
    expect(page.all(".rounds li")).toHaveLength(1);
  });

  it.each([
    ["Mark played", {}, { "richter-park": { played: true, rounds: [] } }, "Played"],
    ["Mark played", {}, { "richter-park": { played: true, rounds: twoRounds } }, "Played"],
    ["Played", { "richter-park": { played: true, rounds: [] } }, {}, "Mark played"],
  ])('only shows a mark that has already changed when "%s" is tapped', (said, before, now, says) => {
    const page = setup({ saved: { version: 1, courses: before } });
    const button = page.toggleFor("Richter Park");
    expect(button.getAttribute("aria-label")).toBe(`${said}: Richter Park`);
    changeUnderneath(page, now);
    button.click();
    expect(page.toggleFor("Richter Park").getAttribute("aria-label")).toBe(`${says}: Richter Park`);
    expect(page.saved().courses).toEqual(now);
    expect(page.env.alert).not.toHaveBeenCalled();
  });
});

describe("keyboard focus when the focused control goes away", () => {
  const focusKey = () => (document.activeElement as HTMLElement).dataset.focus;
  const press = (el: HTMLElement) => {
    el.focus();
    el.click();
  };

  it("moves to the next course when a toggled course leaves the list", () => {
    const { byText, toggleFor } = setup();
    byText("button.chip", "Still to play").click();
    press(toggleFor("Ballyowen"));
    expect(focusKey()).toBe("open:yale-golf-course");
  });

  it("moves to the previous course when the last listed course leaves the list", () => {
    const { byText, toggleFor } = setup({
      saved: { version: 1, courses: { "bethpage-black": { played: true }, ballyowen: { played: true } } },
    });
    byText("button.chip", "Played").click();
    press(toggleFor("Ballyowen"));
    expect(focusKey()).toBe("toggle:bethpage-black");
  });

  it("moves to the round below when a round is deleted, then to the round form", () => {
    const { byText, all } = setup({
      saved: {
        version: 1,
        courses: { ballyowen: { played: true, rounds: [round("2026-09-01"), round("2026-10-01"), round("2026-11-01")] } },
      },
    });
    byText("button.name", "Ballyowen").click();
    const deleteFor = (date: string) =>
      all(".rounds .del").find((b) => b.getAttribute("aria-label") === `Delete round on ${date}`) as HTMLElement;
    // Shown newest first: 11-01, 10-01, 09-01. Deleting the middle one lands on the one below it.
    press(deleteFor("2026-10-01"));
    expect(document.activeElement).toBe(deleteFor("2026-09-01"));
    press(deleteFor("2026-09-01"));
    expect(focusKey()).toBe("form:date");
  });

  it("stays on the same round when another tab logs one above it", () => {
    const rounds = [round("2026-09-01", 91), round("2026-10-01", 92)].map((r, i) => ({ id: `r${i}`, ...r }));
    const { byText, all, storage } = setup({ saved: { version: 1, courses: { ballyowen: { played: true, rounds } } } });
    byText("button.name", "Ballyowen").click();
    all(".rounds .del")[0]?.focus();
    const more = [...rounds, { id: "new", ...round("2026-12-01", 93) }];
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: { ballyowen: { played: true, rounds: more } } }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(all(".rounds li")).toHaveLength(3);
    expect(document.activeElement).toBe(all(".rounds .del")[1]);
  });

  it("moves to the next copy when a backup is deleted, then past the warning", () => {
    const storage = new MemoryStorage();
    storage.setItem(`${CORRUPT_PREFIX}2026-11-01T00:00:00.000Z`, "a");
    storage.setItem(`${CORRUPT_PREFIX}2026-11-02T00:00:00.000Z`, "b");
    const { all } = setup({ storage });
    const deleteButtons = () => all(".notice-warning button").filter((b) => b.textContent === "Delete");
    press(deleteButtons()[0] as HTMLElement);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Download copy from 2026-11-02T00:00:00.000Z");
    press(deleteButtons()[0] as HTMLElement);
    expect(focusKey()).toBe("view:top");
  });

  it("moves to the list when a layout change removes or hides the focused sort control", () => {
    const { one, byText, setWide } = setup({ wide: true });
    byText("th button.sort", "Drive").focus();
    setWide(false);
    expect(focusKey()).toBe("open:bethpage-black");
    one("#sort").focus();
    setWide(true);
    expect(focusKey()).toBe("open:bethpage-black");
  });
});

describe("escaping", () => {
  it("renders notes and imported text as text, not HTML", async () => {
    const attack = '<img src=x onerror="alert(1)">';
    const { byText, one, importText } = setup();
    await importText(JSON.stringify({ version: 1, courses: { ballyowen: { played: true, rounds: [round("2026-09-01", 80, attack)] } } }));
    byText("button.name", "Ballyowen").click();
    expect(one(".rounds .notes").textContent).toBe(attack);
    expect(one(".rounds").querySelector("img")).toBeNull();
  });

  it("keeps notes typed in the form as text when the list re-renders", () => {
    const attack = '"><img src=x onerror="alert(1)">';
    const { byText, one, root, toggleFor } = setup();
    byText("button.name", "Ballyowen").click();
    one<HTMLInputElement>('[name="notes"]').value = attack;
    toggleFor("Rock Spring").click();
    expect(one<HTMLInputElement>('[name="notes"]').value).toBe(attack);
    expect(root.querySelector("img:not(.tile img)")).toBeNull();
  });
});

describe("export", () => {
  it("downloads the whole record, including courses not in the list, named with today's date", () => {
    const savedRecord = { version: 1, courses: { retired: { played: true, rounds: [] }, ballyowen: { played: true, rounds: [] } } };
    const { byText, env } = setup({ saved: savedRecord });
    byText("button", "Export data").click();
    expect(env.download).toHaveBeenCalledTimes(1);
    const [filename, text] = env.download.mock.calls[0] ?? [];
    expect(filename).toBe("nyc-golf-record-2026-12-17.json");
    expect(JSON.parse(text ?? "")).toEqual(savedRecord);
  });
});

describe("import", () => {
  it("opens the file picker from a focusable button", () => {
    const { byText, one } = setup();
    const click = vi.spyOn(one<HTMLInputElement>('[data-part="import-file"]'), "click").mockImplementation(() => {});
    const button = byText("button", "Import data");
    expect(button.tagName).toBe("BUTTON");
    button.click();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("converts a prototype export after confirming the counts", async () => {
    const { importText, env, saved, toggleFor } = setup();
    await importText(
      JSON.stringify({
        ballyowen: { played: false, rounds: [round("2026-09-01"), round("2026-09-02", null)] },
        "rock-spring": { played: true, rounds: [] },
        "richter-park": { played: false, rounds: [] },
        "closed-course": { played: true, rounds: [round("2025-05-05")] },
      }),
    );
    expect(env.confirm).toHaveBeenCalledWith(
      "Replace your record with this file?\n\n2 listed courses will be marked played, holding 2 rounds.\n\n1 entry for courses not in the list will be kept but not shown.",
    );
    expect(saved().version).toBe(1);
    expect(saved().courses.ballyowen.played).toBe(true);
    expect(saved().courses["closed-course"].rounds).toHaveLength(1);
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
  });

  it("accepts an empty backup after confirming zero counts", async () => {
    const { importText, env, saved } = setup({ saved: { version: 1, courses: { ballyowen: { played: true } } } });
    await importText("{}");
    expect(env.confirm).toHaveBeenCalledWith(
      "Replace your record with this file?\n\n0 listed courses will be marked played, holding 0 rounds.\n\n0 entries for courses not in the list will be kept but not shown.",
    );
    expect(saved()).toEqual({ version: 1, courses: {} });
  });

  it("leaves the record alone, with no error, when the confirmation is cancelled", async () => {
    const original = { version: 1, courses: { ballyowen: { played: true, rounds: [] } } };
    const { importText, env, saved } = setup({ saved: original });
    env.confirm.mockReturnValueOnce(false);
    await importText(JSON.stringify({ "rock-spring": { played: true } }));
    expect(saved()).toEqual(original);
    expect(env.alert).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{oops", "the file is not valid JSON"],
    ["JSON but not an object", "[1, 2]", "the file is JSON but not a record object"],
    ["an unknown version", '{"version": 2, "courses": {}}', "the record has version 2, which this app does not know"],
    ["version 1 without courses", '{"version": 1}', "the record is version 1 but has no courses object"],
    [
      "a bad round",
      '{"version": 1, "courses": {"ballyowen": {"rounds": [{"date": "2026-10-12", "score": 5}]}}}',
      'course "ballyowen": round 1: the score must be a whole number from 18 to 200',
    ],
  ])("rejects a file that is %s, saying why, and changes nothing", async (_, text, problem) => {
    const original = { version: 1, courses: { ballyowen: { played: true, rounds: [] } } };
    const { importText, env, saved } = setup({ saved: original });
    await importText(text);
    expect(env.alert).toHaveBeenCalledWith(`Import failed: ${problem}. Your record has not changed.`);
    expect(env.confirm).not.toHaveBeenCalled();
    expect(saved()).toEqual(original);
  });
});

describe("unreadable saved data", () => {
  const copyKey = `${CORRUPT_PREFIX}${NOW.toISOString()}`;

  it("backs it up, starts empty, and offers to download or delete each copy", () => {
    const { one, all, env, storage, byText, count } = setup({ saved: "{not json" });
    expect(count()).toBe("50 of 50 courses");
    expect(storage.getItem(copyKey)).toBe("{not json");
    expect(one(".notice-warning").textContent).toContain("Saved data that could not be read");
    expect(all(".notice-warning button").map((b) => b.getAttribute("aria-label"))).toEqual([
      `Download copy from ${NOW.toISOString()}`,
      `Delete copy from ${NOW.toISOString()}`,
    ]);
    byText(".notice-warning button", "Download").click();
    expect(env.download).toHaveBeenCalledWith(`${copyKey.replaceAll(":", "-")}.json`, "{not json");
    env.confirm.mockReturnValueOnce(false);
    byText(".notice-warning button", "Delete").click();
    expect(storage.getItem(copyKey)).toBe("{not json");
    byText(".notice-warning button", "Delete").click();
    expect(storage.getItem(copyKey)).toBeNull();
    expect(all(".notice-warning")).toHaveLength(0);
  });

  it("shows the warning on every load while a copy exists", () => {
    const storage = new MemoryStorage();
    storage.setItem(`${CORRUPT_PREFIX}2026-11-01T00:00:00.000Z`, "old");
    const { all } = setup({ storage });
    expect(all(".notice-warning li")).toHaveLength(1);
  });

  it("says changes will not be saved when the copy cannot be written, and never saves over the data", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECORD_KEY, "{not json");
    storage.failWrites = true;
    const { one, toggleFor } = setup({ storage });
    expect(one(".notice-error").textContent).toContain("changes will not be saved");
    storage.failWrites = false;
    toggleFor("Ballyowen").click();
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    expect(storage.getItem(RECORD_KEY)).toBe("{not json");
  });
});

describe("storage problems", () => {
  it("renders and works in memory when localStorage is unavailable, showing that changes were not saved", () => {
    document.body.innerHTML = '<main id="app"></main>';
    const root = document.getElementById("app") as HTMLElement;
    mountApp(root, {
      storage: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      now: () => NOW,
      confirm: () => true,
      alert: () => undefined,
      download: () => undefined,
      loadDrives: () => Promise.reject(new Error("No file.")),
      wide: { matches: false, addEventListener: () => undefined },
    });
    expect(root.querySelectorAll("li.card")).toHaveLength(50);
    expect(root.querySelector(".notice-error")).toBeNull();
    (root.querySelector('button.toggle[aria-label$=": Ballyowen"]') as HTMLElement).click();
    expect(root.querySelector('button.toggle[aria-label$=": Ballyowen"]')?.getAttribute("aria-label")).toBe("Played: Ballyowen");
    expect(root.querySelector(".notice-error")?.textContent).toContain("Your changes were not saved");
  });

  it("shows an error when a save fails because storage is full, and keeps the change on the page", () => {
    const { storage, toggleFor, one, all } = setup();
    storage.failWrites = true;
    toggleFor("Ballyowen").click();
    expect(one(".notice-error").textContent).toContain("Your changes were not saved");
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    storage.failWrites = false;
    toggleFor("Richter Park").click();
    expect(all(".notice-error")).toHaveLength(0);
  });
});

describe("changes from another tab", () => {
  it("reloads the record and keeps filters, sort and the open course", () => {
    const { byText, storage, toggleFor, one, listed } = setup();
    byText("button.chip", "Still to play").click();
    const select = one<HTMLSelectElement>("#sort");
    select.value = "drive";
    select.dispatchEvent(new Event("change"));
    byText("button.name", "Rock Spring").click();
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: { "rock-spring": { played: true }, "hendricks-field": { played: true } } }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(toggleFor("Rock Spring").getAttribute("aria-label")).toBe("Played: Rock Spring");
    expect(byText("button.name", "Rock Spring").getAttribute("aria-expanded")).toBe("true");
    expect(listed().slice(0, 2)).toEqual(["Bally's Golf Links at Ferry Point", "Francis A. Byrne"]);
    expect(listed()).not.toContain("Hendricks Field");
    expect(select.value).toBe("drive");
  });

  it("keeps changes this tab could not save when another tab saves", () => {
    const { storage, toggleFor, one } = setup();
    storage.failWrites = true;
    toggleFor("Ballyowen").click();
    storage.failWrites = false;
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: { "rock-spring": { played: true } } }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
    expect(toggleFor("Rock Spring").getAttribute("aria-label")).toBe("Mark played: Rock Spring");
    expect(one(".notice-error").textContent).toContain("They stay on this page until you close it.");
  });

  it("keeps changes made while saving is blocked when another tab saves", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECORD_KEY, "{not json");
    storage.failWrites = true;
    const { toggleFor } = setup({ storage });
    toggleFor("Ballyowen").click();
    storage.failWrites = false;
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: {} }));
    window.dispatchEvent(new StorageEvent("storage", { key: RECORD_KEY }));
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Played: Ballyowen");
  });

  it("ignores changes to other pages' keys on the shared origin", () => {
    const { storage, toggleFor, byText, one } = setup();
    byText("button.name", "Ballyowen").click();
    const form = one("form.round-form");
    storage.setItem(RECORD_KEY, JSON.stringify({ version: 1, courses: { ballyowen: { played: true } } }));
    for (const key of ["shared-theme", "toastsite-visits"]) window.dispatchEvent(new StorageEvent("storage", { key }));
    expect(one("form.round-form")).toBe(form);
    expect(toggleFor("Ballyowen").getAttribute("aria-label")).toBe("Mark played: Ballyowen");
  });
});

describe("logo wall", () => {
  const wall = (all: ReturnType<typeof setup>["all"]) => all('[data-part="wall"] li');

  it("shows all 50 tiles in rank order, whatever the filters are", () => {
    const { all, byText, search } = setup();
    const inOrder = COURSES.filter((course) => course.rank !== null).map((course) => logoOf(course)?.url ?? initials(course.name));
    const shown = () => wall(all).map((tile) => tile.querySelector("img")?.getAttribute("src") ?? tile.textContent);
    expect(shown()).toEqual(inOrder);
    byText("button.chip", "Played").click();
    search("no such course");
    expect(shown()).toEqual(inOrder);
  });

  it("marks the played courses and counts them in its heading, up to all 50", async () => {
    const { all, one, toggleFor, importText } = setup();
    expect(one("h2").textContent).toBe("0 of 50 played 0% of the list");
    toggleFor("Ballyowen").click();
    expect(wall(all).flatMap((tile, index) => (tile.classList.contains("played") ? [index + 1] : []))).toEqual([
      COURSES.find((course) => course.id === "ballyowen")?.rank,
    ]);
    await importText(JSON.stringify({ version: 1, courses: Object.fromEntries(COURSES.map((c) => [c.id, { played: true }])) }));
    expect(one("h2").textContent).toBe("50 of 50 played 100% of the list");
    expect(all('[data-part="wall"] li.played')).toHaveLength(50);
  });

  it("holds nothing to press, and is hidden from screen readers", () => {
    const { one } = setup();
    expect(one('[data-part="wall"]').getAttribute("aria-hidden")).toBe("true");
    expect(one('[data-part="wall"]').querySelector("button, a, [tabindex]")).toBeNull();
  });
});

describe("logos in the list", () => {
  it("keeps each logo's element when the list is drawn again, so it does not blink", () => {
    const { one, toggleFor, setWide } = setup();
    const logo = one("li.card .logo img");
    toggleFor("Ballyowen").click();
    expect(one("li.card .logo img")).toBe(logo);
    setWide(true);
    expect(one("tr.course .logo img")).toBe(logo);
  });

  it("shows a course's initials when its logo cannot be loaded, and changes nothing else", () => {
    const { all, one } = setup();
    const rest = () => [...all("li.card > :not(.card-top)"), ...all(".logo ~ *")].map((el) => el.innerHTML);
    const [before, logos] = [rest(), all("li.card .logo img").length];
    const image = one("li.card .logo img");
    const card = image.closest("li");
    image.dispatchEvent(new Event("error"));
    expect(card?.querySelector(".logo")?.textContent).toBe(initials(card?.querySelector(".name")?.textContent ?? ""));
    expect(rest()).toEqual(before);
    expect(all("li.card .logo img")).toHaveLength(logos - 1);
  });

  it("hides logos from screen readers and loads each only when it is near", () => {
    const { root } = setup();
    const images = [...root.querySelectorAll("img")];
    // One on the wall and one in the list for each course that has a logo.
    expect(images).toHaveLength(2 * COURSES.filter((course) => course.rank !== null && logoOf(course) !== null).length);
    for (const image of images) {
      expect(image.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(image.getAttribute("loading")).toBe("lazy");
      expect(image.getAttribute("alt")).toBe("");
    }
  });
});

describe("slope bars", () => {
  let page: ReturnType<typeof setup>;
  beforeEach(() => {
    page = setup();
    page.byText("button.chip", "All 205 courses").click();
  });
  const barFor = (slope: number | null) => {
    const name = COURSES.find((course) => course.slope === slope)?.name ?? "";
    return page.byText("button.name", name).closest("li")?.querySelector<HTMLElement>(".slope-bar") ?? null;
  };
  const width = (bar: HTMLElement | null) => (bar?.firstElementChild as HTMLElement).style.width;

  it("fill from 113, a course of standard difficulty, to 155, the highest slope there is", () => {
    expect(width(barFor(155))).toBe("100%");
    for (const slope of new Set(COURSES.flatMap((course) => course.slope ?? []))) {
      const share = Math.round((Math.max(0, slope - 113) / 42) * 100);
      expect(width(barFor(slope)), `slope ${slope}`).toBe(`${share}%`);
    }
  });

  it("are left out for a course with no slope, and hidden from screen readers", () => {
    expect(barFor(null)).toBeNull();
    expect(barFor(155)?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("landscape", () => {
  it("is decoration that screen readers skip, below the title and intro", () => {
    const { one } = setup();
    expect(one("h1").textContent).toBe("NYC Public Golf");
    expect(one(".hero svg.landscape").getAttribute("aria-hidden")).toBe("true");
    expect(one(".hero").lastElementChild).toBe(one("svg.landscape"));
  });
});
