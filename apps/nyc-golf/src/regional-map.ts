import type { GeoJsonObject } from "geojson";
import { DomEvent, DomUtil, geoJSON, latLngBounds, map as leafletMap, point, svg, type Point } from "leaflet";
import { LOCATIONS } from "./locations";
import { markerGroups } from "./marker-groups";
import region from "./region.json";

interface Item {
  id: string;
  rank: number;
  name: string;
  played: boolean;
}

type Place = Item & { site: string; lat: number; lng: number };

const NYC = { lat: 40.7527, lng: -73.9772 };
// Stay inside the edges of the cropped land polygons, including on a wide desktop.
const coverage = latLngBounds([37.1, -77.9], [44.4, -70.1]);
const labels: [string, number, number][] = [
  ["New Jersey", 40.95, -74.86],
  ["Connecticut", 41.27, -73.04],
  ["Long Island", 40.84, -73.25],
  ["Hudson Valley", 41.59, -74.08],
  ["Atlantic Ocean", 40.36, -73.26],
];

export function siteName(id: string): string | undefined {
  return LOCATIONS[id]?.site;
}

export function hasPosition(id: string): boolean {
  return siteName(id) !== undefined;
}

function button(classes: string, text: string, action: () => void): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = classes;
  el.textContent = text;
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    action();
  });
  return el;
}

function marker(items: Place[], site: boolean, zoom: boolean, selected: string | null, activate: () => void) {
  const first = items[0]!;
  const single = items.length === 1;
  const el = button("map-marker", "", activate);
  el.addEventListener("dblclick", (event) => event.stopPropagation());
  el.dataset.ids = items.map((item) => item.id).join(" ");
  el.classList.toggle("map-site", !single && site);
  el.classList.toggle("map-group", !site);
  el.classList.toggle("map-played", site && items.every((item) => item.played));
  if (items.some((item) => item.id === selected)) el.setAttribute("aria-current", "true");

  const sign = document.createElement("span");
  sign.textContent = single ? `#${first.rank}` : String(items.length);
  el.append(sign);
  const names = items.map((item) => `#${item.rank} ${item.name}, ${item.played ? "Played" : "Still to play"}`);
  const where = site ? `at ${first.site}` : "nearby";
  const action = zoom ? "Zoom in" : "Choose a course";
  const prefix = single ? "" : `${items.length} courses ${where}. ${action}. `;
  el.setAttribute("aria-label", prefix + names.join(". "));
  return el;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Leaflet owns the projection, land and gestures. Native buttons in its marker pane handle both
 * keyboard and pointer selection. No tile layer, default icon images or outside requests. */
export function createMap(host: HTMLElement, onPick: (ids: string[]) => void, focusInView: (target: HTMLElement) => void) {
  const map = leafletMap(host, {
    attributionControl: false, zoomControl: false, keyboard: false, trackResize: false,
    scrollWheelZoom: false, boxZoom: false, zoomAnimation: false, inertia: false,
    maxBounds: coverage, maxBoundsViscosity: 1, maxZoom: 11, zoomSnap: 0.125,
    renderer: svg({ padding: 0.5 }),
  });
  geoJSON(region as GeoJsonObject, {
    interactive: false,
    style: { className: "map-land", weight: 1, fillOpacity: 1 },
  }).addTo(map);
  host.tabIndex = 0;
  host.setAttribute("role", "region");
  host.setAttribute("aria-label", "NYC golf courses. Use arrows to pan, plus and minus to zoom.");
  const pane = map.getPanes().markerPane;
  const fitButton = button("button map-fit", "Fit results", () => frame(places));
  const plus = button("button map-zoom-in", "+", () => map.zoomIn());
  const minus = button("button map-zoom-out", "−", () => map.zoomOut());
  plus.setAttribute("aria-label", "Zoom in");
  minus.setAttribute("aria-label", "Zoom out");
  const controls = [fitButton, plus, minus];
  // A pinch or drag can start on a course button, but never on a zoom control.
  controls.forEach((control) => DomEvent.disableClickPropagation(control));
  host.prepend(...controls);
  host.addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80],
    };
    const offset = arrows[event.key];
    if (offset) map.setView(map.unproject(map.project(map.getCenter()).add(offset)), map.getZoom(), { animate: false });
    else if (event.key === "+" || event.key === "=") map.zoomIn();
    else if (event.key === "-") map.zoomOut();
    else return;
    event.preventDefault();
  });

  let places: Place[] = [];
  let selection: string | null = null;
  let fitted = false;
  let needsFit = true;
  const visible = new Map<string, HTMLButtonElement>();
  let view: { zoom: number; origin: Point } | undefined;
  // Replacing a button under a fingertip would detach its touch events, so Leaflet would never
  // receive touchend. While a finger is on the map, a new drawing waits until it is lifted.
  let touched = false;
  let waiting = false;

  // Keep signs attached to the land until they are redrawn, as between pinch frames.
  function follow() {
    if (!view) return;
    const scale = map.getZoomScale(map.getZoom(), view.zoom);
    const offset = map.latLngToLayerPoint(NYC).subtract(view.origin.multiplyBy(scale));
    DomUtil.setTransform(pane, offset, scale);
  }

  function draw() {
    if (touched) {
      waiting = true;
      follow();
      return;
    }
    const focused = document.activeElement;
    const restore = focused instanceof HTMLButtonElement && pane.contains(focused) ? focused.dataset.ids?.split(" ")[0] : null;
    const size = map.getSize();
    const taken: Box[] = controls.map((el) => ({
      x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight,
    }));
    const content = document.createDocumentFragment();
    function put(el: HTMLElement, position: Point, width: number, height: number) {
      const box = { x: position.x - width / 2, y: position.y - height / 2, width, height };
      if (box.x < 0 || box.y < 0 || box.x + width > size.x || box.y + height > size.y) return false;
      if (taken.some((other) => overlaps(other, box))) return false;
      const p = map.containerPointToLayerPoint(position);
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      taken.push(box);
      content.append(el);
      return true;
    }

    const origin = map.latLngToContainerPoint(NYC);
    const points = places.map((place) => ({ ...place, ...map.latLngToContainerPoint(place) }));
    const sites: [string, Point][] = [];
    visible.clear();
    for (const { x, y, items } of markerGroups(points, origin)) {
      const first = items[0]!;
      const site = items.every((item) => item.site === first.site);
      const zoom = !site && map.getZoom() < map.getMaxZoom();
      const el = marker(items, site, zoom, selection, () => {
        if (zoom) frame(items, true);
        else onPick(items.map((item) => item.id));
      });
      const position = point(x, y).round();
      if (!put(el, position, 44, 44)) continue;
      for (const item of items) visible.set(item.id, el);
      if (site && items.length > 1) sites.push([first.site, position]);
    }

    function label(text: string, position: Point, kind: string) {
      const el = document.createElement("span");
      el.className = `map-label ${kind}`;
      el.textContent = text;
      el.setAttribute("aria-hidden", "true");
      return put(el, position, 8 * text.length + 6, 18);
    }
    const dot = document.createElement("span");
    dot.className = "map-origin";
    dot.setAttribute("role", "img");
    dot.setAttribute("aria-label", "NYC, starting point");
    if (put(dot, origin, 18, 18)) {
      for (const [x, y] of [[0, 20], [0, 26], [6, 20], [-6, 20], [0, -20], [28, 0], [-28, 0]] as const) {
        if (label("NYC", origin.add([x, y]), "map-nyc")) break;
      }
    }
    for (const [name, position] of sites) label(name, position.add([0, 34]), "");
    for (const [name, lat, lng] of labels) {
      label(name, map.latLngToContainerPoint([lat, lng]), name === "Atlantic Ocean" ? "map-ocean" : "map-region");
    }
    view = { zoom: map.getZoom(), origin: map.latLngToLayerPoint(NYC) };
    pane.style.transform = "";
    pane.replaceChildren(content);
    if (restore) (visible.get(restore) ?? host).focus({ preventScroll: true });
    plus.setAttribute("aria-disabled", String(map.getZoom() >= map.getMaxZoom()));
    minus.setAttribute("aria-disabled", String(map.getZoom() <= map.getMinZoom()));
  }

  // First try the full width and height. Reserve a strip for controls only where they would
  // cover a result. Zooming into a group can go closer than fitting a single search result.
  function frame(matches: Place[], zoomIn = false) {
    const bounds = latLngBounds(matches.length ? matches : [NYC]);
    const min = zoomIn ? Math.min(map.getZoom() + 0.5, map.getMaxZoom()) : map.getMinZoom();
    // Keep coastline and surrounding sites for context on the first tap. A tighter
    // cluster can still be opened again, up to the final named chooser.
    const max = zoomIn ? Math.min(map.getMaxZoom(), Math.max(9.5, map.getZoom() + 1)) : 9.5;
    for (const inset of [0, fitButton.offsetTop + fitButton.offsetHeight, minus.offsetTop + minus.offsetHeight]) {
      const zoom = Math.max(min, Math.min(max, map.getBoundsZoom(bounds, false, point(60, 60 + inset))));
      const centre = map.project(bounds.getCenter(), zoom).subtract([0, inset / 2]);
      map.setView(map.unproject(centre, zoom), zoom, { animate: false });
      if (matches.every(({ id }) => visible.has(id))) break;
    }
    fitted = !zoomIn;
    needsFit = false;
  }

  map.on("movestart", () => { fitted = false; });
  map.on("zoom", follow);
  map.on("moveend", draw);

  function render() {
    if (!host.clientWidth || !host.clientHeight) return;
    if (touched) {
      waiting = true;
      return;
    }
    const oldSize = map.getSize();
    const resize = oldSize.x !== host.clientWidth || oldSize.y !== host.clientHeight;
    const refit = needsFit || (fitted && resize);
    if (resize || needsFit) {
      map.invalidateSize();
      // getBoundsZoom respects the last minimum, which can be too high after a resize.
      map.setMinZoom(0);
      map.setMinZoom(map.getBoundsZoom(coverage, true));
    }
    if (refit) frame(places);
    else draw();
  }
  new ResizeObserver(render).observe(host);
  for (const type of ["touchstart", "touchend", "touchcancel"] as const) {
    host.addEventListener(type, (event) => {
      touched = [...event.touches].some(({ target }) => host.contains(target as Node));
      if (touched || !waiting) return;
      waiting = false;
      render();
    }, { passive: true });
  }

  return {
    update(items: Item[], selected: string | null, fit: boolean) {
      selection = selected;
      places = items.flatMap((item) => {
        const location = LOCATIONS[item.id];
        return location ? [{ ...item, ...location }] : [];
      });
      needsFit ||= fit;
      render();
    },
    focusMarker(id: string) {
      const place = places.find((item) => item.id === id);
      if (place && !visible.has(id)) map.setView(place, map.getZoom(), { animate: false });
      focusInView(visible.get(id) ?? host);
    },
  };
}
