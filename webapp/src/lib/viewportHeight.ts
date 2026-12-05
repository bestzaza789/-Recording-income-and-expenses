/**
 * Keeps `--app-vh` in sync with the visible viewport (window.visualViewport, where supported).
 * Bottom sheets are `position: fixed` and anchor to the bottom of their containing block —
 * on iOS that stays the full layout viewport height even once the keyboard is open, so a sheet
 * with little content above its input ends up entirely hidden behind the keyboard. Sizing the
 * overlay to this variable instead keeps it (and anything anchored to its bottom) within what's
 * actually visible.
 */
export function initViewportHeightVar() {
  const vv = window.visualViewport;
  const set = () => {
    document.documentElement.style.setProperty('--app-vh', `${vv?.height ?? window.innerHeight}px`);
  };
  set();
  vv?.addEventListener('resize', set);
  window.addEventListener('resize', set);
}
