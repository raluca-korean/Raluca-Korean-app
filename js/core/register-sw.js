if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      // Browsers only re-check sw.js for byte changes once every 24h on
      // ordinary navigation — reg.update() forces an immediate check instead,
      // so a page edit shows up on the next reload rather than up to a day
      // later. Re-check again whenever the tab comes back into view, to
      // catch updates during a long-lived session too.
      reg.update();
      document.addEventListener('visibilitychange', () => {
        if(document.visibilityState === 'visible') reg.update();
      });
    });
  });
  navigator.serviceWorker.addEventListener('message', e => {
    if(e.data && e.data.type === 'SW_UPDATED') window.location.reload();
  });
}
