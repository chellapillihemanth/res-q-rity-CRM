// Runs before the page is drawn, so the right theme shows at once (no flash).
// Uses the person's choice if they made one, else their device setting.
// A separate file because the server's security policy blocks inline scripts.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('crm-theme');
  } catch (e) {
    /* storage blocked: use the device setting */
  }
  var device = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = saved === 'light' || saved === 'dark' ? saved : device;
})();
