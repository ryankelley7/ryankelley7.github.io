// Which logo each course shows, and on which tile. The files are the owners' trademarks, fitted into 168×120 pixels,
// twice the largest size the page draws them at.

import type { Course } from "./courses";

interface Logo {
  /** The file's name in logos/, without .webp. Courses run by one organisation share its file. */
  file: string;
  /** "light" for a logo made for a light background, "dark" for one made for a dark background. */
  tile: "light" | "dark";
}

const LOGOS: Readonly<Record<string, Logo | undefined>> = {
  "bethpage-black": { file: "bethpage-black", tile: "light" },
  ballyowen: { file: "crystal-resort", tile: "light" },
  "yale-golf-course": { file: "yale", tile: "light" },
  "neshanic-valley": { file: "somerset", tile: "light" },
  "great-river": { file: "great-river", tile: "light" },
  "bally-s-golf-links-at-ferry-point": { file: "ferry-point", tile: "dark" },
  "rock-spring": { file: "rock-spring", tile: "light" },
  "knoll-west": { file: "knoll", tile: "light" },
  "the-links-at-union-vale": { file: "union-vale", tile: "dark" },
  "the-architects-golf-club": { file: "architects", tile: "light" },
  "crystal-springs": { file: "crystal-resort", tile: "light" },
  "richter-park": { file: "richter", tile: "light" },
  "heron-glen": { file: "heron-glen", tile: "light" },
  "pound-ridge": { file: "pound-ridge", tile: "light" },
  "crystal-springs-wild-turkey": { file: "crystal-resort", tile: "light" },
  "mansion-ridge": { file: "mansion-ridge", tile: "light" },
  "francis-a-byrne": { file: "essex-seal", tile: "light" },
  "the-view-at-morgan-hill": { file: "morgan-hill", tile: "dark" },
  "hominy-hill": { file: "monmouth", tile: "dark" },
  "harbor-links": { file: "harbor-links", tile: "dark" },
  centennial: { file: "centennial", tile: "dark" },
  "hudson-hills": { file: "westchester", tile: "light" },
  "willow-creek": { file: "willow-creek", tile: "light" },
  "middle-bay": { file: "middle-bay", tile: "light" },
  "mill-pond": { file: "mill-pond", tile: "light" },
  "rock-hill": { file: "rock-hill", tile: "light" },
  "cherry-creek-the-links": { file: "cherry-links", tile: "light" },
  "crab-meadow": { file: "crab-meadow", tile: "light" },
  "hendricks-field": { file: "essex-seal", tile: "light" },
  "knob-hill": { file: "knob-hill", tile: "light" },
  "river-vale": { file: "river-vale", tile: "light" },
  "whitney-farms": { file: "whitney", tile: "light" },
  "west-point": { file: "west-point", tile: "light" },
  "rutgers-university": { file: "rutgers", tile: "light" },
  "phillip-j-rotella": { file: "rotella", tile: "light" },
  skyview: { file: "skyview", tile: "dark" },
  "patriot-hills": { file: "patriot-hills", tile: "light" },
  "spooky-brook": { file: "somerset", tile: "light" },
  "shawnee-inn": { file: "shawnee", tile: "light" },
  "quail-brook": { file: "somerset", tile: "light" },
  "oak-hills-park": { file: "oak-hills", tile: "light" },
  "old-bridge": { file: "old-bridge", tile: "light" },
  casperkill: { file: "casperkill", tile: "dark" },
  "mountain-view": { file: "mercer", tile: "light" },
  ridgefield: { file: "ridgefield", tile: "dark" },
  "galloping-hill": { file: "galloping-hill", tile: "light" },
  "royce-brook": { file: "royce-brook", tile: "dark" },
  "cherry-creek-the-woods": { file: "cherry-woods", tile: "light" },
  // Past the first 50 courses, only those whose operator's logo is already here have one.
  "black-bear": { file: "crystal-resort", tile: "light" },
  "knoll-east": { file: "knoll", tile: "light" },
  weequahic: { file: "essex-seal", tile: "light" },
  dunwoodie: { file: "westchester", tile: "light" },
  "sprain-lake": { file: "westchester", tile: "light" },
  "saxon-woods": { file: "westchester", tile: "light" },
  "maple-moor": { file: "westchester", tile: "light" },
  mohansic: { file: "westchester", tile: "light" },
  "green-knoll": { file: "somerset", tile: "light" },
  warrenbrook: { file: "somerset", tile: "light" },
  "howell-park": { file: "monmouth", tile: "dark" },
  "shark-river": { file: "monmouth", tile: "dark" },
  "charleston-north": { file: "monmouth", tile: "dark" },
  "charleston-south": { file: "monmouth", tile: "dark" },
  "pine-brook": { file: "monmouth", tile: "dark" },
  "bel-aire": { file: "monmouth", tile: "dark" },
  "mercer-oaks-east": { file: "mercer", tile: "light" },
  "mercer-oaks-west": { file: "mercer", tile: "light" },
  "princeton-cc": { file: "mercer", tile: "light" },
  "hopewell-valley": { file: "mercer", tile: "light" },
};

/** The top 50 courses with no logo here, whose tiles show initials. So do those of other courses with none. */
export const WITHOUT_LOGO: readonly string[] = [
  "bethpage-red",
  "eisenhower-park-red",
  "monster",
  "oxford-greens",
  "vue-hamden",
];

/** The logo files' addresses under the app's own path, by path in this folder. */
export const LOGO_URLS = import.meta.glob<string>("./logos/*.webp", { eager: true, query: "?url", import: "default" });

export function logoOf(course: Course): { url: string; tile: Logo["tile"] } | null {
  const logo = LOGOS[course.id];
  const url = logo && LOGO_URLS[`./logos/${logo.file}.webp`];
  return url ? { url, tile: logo.tile } : null;
}

const LEFT_OUT = new Set(["the", "at", "of", "golf", "club", "course"]);

/** The first letters of the name's first two telling words, or the first two letters of its only one. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => /[a-z]/i.test(word) && !LEFT_OUT.has(word.toLowerCase()));
  const [first = "", second] = words;
  return second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2);
}

/**
 * A course's logo on its tile, or its initials when it has no logo or the file fails to load.
 * It is decoration: the course's name is always written beside it, or said in the wall's place.
 */
export function logoTile(document: Document, course: Course): HTMLElement {
  const tile = document.createElement("span");
  tile.setAttribute("aria-hidden", "true");
  const showInitials = () => {
    tile.className = "tile tile-initials";
    tile.textContent = initials(course.name);
  };
  const logo = logoOf(course);
  if (!logo) {
    showInitials();
    return tile;
  }
  const image = document.createElement("img");
  image.alt = "";
  // Set before the address, or the browser would start loading at once.
  image.setAttribute("loading", "lazy");
  image.addEventListener("error", showInitials);
  image.src = logo.url;
  tile.className = `tile tile-${logo.tile}`;
  tile.append(image);
  return tile;
}
