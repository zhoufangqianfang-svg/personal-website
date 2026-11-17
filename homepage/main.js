(function () {
  var root = document.documentElement;
  var toggle = document.getElementById('theme-toggle');
  var stored = null;

  try {
    stored = localStorage.getItem('onlyme-theme');
  } catch (error) {
    stored = null;
  }

  if (stored === 'dark' || stored === 'light') {
    root.setAttribute('data-theme', stored);
  }

  try {
    var forced = new URLSearchParams(location.search).get('theme');
    if (forced === 'dark' || forced === 'light') {
      root.setAttribute('data-theme', forced);
    }
  } catch (error) {
    /* ignore */
  }

  function sync() {
    var dark = root.getAttribute('data-theme') === 'dark';
    if (toggle) {
      toggle.textContent = dark ? '☀️' : '🌙';
      toggle.setAttribute('aria-label', dark ? '切换到浅色' : '切换到深色');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#17141f' : '#fff8ec');
  }

  if (toggle) {
    toggle.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try {
        localStorage.setItem('onlyme-theme', next);
      } catch (error) {
        /* ignore */
      }
      sync();
    });
  }

  sync();
})();
