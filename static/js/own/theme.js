// Share the preference with dcape-app-narra when served on the same origin.
(() => {
  const key = 'narra-theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let button;

  function isDark() {
    return root.dataset.theme ? root.dataset.theme === 'dark' : system.matches;
  }

  function updateButton() {
    if (!button) return;
    const dark = isDark();
    button.textContent = dark ? '☀️' : '🌙';
    button.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    button.setAttribute('aria-label', button.title);
  }

  function apply(value) {
    if (value === 'light' || value === 'dark') root.dataset.theme = value;
    else delete root.dataset.theme;
    updateButton();
  }

  // Restore the preference before the first paint.
  try {
    apply(localStorage.getItem(key));
  } catch {
    // Storage can be disabled. CSS still follows the system theme.
  }

  document.addEventListener('DOMContentLoaded', () => {
    button = document.getElementById('theme-toggle');
    updateButton();
    button.hidden = false;
    button.addEventListener('click', () => {
      apply(isDark() ? 'light' : 'dark');
      try {
        localStorage.setItem(key, root.dataset.theme);
      } catch {
        // Keep the selection for the current page.
      }
    });
    system.addEventListener('change', updateButton);
    window.addEventListener('storage', event => {
      if (event.key === key || event.key === null) apply(event.newValue);
    });
  });
})();
