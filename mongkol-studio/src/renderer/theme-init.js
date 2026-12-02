try {
  const s = JSON.parse(localStorage.getItem('mongkol_studio_settings_v1') || 'null');
  if (s && (s.theme === 'light' || s.theme === 'dark')) {
    document.documentElement.setAttribute('data-theme', s.theme);
  }
} catch (_) {}
