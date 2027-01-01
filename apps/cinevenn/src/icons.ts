// The app's own drawings: its mark and its icons. They take their colours from the text around them or
// from the stylesheets, so both themes work. The name of whatever they belong to is always beside them.

import { drawing } from "./dom";

const icon = (paths: string) => () =>
  drawing(`<svg class="icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`);

const thumb = "M7.5 10.5v9.5H4v-9.5zM7.5 10.5l4-7c1.7 0 2.7 1.3 2.4 2.9l-.7 3.4h5a2 2 0 0 1 2 2.4l-1.2 6a2.2 2.2 0 0 1-2.2 1.8H7.5";

export const ICONS = {
  want: icon('<path d="M6.5 3.5h11v17L12 16.2l-5.5 4.3z"/>'),
  seen: icon('<path d="M2.5 12C5 7.8 8.2 5.7 12 5.7S19 7.8 21.5 12C19 16.2 15.8 18.3 12 18.3S5 16.2 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  no: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  liked: icon(`<path d="${thumb}"/>`),
  neutral: icon('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 15h7"/><circle cx="9" cy="10" r=".6"/><circle cx="15" cy="10" r=".6"/>'),
  disliked: icon(`<path transform="translate(0 24) scale(1 -1)" d="${thumb}"/>`),
  unseen: icon('<path d="M4 4l16 16"/><path d="M9.5 6.1A9 9 0 0 1 12 5.7c3.8 0 7 2.1 9.5 6.3a16 16 0 0 1-2.7 3.4M6.3 7.6C4.8 8.7 3.6 10.1 2.5 12c2.5 4.2 5.7 6.3 9.5 6.3 1.7 0 3.2-.4 4.6-1.2"/>'),
  skip: icon('<path d="M5 6l6 6-6 6M12.5 6l6 6-6 6"/>'),
  undo: icon('<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4 9.5h10a5.25 5.25 0 0 1 0 10.5H9"/>'),
  swipe: icon('<rect x="8" y="3.5" width="12" height="16" rx="2.5"/><path d="M4 7v10.5A3 3 0 0 0 7 20.5"/>'),
  movies: icon('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M7.5 5v14M16.5 5v14M3 12h4.5M16.5 12H21"/>'),
  friends: icon('<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c.5-3.7 3-5.5 6.5-5.5s6 1.8 6.5 5.5"/><path d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14.6c2 .8 3.2 2.4 3.5 4.9"/>'),
  match: icon('<circle cx="8.5" cy="12" r="6"/><circle cx="15.5" cy="12" r="6"/>'),
} as const;

/** Two circles that overlap, as in a Venn diagram. public/icon.svg is the same drawing. */
export const appMark = () =>
  drawing(
    '<svg class="app-mark" viewBox="0 0 64 44" aria-hidden="true"><circle class="app-mark-one" cx="22" cy="22" r="20"/><circle class="app-mark-two" cx="42" cy="22" r="20"/><path class="app-mark-both" d="M32 4.68a20 20 0 0 1 0 34.64a20 20 0 0 1 0-34.64z"/></svg>',
  );

/** The hand that shows how to swipe. */
export const hand = () =>
  drawing(
    '<svg class="hand" viewBox="0 0 24 24" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21.5c-1.6-1.7-3.2-4-4.3-6.2-.6-1.2 1-2.2 1.9-1.2L8.3 16V5.3a1.6 1.6 0 0 1 3.2 0V11l5.3 1c1.5.3 2.4 1.5 2.2 3l-.5 3.7c-.1 1-.5 1.9-1 2.8z"/></svg>',
  );

/** What stands in for a poster that TMDB doesn't have, or that hasn't loaded. */
export const noPoster = () =>
  drawing('<svg class="no-poster" viewBox="0 0 64 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle cx="42" cy="22" r="19"/></svg>');
