// The preview is independent of the open course in List. Only View details opens that
// course, and the map always receives the current results and the record on display.
import { entryOf, formatCost, formatDrive, recordSummary } from "./list";
import type { GolfRecord } from "./record";
import { golfCost, type Trip } from "./trips";
import { VISITS, type Price } from "./visits";

type Geography = typeof import("./regional-map");

export const mapHtml = `
  <div class="course-map" data-part="map" hidden>
    <p class="small" data-part="map-loading" role="status" tabindex="-1">Loading map…</p>
    <div data-part="map-error" hidden></div>
    <p data-part="map-missing" role="status" hidden></p>
    <div class="map-board" hidden>
      <div class="map-body">
        <div class="map-canvas" data-part="map-canvas"></div>
        <div class="map-credits">
          <a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html" rel="noopener" target="_blank">U.S. Census Bureau</a>
          <a href="https://www.openstreetmap.org/copyright" rel="noopener" target="_blank">© OpenStreetMap contributors</a>
          <a href="https://github.com/ryankelley7/ryankelley7.github.io/blob/main/apps/nyc-golf/src/locations.ts" rel="noopener" target="_blank">Map data</a>
          <a href="https://leafletjs.com" rel="noopener" target="_blank">Leaflet</a>
        </div>
      </div>
      <div class="map-preview" data-part="map-preview"></div>
    </div>
  </div>`;

export function mountMapView(
  root: HTMLElement,
  esc: (text: string) => string,
  priceLabels: Record<Price["from"], string>,
  focusInView: (target: HTMLElement) => void,
) {
  const loading = root.querySelector<HTMLElement>('[data-part="map-loading"]')!;
  const error = root.querySelector<HTMLElement>('[data-part="map-error"]')!;
  const missing = root.querySelector<HTMLElement>('[data-part="map-missing"]')!;
  const board = root.querySelector<HTMLElement>(".map-board")!;
  const preview = root.querySelector<HTMLElement>(".map-preview")!;
  let host = root.querySelector<HTMLElement>(".map-canvas")!;
  let geography: Geography | undefined;
  let canvas: ReturnType<Geography["createMap"]> | undefined;
  let pending = false;
  let fit = true;
  let list: Trip[] = [];
  let record: GolfRecord;
  let friend: string | undefined;
  let choices: string[] = [];
  let selected: string | null = null;

  const close = '<button type="button" class="map-dismiss" data-action="map-close" data-focus="map:close" aria-label="Close preview">×</button>';

  function status(course: Trip): string {
    const entry = entryOf(record, course.id);
    if (!entry.played) return "Still to play";
    return entry.rounds.length ? `Played · ${esc(recordSummary(entry))}` : "Played";
  }

  function choiceHtml(course: Trip): string {
    const id = esc(course.id);
    const played = entryOf(record, course.id).played;
    const price = VISITS[course.id]?.price;
    const cost = course.cost === null || !price
      ? '<span class="small">Price not published</span>'
      : `${formatCost(course.cost)}<span class="small">solo est.${priceLabels[price.from] ? ` · ${priceLabels[price.from]}` : ""}</span>`;
    return `<button type="button" class="button map-choice" data-action="map-course" data-id="${id}" data-focus="map:${id}">
        <span class="map-rank${played ? " is-played" : ""}">#${course.rank}</span>
        <span>${esc(course.name)}<span class="small">${status(course)}</span></span>
        <span>${cost}</span>
      </button>`;
  }

  function chooserHtml(options: Trip[]): string {
    const first = options[0]!;
    const site = geography?.siteName(first.id);
    const together = site && options.every((course) => geography?.siteName(course.id) === site);
    return `<div class="preview-heading">
        <h3 class="serif" tabindex="-1" data-focus="map:title">${together ? esc(site) : "Choose a course"}</h3>
        ${close}
      </div>
      <p class="town">${together ? `${esc(first.town)} · ${options.length} courses at this site` : `${options.length} nearby courses`}</p>
      ${options.map(choiceHtml).join("")}`;
  }

  function previewHtml(course: Trip, count: number): string {
    const visit = VISITS[course.id];
    const golf = golfCost(course.id);
    const price = visit?.price;
    const label = price ? priceLabels[price.from] : "Price not published";
    const owner = friend === undefined ? "My record" : `${esc(friend)}’s record`;
    return `<div class="preview-heading">
        <div>
          <p class="map-status">${owner} / ${status(course)}</p>
          <h3 tabindex="-1" data-focus="map:title">#${course.rank} &nbsp;${esc(course.name)}</h3>
        </div>
        ${close}
      </div>
      <p class="town">${esc(course.town)} &nbsp;/&nbsp; ${esc(course.access)}</p>
      <dl class="card-meta">
        <div><dt>NYC drive</dt><dd>${formatDrive(course.range)}</dd></div>
        <div><dt>Golf</dt><dd>${golf === null ? "–" : formatCost(golf)}</dd></div>
        <div><dt>Solo trip</dt><dd>${course.cost === null ? "–" : formatCost(course.cost)}</dd></div>
      </dl>
      ${label ? `<strong class="map-price-note">${label}</strong>` : ""}
      <p class="small">Weekend morning estimates${price ? ` for an NYC resident ${price.walk === null ? "with a cart" : "on foot"}. Solo includes tolls and gas.` : " from NYC."} Check before booking.</p>
      <div class="preview-actions">
        <button type="button" class="button button-main" data-action="map-details" data-focus="map:details">View details</button>
        ${count > 1 ? `<button type="button" class="button" data-action="map-choices" data-focus="map:choices">${count === 2 ? "Both courses" : `All ${count} courses`}</button>` : ""}
      </div>`;
  }

  function focusPreview(details = true): void {
    const target = preview.querySelector<HTMLElement>(details ? '[data-action="map-details"]' : "h3");
    // On short screens the whole preview may not fit below a friend's banner.
    preview.scrollIntoView?.({ block: "nearest" });
    if (target) focusInView(target);
  }

  function pick(ids: string[]): void {
    choices = ids;
    selected = ids.length === 1 ? ids[0]! : null;
    draw();
    focusPreview(false);
  }

  function draw(): void {
    if (root.hidden || !geography || !error.hidden) return;
    try {
      board.hidden = false;
      canvas ??= geography.createMap(host, pick, focusInView);
      const { hasPosition } = geography;
      const positioned = list.filter(({ id }) => hasPosition(id));
      const absent = list.filter(({ id }) => !hasPosition(id));
      missing.hidden = absent.length === 0;
      missing.className = absent.length ? "notice notice-warning" : "";
      missing.textContent = absent.length ? `Location unavailable for ${absent.map((c) => c.name).join(", ")}. See List for details.` : "";

      // A filter or an updated record can hide any number of courses at the chosen site.
      const options = positioned.filter(({ id }) => choices.includes(id));
      if (selected && !options.some(({ id }) => id === selected)) options.length = 0;
      choices = options.map(({ id }) => id);
      if (options.length < 2) selected = choices[0] ?? null;
      const course = options.find(({ id }) => id === selected);
      const html = course ? previewHtml(course, options.length) : options.length ? chooserHtml(options) : `
        <h3>Weekend drive from NYC</h3>
        <p class="small">Estimates for 8 to 10 AM. Locations are approximate.</p>
        <p class="small">Choose a rank for a preview. Yellow means played. Tap a circle to zoom in or stacked signs to choose a course.</p>`;
      preview.innerHTML = html;
      const items = positioned.map(({ id, name, rank }) => ({ id, name, rank, played: entryOf(record, id).played }));
      canvas.update(items, selected ?? choices[0] ?? null, fit);
      fit = false;
      if (loading === root.ownerDocument.activeElement) host.focus({ preventScroll: true });
      loading.hidden = true;
    } catch {
      failed();
    }
  }

  function failed(): void {
    board.hidden = missing.hidden = true;
    error.innerHTML = `<div class="notice notice-warning">
        <p role="alert">The map couldn’t load. Try again or see these courses in List.</p>
        <button type="button" class="button" data-action="map-retry">Retry</button>
        <button type="button" class="button" data-action="list">List</button>
      </div>`;
    error.hidden = false;
    if (loading === root.ownerDocument.activeElement) error.querySelector("button")?.focus();
    loading.hidden = true;
    // A partially initialized map may have attached listeners to this element.
    const fresh = root.ownerDocument.createElement("div");
    fresh.className = "map-canvas";
    fresh.dataset.part = "map-canvas";
    host.replaceWith(fresh);
    host = fresh;
    canvas = undefined;
    fit = true;
  }

  async function load(retrying = false): Promise<void> {
    if (pending) return;
    pending = true;
    error.hidden = true;
    loading.hidden = false;
    if (retrying) loading.focus({ preventScroll: true });
    try {
      geography = await import("./regional-map");
      // The golfer can return to List or change the search while the code is in flight.
      draw();
    } catch {
      failed();
    } finally {
      pending = false;
    }
  }

  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-action]") : null;
    if (!target) return;
    switch (target.dataset.action) {
      case "map-retry":
        void load(true);
        break;
      case "map-course":
        selected = target.dataset.id ?? null;
        draw();
        focusPreview(false);
        break;
      case "map-choices":
        pick(choices);
        break;
      case "map-close": {
        const id = selected ?? choices[0];
        selected = null;
        choices = [];
        draw();
        if (id) canvas?.focusMarker(id);
        break;
      }
    }
  });

  return {
    get selected() { return selected; },
    fitOnShow() { fit = true; },
    focusPreview,
    hide() {
      // Clear the displayed record before hiding the canvas. Keep the selection
      // and camera so the next view can show the same site with current data.
      preview.replaceChildren();
      canvas?.update([], null, false);
      list = [];
      record = { version: 1, courses: {} };
      friend = undefined;
    },
    show(results: Trip[], shown: GolfRecord, viewing?: string) {
      list = results;
      record = shown;
      friend = viewing;
      if (geography) draw();
      else if (error.hidden) void load();
    },
  };
}
