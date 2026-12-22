// @ts-check
// The light and dark switch, as README.md describes it. This is a plain script, not a module:
// put it inline in the page's <head>, so the right theme is set before anything is drawn.
// It sets data-theme on <html>, which base.css reads, and handles a press on any .theme-switch.
(() => {
  const key = 'shared-theme';
  const root = document.documentElement;
  const device = matchMedia('(prefers-color-scheme: dark)');
  const deviceTheme = () => (device.matches ? 'dark' : 'light');
  // What the visitor chose, or '' to follow the device.
  let choice = '';

  const show = () => {
    root.dataset.theme = choice || deviceTheme();
  };

  const load = () => {
    try {
      const saved = localStorage.getItem(key);
      choice = saved === 'light' || saved === 'dark' ? saved : '';
    } catch {
      // Storage is unavailable, so a choice lasts only as long as the page.
    }
    show();
  };

  addEventListener('click', (event) => {
    if (!(event.target instanceof Element && event.target.closest('.theme-switch'))) return;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    choice = next === deviceTheme() ? '' : next;
    show();
    try {
      if (choice) localStorage.setItem(key, choice);
      else localStorage.removeItem(key);
    } catch {
      // Unavailable or full: the choice still holds on this page.
    }
  });

  device.addEventListener('change', show);

  // Another tab changed the choice, or cleared all of localStorage, which gives a null key.
  addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) load();
  });

  // A page the Back button brings out of the browser's memory heard nothing while it was there.
  addEventListener('pageshow', (event) => {
    if (event.persisted) load();
  });

  load();
})();
