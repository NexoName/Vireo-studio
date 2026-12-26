(function () {
  try {
    var root = document.documentElement;
    root.classList.add('js');
    var preference = 'system';
    var lowPerformance = false;
    var raw = null;
    try { raw = window.localStorage.getItem('vireo.settings'); } catch (error) { raw = null; }
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        var data = parsed && typeof parsed === 'object' && parsed.version === 1 && parsed.data && typeof parsed.data === 'object'
          ? parsed.data
          : parsed;
        if (data && typeof data === 'object') {
          if (data.theme === 'dark' || data.theme === 'light' || data.theme === 'system') preference = data.theme;
          lowPerformance = data.lowPerformance === true;
        }
      } catch (error) { /* fall back to defaults */ }
    }
    var resolved = preference;
    if (preference !== 'dark' && preference !== 'light') {
      resolved = 'dark';
      try {
        if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches) {
          resolved = 'light';
        }
      } catch (error) { resolved = 'dark'; }
    }
    root.dataset.theme = resolved;
    root.dataset.performance = lowPerformance ? 'low' : 'high';
  } catch (error) {
    try { document.documentElement.dataset.theme = 'dark'; } catch (ignored) { /* nothing else to do */ }
  }
})();
