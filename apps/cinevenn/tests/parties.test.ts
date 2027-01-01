// Parties, on the page. What the real API makes of them is tested in tests/emulators/parties.test.ts.
import type { Page } from "puppeteer-core";
import { describe, expect, it } from "vitest";
import { card, count, find, go, hurry, lacks, press, reads, shows, textOf, titles, useBrowser } from "./browser";
import { DOWN, LOST, type Party, type Person } from "./fake-api";

const app = useBrowser();
const NEWS = '[aria-labelledby^="match"]';

/** Olive is a friend of Ben and of Cleo, and Dana is nobody's friend. */
function four() {
  const olive = app.api.join("Olive");
  const ben = app.api.join("Ben", olive);
  const cleo = app.api.join("Cleo", olive);
  const dana = app.api.join("Dana");
  app.api.mark(olive, "want", 5, 9);
  app.api.mark(ben, "want", 5, 9, 13);
  app.api.mark(cleo, "want", 9);
  return { olive, ben, cleo, dana };
}
/** Opens a party's page. There the page asks for news every quarter of a second. */
const open = (as: Person, { id }: Party) => app.open({ as, hash: `#/party/${id}`, first: hurry });
const heading = (page: Page) => page.$eval("h1", (title) => title.textContent);
const calls = (page: Page, name: string) => page.waitForFunction((wanted) => document.querySelector("h1")?.textContent === wanted, {}, name);
const address = (page: Page) => page.evaluate(() => location.hash);
const link = (page: Page) => find(page, "textbox", "Link to this party").map((field) => (field as HTMLInputElement).value).wait();
const rows = (page: Page, name: string) => page.$$eval(`ul[aria-label="${name}"] li`, (all) => all.map((row) => (row as HTMLElement).innerText.replaceAll("\n", " | ")));
/** Presses the button in the window over the page. */
const confirm = (page: Page, name: string) => page.locator(`dialog ::-p-aria([name="${name}"][role="button"])`).click();
const newsAsked = () => app.api.requests.filter((request) => request.endsWith("/news")).length;
/** Waits until the page knows how the party is now. What it finds the first time it asks is on the page, and isn't told as news. */
const follows = () => expect.poll(newsAsked, { timeout: 5_000 }).toBeGreaterThan(1);
/** Goes to another party's page. Its name can be the same as before, so this waits until the page follows that one. */
async function visit(page: Page, { id }: Party): Promise<void> {
  const asked = () => app.api.requests.filter((request) => request === `GET /parties/${id}/news`).length;
  const before = asked();
  await page.evaluate((id) => (location.hash = `#/party/${id}`), id);
  await expect.poll(asked, { timeout: 5_000 }).toBeGreaterThan(before);
}
/** Lets the page go out of sight, or come back. */
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

describe("starting one", () => {
  it("R27, E26: takes one tap on the Match page, and shows the link to send", async () => {
    const { olive, ben } = four();
    const page = await app.open({ as: olive, hash: "#/match", first: hurry });
    // It says so before anyone starts one.
    await reads(page, "Everyone in it can see which movies you want to watch, also people who aren't your friends.", ".start");
    await press(page, "Start a party");
    await reads(page, "Nobody else is here yet.");
    const [party] = app.api.parties;
    expect(await address(page)).toBe(`#/party/${party?.id}`);
    expect(await heading(page)).toBe("Your party");
    expect(await link(page)).toBe(`${app.origin}/cinevenn/#/invite/${party?.invite}`);
    await reads(page, "Everyone in it can see which movies you want to watch, also people who aren't your friends.");
    await reads(page, "It ends tomorrow at ");
    expect(await count(page, "region", "Matches")).toBe(0);
    // The bar still says where the page belongs.
    expect(await page.$eval(".bar [aria-current]", (link) => link.textContent)).toBe("Match");
    // It shows by itself that somebody has come, and what both want already.
    await follows();
    party?.others.add(ben);
    await calls(page, "Party with Ben");
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 09", "Movie 05"]);
    await reads(page, "You and Ben both want to watch Movie 09 and Movie 05.", NEWS);

    await go(page, "Match");
    await reads(page, "Watch together");
    await page.waitForSelector('ul[aria-label="Your parties"]');
    expect(await rows(page, "Your parties")).toEqual([expect.stringMatching(/^Party with Ben \| Ends tomorrow at \d+:\d\d [AP]M$/)]);
  });

  it("R27: opens the one that nobody has joined yet once more", async () => {
    const { olive } = four();
    const party = app.api.start(olive);
    const page = await app.open({ as: olive, hash: "#/match" });
    await page.waitForSelector('ul[aria-label="Your parties"]');
    expect(await rows(page, "Your parties")).toEqual([expect.stringContaining("Nobody else is here yet")]);
    await press(page, "Start a party");
    await reads(page, "Nobody else is here yet. Send your friends the link");
    expect(await address(page)).toBe(`#/party/${party.id}`);
    expect(app.api.parties).toHaveLength(1);
  });

  it("R11, R27: works from a friend's page, and without any friend", async () => {
    const { olive, ben, dana } = four();
    const page = await app.open({ as: olive, hash: `#/friends/${ben.id}` });
    await reads(page, "Everyone in it can see which movies you want to watch, also people who aren't your friends.", ".start");
    await press(page, "Start a party");
    await find(page, "textbox", "Link to this party").wait();
    const alone = await app.open({ as: dana, hash: "#/match" });
    await press(alone, "Start a party");
    await find(alone, "textbox", "Link to this party").wait();
    expect(app.api.parties.map(({ host }) => host)).toEqual([dana, olive]);
  });

  it("E1: says why it didn't work", async () => {
    const page = await app.open({ as: four().olive, hash: "#/match" });
    for (const [failure, words] of [[DOWN, "CineVenn can't be reached right now."], [{ status: 409, error: "too-many-parties" }, "You have started 10 parties"]] as const) {
      app.api.break("POST /parties", failure);
      await press(page, "Start a party");
      await reads(page, words, '[role="alert"]');
      app.api.mend();
    }
  });
});

describe("its page", () => {
  it("R27, R29: offers to add whoever isn't a friend yet", async () => {
    const { olive, ben, cleo, dana } = four();
    cleo.username = "cleo_99";
    const eli = app.api.join("Eli");
    app.api.ask(eli, ben);
    const page = await open(ben, app.api.start(olive, ben, cleo, dana, eli));
    await calls(page, "Party with Cleo, Dana, Eli, and Olive");
    await reads(page, "Olive started it.");
    expect(await rows(page, "In this party")).toEqual(["Cleo | @cleo_99 | Add friend", "Dana | Add friend", "Eli | Wants to be your friend | Accept", "Olive | Your friend"]);
    // Only whoever started it can send its link.
    expect(await count(page, "textbox", "Link to this party")).toBe(0);
    await press(page, "Add Dana");
    await reads(page, "You asked them to be friends");
    expect([...dana.requests]).toEqual([ben.id]);
    await press(page, "Accept Eli");
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="In this party"] a').length === 2);
    expect([...ben.friends]).toEqual([olive.id, eli.id]);
    app.api.break("POST /requests");
    await press(page, "Add Cleo");
    await reads(page, "CineVenn can't be reached right now.", '[role="alert"]');
  });

  it("R27: keeps the link's box while somebody joins, with a new link when there is one", async () => {
    const { olive, ben, cleo } = four();
    const party = app.api.start(olive, ben);
    const page = await open(olive, party);
    await calls(page, "Party with Ben");
    party.invite = "LINK-NEW";
    party.others.add(cleo);
    await calls(page, "Party with Ben and Cleo");
    expect(await link(page)).toBe(`${app.origin}/cinevenn/#/invite/LINK-NEW`);
  });

  it("E26, R30: follows the party also after it could not be loaded at first", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive);
    app.api.break("GET /parties", { status: 500, error: "server" });
    const page = await app.open({ as: olive, hash: `#/party/${party.id}`, first: hurry });
    await reads(page, "Something went wrong at CineVenn.", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await reads(page, "Nobody else is here yet.");
    party.others.add(ben);
    await calls(page, "Party with Ben");
  });

  it("E26: shows who has joined also when that can't be fetched at first", async () => {
    const { olive, dana } = four();
    const party = app.api.start(olive);
    const page = await open(olive, party);
    await reads(page, "Nobody else is here yet.");
    // This one fails, and not the short question for what is new.
    const whole = `GET /parties/${party.id}`;
    const handled = () => app.api.requests.filter((request) => request === whole).length;
    const before = handled();
    app.api.break(`${whole} `, { status: 500, error: "server" });
    party.others.add(dana);
    await expect.poll(handled).toBeGreaterThan(before);
    expect(await heading(page)).toBe("Your party");
    app.api.mend();
    await calls(page, "Party with Dana");
  });

  it("E29: says when a request was taken back, and when somebody has left", async () => {
    const { olive, ben, dana } = four();
    const eli = app.api.join("Eli");
    app.api.ask(eli, olive);
    const party = app.api.start(olive, ben, dana, eli);
    const page = await app.open({ as: olive, hash: `#/party/${party.id}` });
    await find(page, "button", "Accept Eli").wait();
    olive.requests.clear();
    eli.asked.clear();
    await press(page, "Accept Eli");
    await reads(page, "Eli has taken their request back.", '[role="alert"]');
    party.others.delete(dana);
    await press(page, "Add Dana");
    await reads(page, "Dana is no longer in this party.", '[role="alert"]');
  });

  it("R16: keeps the focus where it was, or near that", async () => {
    const { olive, ben, dana } = four();
    const party = app.api.start(olive, dana);
    const page = await open(olive, party);
    const focused = () => page.evaluate(() => document.activeElement?.textContent);
    await find(page, "button", "Copy link").wait();
    await page.$$eval("button", (all) => all.find(({ textContent }) => textContent === "Copy link")?.focus());
    party.others.add(ben);
    await calls(page, "Party with Ben and Dana");
    expect(await focused()).toBe("Copy link");
    await press(page, "Add Dana");
    await reads(page, "You asked them to be friends");
    await page.waitForFunction(() => document.activeElement?.matches("h1"));
  });

  it("R30: goes on without a word while news can't be fetched, and asks less while nobody looks", async () => {
    const { olive, ben, cleo } = four();
    const party = app.api.start(olive, ben);
    const page = await open(olive, party);
    await calls(page, "Party with Ben");
    app.api.break(`GET /parties/${party.id}/news`, { status: 500, error: "server" });
    const before = newsAsked();
    await expect.poll(newsAsked).toBeGreaterThan(before + 1);
    expect(await page.$('[role="alert"]')).toBeNull();
    app.api.mend();
    await hide(page, true);
    await page.waitForNetworkIdle({ idleTime: 100 });
    const hidden = newsAsked();
    party.others.add(cleo);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(newsAsked()).toBe(hidden);
    await hide(page, false);
    await calls(page, "Party with Ben and Cleo");
  });
});

describe("its deck", () => {
  it("R28: is opened from its page, says whom it is for, and marks movies as usual", async () => {
    const { olive, ben } = four();
    app.api.mark(ben, "seen", 1);
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    await reads(page, "Party with Ben\n2 matches", ".company");
    await press(page, "Not interested");
    // Ben has seen the first one.
    await shows(page, "Movie 02");
    await expect.poll(() => app.api.marksOf(olive)[13]).toBe("no");
    await go(page, "Party with Ben 2 matches");
    await find(page, "region", "Matches").wait();

    // It goes on where it was, until the person wants to be alone.
    await go(page, "Swipe");
    await shows(page, "Movie 02");
    await press(page, "Just me");
    await shows(page, "Movie 01");
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".company")?.hidden);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Swipe");
    const asked = newsAsked();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(newsAsked()).toBe(asked);
  });

  it("R28: is still there after a reload, until the person wants to be alone", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await reads(page, "Party with Ben", ".company");
    await page.reload();
    await shows(page, "Movie 13");
    await reads(page, "Party with Ben\n2 matches", ".company");
    await press(page, "Just me");
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".company")?.hidden);
    await page.reload();
    await shows(page, "Movie 13");
    expect(await count(page, "button", "Just me")).toBe(0);
    expect(app.api.requests.at(-1)).not.toContain("party=");
  });

  it("E26, R28: can be swiped while waiting, and follows who comes and goes", async () => {
    const { olive, ben, cleo } = four();
    const party = app.api.start(olive);
    const page = await open(olive, party);
    await go(page, "Start swiping");
    await reads(page, "Waiting for others", ".company");
    await shows(page, "Movie 01");
    app.api.mark(ben, "seen", 2);
    party.others.add(ben);
    await reads(page, "Party with Ben\n2 matches", ".company");
    // The movie that was showing stays, and what Ben wants comes next.
    await shows(page, "Movie 01");
    await press(page, "Not interested");
    await shows(page, "Movie 13");
    party.others.add(cleo);
    await reads(page, "Party with Ben and Cleo\n1 match", ".company");
    party.others.delete(ben);
    await reads(page, "Party with Cleo\n1 match", ".company");
  });

  it("R28: gives no reason any more once somebody else is in it, also on a card that shows already or comes back", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive);
    app.api.because.set(13, { title: "Movie 05", mark: "want" });
    for (const id of [1, 2, 3, 4]) app.api.because.set(id, { title: "Movie 05", mark: "want" });
    const page = await open(olive, party);
    await go(page, "Start swiping");
    await reads(page, "Because you want to watch Movie 05", "article");
    const first = await card(page);
    await press(page, "Skip");
    await reads(page, "Because you want to watch Movie 05", "article");
    const second = await card(page);
    expect(second).not.toBe(first);
    party.others.add(ben);
    await reads(page, "Party with Ben");
    // The card stays, without its reason.
    expect(await card(page)).toBe(second);
    expect(await textOf(page, ".stage")).not.toContain("Because");
    await press(page, "Undo");
    await shows(page, first);
    expect(await textOf(page, ".stage")).not.toContain("Because");
  });

  it("R28: hides the personal reason in open details as soon as another person joins", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive);
    app.api.because.set(1, { title: "Movie 05", mark: "want" });
    const page = await open(olive, party);
    await go(page, "Start swiping");
    await press(page, "More");
    await reads(page, "Because you want to watch Movie 05", "dialog:modal");
    party.others.add(ben);
    await reads(page, "Party with Ben", ".company");
    // Ben also triggers a match ticket. Check the open details, not that ticket.
    expect(await textOf(page, "dialog:modal")).not.toContain("Because");
    await press(page, "Close");
    expect(await textOf(page, "article")).not.toContain("Because");
  });

  it("R28: gives no reason on the next card either, when somebody comes during the question after Seen", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive);
    for (const id of [1, 2, 3, 4]) app.api.because.set(id, { title: "Movie 05", mark: "want" });
    const page = await open(olive, party);
    await go(page, "Start swiping");
    await reads(page, "Because you want to watch Movie 05", "article");
    await press(page, "Seen");
    await reads(page, "How was it?", "article");
    const next = () => page.$eval(".next-card .because", (line) => getComputedStyle(line).display);
    expect(await next()).not.toBe("none");
    party.others.add(ben);
    await reads(page, "Party with Ben");
    await expect.poll(next).toBe("none");
  });

  it("R28: brings what somebody wants meanwhile soon", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    app.api.mark(ben, "want", 40);
    for (let swiped = 0; swiped < 9; swiped += 1) {
      const before = await page.$eval("article h2", (title) => title.textContent);
      await press(page, "Not interested");
      await page.waitForFunction((title) => document.querySelector("article h2") && document.querySelector("article h2")?.textContent !== title, {}, before);
      if ((await page.$eval("article h2", (title) => title.textContent)) === "Movie 40") return;
    }
    throw new Error("Movie 40 didn't come.");
  });

  it("R12, E24: is the person's own again when they aren't friends with whoever started it any more", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(ben, olive));
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    await go(page, "Friends");
    await go(page, "Ben");
    await press(page, "Remove Ben");
    await confirm(page, "Remove Ben");
    await expect.poll(() => olive.friends.has(ben.id)).toBe(false);
    await go(page, "Swipe");
    await reads(page, "That party is over for you.");
    await shows(page, "Movie 01");
  });

  it("R30: asks for no news once the page is left, also when the genres come only then", async () => {
    const { olive, ben } = four();
    const release = app.api.hold("GET /genres");
    const { id } = app.api.start(olive, ben);
    const page = await app.open({ as: olive, first: hurry });
    await shows(page, "Movie 13");
    await page.evaluate((id) => (location.hash = `#/party/${id}`), id);
    await go(page, "Swipe together");
    await reads(page, "2 matches", ".company");
    // They come for the first Swipe page, which has gone, as well as for this one.
    release();
    await page.waitForFunction(() => document.querySelectorAll("select option").length === 4);
    await go(page, "My movies");
    await find(page, "heading", "My movies").wait();
    await page.waitForNetworkIdle({ idleTime: 100 });
    const asked = newsAsked();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(newsAsked()).toBe(asked);
  });

  it("R30: asks less often once nothing has happened for a while", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await reads(page, "2 matches", ".company");
    const during = async (time: number) => {
      const before = newsAsked();
      await new Promise((resolve) => setTimeout(resolve, time));
      return newsAsked() - before;
    };
    // Every 5 seconds is every 250 milliseconds here, and every 30 seconds is every 1,500.
    expect(await during(1_200)).toBeGreaterThanOrEqual(3);
    await page.evaluate(() => {
      const { now } = Date;
      Date.now = () => now() + 4 * 60_000;
    });
    await during(300);
    expect(await during(1_200)).toBeLessThanOrEqual(1);
    // A movie that the person wants makes it lively again.
    await press(page, "Want to watch");
    await during(300);
    expect(await during(1_200)).toBeGreaterThanOrEqual(3);
  });

  it("R28: narrows down to a genre", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    await page.select("select", "35");
    await shows(page, "Movie 02");
    await reads(page, "Party with Ben", ".company");
  });

  it("E24: goes on with the person's own movies when the party is over, and says so by itself", async () => {
    const { olive, ben } = four();
    const party = app.api.start(ben, olive);
    const page = await open(olive, party);
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    app.api.end(party);
    await reads(page, "That party is over for you.");
    await page.waitForSelector("article");
    await press(page, "OK");
    await lacks(page, "is over");
    expect(app.api.requests.at(-1)).not.toContain("party=");
  });
});

describe("a match", () => {
  it("R30: shows at once to whoever makes it, and lets them go on", async () => {
    const { olive, ben } = four();
    // The page would ask by itself only after five seconds.
    const page = await app.open({ as: olive, hash: `#/party/${app.api.start(olive, ben).id}` });
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    await reads(page, "2 matches", ".company");
    await press(page, "Want to watch");
    await find(page, "dialog", "It's a match!").wait();
    await reads(page, "You and Ben both want to watch Movie 13.", NEWS);
    await reads(page, "3 matches", ".company");
    // It holds nobody up: the next card is there, and can be swiped.
    await shows(page, "Movie 01");
    await page.keyboard.press("ArrowLeft");
    await shows(page, "Movie 02");
    expect(await count(page, "dialog", "It's a match!")).toBe(1);
    await press(page, "Keep swiping");
    await page.waitForFunction((news) => !document.querySelector(news), {}, NEWS);
    await shows(page, "Movie 02");
    // The keys still work.
    await page.keyboard.press("ArrowRight");
    await shows(page, "Movie 03");
  });

  it("R30: shows to everyone else too, once, wherever they look at the party", async () => {
    const { olive, ben, cleo } = four();
    const party = app.api.start(ben, olive, cleo);
    app.api.mark(olive, "want", 20, 21, 22);
    app.api.mark(ben, "want", 20, 21, 22);
    const page = await open(olive, party);
    await calls(page, "Party with Ben and Cleo");
    await go(page, "Swipe together");
    await reads(page, "1 match", ".company");
    app.api.mark(cleo, "want", 20);
    await reads(page, "All of you want to watch Movie 20.", NEWS);
    app.api.mark(cleo, "want", 21);
    await reads(page, "All of you want to watch Movie 21 and Movie 20.", NEWS);
    await press(page, "See all matches");
    await find(page, "region", "Matches").wait();
    expect(await titles(page, "Matches")).toEqual(["Movie 21", "Movie 20", "Movie 09"]);
    expect(await page.$(NEWS)).toBeNull();
    // It is no news any more after a reload, and the next one is.
    await page.reload();
    await calls(page, "Party with Ben and Cleo");
    const asked = newsAsked();
    await expect.poll(newsAsked).toBeGreaterThan(asked + 1);
    expect(await page.$(NEWS)).toBeNull();
    app.api.mark(cleo, "want", 22);
    await reads(page, "All of you want to watch Movie 22.", NEWS);
    expect(await titles(page, "Matches")).toEqual(["Movie 22", "Movie 21", "Movie 20", "Movie 09"]);
    await press(page, "Keep swiping");
    await page.waitForSelector("article");
    await reads(page, "Party with Ben and Cleo\n4 matches", ".company");
    expect(await page.$(NEWS)).toBeNull();
  });

  it("R30: comes also when somebody made it while the page was out of sight", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await reads(page, "2 matches", ".company");
    await hide(page, true);
    app.api.mark(olive, "want", 30);
    app.api.mark(ben, "want", 30);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(await page.$(NEWS)).toBeNull();
    await hide(page, false);
    await reads(page, "You and Ben both want to watch Movie 30.", NEWS);
  });

  it("R30: comes soon again after a quiet while, whatever the person does with a movie", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive, ben);
    // As in hurry, but the long wait of a quiet party never ends by itself.
    const page = await app.open({
      as: olive,
      hash: `#/party/${party.id}`,
      first: () => {
        const { setTimeout } = window;
        const all = window as unknown as { quiet: number };
        all.quiet = 0;
        window.setTimeout = ((run: TimerHandler, time = 0, ...rest: unknown[]) => (time === 30_000 ? ++all.quiet : setTimeout(run, time / 20, ...rest))) as typeof window.setTimeout;
      },
    });
    await calls(page, "Party with Ben");
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    // The first answer is news to this page, and starts the while anew.
    const before = newsAsked();
    await expect.poll(newsAsked, { timeout: 5_000 }).toBeGreaterThan(before + 1);
    /** Lets four minutes pass, until the page asks less often. */
    const quieten = () =>
      page.evaluate(() => {
        const all = window as unknown as { quiet: number };
        const { now } = Date;
        Date.now = () => now.call(Date) + 4 * 60_000;
        return new Promise<void>((resolve) => {
          const before = all.quiet;
          const look = () => (all.quiet > before ? resolve() : requestAnimationFrame(look));
          look();
        });
      });
    for (const name of ["Not interested", "Undo", "Skip", "Seen", "Liked it", "Seen", "Skip"]) {
      await quieten();
      const asked = newsAsked();
      await press(page, name);
      // Once at once, and then as often as before.
      await expect.poll(newsAsked, { timeout: 5_000, message: name }).toBeGreaterThan(asked + 1);
    }
    await quieten();
    const asked = newsAsked();
    await page.select(".genre select", await page.$eval(".genre select option:nth-child(2)", (option) => (option as HTMLOptionElement).value));
    await expect.poll(newsAsked, { timeout: 5_000 }).toBeGreaterThan(asked + 1);
  });

  it("R30: doesn't ask for news once more with every swipe", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive, ben);
    const page = await app.open({
      as: olive,
      hash: `#/party/${party.id}`,
      // The page's own times to ask never come.
      first: () => {
        const { setTimeout } = window;
        window.setTimeout = ((run: TimerHandler, time = 0, ...rest: unknown[]) => (time >= 5_000 ? 0 : setTimeout(run, time, ...rest))) as typeof window.setTimeout;
      },
    });
    await calls(page, "Party with Ben");
    await go(page, "Swipe together");
    await shows(page, "Movie 13");
    await page.waitForNetworkIdle({ idleTime: 200 });
    const asked = newsAsked();
    for (const name of ["Not interested", "Undo", "Skip", "Seen", "Liked it"]) {
      await press(page, name);
      await page.waitForNetworkIdle({ idleTime: 200 });
    }
    expect(newsAsked()).toBe(asked);
  });

  it("R30: comes also when it was made before the page knew who had joined", async () => {
    const { olive, dana } = four();
    app.api.mark(olive, "want", 30);
    const party = app.api.start(olive);
    const page = await open(olive, party);
    await reads(page, "Nobody else is here yet.");
    await follows();
    await hide(page, true);
    app.api.mark(dana, "want", 30);
    party.others.add(dana);
    await hide(page, false);
    await reads(page, "You and Dana both want to watch Movie 30.", NEWS);
    await calls(page, "Party with Dana");
    // Whoever has joined finds it on the page.
    const other = await open(dana, party);
    await find(other, "region", "Matches").wait();
    expect(await titles(other, "Matches")).toEqual(["Movie 30"]);
    const asked = newsAsked();
    await expect.poll(newsAsked).toBeGreaterThan(asked + 3);
    expect(await other.$(NEWS)).toBeNull();
  });

  it("R30: comes also when somebody leaves, and when the person was at another party meanwhile", async () => {
    const { olive, ben, dana } = four();
    app.api.mark(olive, "want", 30, 31);
    app.api.mark(ben, "want", 30);
    const [party, other] = [app.api.start(olive, ben, dana), app.api.start(ben, olive)];
    const page = await open(olive, party);
    await calls(page, "Party with Ben and Dana");
    await expect.poll(newsAsked).toBeGreaterThan(0);
    party.others.delete(dana);
    await reads(page, "Movie 30", NEWS);
    await visit(page, other);
    app.api.mark(ben, "want", 31);
    await reads(page, "You and Ben both want to watch Movie 31.", NEWS);
    await visit(page, party);
    await reads(page, "You and Ben both want to watch Movie 31.", NEWS);
  });

  it("R16, R30: leaves the focus on its button when the next one comes, and on the page when the party ends", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive, ben);
    const page = await open(olive, party);
    await go(page, "Swipe together");
    await reads(page, "2 matches", ".company");
    app.api.mark(olive, "want", 30, 31);
    app.api.mark(ben, "want", 30);
    await reads(page, "Movie 30", NEWS);
    await page.focus(`${NEWS} button`);
    app.api.mark(ben, "want", 31);
    await reads(page, "Movie 31 and Movie 30", NEWS);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Keep swiping");
    await page.focus(".company button");
    app.api.end(party);
    await reads(page, "That party is over for you.");
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Swipe");
  });

  it.each([[320, 568], [375, 667], [390, 844], [667, 375], [1280, 800]])("R18, R30: leaves the title of the next movie free, on a screen of %i by %i", async (width, height) => {
    const { olive, ben } = four();
    Object.assign(app.api.movies[12] as object, { title: "The Lord of the Rings: The Return of the King" });
    const page = await app.open({ as: olive, hash: `#/party/${app.api.start(olive, ben).id}`, width, height, phone: width < 1000 });
    await go(page, "Swipe together");
    await shows(page, "The Lord of the Rings: The Return of the King");
    await press(page, "Want to watch");
    await page.waitForFunction((news) => document.querySelector(news)?.getAnimations().every(({ playState }) => playState === "finished"), {}, NEWS);
    await shows(page, "Movie 01");
    const [box, title] = await page.evaluate((news) => [news, "article h2"].map((what) => document.querySelector(what)?.getBoundingClientRect().toJSON() as DOMRect), NEWS);
    expect(box && title && (box.bottom <= title.top || box.top >= title.bottom), JSON.stringify([box, title])).toBe(true);
  });

  it("R26, R30: makes room for the question after Seen on a phone on its side, and comes back after it", async () => {
    const { olive, ben } = four();
    const page = await app.open({ as: olive, hash: `#/party/${app.api.start(olive, ben).id}`, width: 667, height: 331, phone: true });
    await go(page, "Swipe together");
    await page.waitForSelector("article");
    await press(page, "Want to watch");
    await reads(page, "It's a match!", NEWS);
    const shows = () => page.$eval(NEWS, (box) => box.checkVisibility({ visibilityProperty: true }));
    expect(await shows()).toBe(true);
    await press(page, "Seen");
    await reads(page, "How was it?", "article");
    expect(await shows()).toBe(false);
    await press(page, "Neutral");
    await expect.poll(shows).toBe(true);
  });

  it("R18, R30: keeps the same two-line description and its full text available under match news", async () => {
    const { olive, ben } = four();
    // Too long to fit a two-line preview.
    for (const movie of app.api.movies) movie.overview = `${"A lighthouse keeper finds a door in the sea. ".repeat(3)}It is open.`;
    const page = await app.open({ as: olive, hash: `#/party/${app.api.start(olive, ben).id}`, first: hurry, width: 390, height: 844 });
    await go(page, "Swipe together");
    await press(page, "Got it");
    // The next card never had the guide on it.
    const first = await card(page);
    await press(page, "Skip");
    await expect.poll(() => card(page)).not.toBe(first);
    const preview = () => page.$eval("article .overview", (el) => el.getBoundingClientRect().toJSON());
    const before = await preview();
    expect(await count(page, "button", "More")).toBe(1);
    app.api.mark(olive, "want", 30);
    app.api.mark(ben, "want", 30);
    await reads(page, "Movie 30", NEWS);
    expect(await preview()).toEqual(before);
    await press(page, "More");
    await reads(page, "It is open.", "dialog:modal");
  });

  it("E30: comes later when it can't be fetched, and the deck goes on", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    await go(page, "Swipe together");
    await reads(page, "2 matches", ".company");
    app.api.break("GET /parties", { status: 500, error: "server" });
    app.api.mark(ben, "want", 31);
    app.api.mark(olive, "want", 31);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(await page.$(NEWS)).toBeNull();
    await shows(page, "Movie 13");
    app.api.mend();
    await reads(page, "You and Ben both want to watch Movie 31.", NEWS);
  });
});

describe("ending one", () => {
  it("R27: takes a confirmation, and changes no friend and no mark", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    const [marks, friends] = [app.api.marksOf(olive), [...olive.friends]];
    await press(page, "End party");
    await reads(page, "Your friends and everything you have marked stay as they are.");
    await confirm(page, "Cancel");
    expect(app.api.parties).toHaveLength(1);
    await press(page, "End party");
    await confirm(page, "End party");
    await reads(page, "Who is watching with you?");
    expect(await address(page)).toBe("#/match");
    expect(app.api.parties).toHaveLength(0);
    expect([app.api.marksOf(olive), [...olive.friends]]).toEqual([marks, friends]);
  });

  it("R27: is leaving for everyone else, and gives the deck back to the person", async () => {
    const { olive, ben, cleo } = four();
    const party = app.api.start(ben, olive, cleo);
    const page = await open(olive, party);
    await go(page, "Swipe together");
    await reads(page, "Party with Ben and Cleo\n1 match", ".company");
    await go(page, "Party with Ben and Cleo 1 match");
    await press(page, "Leave party");
    await confirm(page, "Leave party");
    await reads(page, "Who is watching with you?");
    expect([...party.others]).toEqual([cleo]);
    await go(page, "Swipe");
    await shows(page, "Movie 13");
    expect(await count(page, "button", "Just me")).toBe(0);
  });

  it("E1: says when it didn't work, and does it on request", async () => {
    const { olive, ben } = four();
    const page = await open(olive, app.api.start(olive, ben));
    app.api.break("DELETE /parties");
    await press(page, "End party");
    await confirm(page, "End party");
    await reads(page, "The party could not be ended.", '[role="alert"]');
    expect(await heading(page)).toBe("Party with Ben");
    app.api.mend();
    await press(page, "Try again");
    await reads(page, "This party is over");
    expect(app.api.parties).toHaveLength(0);
  });

  it("E24: shows by itself to somebody who looks at its page", async () => {
    const { olive, ben } = four();
    const party = app.api.start(ben, olive);
    const page = await open(olive, party);
    await find(page, "button", "Leave party").wait();
    app.api.end(party);
    await reads(page, "This party is over, or you are no longer in it.");
    await page.reload();
    await reads(page, "This party is over, or you are no longer in it.");
    await go(page, "Go to Match");
    await reads(page, "Who is watching with you?");
  });
});

describe("its link", () => {
  it("R27: asks somebody with an account whether to join, and makes nobody friends", async () => {
    const { olive, ben, dana } = four();
    const party = app.api.start(olive, ben);
    const page = await app.open({ as: dana, hash: `#/invite/${party.invite}` });
    await reads(page, "Join Olive's party?");
    // They agree to this by joining.
    await reads(page, "Everyone in it can see which movies you want to watch, also people who aren't your friends.");
    expect(party.others.has(dana)).toBe(false);
    await press(page, "Join the party");
    await calls(page, "Party with Ben and Olive");
    expect(await address(page)).toBe(`#/party/${party.id}`);
    expect([dana.friends.size, dana.requests.size, dana.asked.size]).toEqual([0, 0, 0]);
    // E25: opened once more, it leads there at once, also for whoever started it.
    const again = await app.openTab(page, `#/invite/${party.invite}`);
    await calls(again, "Party with Ben and Olive");
    const host = await app.open({ as: olive, hash: `#/invite/${party.invite}` });
    await calls(host, "Party with Ben and Dana");
  });

  it("R27: gets there also when only the answer to joining got lost", async () => {
    const { olive, dana } = four();
    const page = await app.open({ as: dana, hash: `#/invite/${app.api.start(olive).invite}` });
    app.api.break("POST /invites", LOST);
    await press(page, "Join the party");
    await reads(page, "You could not join the party of Olive.", '[role="alert"]');
    app.api.mend();
    await press(page, "Try again");
    await calls(page, "Party with Olive");
  });

  it("E1, R27: says so when joining once more doesn't work", async () => {
    const { olive, cleo } = four();
    const party = app.api.start(olive);
    const page = await app.open({ as: cleo, hash: `#/invite/${party.invite}` });
    await press(page, "Join the party");
    await press(page, "Leave party");
    await confirm(page, "Leave party");
    await reads(page, "Who is watching with you?");
    await page.evaluate((code) => (location.hash = `#/invite/${code}`), party.invite);
    await reads(page, "Join Olive's party?");
    app.api.break("POST /invites");
    await press(page, "Join the party");
    await reads(page, "You could not join the party of Olive.", '[role="alert"]');
    expect(await heading(page)).toBe("Join Olive's party?");
    app.api.mend();
    await press(page, "Try again");
    await calls(page, "Party with Olive");
    app.api.break("DELETE /parties");
    await press(page, "Leave party");
    await confirm(page, "Leave party");
    await reads(page, "You could not leave the party.", '[role="alert"]');
    expect(party.others.has(cleo)).toBe(true);
  });

  it("R27: asks again once they have left it, and waits for the answer whatever news comes", async () => {
    const { olive, ben, cleo, dana } = four();
    const party = app.api.start(olive, ben);
    const page = await app.open({ as: dana, hash: `#/invite/${party.invite}` });
    /** Opens the link again, and lets the page hear of a request to be friends. */
    async function asksAgain(from: Person, requests: string): Promise<void> {
      await page.evaluate((code) => (location.hash = `#/invite/${code}`), party.invite);
      await reads(page, "Join Olive's party?");
      app.api.ask(from, dana);
      await hide(page, false);
      await find(page, "link", requests).wait();
      expect(await address(page)).toBe(`#/invite/${party.invite}`);
      expect(await heading(page)).toBe("Join Olive's party?");
    }
    await press(page, "Join the party");
    await press(page, "Leave party");
    await confirm(page, "Leave party");
    await expect.poll(() => address(page)).toBe("#/match");
    await asksAgain(ben, "Friends 1 request");
    await press(page, "Join the party");
    await calls(page, "Party with Ben and Olive");
    // This time in another tab, where they also became a friend of Olive. The page hears of that only now.
    party.others.delete(dana);
    app.api.connect(olive, dana);
    await asksAgain(cleo, "Friends 2 requests");
  });

  it("R2, R24, R27: lets somebody new join CineVenn, asks about their taste, and leads on to the party", async () => {
    const { olive } = four();
    const party = app.api.start(olive);
    const page = await app.open({ hash: `#/invite/${party.invite}`, first: () => localStorage.setItem("cinevenn-test-person", "nora@example.com") });
    await reads(page, "Olive invited you");
    await reads(page, "Join, and you are in Olive's party");
    await find(page, "textbox", "Your name").fill("Nora");
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    // A phone can throw the page away at any time, also after the first answer.
    await page.reload();
    await press(page, "Next");
    await reads(page, "Did you like these?");
    await page.reload();
    await go(page, "Go to the party");
    await calls(page, "Party with Olive");
    expect(olive.friends.has("nora")).toBe(false);
    expect([...party.others].map(({ name }) => name)).toEqual(["Nora"]);
  });

  it("E21: lets somebody new join CineVenn all the same when the party is full", async () => {
    const { olive } = four();
    const party = app.api.start(olive, ...Array.from({ length: 9 }, (_, index) => app.api.join(`Guest ${index}`)));
    const page = await app.open({ hash: `#/invite/${party.invite}`, first: () => localStorage.setItem("cinevenn-test-person", "nora@example.com") });
    await find(page, "textbox", "Your name").fill("Nora");
    await press(page, "Join CineVenn");
    await reads(page, "This party is full. You can join CineVenn without it", '[role="alert"]');
    await press(page, "Join CineVenn");
    await reads(page, "Which genres do you like?");
    await press(page, "Skip");
    await shows(page, "Movie 01");
    expect(await address(page)).toBe("#/swipe");
    expect(party.others.size).toBe(9);
  });

  it("R27: still asks about the party when they joined with another link in another tab", async () => {
    const { olive } = four();
    const party = app.api.start(olive);
    const page = await app.open({ hash: `#/invite/${party.invite}`, first: () => localStorage.setItem("cinevenn-test-person", "nora@example.com") });
    await find(page, "textbox", "Your name").fill("Nora");
    const nora = app.api.join("Nora", olive);
    await press(page, "Join CineVenn");
    await reads(page, "Join Olive's party?");
    await press(page, "Join the party");
    await calls(page, "Party with Olive");
    expect(party.others.has(nora)).toBe(true);
  });

  it("E25: says that it no longer works once the party is over", async () => {
    const { olive, ben } = four();
    const party = app.api.start(olive);
    app.api.end(party);
    const page = await app.open({ as: ben, hash: `#/invite/${party.invite}` });
    await reads(page, "This invite link no longer works");
    await reads(page, "The link of a party works only until the party is over.");
  });
});

it("E1: the Match page says when the parties can't be shown, and the matches still work", async () => {
  const { olive, ben } = four();
  app.api.start(olive, ben);
  const page = await app.open({ as: olive, hash: "#/friends" });
  app.api.break("GET /parties", { status: 500, error: "server" });
  await go(page, "Match");
  await reads(page, "Your parties can't be shown.");
  await find(page, "checkbox", "Ben").click();
  await find(page, "region", "Matches").wait();
  app.api.mend();
  await press(page, "Try again");
  await reads(page, "Party with Ben");
  expect(await textOf(page)).not.toContain("can't be shown");
});
