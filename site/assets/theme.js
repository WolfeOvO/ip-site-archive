(function () {
  try {
    var t = localStorage.getItem('ipq-theme');
    if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  } catch (e) {}
})();
