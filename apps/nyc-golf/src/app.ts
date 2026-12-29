// The page: renders the stats, filters, course list and details into a root element and handles
// every interaction. The browser facilities that tests replace (storage, dialogs, downloads and
// the layout query) come in through AppEnv. All course and record text is escaped with esc().

import { BROWSE_KEY, browseChoice } from "./browse";
import { COURSES, type Course } from "./courses";
import { LANDSCAPE } from "./landscape";
import {
  SORT_KEYS,
  chooseSort,
  closestUnplayed,
  entryOf,
  formatCost,
  formatDrive,
  initialState,
  listCourses,
  matchesFilters,
  pastPlayed,
  progress,
  recordSummary,
  regionsByRank,
  type ListState,
  type PastEntry,
  type Progress,
  type SortKey,
  type Status,
} from "./list";
import { logoTile } from "./logos";
import { mapHtml, mountMapView } from "./map-view";
import { isEmpty } from "./merge";
import {
  CORRUPT_PREFIX,
  OWNER_KEY,
  RECORD_KEY,
  REPLACED_PREFIX,
  createRecordStore,
  parseImport,
  summarizeImport,
  validateRound,
  type CourseEntry,
  type GolfRecord,
  type ImportSummary,
  type RecordStore,
} from "./record";
import { REGION_COLORS } from "./regions";
import { DRIVES, allIn, driveRange, fuelCost, golfCost, planTrips, type Trip } from "./trips";
import { CHECKED, VISITS, type Price, type Visit } from "./visits";

export interface WideQuery {
  readonly matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
}

export interface AppEnv {
  /** Returns localStorage. It may throw where storage is unavailable. */
  storage: () => Storage;
  now: () => Date;
  confirm: (message: string) => boolean;
  alert: (message: string) => void;
  download: (filename: string, text: string) => void;
  /** Matches at 768px and wider, where the list is a table instead of cards. */
  wide: WideQuery;
}

/** What the Friends section adds to the rest of the page. Without one, the page is the signed-out app. */
export interface Group {
  /** The friend whose record the list and stats show, or null for the person's own. */
  readonly viewing: { name: string; record: GolfRecord } | null;
  /** The person's record is saved in their account as well as in this browser. */
  readonly inAccount: boolean;
  /** Someone is signed in or signing in here, so this tab does not follow another that starts looking around. */
  readonly signingIn: boolean;
  /** The friends who have played a course, with the summary the list uses. */
  playedBy(courseId: string): { name: string; summary: string }[];
  /** The page has re-rendered, so the section may need to as well. */
  rendered(): void;
  /** Another tab changed the saved record, or whose it is. */
  savedElsewhere(): void;
}

/** The mounted page, as the Friends section uses it. */
export interface App {
  readonly root: HTMLElement;
  readonly store: RecordStore;
  render(): void;
  /** The person chose to look around without signing in, so nothing can be changed or saved. */
  readonly lookingAround: boolean;
  /** Starts or ends looking around, and remembers it in this browser. */
  lookAround(on: boolean): void;
  /** The list now shows someone else's record, so the open course closes if the filters no longer match it. */
  recordShown(): void;
  /** Runs an update that replaces elements, keeping keyboard focus in place. */
  keepingFocus(update: () => void): void;
  /** Adds the Friends section's group to the page and renders it. */
  setGroup(group: Group): void;
}

const TEXT = {
  intro:
    "The top 50 public golf courses within 1.5 hours of NYC, ranked from published lists, with the drive, the full cost and which ones I've played.",
  wall: "The top 50 courses' logos, in rank order. A logo gets its color and a ring when you mark the course played.",
  wallLooking: "The top 50 courses' logos, in rank order. The courses that have been played have their color and a ring.",
  help: "Tap Mark played once you've played a course. Tap a course name for details and to log rounds.",
  helpLooking: "Tap a course name for details.",
  storage:
    "Your record is saved in this browser. Export it to back it up or move it to another device. Before booking, check each course's residency rules and current status.",
  storageJoined:
    "Your record is saved in your account and in this browser, and the group can see it. Export it to keep a backup of your own. Before booking, check each course's residency rules and current status.",
  storageLooking: "Nothing is saved while you look around.",
  storageLeftAlone: "The record already in this browser stays as it is, and you can export it.",
  beforeBooking: "Before booking, check each course's residency rules and current status.",
  sources:
    "Ranking: Golfweek Best Courses You Can Play (2026 state lists) first, then Golf Digest, then GolfPass Golfers' Choice (2026, then 2025 and 2024), for courses open to the public within 1.5 hours of NYC. Yardage and slope are from the back tees, gathered from course sites and GolfPass.",
  estimates:
    "Drive times are estimates for leaving NYC between 8 and 10 AM on a weekend, not live traffic: the fastest route on Overture Maps roads, scaled to how long Uber and Lyft trips took in 2026. Costs are for one adult who lives in NYC and has no county card, on a weekend morning. All-in adds round-trip tolls with a New York E-ZPass, the congestion charge and gas at $3.58 a gallon. Check the price before you book.",
  logos: "Course logos belong to their owners. This site isn't affiliated with any course.",
};

const STATUS_CHIPS: [Status, string][] = [
  ["all", "All"],
  ["todo", "Still to play"],
  ["played", "Played"],
];
const SORT_LABELS: Record<SortKey, string> = {
  rank: "Rank",
  name: "Name",
  drive: "Drive time",
  cost: "All-in cost",
  yards: "Yards",
  slope: "Slope",
  record: "Your record",
};
const COLUMN_HEADINGS: Record<SortKey, string> = {
  rank: "Rank",
  name: "Course",
  drive: "Drive",
  cost: "All-in",
  yards: "Yards",
  slope: "Slope",
  record: "Your record",
};

const DRIVE_LIMITS = [45, 60, 75];
const COST_LIMITS = [75, 100, 150, 200];

/** What the list says under a price that is not the course's own current one. */
const PRICE_LABELS: Record<Price["from"], string> = { course: "", older: "older price", listing: "unofficial price" };
const PRICE_SOURCES: Record<Price["from"], string> = {
  course: "The course",
  older: "An older or off-season price",
  listing: "Another site, not the course",
};
/** What a visit's details can say, and how to name each one that could not be found. */
const VISIT_LINES: [Exclude<keyof Visit, "price" | "basis" | "book">, string, string][] = [
  ["who", "Who can play", ""],
  ["window", "Booking opens", "booking window"],
  ["limits", "Weekend limits", ""],
  ["residents", "Residents", ""],
  ["singles", "Singles", "singles policy"],
  ["season", "Season", "season dates"],
  ["checkIn", "Check-in", "check-in rule"],
  ["stay", "Packages", ""],
];

/** The actions that change a record or a copy of one. None of them does anything while looking around. */
const CHANGES = ["toggle", "delete-round", "import", "delete-copy"];

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value: string | number): string => String(value).replace(/[&<>"']/g, (ch) => ENTITIES[ch] ?? ch);

const dash = (value: number | null): string => (value === null ? "–" : value.toLocaleString("en-US"));
/** Dollars, with cents only when there are some. */
const formatDollars = (dollars: number): string => `$${dollars.toFixed(2).replace(/\.00$/, "")}`;
const displayUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/, "");
const linkHtml = (url: string, focus: string): string =>
  `<a class="site-link" href="${esc(url)}" target="_blank" rel="noopener" data-focus="${focus}">${esc(displayUrl(url))}</a>`;
/** The slope of a course of standard difficulty, and the highest slope there is. */
const STANDARD_SLOPE = 113;
const HIGHEST_SLOPE = 155;

/** A slope number with a small bar under it, empty at standard difficulty and full at the highest. */
function slopeHtml(slope: number | null): string {
  if (slope === null) return dash(slope);
  const share = Math.min(1, Math.max(0, (slope - STANDARD_SLOPE) / (HIGHEST_SLOPE - STANDARD_SLOPE)));
  return `${slope}<span class="slope-bar" aria-hidden="true"><span style="width: ${Math.round(share * 100)}%"></span></span>`;
}

export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function importPrompt(summary: ImportSummary, account: string | undefined): string {
  const lines = [
    "Replace your record with this file?",
    `${plural(summary.played, "listed course")} will be marked played, holding ${plural(summary.rounds, "round")}.`,
    `${plural(summary.unlisted, "entry", "entries")} for courses not in the top 50 will be kept.`,
  ];
  if (account !== undefined) {
    lines.push(
      `This browser is linked to ${account}'s account. At the next sync, that account will hold exactly what this file holds, whatever other devices have changed.`,
    );
  }
  return lines.join("\n\n");
}

interface FormValues {
  date: string;
  score: string;
  notes: string;
}

/** `canSignIn` says that a Friends section is on its way. Without one, there is nothing to choose instead of. */
export function mountApp(root: HTMLElement, env: AppEnv, canSignIn = false): App {
  const store = createRecordStore(env.storage, env.now);
  const choice = browseChoice(env.storage);
  // Known before anything is read or drawn, so that looking around never changes what is saved, and
  // the controls for changing it never appear.
  let lookingAround = canSignIn && choice.read();
  store.hold(lookingAround);
  store.load();
  let group: Group | null = null;
  // Nothing in the record on show can be changed.
  const readOnly = () => lookingAround || Boolean(group?.viewing);
  // The record the list and stats show: the person's own, or the friend's they are looking at.
  const shown = (): GolfRecord => group?.viewing?.record ?? store.record;
  const state = initialState();
  let mapOpen = false;
  let filtersOpen = false;
  let draft: { id: string; values: FormValues } | null = null;
  let owner = store.owner?.uid;
  const trips = planTrips(COURSES);
  const listedIds = new Set(COURSES.map((course) => course.id));
  const courseById = new Map(COURSES.map((course) => [course.id, course]));
  const regions = regionsByRank(COURSES);

  root.innerHTML = shellHtml();
  const part = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const el = root.querySelector<T>(`[data-part="${name}"]`);
    if (!el) throw new Error(`The page has no ${name} part.`);
    return el;
  };
  const noticesEl = part("notices");
  const playedEl = part("played");
  const wallEl = part("wall");
  const statsEl = part("stats");
  const driveSelect = part<HTMLSelectElement>("max-drive");
  const costSelect = part<HTMLSelectElement>("max-cost");
  const statusEl = part("status");
  const regionEl = part("region");
  const searchInput = part<HTMLInputElement>("search");
  const sortBar = part("sort-bar");
  const sortSelect = part<HTMLSelectElement>("sort");
  const dirButton = part<HTMLButtonElement>("dir");
  const countEl = part("count");
  const listEl = part("list");
  const coursesEl = part("courses");
  const mapEl = part("map");
  const map = mountMapView(mapEl, esc, PRICE_LABELS, (target) => jumpTo(target, "nearest"));
  const fileInput = part<HTMLInputElement>("import-file");
  const recordOption = sortSelect.querySelector<HTMLOptionElement>('[value="record"]');

  // Controls a keyboard user can be on, in page order, each named by a data-focus key.
  const focusables = (within: HTMLElement) =>
    [...within.querySelectorAll<HTMLElement>("[data-focus]")].filter((el) => el.closest("[hidden]") === null);

  // Re-rendering replaces elements, so focus is carried over by each control's data-focus key.
  // When the focused control is gone or hidden, focus moves to the nearest control that came
  // after it, or else before it, so keyboard and screen reader users keep their place. It never
  // leaves the Friends section, whose forms come and go, because the page would scroll away from it.
  function keepingFocus(update: () => void): void {
    const active = root.ownerDocument.activeElement;
    const focused = active instanceof HTMLElement && root.contains(active) ? active : null;
    const key = focused?.dataset.focus;
    const within = focused?.closest<HTMLElement>('[data-part="friends"]') ?? root;
    const before = key === undefined ? [] : focusables(within).map((el) => el.dataset.focus);
    const caret = active instanceof HTMLInputElement ? [active.selectionStart, active.selectionEnd] : null;
    update();
    if (!focused || key === undefined || (focused.isConnected && focused.closest("[hidden]") === null)) return;
    const at = before.indexOf(key);
    const candidates = [key, ...before.slice(at + 1), ...before.slice(0, at).reverse()];
    const now = new Map(focusables(within).map((el) => [el.dataset.focus, el]));
    const next = candidates.map((candidate) => now.get(candidate)).find((el) => el !== undefined);
    next?.focus();
    // A field someone is typing in keeps the caret where it was. Only text fields have one.
    if (caret && caret[0] !== null && next instanceof HTMLInputElement && next.dataset.focus === key) {
      next.setSelectionRange(caret[0] ?? null, caret[1] ?? null);
    }
  }

  // Tiles are made once and kept, because a new image would blink each time the page re-renders.
  const wall = [...COURSES]
    .sort((a, b) => a.rank - b.rank)
    .map((course) => {
      const item = root.ownerDocument.createElement("li");
      item.append(logoTile(root.ownerDocument, course));
      return { course, item };
    });
  wallEl.append(...wall.map(({ item }) => item));
  const listTiles = new Map<string, HTMLElement>();
  function listTile(id: string): HTMLElement | null {
    const course = courseById.get(id);
    const tile = listTiles.get(id) ?? (course ? logoTile(root.ownerDocument, course) : null);
    if (tile) listTiles.set(id, tile);
    return tile;
  }

  let lastNotices = "";
  function renderNotices(): void {
    const html = noticesHtml();
    // Unchanged notices are left alone, so screen readers do not announce them again.
    if (html === lastNotices) return;
    lastNotices = html;
    noticesEl.innerHTML = html;
  }

  function renderViews(list: Trip[], totals: Progress): void {
    if (!mapOpen && !mapEl.hidden) map.hide();
    coursesEl.classList.toggle("on-map", mapOpen);
    part("list-tab").setAttribute("aria-pressed", String(!mapOpen));
    part("map-tab").setAttribute("aria-pressed", String(mapOpen));
    part("filters").hidden = mapOpen && !filtersOpen;
    const more = part("map-filters");
    more.hidden = !mapOpen;
    more.setAttribute("aria-expanded", String(filtersOpen));
    const active = [state.region !== "all", state.maxDrive !== null, state.maxCost !== null].filter(Boolean).length;
    more.textContent = active ? `Filters (${active})` : "Filters";
    const clear = (key: string, label: string, value: string | null) => {
      const button = part(key);
      button.hidden = !mapOpen || value === null;
      button.textContent = value;
      button.setAttribute("aria-label", `${value} · Clear ${label}`);
    };
    clear("clear-region", "region", state.region === "all" ? null : state.region);
    clear("clear-drive", "drive limit", state.maxDrive === null ? null : `${state.maxDrive} min`);
    part("clear-budget").hidden = state.maxCost === null;
    if (state.maxCost !== null) part("clear-budget").textContent = `Clear budget · ${formatCost(state.maxCost)}`;
    sortBar.hidden = env.wide.matches && !mapOpen;
    part("map-sort").hidden = !mapOpen;
    const sort = sortSelect.selectedOptions[0]?.textContent ?? "";
    const direction = state.dir === 1 ? "ascending" : "descending";
    part("map-sort").innerHTML = `<span aria-hidden="true">${state.dir === 1 ? "↑" : "↓"} </span>${esc(sort)}<span class="visually-hidden"> ${direction}</span>`;
    part("empty").hidden = list.length !== 0;
    const finished = state.status === "todo" && totals.played === totals.total;
    part("empty-message").textContent = finished ? `All done! All ${totals.total} courses played.` : "No courses match these filters.";
    listEl.hidden = mapOpen;
    mapEl.hidden = !mapOpen;
    part("past").hidden = mapOpen;
    if (mapOpen) map.show(list, shown(), group?.viewing?.name);
  }

  function render(resetForm = false): void {
    keepingFocus(() => {
      renderNotices();
      const viewing = group?.viewing ?? null;
      const totals = progress(COURSES, shown());
      playedEl.innerHTML = `<span class="plate">${totals.played}</span> <span>of ${totals.total} played</span> <span class="percent">${totals.percent}% of the list</span>`;
      for (const { course, item } of wall) item.classList.toggle("played", entryOf(shown(), course.id).played);
      const wallText = lookingAround ? TEXT.wallLooking : TEXT.wall;
      part("wall-note").textContent = viewing
        ? `The top 50 courses' logos, in rank order. The courses ${viewing.name} has played have their color and a ring.`
        : wallText;
      statsEl.innerHTML = statsHtml(totals, closestUnplayed(trips, shown()));
      if (recordOption) recordOption.textContent = viewing ? "Record" : SORT_LABELS.record;
      part("import").hidden = readOnly();
      const holding = store.hasUnsavedChanges || !isEmpty(store.record.courses);
      part("export").hidden = lookingAround && !holding;
      part("help").hidden = viewing !== null || mapOpen;
      part("help").textContent = lookingAround ? TEXT.helpLooking : TEXT.help;
      part("storage-note").textContent = storageNote(holding);
      statusEl.innerHTML = statusChipsHtml();
      regionEl.innerHTML = regionChipsHtml();
      sortSelect.value = state.sort;
      dirButton.innerHTML =
        state.dir === 1 ? `<span aria-hidden="true">↑</span> Ascending` : `<span aria-hidden="true">↓</span> Descending`;
      const list = listCourses(trips, shown(), state);
      const count = countText(list.length);
      if (countEl.textContent !== count) countEl.textContent = count;
      renderViews(list, totals);
      // The editor only lives in List. Keep its values in memory while previewing other
      // courses, but never carry them to a different course or a different player's record.
      draft = readOpenForm() ?? draft;
      // Signing in for the first time gives this record its owner, so it is still the same player.
      const nextOwner = store.owner?.uid ?? owner;
      const switched = owner !== undefined && owner !== nextOwner;
      if (resetForm || readOnly() || switched || draft?.id !== state.open) draft = null;
      owner = nextOwner;
      if (mapOpen) {
        listEl.replaceChildren();
      } else {
        const form = draft?.values ?? defaultForm();
        listEl.innerHTML = env.wide.matches ? tableHtml(list, form) : cardsHtml(list, form);
        for (const slot of listEl.querySelectorAll<HTMLElement>("[data-logo]")) {
          const tile = listTile(slot.dataset.logo ?? "");
          if (tile) slot.append(tile);
        }
      }
      part("past").innerHTML = pastHtml(pastPlayed(shown()));
      group?.rendered();
    });
  }

  function countText(listed: number): string {
    const matching = (changes: Partial<ListState>) =>
      trips.filter((course) => matchesFilters(course, shown(), { ...state, ...changes }));
    const words = [`${listed} of ${COURSES.length} courses`];
    if (state.maxCost !== null) {
      const unpriced = matching({ maxCost: null }).filter((course) => course.cost === null).length;
      if (unpriced > 0) words.push(`${unpriced} more with no all-in cost`);
    }
    return words.join(" · ");
  }

  function storageNote(holding: boolean): string {
    if (!lookingAround) return group?.inAccount ? TEXT.storageJoined : TEXT.storage;
    return [TEXT.storageLooking, ...(holding ? [TEXT.storageLeftAlone] : []), TEXT.beforeBooking].join(" ");
  }

  function noticesHtml(): string {
    const parts: string[] = [];
    if (store.saveBlocked) {
      parts.push(
        `<p class="notice notice-error" role="alert">Saved data in this browser could not be read, and there was no room to back it up, so changes will not be saved. Export your record before you close this page to keep them.</p>`,
      );
    } else if (store.refusal) {
      const { refusal } = store;
      const now =
        refusal.kind === "unreadable"
          ? "the record this browser holds can no longer be read"
          : `this browser now holds ${refusal.name ? `${esc(refusal.name)}'s` : "another"} record, and they were made to another one`;
      parts.push(
        `<p class="notice notice-error" role="alert">Your changes were not saved: ${now}. They are only on this page until you close it. Export your record to keep them.</p>`,
      );
    } else if (store.saveFailed) {
      parts.push(
        `<p class="notice notice-error" role="alert">Your changes were not saved: this browser's storage is unavailable or full. They stay on this page until you close it. Export your record to keep them.</p>`,
      );
    }
    if (store.leftUnreadable) {
      parts.push(
        `<p class="notice notice-warning">This browser holds saved data the app cannot read. It stays as it is while you look around.</p>`,
      );
    }
    const orDelete = lookingAround ? "" : ", or delete it";
    parts.push(
      copiesHtml({
        id: "copies-heading",
        prefix: CORRUPT_PREFIX,
        keys: store.corruptCopies(),
        label: "copy from",
        heading: "Saved data that could not be read",
        text: `This browser held saved data the app could not read. The app kept a copy and started with an empty record. Download each copy to keep it${orDelete}.`,
      }),
      copiesHtml({
        id: "replaced-heading",
        prefix: REPLACED_PREFIX,
        keys: store.replacedCopies(),
        label: "record set aside on",
        heading: "Records set aside",
        text: `An account's record replaced a record this browser held, and the app kept a copy of the old one. Download each copy to keep it${orDelete}. Import data can read a downloaded copy.`,
      }),
    );
    return parts.join("");
  }

  interface Copies {
    id: string;
    prefix: string;
    keys: string[];
    /** Names one copy in its buttons, followed by its timestamp. */
    label: string;
    heading: string;
    text: string;
  }

  function copiesHtml({ id, prefix, keys, label, heading, text }: Copies): string {
    if (keys.length === 0) return "";
    const items = keys
      .map((key) => {
        const name = `${label} ${esc(key.slice(prefix.length))}`;
        return `<li><span class="copy-name">${name.charAt(0).toUpperCase()}${name.slice(1)}</span>
          <button type="button" class="button" data-action="download-copy" data-key="${esc(key)}" data-focus="download:${esc(key)}" aria-label="Download ${name}">Download</button>
          ${lookingAround ? "" : `<button type="button" class="button" data-action="delete-copy" data-key="${esc(key)}" data-focus="delete-copy:${esc(key)}" aria-label="Delete ${name}">Delete</button>`}</li>`;
      })
      .join("");
    return `<section class="notice notice-warning" aria-labelledby="${id}">
      <h2 id="${id}">${heading}</h2>
      <p>${text}</p>
      <ul class="copies" role="list">${items}</ul>
    </section>`;
  }

  function statsHtml(p: Progress, closest: Trip | null): string {
    const stat = (label: string, value: string, sub = "") =>
      `<div><dt>${label}</dt><dd class="serif">${value}</dd>${sub ? `<dd class="sub">${sub}</dd>` : ""}</div>`;
    return [
      stat("Top 10", `${p.top10} of 10`),
      stat("Top 25", `${p.top25} of 25`),
      stat("Rounds logged", String(p.rounds), p.past > 0 ? `${plural(p.past, "more course")} played, not in the top 50` : ""),
      closest
        ? stat("Closest unplayed", esc(closest.name), `${esc(closest.town)}, ${formatDrive(closest.range)}`)
        : stat("Closest unplayed", "All done"),
    ].join("");
  }

  function chipHtml(action: "status" | "region", value: string, label: string, selected: boolean, color = ""): string {
    const dot = color && `<span class="dot" style="background: var(${color})" aria-hidden="true"></span>`;
    return `<button type="button" class="chip" data-action="${action}" data-value="${esc(value)}" data-focus="${action}:${esc(value)}" aria-pressed="${selected}">${dot}${esc(label)}</button>`;
  }

  function statusChipsHtml(): string {
    return STATUS_CHIPS.map(([value, label]) => chipHtml("status", value, label, state.status === value)).join("");
  }

  function regionChipsHtml(): string {
    const chips = regions.map((region) => {
      const inRegion = COURSES.filter((course) => course.region === region);
      const played = inRegion.filter((course) => entryOf(shown(), course.id).played).length;
      const label = `${region} ${played}/${inRegion.length}`;
      return chipHtml("region", region, label, state.region === region, REGION_COLORS[region]);
    });
    return [chipHtml("region", "all", "All regions", state.region === "all", "--region-all"), ...chips].join("");
  }

  function toggleHtml(course: Course, entry: CourseEntry): string {
    // Where nothing can be changed, the mark is plain text.
    if (readOnly()) {
      return entry.played
        ? `<span class="mark mark-played"><span aria-hidden="true">✓</span> Played</span>`
        : `<span class="mark">Not played</span>`;
    }
    const words = entry.played ? "Played" : "Mark played";
    const text = entry.played ? `<span aria-hidden="true">✓</span> ${words}` : words;
    return `<button type="button" class="button toggle${entry.played ? " button-main" : ""}" data-action="toggle" data-id="${esc(course.id)}" data-played="${entry.played}" data-focus="toggle:${esc(course.id)}" aria-label="${words}: ${esc(course.name)}">${text}</button>`;
  }

  function nameHtml(course: Course, open: boolean): string {
    const controls = open ? ` aria-controls="details-${esc(course.id)}"` : "";
    return `<button type="button" class="name serif" data-action="open" data-id="${esc(course.id)}" data-focus="open:${esc(course.id)}" aria-expanded="${open}"${controls}>${esc(course.name)}</button>`;
  }

  // How many friends have played a course, or nothing when none have.
  function friendsHtml(course: Course): string {
    const count = group?.playedBy(course.id).length ?? 0;
    return count > 0 ? `<span class="town">Played by ${plural(count, "friend")}</span>` : "";
  }

  /** Where render() puts the course's tile. */
  const logoSlot = (course: Course): string => `<span class="logo" data-logo="${esc(course.id)}"></span>`;

  function headingHtml(key: SortKey): string {
    const active = state.sort === key;
    const sort = active ? ` aria-sort="${state.dir === 1 ? "ascending" : "descending"}"` : "";
    const arrow = active ? `<span aria-hidden="true"> ${state.dir === 1 ? "↑" : "↓"}</span>` : "";
    const text = key === "record" && group?.viewing ? "Record" : COLUMN_HEADINGS[key];
    return `<th scope="col"${sort}><button type="button" class="sort" data-action="sort" data-sort="${key}" data-focus="sort:${key}">${text}${arrow}</button></th>`;
  }

  /** The all-in cost with the golf cost under it, or what is known of them. */
  function costHtml(course: Trip): string {
    const price = VISITS[course.id]?.price;
    if (!price || course.cost === null) return `<span class="town">Price not published</span>`;
    const label = PRICE_LABELS[price.from];
    const under = [`golf ${formatCost(golfCost(course.id) ?? 0)}`, ...(label ? [label] : [])].join(", ");
    return `${formatCost(course.cost)}<span class="town">${under}</span>`;
  }

  function tableHtml(list: Trip[], form: FormValues): string {
    const rows = list
      .map((course, index) => {
        const entry = entryOf(shown(), course.id);
        const open = state.open === course.id;
        const row = `<tr class="course${index % 2 ? " mown" : ""}">
          <td class="rank">${course.rank}</td>
          <th scope="row"><div class="cell-name">${logoSlot(course)}<div>${nameHtml(course, open)}<span class="town">${esc(course.town)} · ${esc(course.access)}</span>${friendsHtml(course)}</div></div></th>
          <td class="figure"><div class="cell-drive">${formatDrive(course.range)}</div></td>
          <td class="figure">${costHtml(course)}</td>
          <td class="figure">${dash(course.yards)}</td>
          <td class="figure">${slopeHtml(course.slope)}</td>
          <td><div class="cell-record"><span class="record">${esc(recordSummary(entry))}</span>${toggleHtml(course, entry)}</div></td>
        </tr>`;
        return open ? `${row}<tr class="detail"><td colspan="${SORT_KEYS.length}">${detailsHtml(course, entry, form)}</td></tr>` : row;
      })
      .join("");
    return `<div class="table-wrap"><table>
      <thead><tr>${SORT_KEYS.map(headingHtml).join("")}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  function cardsHtml(list: Trip[], form: FormValues): string {
    const cards = list
      .map((course) => {
        const entry = entryOf(shown(), course.id);
        const open = state.open === course.id;
        return `<li class="card">
          <div class="card-top">
            ${logoSlot(course)}
            <div class="card-title">
              ${nameHtml(course, open)}
              <span class="town">${esc(course.town)}</span>
              <span class="town">${esc(course.access)}</span>${friendsHtml(course)}
            </div>
            <span class="rank"><span aria-hidden="true">No. </span><span class="visually-hidden">Rank </span>${course.rank}</span>
          </div>
          <dl class="card-meta">
            <div><dt>Drive</dt><dd>${formatDrive(course.range)}</dd></div>
            <div><dt>All-in</dt><dd>${costHtml(course)}</dd></div>
            <div><dt>Yards</dt><dd>${dash(course.yards)}</dd></div>
            <div><dt>Slope</dt><dd>${slopeHtml(course.slope)}</dd></div>
          </dl>
          <div class="cell-record"><span class="record">${esc(recordSummary(entry))}</span>${toggleHtml(course, entry)}</div>
          ${open ? detailsHtml(course, entry, form) : ""}
        </li>`;
      })
      .join("");
    return `<ul class="cards" role="list">${cards}</ul>`;
  }

  /** The courses played that have left the top 50, with their rounds. Nothing here can be changed. */
  function pastHtml(past: PastEntry[]): string {
    if (past.length === 0) return "";
    const items = past.map(({ name, town, entry }) => {
      const rounds = roundsHtml(entry);
      return `<li><span class="serif">${esc(name)}</span><span class="town">${esc(town)} · ${esc(recordSummary(entry))}</span>${rounds}</li>`;
    });
    return `<section class="past" aria-labelledby="past-heading">
      <h3 class="serif" id="past-heading">Played, no longer in the top 50</h3>
      <ul role="list">${items.join("")}</ul>
    </section>`;
  }

  /** Newest date first; on the same date, the most recently logged first. `courseId` adds a delete button to each. */
  function roundsHtml(entry: CourseEntry, courseId?: string): string {
    const rounds = [...entry.rounds]
      .reverse()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .map(
        (round) => `<li>
          <span class="score">${round.score ?? "–"}</span>
          <span class="date">${esc(round.date)}</span>
          <span class="notes">${esc(round.notes)}</span>
          ${courseId === undefined ? "" : `<button type="button" class="del" data-action="delete-round" data-id="${esc(courseId)}" data-round="${esc(round.id)}" data-focus="delete:${esc(round.id)}" aria-label="Delete round on ${esc(round.date)}">✕</button>`}
        </li>`,
      )
      .join("");
    return rounds && `<ul class="rounds" role="list">${rounds}</ul>`;
  }

  /** What a visit costs and how to book it. What could not be found is named, never guessed. */
  function visitInfo(course: Course): [string, string][] {
    const visit: Visit = VISITS[course.id] ?? {};
    const { price, basis } = visit;
    const info: [string, string][] = [];
    const drive = DRIVES[course.id];
    if (drive) info.push(["Drive", `About ${formatDrive(driveRange(drive))} from NYC on a weekend morning · ${drive[2]} mi round trip`]);
    const golf = golfCost(course.id);
    const kinds = price
      ? [
          ...(price.walk === null ? [] : [`${formatDollars(price.walk)} walking`]),
          ...(price.ride === null ? [] : [`${formatDollars(price.ride)} with a cart`]),
        ]
      : ["Price not published"];
    info.push(["Golf", [kinds.join(", "), ...(basis ? [esc(basis)] : [])].join("<br>")]);
    if (drive) info.push(["Getting there", `${formatDollars(drive[3] / 100)} tolls, ${formatDollars(fuelCost(drive[2]))} gas, round trip`]);
    if (drive && golf !== null) {
      const share = (people: number) => formatCost(allIn(golf, drive, people));
      info.push(["All-in", `${share(1)} on your own · ${share(2)} each for two sharing the drive · ${share(4)} each for four`]);
    }
    if (price) {
      const link = price.source ? `<br>${linkHtml(price.source, "price-source")}` : "";
      info.push(["Price from", `${PRICE_SOURCES[price.from]}${price.dated ? `, ${esc(price.dated)}` : ""}. Checked ${CHECKED}.${link}`]);
    }
    for (const [key, term] of VISIT_LINES) {
      const text = visit[key];
      if (text) info.push([term, esc(text)]);
    }
    if (visit.book) info.push(["Book at", linkHtml(visit.book, "book")]);
    const missing = VISIT_LINES.filter(([key, , name]) => name && !visit[key]).map(([, , name]) => name);
    if (missing.length > 0) info.push(["Not found", `${missing.join(", ").replace(/^./, (ch) => ch.toUpperCase())}. Ask the course.`]);
    return info;
  }

  function detailsHtml(course: Course, entry: CourseEntry, form: FormValues): string {
    const id = esc(course.id);
    const info: [string, string][] = [
      ["Rankings", esc(course.lists)],
      ["Back tees", course.yards === null ? "–" : `${dash(course.yards)} yds · slope ${dash(course.slope)}`],
      ["Access", `${esc(course.access)} · ${course.holes} holes`],
      ...visitInfo(course),
    ];
    if (course.note) info.push(["Note", esc(course.note)]);
    info.push(["Website", linkHtml(course.url, "site")]);
    const friends = group?.playedBy(course.id) ?? [];
    if (friends.length > 0) {
      info.push(["Friends", friends.map((friend) => `${esc(friend.name)}: ${esc(friend.summary)}`).join("<br>")]);
    }
    const fixed = readOnly();
    const rounds = roundsHtml(entry, fixed ? undefined : course.id);
    return `<div class="details" id="details-${id}">
      ${map.selected === course.id ? '<button type="button" class="button back-to-map" data-action="back-to-map" data-focus="back-to-map">Back to map</button>' : ""}
      <dl class="info">${info.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl>
      ${rounds || `<p class="small no-rounds">No rounds logged yet.</p>`}
      ${fixed ? "" : roundFormHtml(id, form)}
    </div>`;
  }

  function roundFormHtml(id: string, form: FormValues): string {
    return `<form class="round-form" data-id="${id}" novalidate>
        <label class="visually-hidden" for="round-date">Date</label>
        <input type="date" class="field" id="round-date" name="date" value="${esc(form.date)}" data-focus="form:date">
        <label class="visually-hidden" for="round-score">Score</label>
        <input type="text" class="field" id="round-score" name="score" inputmode="numeric" autocomplete="off" placeholder="Score" value="${esc(form.score)}" data-focus="form:score">
        <label class="visually-hidden" for="round-notes">Notes</label>
        <input type="text" class="field" id="round-notes" name="notes" placeholder="Notes (tees, who you played with…)" value="${esc(form.notes)}" data-focus="form:notes">
        <button type="submit" class="button button-main" data-focus="form:submit">Add round</button>
        <p class="form-error" role="alert"></p>
      </form>`;
  }

  function formValues(form: HTMLFormElement): FormValues {
    const value = (name: string) => form.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value ?? "";
    return { date: value("date"), score: value("score"), notes: value("notes") };
  }

  function readOpenForm(): { id: string; values: FormValues } | null {
    const form = listEl.querySelector<HTMLFormElement>("form.round-form");
    return form ? { id: form.dataset.id ?? "", values: formValues(form) } : null;
  }

  function defaultForm(): FormValues {
    return { date: localDate(env.now()), score: "", notes: "" };
  }

  // Changing a filter or the search closes the open course if it no longer matches.
  function closeIfHidden(): void {
    const open = trips.find((course) => course.id === state.open);
    if (open && !matchesFilters(open, shown(), state)) state.open = null;
  }

  function filtersChanged(): void {
    closeIfHidden();
    map.fitOnShow();
    render();
  }

  function jumpTo(target: HTMLElement, block: ScrollLogicalPosition = "start"): void {
    // A friend's name stays pinned to the top of the window, and can wrap.
    target.style.scrollMarginTop = `calc(${part("viewing").offsetHeight}px + 1rem)`;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block });
  }

  async function importFile(file: File): Promise<void> {
    let text: string;
    try {
      text = await file.text();
    } catch {
      env.alert("Import failed: the file could not be read. Your record has not changed.");
      return;
    }
    // They may have started looking around while the file was being read.
    if (lookingAround) return;
    const result = parseImport(text);
    if (!result.ok) {
      env.alert(`Import failed: ${result.error}. Your record has not changed.`);
      return;
    }
    if (!env.confirm(importPrompt(summarizeImport(result.value, listedIds), store.sync?.name))) return;
    store.replace(result.value);
    render();
  }

  // Another tab or a sync can change the record after a control is drawn, so each one says which round
  // or mark it was drawn for, and a tap never does anything to another one.
  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-action]") : null;
    if (!target) return;
    const { id = "", value = "", key = "", action = "" } = target.dataset;
    if (lookingAround && CHANGES.includes(action)) return render();
    switch (action) {
      case "map-shortcut":
      case "map":
      case "back-to-map":
        mapOpen = true;
        render();
        if (action === "map-shortcut") jumpTo(part("course-heading"));
        if (action === "back-to-map") map.focusPreview();
        break;
      case "list":
        mapOpen = false;
        filtersOpen = false;
        render();
        if (target !== part("list-tab")) jumpTo(part("list-tab"));
        break;
      case "map-details": {
        if (!mapOpen || !map.selected) break;
        state.open = map.selected;
        mapOpen = false;
        filtersOpen = false;
        render();
        const name = listEl.querySelector<HTMLElement>(".name[aria-expanded=true]");
        if (name) jumpTo(name);
        break;
      }
      case "map-filters":
        filtersOpen = !filtersOpen;
        render();
        break;
      case "clear-budget":
      case "clear-drive":
      case "clear-region":
      case "show-all":
        if (action === "show-all") {
          state.status = "all";
          searchInput.value = state.search = "";
        }
        if (action === "show-all" || action === "clear-budget") {
          costSelect.value = "";
          state.maxCost = null;
        }
        if (action === "show-all" || action === "clear-drive") {
          driveSelect.value = "";
          state.maxDrive = null;
        }
        if (action === "show-all" || action === "clear-region") state.region = "all";
        filtersChanged();
        // Never to a menu: an iPhone opens one that gets focus during a tap.
        if (mapOpen) part("map-filters").focus();
        else jumpTo(countEl, "nearest");
        break;
      case "toggle":
        // A mark that has already changed is now what this tap asked for, so it only has to be shown.
        if (String(store.entry(id).played) !== target.dataset.played || store.togglePlayed(id)) render();
        else {
          const name = courseById.get(id)?.name ?? "This course";
          env.alert(`${name} has rounds logged, so it stays played. Delete its rounds first to mark it not played.`);
        }
        break;
      case "open":
        state.open = state.open === id ? null : id;
        render();
        break;
      case "sort":
        chooseSort(state, target.dataset.sort as SortKey);
        render();
        break;
      case "reverse":
        state.dir = state.dir === 1 ? -1 : 1;
        render();
        break;
      case "status":
        if (state.status !== value) {
          state.status = value as Status;
          filtersChanged();
        }
        break;
      case "region":
        if (state.region !== value) {
          state.region = value;
          filtersChanged();
        }
        break;
      case "delete-round": {
        const round = store.entry(id).rounds.find((logged) => logged.id === target.dataset.round);
        if (round) {
          const score = round.score === null ? "" : ` with a score of ${round.score}`;
          if (!env.confirm(`Delete the round on ${round.date}${score}?`)) break;
          store.deleteRound(id, round.id);
        }
        render();
        break;
      }
      case "export":
        env.download(`nyc-golf-record-${localDate(env.now())}.json`, store.exportText());
        break;
      case "import":
        fileInput.click();
        break;
      case "download-copy": {
        const text = store.readCopy(key);
        if (text !== null) env.download(`${key.replaceAll(":", "-")}.json`, text);
        break;
      }
      case "delete-copy":
        if (
          env.confirm(
            key.startsWith(REPLACED_PREFIX)
              ? "Delete this record that was set aside? It cannot be recovered."
              : "Delete this copy of the unreadable data? It cannot be recovered.",
          )
        ) {
          store.deleteCopy(key);
          render();
        }
        break;
    }
  });

  root.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.classList.contains("round-form")) return;
    event.preventDefault();
    if (lookingAround) return render();
    const values = formValues(form);
    const score = values.score.trim();
    const result = validateRound({
      date: values.date,
      // A score that is not all digits reaches the validator as typed, so it is rejected there.
      score: score === "" ? null : /^\d+$/.test(score) ? Number(score) : score,
      notes: values.notes,
    });
    if (!result.ok) {
      const error = form.querySelector(".form-error");
      if (error) error.textContent = `Round not saved: ${result.error}.`;
      return;
    }
    store.addRound(form.dataset.id ?? "", result.value);
    render(true);
  });

  searchInput.addEventListener("input", () => {
    state.search = searchInput.value;
    filtersChanged();
  });

  const limitOf = (select: HTMLSelectElement) => (select.value === "" ? null : Number(select.value));
  for (const select of [driveSelect, costSelect]) {
    select.addEventListener("change", () => {
      state.maxDrive = limitOf(driveSelect);
      state.maxCost = limitOf(costSelect);
      filtersChanged();
    });
  }

  sortSelect.addEventListener("change", () => {
    chooseSort(state, sortSelect.value as SortKey);
    render();
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file && !lookingAround) void importFile(file);
  });

  function setLookingAround(on: boolean): void {
    if (on === lookingAround) return;
    lookingAround = on;
    store.hold(on);
    render();
  }

  // The origin is shared with other pages on ryankelley7.github.io, so only this app's keys count.
  // A null key means another page cleared all of localStorage.
  root.ownerDocument.defaultView?.addEventListener("storage", (event) => {
    if (canSignIn && (event.key === null || event.key === BROWSE_KEY)) {
      const on = choice.read();
      if (!on || !group?.signingIn) setLookingAround(on);
    }
    if (event.key === null || event.key === RECORD_KEY) {
      // Changes this tab could not save exist only here, so they are kept rather than replaced
      // by the other tab's record, as this tab's notice promises.
      if (store.hasUnsavedChanges) return;
      store.load();
      render();
      group?.savedElsewhere();
    } else if (event.key === OWNER_KEY) {
      group?.savedElsewhere();
    } else if (event.key.startsWith(CORRUPT_PREFIX) || event.key.startsWith(REPLACED_PREFIX)) {
      keepingFocus(renderNotices);
    }
  });

  env.wide.addEventListener("change", () => render());

  render();

  return {
    root,
    store,
    render: () => render(),
    get lookingAround() {
      return lookingAround;
    },
    lookAround(on) {
      choice.save(on);
      setLookingAround(on);
    },
    recordShown: closeIfHidden,
    keepingFocus,
    setGroup(next) {
      group = next;
      render();
    },
  };
}

function shellHtml(): string {
  const limits = (values: number[], label: (value: number) => string) =>
    [`<option value="">Any</option>`, ...values.map((value) => `<option value="${value}">Up to ${label(value)}</option>`)].join("");
  const sortOptions = SORT_KEYS.map((key) => `<option value="${key}">${SORT_LABELS[key]}</option>`).join("");
  return `
    <header class="hero">
      <div class="column">
        <h1>NYC Public Golf</h1>
        <p class="intro">${esc(TEXT.intro)}</p>
        <button type="button" class="button map-shortcut" data-action="map-shortcut">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
            <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.75"/>
          </svg>View map
        </button>
      </div>
      ${LANDSCAPE}
    </header>
    <div class="page column">
      <div data-part="notices"></div>
      <div data-part="viewing" hidden></div>
      <section class="progress board" aria-labelledby="played-heading">
        <h2 class="serif" id="played-heading" data-part="played"></h2>
        <ul class="wall" data-part="wall" aria-hidden="true"></ul>
        <p class="small" data-part="wall-note"></p>
        <dl class="stats" data-part="stats"></dl>
      </section>
      <section class="friends" data-part="friends" aria-labelledby="friends-heading" hidden></section>
      <section class="courses" aria-labelledby="courses-heading" data-part="courses">
        <div class="course-heading">
          <h2 class="serif" id="courses-heading" data-part="course-heading" tabindex="-1">The courses</h2>
          <div class="chips" role="group" aria-label="Course view">
            <button type="button" class="chip" data-action="list" data-part="list-tab">List</button>
            <button type="button" class="chip" data-action="map" data-part="map-tab">Map</button>
          </div>
        </div>
        <div class="chips" role="group" aria-label="Record" data-part="status"></div>
        <div class="filter-row">
          <div class="search">
            <label class="small" for="search">Search</label>
            <input type="search" class="field" id="search" data-part="search" placeholder="Course or town" autocomplete="off" spellcheck="false">
          </div>
          <button type="button" class="button" data-action="map-filters" data-part="map-filters" aria-controls="course-filters" hidden>Filters</button>
          <button type="button" class="button filter-limit" data-action="clear-region" data-part="clear-region" hidden></button>
          <button type="button" class="button filter-limit" data-action="clear-drive" data-part="clear-drive" hidden></button>
          <button type="button" class="button filter-limit" data-action="clear-budget" data-part="clear-budget" hidden></button>
        </div>
        <div id="course-filters" data-part="filters">
          <div class="chips" role="group" aria-label="Region" data-part="region"></div>
          <div class="limits">
            <div><label class="small" for="max-drive">Drive</label><select class="field" id="max-drive" data-part="max-drive">${limits(DRIVE_LIMITS, (minutes) => `${minutes} min`)}</select></div>
            <div><label class="small" for="max-cost">All-in cost</label><select class="field" id="max-cost" data-part="max-cost">${limits(COST_LIMITS, formatCost)}</select></div>
          </div>
          <div class="sort-bar" data-part="sort-bar">
            <label class="small" for="sort">Sort by</label>
            <select class="field" id="sort" data-part="sort" data-focus="sort-by">${sortOptions}</select>
            <button type="button" class="button sort-dir" data-action="reverse" data-part="dir" data-focus="sort-dir"></button>
          </div>
        </div>
        <div class="course-count">
          <p class="small" data-part="count" aria-live="polite" tabindex="-1"></p>
          <span class="serif" data-part="map-sort" hidden></span>
        </div>
        <div class="no-results" data-part="empty" hidden>
          <p data-part="empty-message"></p>
          <button type="button" class="button" data-action="show-all">Show all courses</button>
        </div>
        ${mapHtml}
        <div data-part="list"></div>
        <div data-part="past"></div>
        <p class="small" data-part="help">${esc(TEXT.help)}</p>
      </section>
      <footer>
        <div class="data-actions">
          <button type="button" class="button" data-action="export" data-part="export">Export data</button>
          <button type="button" class="button" data-action="import" data-part="import">Import data</button>
          <input type="file" class="visually-hidden" accept="application/json,.json" tabindex="-1" aria-hidden="true" data-part="import-file">
        </div>
        <p class="small" data-part="storage-note"></p>
        <p class="small">${esc(TEXT.sources)}</p>
        <p class="small">${esc(TEXT.estimates)}</p>
        <p class="small">${esc(TEXT.logos)}</p>
      </footer>
    </div>`;
}
