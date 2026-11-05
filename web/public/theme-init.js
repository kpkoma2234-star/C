(function () {
  try {
    var key = 'asset-platform-theme';
    var saved = localStorage.getItem(key);
    var dark =
      saved === 'dark' ||
      (saved !== 'light' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0B1322' : '#EEF2F7');
  } catch (e) {
    // 忽略初始主题失败，交给 Vue 应用再兜底
  }
})();
