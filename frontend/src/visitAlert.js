// Phone alerts (via /api/visit → ntfy): one "visitor" alert per browser session,
// plus alertEvent() for important actions. Browsers marked with ?notrack=1 (the
// same "don't count my visits" switch as analytics) never send anything.
function muted() {
  try {
    const q = new URLSearchParams(location.search).get('notrack');
    if (q === '1') localStorage.setItem('va-notrack', '1');
    if (q === '0') localStorage.removeItem('va-notrack');
    return localStorage.getItem('va-notrack') === '1' || /^(localhost|127\.)/.test(location.hostname);
  } catch {
    return false;
  }
}

function send(payload) {
  try {
    const body = JSON.stringify({ path: location.pathname, ref: document.referrer, ...payload });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/visit', new Blob([body], { type: 'application/json' }));
    else fetch('/api/visit', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true });
  } catch {
    /* alerts must never break the app */
  }
}

/** Phone alert for an important action, e.g. alertEvent('Created a poll', 'Title: …'). Never throws. */
export function alertEvent(event, detail = '') {
  if (muted()) return;
  send({ event, detail });
}

if (!muted()) {
  try {
    if (!sessionStorage.getItem('visitAlertSent')) {
      sessionStorage.setItem('visitAlertSent', '1');
      send({});
    }
  } catch {
    send({});
  }
}
