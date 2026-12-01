// Sends one visit alert per browser session. Browsers marked with ?notrack=1
// (the same "don't count my visits" switch as analytics) never send alerts.
(function () {
  try {
    var q = new URLSearchParams(location.search).get('notrack');
    if (q === '1') localStorage.setItem('va-notrack', '1');
    if (q === '0') localStorage.removeItem('va-notrack');
    if (localStorage.getItem('va-notrack') === '1' || sessionStorage.getItem('visitAlertSent')) return;
    if (/^(localhost|127\.)/.test(location.hostname)) return;
    sessionStorage.setItem('visitAlertSent', '1');
    var body = JSON.stringify({ path: location.pathname, ref: document.referrer });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/visit', new Blob([body], { type: 'application/json' }));
    else fetch('/api/visit', { method: 'POST', body: body, headers: { 'Content-Type': 'application/json' }, keepalive: true });
  } catch (e) {}
})();
