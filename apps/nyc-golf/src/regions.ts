import type { Region } from "./courses";

/** Each region's colour in colors.css. A region missing here fails the typecheck. */
export const REGION_COLORS: Readonly<Record<Region, string>> = {
  "Long Island": "--region-long-island",
  "New Jersey": "--region-new-jersey",
  Connecticut: "--region-connecticut",
  NYC: "--region-nyc",
  "Hudson Valley": "--region-hudson-valley",
  Pennsylvania: "--region-pennsylvania",
};
