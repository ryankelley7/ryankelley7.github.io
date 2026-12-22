// The page: renders the stats, filters, course list and details into a root element and handles
// every interaction. The browser facilities that tests replace (storage, dialogs, downloads and
// the layout query) come in through AppEnv. All course and record text is escaped with esc().

import { COURSES, type Course } from "./courses";
import { LANDSCAPE } from "./landscape";
import {
  SORT_KEYS,
  chooseSort,
  formatDrive,
  initialState,
  listCourses,
  matchesFilters,
  progress,
  recordSummary,
  regionsByRank,
  type Progress,
  type SortKey,
  type Status,
} from "./list";
import { logoTile } from "./logos";
import {
  CORRUPT_PREFIX,
  RECORD_KEY,
  createRecordStore,
  parseImport,
  summarizeImport,
  validateRound,
  type CourseEntry,
  type ImportSummary,
} from "./record";
import { REGION_COLORS } from "./regions";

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
  /** Matches at 640px and wider, where the list is a table instead of cards. */
  wide: WideQuery;
}

const TEXT = {
  intro:
    "The top 50 public-access courses within a 2-hour drive of Greenpoint, Brooklyn, ranked from published lists, and which ones I've played.",
  wall: "Every course's logo, in rank order. A logo gets its color and a ring when you mark the course played.",
  help: "Tap Mark played once you've played a course. Tap a course name for details and to log rounds.",
  storage:
    "Your record is saved in this browser. Export it to back it up or move it to another device. Before booking, check each course's residency rules and current status.",
  sources:
    "Ranking: Golfweek Best Courses You Can Play (2026/2025 state lists) first, then Golf Digest, then GolfPass Golfers' Choice 2026. Drive times are no-traffic estimates from Greenpoint via OpenStreetMap routing (OSRM). Yardage and slope are from the back tees, gathered from course sites and GolfPass in October 2026.",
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
  yards: "Yards",
  slope: "Slope",
  record: "Your record",
};
const COLUMN_HEADINGS: Record<SortKey, string> = {
  rank: "Rank",
  name: "Course",
  drive: "Drive",
  yards: "Yards",
  slope: "Slope",
  record: "Your record",
};

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value: string | number): string => String(value).replace(/[&<>"']/g, (ch) => ENTITIES[ch] ?? ch);

const dash = (value: number | null): string => (value === null ? "–" : value.toLocaleString("en-US"));
const displayUrl = (url: string): string => url.replace(/^https?:\/\/(www\.)?/, "");
/** The slope of a course of standard difficulty, and the highest slope there is. */
const STANDARD_SLOPE = 113;
const HIGHEST_SLOPE = 155;

/** A slope number with a small bar under it, empty at standard difficulty and full at the highest. */
function slopeHtml(slope: number | null): string {
  if (slope === null) return dash(slope);
  const share = Math.min(1, Math.max(0, (slope - STANDARD_SLOPE) / (HIGHEST_SLOPE - STANDARD_SLOPE)));
  return `${slope}<span class="slope-bar" aria-hidden="true"><span style="width: ${Math.round(share * 100)}%"></span></span>`;
}

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function importPrompt(summary: ImportSummary): string {
  return [
    "Replace your record with this file?",
    `${plural(summary.played, "listed course")} will be marked played, holding ${plural(summary.rounds, "round")}.`,
    `${plural(summary.unlisted, "entry", "entries")} for courses not in the list will be kept but not shown.`,
  ].join("\n\n");
}

interface FormValues {
  date: string;
  score: string;
  notes: string;
}

export function mountApp(root: HTMLElement, env: AppEnv): void {
  const store = createRecordStore(env.storage, env.now);
  store.load();
  const state = initialState();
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
  const statusEl = part("status");
  const regionEl = part("region");
  const searchInput = part<HTMLInputElement>("search");
  const sortBar = part("sort-bar");
  const sortSelect = part<HTMLSelectElement>("sort");
  const dirButton = part<HTMLButtonElement>("dir");
  const countEl = part("count");
  const listEl = part("list");
  const fileInput = part<HTMLInputElement>("import-file");

  // Controls a keyboard user can be on, in page order, each named by a data-focus key.
  const focusables = () =>
    [...root.querySelectorAll<HTMLElement>("[data-focus]")].filter((el) => el.closest("[hidden]") === null);

  // Re-rendering replaces elements, so focus is carried over by each control's data-focus key.
  // When the focused control is gone or hidden, focus moves to the nearest control that came
  // after it, or else before it, so keyboard and screen reader users keep their place.
  function keepingFocus(update: () => void): void {
    const active = root.ownerDocument.activeElement;
    const focused = active instanceof HTMLElement && root.contains(active) ? active : null;
    const key = focused?.dataset.focus;
    const before = key === undefined ? [] : focusables().map((el) => el.dataset.focus);
    update();
    if (!focused || key === undefined || (focused.isConnected && focused.closest("[hidden]") === null)) return;
    const at = before.indexOf(key);
    const candidates = [key, ...before.slice(at + 1), ...before.slice(0, at).reverse()];
    const now = new Map(focusables().map((el) => [el.dataset.focus, el]));
    candidates.map((candidate) => now.get(candidate)).find((el) => el !== undefined)?.focus();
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
  const listTiles = new Map(COURSES.map((course) => [course.id, logoTile(root.ownerDocument, course)]));

  let lastNotices = "";
  function renderNotices(): void {
    const html = noticesHtml();
    // Unchanged notices are left alone, so screen readers do not announce them again.
    if (html === lastNotices) return;
    lastNotices = html;
    noticesEl.innerHTML = html;
  }

  function render(resetForm = false): void {
    keepingFocus(() => {
      renderNotices();
      const totals = progress(COURSES, store.record);
      playedEl.innerHTML = `${totals.played} of ${totals.total} played <span class="percent">${totals.percent}% of the list</span>`;
      for (const { course, item } of wall) item.classList.toggle("played", store.entry(course.id).played);
      statsEl.innerHTML = statsHtml(totals);
      statusEl.innerHTML = statusChipsHtml();
      regionEl.innerHTML = regionChipsHtml();
      sortBar.hidden = env.wide.matches;
      sortSelect.value = state.sort;
      dirButton.innerHTML =
        state.dir === 1 ? `<span aria-hidden="true">↑</span> Ascending` : `<span aria-hidden="true">↓</span> Descending`;
      const list = listCourses(COURSES, store.record, state);
      const count = `${list.length} of ${COURSES.length} courses`;
      if (countEl.textContent !== count) countEl.textContent = count;
      // Typing in the round form survives a re-render, unless a round was just logged.
      const kept = resetForm ? null : readOpenForm();
      const form = kept && kept.id === state.open ? kept.values : defaultForm();
      listEl.innerHTML = env.wide.matches ? tableHtml(list, form) : cardsHtml(list, form);
      for (const slot of listEl.querySelectorAll<HTMLElement>("[data-logo]")) {
        const tile = listTiles.get(slot.dataset.logo ?? "");
        if (tile) slot.append(tile);
      }
    });
  }

  function noticesHtml(): string {
    const parts: string[] = [];
    if (store.saveBlocked) {
      parts.push(
        `<p class="notice notice-error" role="alert">Saved data in this browser could not be read, and there was no room to back it up, so changes will not be saved. Export your record before you close this page to keep them.</p>`,
      );
    } else if (store.saveFailed) {
      parts.push(
        `<p class="notice notice-error" role="alert">Your changes were not saved: this browser's storage is unavailable or full. They stay on this page until you close it. Export your record to keep them.</p>`,
      );
    }
    const copies = store.corruptCopies();
    if (copies.length > 0) {
      const items = copies
        .map((key) => {
          const when = esc(key.slice(CORRUPT_PREFIX.length));
          return `<li><span class="copy-name">Copy from ${when}</span>
            <button type="button" class="button" data-action="download-copy" data-key="${esc(key)}" data-focus="download:${esc(key)}" aria-label="Download copy from ${when}">Download</button>
            <button type="button" class="button" data-action="delete-copy" data-key="${esc(key)}" data-focus="delete-copy:${esc(key)}" aria-label="Delete copy from ${when}">Delete</button></li>`;
        })
        .join("");
      parts.push(`<section class="notice notice-warning" aria-labelledby="copies-heading">
        <h2 id="copies-heading">Saved data that could not be read</h2>
        <p>This browser held saved data the app could not read. The app kept a copy and started with an empty record. Download each copy to keep it, or delete it.</p>
        <ul class="copies" role="list">${items}</ul>
      </section>`);
    }
    return parts.join("");
  }

  function statsHtml(p: Progress): string {
    const stat = (label: string, value: string, sub = "") =>
      `<div><dt>${label}</dt><dd class="serif">${value}</dd>${sub ? `<dd class="sub">${sub}</dd>` : ""}</div>`;
    return [
      stat("Top 10", `${p.top10} of 10`),
      stat("Top 25", `${p.top25} of 25`),
      stat("Rounds logged", String(p.rounds)),
      p.closest
        ? stat("Closest unplayed", esc(p.closest.name), `${esc(p.closest.town)}, ${formatDrive(p.closest.drive)}`)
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
      const played = inRegion.filter((course) => store.entry(course.id).played).length;
      const label = `${region} ${played}/${inRegion.length}`;
      return chipHtml("region", region, label, state.region === region, REGION_COLORS[region]);
    });
    return [chipHtml("region", "all", "All regions", state.region === "all", "--accent"), ...chips].join("");
  }

  function toggleHtml(course: Course, entry: CourseEntry): string {
    const words = entry.played ? "Played" : "Mark played";
    const text = entry.played ? `<span aria-hidden="true">✓</span> ${words}` : words;
    return `<button type="button" class="button toggle${entry.played ? " button-main" : ""}" data-action="toggle" data-id="${esc(course.id)}" data-focus="toggle:${esc(course.id)}" aria-label="${words}: ${esc(course.name)}">${text}</button>`;
  }

  function nameHtml(course: Course, open: boolean): string {
    const controls = open ? ` aria-controls="details-${esc(course.id)}"` : "";
    return `<button type="button" class="name serif" data-action="open" data-id="${esc(course.id)}" data-focus="open:${esc(course.id)}" aria-expanded="${open}"${controls}>${esc(course.name)}</button>`;
  }

  /** Where render() puts the course's tile. */
  const logoSlot = (course: Course): string => `<span class="logo" data-logo="${esc(course.id)}"></span>`;

  function headingHtml(key: SortKey): string {
    const active = state.sort === key;
    const sort = active ? ` aria-sort="${state.dir === 1 ? "ascending" : "descending"}"` : "";
    const arrow = active ? `<span aria-hidden="true"> ${state.dir === 1 ? "↑" : "↓"}</span>` : "";
    return `<th scope="col"${sort}><button type="button" class="sort" data-action="sort" data-sort="${key}" data-focus="sort:${key}">${COLUMN_HEADINGS[key]}${arrow}</button></th>`;
  }

  function tableHtml(list: Course[], form: FormValues): string {
    const rows = list
      .map((course) => {
        const entry = store.entry(course.id);
        const open = state.open === course.id;
        const row = `<tr class="course">
          <td class="rank">${course.rank}</td>
          <th scope="row"><div class="cell-name">${logoSlot(course)}<div>${nameHtml(course, open)}<span class="town">${esc(course.town)} · ${esc(course.access)}</span></div></div></th>
          <td>${formatDrive(course.drive)}</td>
          <td>${dash(course.yards)}</td>
          <td>${slopeHtml(course.slope)}</td>
          <td><div class="cell-record"><span class="record">${esc(recordSummary(entry))}</span>${toggleHtml(course, entry)}</div></td>
        </tr>`;
        return open ? `${row}<tr class="detail"><td colspan="6">${detailsHtml(course, entry, form)}</td></tr>` : row;
      })
      .join("");
    return `<div class="table-wrap"><table>
      <thead><tr>${SORT_KEYS.map(headingHtml).join("")}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  function cardsHtml(list: Course[], form: FormValues): string {
    const cards = list
      .map((course) => {
        const entry = store.entry(course.id);
        const open = state.open === course.id;
        return `<li class="card">
          <div class="card-top">
            ${logoSlot(course)}
            <div class="card-title">
              ${nameHtml(course, open)}
              <span class="town">${esc(course.town)}</span>
              <span class="town">${esc(course.access)}</span>
            </div>
            <span class="rank"><span aria-hidden="true">No. </span><span class="visually-hidden">Rank </span>${course.rank}</span>
          </div>
          <dl class="card-meta">
            <div><dt>Drive</dt><dd>${formatDrive(course.drive)}</dd></div>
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

  function detailsHtml(course: Course, entry: CourseEntry, form: FormValues): string {
    const id = esc(course.id);
    const info: [string, string][] = [
      ["Rankings", esc(course.lists)],
      ["Back tees", course.yards === null ? "–" : `${dash(course.yards)} yds · slope ${dash(course.slope)}`],
      ["Drive", `${formatDrive(course.drive)} · ${course.miles} mi from Greenpoint (no traffic)`],
      ["Access", `${esc(course.access)} · ${course.holes} holes`],
    ];
    if (course.note) info.push(["Note", esc(course.note)]);
    info.push([
      "Website",
      `<a class="site-link" href="${esc(course.url)}" target="_blank" rel="noopener" data-focus="site">${esc(displayUrl(course.url))}</a>`,
    ]);
    // Newest date first; on the same date, the most recently logged first.
    const rounds = entry.rounds
      .map((round, index) => ({ round, index }))
      .sort((a, b) => (a.round.date < b.round.date ? 1 : a.round.date > b.round.date ? -1 : b.index - a.index))
      .map(
        ({ round, index }, position) => `<li>
          <span class="score">${round.score ?? "–"}</span>
          <span class="date">${esc(round.date)}</span>
          <span class="notes">${esc(round.notes)}</span>
          <button type="button" class="del" data-action="delete-round" data-id="${id}" data-index="${index}" data-focus="delete:${position}" aria-label="Delete round on ${esc(round.date)}">✕</button>
        </li>`,
      )
      .join("");
    return `<div class="details" id="details-${id}">
      <dl class="info">${info.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl>
      ${rounds ? `<ul class="rounds" role="list">${rounds}</ul>` : `<p class="small no-rounds">No rounds logged yet.</p>`}
      <form class="round-form" data-id="${id}" novalidate>
        <label class="visually-hidden" for="round-date">Date</label>
        <input type="date" class="field" id="round-date" name="date" value="${esc(form.date)}" data-focus="form:date">
        <label class="visually-hidden" for="round-score">Score</label>
        <input type="text" class="field" id="round-score" name="score" inputmode="numeric" autocomplete="off" placeholder="Score" value="${esc(form.score)}" data-focus="form:score">
        <label class="visually-hidden" for="round-notes">Notes</label>
        <input type="text" class="field" id="round-notes" name="notes" placeholder="Notes (tees, who you played with…)" value="${esc(form.notes)}" data-focus="form:notes">
        <button type="submit" class="button button-main" data-focus="form:submit">Add round</button>
        <p class="form-error" role="alert"></p>
      </form>
    </div>`;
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
    const open = state.open === null ? undefined : courseById.get(state.open);
    if (open && !matchesFilters(open, store.record, state)) state.open = null;
  }

  async function importFile(file: File): Promise<void> {
    let text: string;
    try {
      text = await file.text();
    } catch {
      env.alert("Import failed: the file could not be read. Your record has not changed.");
      return;
    }
    const result = parseImport(text);
    if (!result.ok) {
      env.alert(`Import failed: ${result.error}. Your record has not changed.`);
      return;
    }
    if (!env.confirm(importPrompt(summarizeImport(result.value, listedIds)))) return;
    store.replace(result.value);
    render();
  }

  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-action]") : null;
    if (!target) return;
    const { id = "", value = "", key = "" } = target.dataset;
    switch (target.dataset.action) {
      case "toggle":
        if (store.togglePlayed(id)) render();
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
          closeIfHidden();
          render();
        }
        break;
      case "region":
        if (state.region !== value) {
          state.region = value;
          closeIfHidden();
          render();
        }
        break;
      case "delete-round": {
        const index = Number(target.dataset.index);
        const round = store.entry(id).rounds[index];
        if (round && env.confirm(`Delete the round on ${round.date}?`)) {
          store.deleteRound(id, index);
          render();
        }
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
        if (env.confirm("Delete this copy of the unreadable data? It cannot be recovered.")) {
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
    closeIfHidden();
    render();
  });

  sortSelect.addEventListener("change", () => {
    chooseSort(state, sortSelect.value as SortKey);
    render();
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) void importFile(file);
  });

  // The origin is shared with other pages on ryankelley7.github.io, so only this app's keys count.
  // A null key means another page cleared all of localStorage.
  root.ownerDocument.defaultView?.addEventListener("storage", (event) => {
    if (event.key === null || event.key === RECORD_KEY) {
      // Changes this tab could not save exist only here, so they are kept rather than replaced
      // by the other tab's record, as this tab's notice promises.
      if (store.hasUnsavedChanges) return;
      store.load();
      render();
    } else if (event.key.startsWith(CORRUPT_PREFIX)) {
      keepingFocus(renderNotices);
    }
  });

  env.wide.addEventListener("change", () => render());

  render();
}

function shellHtml(): string {
  const sortOptions = SORT_KEYS.map((key) => `<option value="${key}">${SORT_LABELS[key]}</option>`).join("");
  return `
    <header class="hero">
      <div class="column">
        <h1>NYC Public Golf</h1>
        <p class="intro">${esc(TEXT.intro)}</p>
      </div>
      ${LANDSCAPE}
    </header>
    <div class="page column">
      <div data-part="notices"></div>
      <section class="progress" aria-labelledby="played-heading">
        <h2 class="serif" id="played-heading" data-part="played"></h2>
        <ul class="wall" data-part="wall" aria-hidden="true"></ul>
        <p class="small">${esc(TEXT.wall)}</p>
        <dl class="stats" data-part="stats"></dl>
      </section>
      <section class="courses" aria-labelledby="courses-heading">
        <h2 class="serif" id="courses-heading">The courses</h2>
        <div class="chips" role="group" aria-label="Record" data-part="status"></div>
        <div class="chips" role="group" aria-label="Region" data-part="region"></div>
        <div class="search">
          <label class="small" for="search">Search</label>
          <input type="search" class="field" id="search" data-part="search" placeholder="Course or town" autocomplete="off" spellcheck="false">
        </div>
        <div class="sort-bar" data-part="sort-bar">
          <label class="small" for="sort">Sort by</label>
          <select class="field" id="sort" data-part="sort" data-focus="sort-by">${sortOptions}</select>
          <button type="button" class="button sort-dir" data-action="reverse" data-part="dir" data-focus="sort-dir"></button>
        </div>
        <p class="small" data-part="count" aria-live="polite"></p>
        <div data-part="list"></div>
        <p class="small">${esc(TEXT.help)}</p>
      </section>
      <footer>
        <div class="data-actions">
          <button type="button" class="button" data-action="export">Export data</button>
          <button type="button" class="button" data-action="import">Import data</button>
          <input type="file" class="visually-hidden" accept="application/json,.json" tabindex="-1" aria-hidden="true" data-part="import-file">
        </div>
        <p class="small">${esc(TEXT.storage)}</p>
        <p class="small">${esc(TEXT.sources)}</p>
        <p class="small">${esc(TEXT.logos)}</p>
      </footer>
    </div>`;
}
