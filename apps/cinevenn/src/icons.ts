// The app's own drawings: its mark and its icons. They take their colours from the text around them or
// from the stylesheets, so both themes work. The name of whatever they belong to is always beside them.

import { drawing } from "./dom";

const icon = (paths: string) => () =>
  drawing(`<svg class="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`);

export const ICONS = {
  want: icon('<path d="M6.5 3.5h11v17L12 16.2l-5.500 4.300z"/>'),
  seen: icon('<path d="M2.500 12C5 7.800 8.200 5.700 12 5.700S19 7.800 21.500 12C19 16.200 15.800 18.300 12 18.300S5 16.200 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>'),
  no: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  liked: icon('<path d="M7.500 10.500v9.500H4v-9.500zM7.500 10.500l4-7c1.700 0 2.700 1.300 2.400 2.900l-.7 3.400h5a2 2 0 0 1 2 2.400l-1.200 6a2.200 2.200 0 0 1-2.200 1.800H7.500"/>'),
  neutral: icon('<circle cx="12" cy="12" r="8.500"/><path d="M8.500 15h7"/><circle cx="9" cy="10" r=".6"/><circle cx="15" cy="10" r=".6"/>'),
  disliked: icon('<path d="M7.500 13.500V4H4v9.500zM7.500 13.500l4 7c1.700 0 2.700-1.300 2.400-2.900l-.7-3.400h5a2 2 0 0 0 2-2.400l-1.200-6A2.200 2.200 0 0 0 16.800 4H7.500"/>'),
  unseen: icon('<path d="M4 4l16 16"/><path d="M9.500 6.100A9 9 0 0 1 12 5.700c3.800 0 7 2.100 9.500 6.300a16 16 0 0 1-2.700 3.400M6.300 7.600C4.800 8.700 3.600 10.100 2.500 12c2.500 4.200 5.700 6.300 9.500 6.300 1.700 0 3.200-.4 4.600-1.200"/>'),
  skip: icon('<path d="M5 6l6 6-6 6M12.500 6l6 6-6 6"/>'),
  undo: icon('<path d="M8.500 5L4 9.500 8.500 14"/><path d="M4 9.500h10a5.250 5.250 0 0 1 0 10.500H9"/>'),
  swipe: icon('<rect x="8" y="3.500" width="12" height="16" rx="2.500"/><path d="M4 7v10.500A3 3 0 0 0 7 20.500"/>'),
  movies: icon('<rect x="3" y="5" width="18" height="14" rx="2.500"/><path d="M7.500 5v14M16.500 5v14M3 12h4.500M16.500 12H21"/>'),
  friends: icon('<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 19.500c.5-3.700 3-5.500 6.500-5.500s6 1.800 6.500 5.500"/><path d="M15.500 5.300a3.500 3.500 0 0 1 0 6.400M18 14.600c2 .8 3.200 2.400 3.500 4.900"/>'),
  match: icon('<circle cx="8.500" cy="12" r="6"/><circle cx="15.500" cy="12" r="6"/>'),
} as const;

/** Two circles that overlap, as in a Venn diagram. public/icon.svg is the same drawing. */
export const appMark = () =>
  drawing(
    '<svg class="app-mark" viewBox="0 0 64 44" aria-hidden="true"><circle class="app-mark-one" cx="22" cy="22" r="20"/><circle class="app-mark-two" cx="42" cy="22" r="20"/><path class="app-mark-both" d="M32 4.680a20 20 0 0 1 0 34.640a20 20 0 0 1 0-34.640z"/></svg>',
  );

/** The hand that shows how to swipe. */
export const hand = () =>
  drawing(
    '<svg class="hand" viewBox="0 0 24 24" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21.500c-1.600-1.700-3.200-4-4.300-6.200-.6-1.200 1-2.200 1.900-1.200L8.300 16V5.300a1.600 1.600 0 0 1 3.200 0V11l5.300 1c1.500.3 2.400 1.500 2.200 3l-.5 3.700c-.1 1-.5 1.900-1 2.800z"/></svg>',
  );

/** What stands in for a poster that TMDB doesn't have, or that hasn't loaded. */
export const noPoster = () =>
  drawing('<svg class="no-poster" viewBox="0 0 64 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle cx="42" cy="22" r="19"/></svg>');
