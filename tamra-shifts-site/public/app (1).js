(function () {
'use strict';

/* ---------- tiny date helpers (client-side mirrors of lib/schedule.js; server is authoritative) ---------- */
function pad2(n){ return String(n).padStart(2,'0'); }
function dateStrOf(y,m,d){ return y+'-'+pad2(m)+'-'+pad2(d); }
function todayStr(){ var d=new Date(); return dateStrOf(d.getFullYear(),d.getMonth()+1,d.getDate()); }
function weekKeyOf(dateStr){ var dp=dateStr.split('-').map(Number); var d=new Date(dp[0],dp[1]-1,dp[2]); d.setDate(d.getDate()-d.getDay()); return dateStrOf(d.getFullYear(),d.getMonth()+1,d.getDate()); }
function addDays(dateStr,delta){ var dp=dateStr.split('-').map(Number); var d=new Date(dp[0],dp[1]-1,dp[2]+delta); return dateStrOf(d.getFullYear(),d.getMonth()+1,d.getDate()); }
function addWeeks(wk,delta){ return addDays(wk,delta*7); }
function addMonths(mk,delta){ var p=mk.split('-').map(Number); var d=new Date(p[0],p[1]-1+delta,1); return d.getFullYear()+'-'+pad2(d.getMonth()+1); }
function monthKeyOf(d){ return d.getFullYear()+'-'+pad2(d.getMonth()+1); }
function monthLabel(mk){ var p=mk.split('-'); var names=['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר']; return names[Number(p[1])-1]+' '+p[0]; }
function fmtDateShort(ds){ var p=ds.split('-'); return p[2]+'.'+p[1]; }
// Wrapped in a left-to-right isolate (U+2066…U+2069) so the date range isn't flipped around by
// the surrounding right-to-left Hebrew text ("27.09–03.10.2026", not "03.10.2026–27.09").
function weekLabel(wk){ var end=addDays(wk,6); return '\u2066'+fmtDateShort(wk)+'–'+fmtDateShort(end)+'.'+wk.split('-')[0]+'\u2069'; }
function dowName(n){ return ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'][n]; }
function dowOfDateStr(ds){ var p=ds.split('-').map(Number); return new Date(p[0],p[1]-1,p[2]).getDay(); }
function dayDateHtml(ds){ if(!ds) return '—'; return '<b>' + dowName(dowOfDateStr(ds)) + '</b> <span class="mono">' + fmtDateShort(ds) + '</span>'; }
function nextGenerationWeek(){ return addWeeks(weekKeyOf(todayStr()),1); }
function deadlineForWeek(weekStart, genDow){ genDow = genDow==null?4:genDow; return addDays(weekStart, genDow-8); }
function timeToMinutes(t){ var p=t.split(':').map(Number); return p[0]*60+p[1]; }
function durationHours(start,end){ var s=timeToMinutes(start), e=timeToMinutes(end); if(e<=s) e+=1440; return (e-s)/60; }
function fmtHours(h){ return (Math.round(h*10)/10).toLocaleString('he-IL'); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
// office was removed as a role option; a pre-existing office employee (if any) still
// needs to render honestly rather than being silently relabeled as fuel/store.
function roleClass(id){ return id==='fuel'?'role-fuel':(id==='store'?'role-store':'role-other'); }
function roleLabel(id){ return id==='fuel'?'מתדלק/ת':(id==='store'?'עובד/ת חנות':'פקיד/ה (הוסר)'); }
function roleLabelPlural(id){ return id==='fuel'?'מתדלקים':(id==='store'?'עובדי חנות':'אחר'); }
// Grammatically-correct "כל ה..." phrasing per role (roleLabelPlural alone doesn't take a
// uniform "ה" prefix: "כל המתדלקים" vs "כל עובדי החנות").
function roleTeamPhrase(id){ return id==='fuel'?'כל המתדלקים':(id==='store'?'כל עובדי החנות':'כל הצוות'); }
// The manager's per-employee rules (see lib/schedule.js): a set number of shifts per week
// (maxShiftsPerWeek, 1-7, null = flexible) and "night only".
function shiftTargetOf(e){ var n = Number(e && e.maxShiftsPerWeek); return n >= 1 && n <= 7 ? n : null; }
function shiftTargetSelectHtml(e, attrs){
  var cur = shiftTargetOf(e);
  return '<select ' + attrs + '><option value=""' + (cur ? '' : ' selected') + '>גמיש</option>'
    + [1,2,3,4,5,6,7].map(function (n) { return '<option value="' + n + '"' + (cur === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select>';
}
var RULE_WARNING_TEXT = {
  night_only: 'העובד/ת מסומן/ת "לילה בלבד" וזו לא משמרת לילה',
  after_night: 'זה מתנגש עם משמרת לילה — אין משמרת יום ביום שאחרי לילה',
  quota_full: 'העובד/ת כבר קיבל/ה את מספר המשמרות שהוגדר לו/ה לשבוע',
};
function genderLabel(g){ return g==='male'?'זכר':(g==='female'?'נקבה':'לא צוין'); }
function genderClass(g){ return g==='male'?'gender-male':(g==='female'?'gender-female':'gender-unset'); }

/* ---------- app state ---------- */
var STATE = null; // { session, me, settings, employees, shiftTemplates }
var CACHE = { weeks:{}, availability:null, swaps:null, notifications:null, hours:{}, employeesFull:null, truthHours:null, availWeek:{} };
var PUBLIC_EMPLOYEES = []; // populated pre-login so the employee login dropdown works without auth
var ui = { tab:null, loginMode:'employee', loginErr:'', currentWeek: weekKeyOf(todayStr()), currentMonth: monthKeyOf(new Date()), modal:null, busy:false, scheduleRole:'fuel', truthBusy:false, truthError:'', employeesGender:'all', myScheduleView:'mine', pushSupported:null, pushSubscribed:false, pushBusy:false, pushPermission:null, hideAvailPanel: lsGet('hideAvailPanel') === '1', availWeek: null, availRole: 'fuel' };
var SEEN_NOTIF_IDS = null; // ids already known to this tab — anything new after the first load gets a toast

// Tabs that exist per session type (also used to validate a ?tab= link from a push notification).
var MANAGER_TABS = ['overview', 'availability', 'schedule', 'employees', 'requests', 'hours', 'settings'];
var EMPLOYEE_TABS = ['myschedule', 'myavailability', 'myswaps', 'myhours', 'mynotifs'];

// Small localStorage helpers — storage can be unavailable (private mode etc.), never let that break the app.
function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

/* ---------- api ---------- */
function api(method, path, body) {
  var opts = { method: method, headers: {} };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  return fetch(path, opts).then(function (res) {
    // The session ended server-side (expired, or the manager deactivated this employee) —
    // go back to the login screen instead of leaving a half-working app on screen.
    if (res.status === 401 && STATE && path !== '/api/login') { resetClientState(); boot(); }
    return res.json().catch(function () { return {}; }).then(function (data) {
      return { ok: res.status >= 200 && res.status < 300, status: res.status, data: data };
    });
  });
}

function toast(text, kind) {
  var zone = document.getElementById('toastzone');
  var el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.textContent = text;
  zone.appendChild(el);
  setTimeout(function () { el.remove(); }, 4200);
}

/* ---------- bootstrap / auth ---------- */
function boot() {
  api('GET', '/api/bootstrap').then(function (r) {
    if (!r.ok) {
      STATE = null; ui.tab = null;
      api('GET', '/api/public/employees').then(function (pr) { PUBLIC_EMPLOYEES = pr.ok ? pr.data.employees : []; render(); });
      return;
    }
    STATE = r.data;
    var allowed = STATE.session.type === 'manager' ? MANAGER_TABS : EMPLOYEE_TABS;
    var linkTab = tabFromUrl();
    if (linkTab && allowed.indexOf(linkTab) !== -1) ui.tab = linkTab;
    if (!ui.tab || allowed.indexOf(ui.tab) === -1) ui.tab = STATE.session.type === 'manager' ? 'overview' : 'myschedule';
    render();
    refreshPushState();
    refreshNotifications();
  });
}

// A tapped push notification opens the app at e.g. "/?tab=myswaps" — jump straight to that tab,
// then tidy the address bar so a later reload doesn't keep forcing it.
function tabFromUrl() {
  var q = window.location.search || '';
  var m = /[?&]tab=([a-z]+)/.exec(q);
  var w = /[?&]week=(\d{4}-\d{2}-\d{2})/.exec(q);
  if (w) ui.currentWeek = weekKeyOf(w[1]); // e.g. "the schedule for week X is waiting for approval"
  if (!m && !w) return null;
  try { window.history.replaceState(null, '', window.location.pathname); } catch (e) { /* ignore */ }
  return m ? m[1] : null;
}

/* ---------- push notifications (see lib/push.js + public/sw.js) ---------- */
// The VAPID public key travels as a base64url string (STATE.pushPublicKey, from
// /api/bootstrap) but PushManager.subscribe() needs it as a raw byte array.
function urlBase64ToUint8Array(base64url) {
  var padding = '='.repeat((4 - (base64url.length % 4)) % 4);
  var base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(base64);
  var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function isIosDevice() { return /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream; }
function isStandaloneApp() { return window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); }

// Reflects whatever the browser already knows (a previous subscribe that survived a reload)
// into ui.pushSubscribed, so the topbar button shows the right state on load — does not
// prompt for permission by itself.
// If this browser already has a subscription, it's re-sent to the server on every load — that
// (re)binds the device to whoever is logged in NOW, so a phone that changed hands (or a manager
// testing with an employee login) gets that person's notifications, not the previous user's.
function refreshPushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.isSecureContext) { ui.pushSupported = false; render(); return; }
  ui.pushSupported = true;
  ui.pushPermission = (window.Notification && Notification.permission) || null;
  navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
    .then(function (sub) {
      ui.pushSubscribed = !!sub;
      if (sub && STATE && STATE.pushPublicKey) api('POST', '/api/push/subscribe', { subscription: sub.toJSON() });
      render();
    })
    .catch(function () {});
}
function subscribeToPush() {
  if (isIosDevice() && !isStandaloneApp()) {
    toast('כדי לקבל התראות ב-iPhone צריך קודם להוסיף את האתר למסך הבית (שיתוף ⬆️ ← הוספה למסך הבית), ולפתוח אותו משם', 'err');
    return;
  }
  if (!STATE.pushPublicKey) { toast('התראות עדיין לא הופעלו באתר', 'err'); return; }
  ui.pushBusy = true; render();
  navigator.serviceWorker.ready
    .then(function (reg) { return Notification.requestPermission().then(function (perm) { return { reg: reg, perm: perm }; }); })
    .then(function (r) {
      ui.pushPermission = r.perm;
      if (r.perm !== 'granted') { throw new Error('permission_denied'); }
      return r.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(STATE.pushPublicKey) });
    })
    .then(function (sub) { return api('POST', '/api/push/subscribe', { subscription: sub.toJSON() }); })
    .then(function (r) {
      ui.pushBusy = false;
      if (r.ok) { ui.pushSubscribed = true; toast('התראות הופעלו 🔔', 'ok'); } else { toast('שגיאה בהפעלת התראות', 'err'); }
      render();
    })
    .catch(function (e) {
      ui.pushBusy = false;
      toast(e && e.message === 'permission_denied' ? 'לא ניתנה הרשאה להתראות — אפשר לאשר אותן בהגדרות הדפדפן/הטלפון' : 'שגיאה בהפעלת התראות', 'err');
      render();
    });
}
function unsubscribeFromPush() {
  ui.pushBusy = true; render();
  navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
    .then(function (sub) {
      if (!sub) return null;
      var endpoint = sub.endpoint;
      return sub.unsubscribe().then(function () { return api('POST', '/api/push/unsubscribe', { endpoint: endpoint }); });
    })
    .then(function () { ui.pushBusy = false; ui.pushSubscribed = false; toast('התראות כובו'); render(); })
    .catch(function () { ui.pushBusy = false; render(); });
}

function login(mode, employeeId, pin) {
  ui.busy = true; render();
  api('POST', '/api/login', mode === 'manager' ? { mode: 'manager', pin: pin } : { mode: 'employee', employeeId: employeeId, pin: pin }).then(function (r) {
    ui.busy = false;
    if (!r.ok) { ui.loginErr = r.status === 429 ? 'יותר מדי ניסיונות שגויים — נא לנסות שוב בעוד רבע שעה' : 'קוד שגוי — נסה/י שוב'; render(); return; }
    ui.loginErr = '';
    boot();
  });
}
// Logging out also detaches this phone from the person's notifications (the browser keeps its
// subscription, and the next login re-binds it to whoever logs in — see refreshPushState).
// Capped at 2.5s so a service worker that never became ready can't make the logout button hang.
function unbindPushDevice() {
  if (!ui.pushSupported || !navigator.serviceWorker) return Promise.resolve();
  var work = navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
    .then(function (sub) { if (sub) return api('POST', '/api/push/unsubscribe', { endpoint: sub.endpoint }); })
    .catch(function () {});
  return Promise.race([work, new Promise(function (r) { setTimeout(r, 2500); })]);
}
// Forget everything the previous user loaded (their availability, swaps, hours, and — after a
// manager session — the employee list with PINs), so the next person on this device starts clean.
function resetClientState() {
  STATE = null; ui.tab = null; ui.modal = null;
  CACHE = { weeks:{}, availability:null, swaps:null, notifications:null, hours:{}, employeesFull:null, truthHours:null, availWeek:{} };
  SEEN_NOTIF_IDS = null; _lastEnsuredTab = null; setAppBadge(0);
}
function logout() {
  unbindPushDevice().then(function () { return api('POST', '/api/logout'); }).then(function () {
    resetClientState();
    api('GET', '/api/public/employees').then(function (pr) { PUBLIC_EMPLOYEES = pr.ok ? pr.data.employees : []; render(); });
  });
}

/* ---------- data loaders (cache + render) ---------- */
function loadWeek(wk, cb) {
  api('GET', '/api/schedule/' + wk).then(function (r) {
    if (r.ok) CACHE.weeks[wk] = r.data.week;
    if (cb) cb();
    render();
  });
}
function loadAvailability(cb) {
  var target = nextGenerationWeek();
  api('GET', '/api/availability?weekStart=' + target).then(function (r) { if (r.ok) CACHE.availability = r.data.availability; if (cb) cb(); render(); });
}
// The availability every employee submitted for one week (manager: everyone's) — shown on the
// schedule tab while building/approving that week.
function loadAvailWeek(wk) {
  CACHE.availWeek[wk] = CACHE.availWeek[wk] || 'loading';
  api('GET', '/api/availability?weekStart=' + wk).then(function (r) {
    CACHE.availWeek[wk] = r.ok ? r.data.availability : [];
    if (!isUserEditing()) render();
  });
}
function loadSwaps(cb) {
  // fetch full history (not just open) so resolved requests still show who claimed them
  api('GET', '/api/swaps').then(function (r) { if (r.ok) CACHE.swaps = r.data.swaps; if (cb) cb(); render(); });
}
function loadNotifications(cb) {
  api('GET', '/api/notifications').then(function (r) { if (r.ok) { CACHE.notifications = r.data.notifications; noteSeenNotifications(false); } if (cb) cb(); render(); });
}

/* ---------- notifications: badge + background refresh ---------- */
function unreadCount() { return (CACHE.notifications || []).filter(function (n) { return !n.read; }).length; }
function notifTabId() { return STATE && STATE.session.type === 'manager' ? 'requests' : 'mynotifs'; }
// The installed app's icon badge (Android/desktop Chrome, iOS 16.4+ home-screen apps).
function setAppBadge(n) {
  try {
    if (n > 0 && navigator.setAppBadge) navigator.setAppBadge(n).catch(function () {});
    else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function () {});
  } catch (e) { /* unsupported */ }
}
// Patches just the unread-count badges in place — no full re-render, so it can run while
// someone is in the middle of filling in a form without wiping what they typed.
function updateBadges() {
  var n = unreadCount();
  var els = document.querySelectorAll('[data-badge]');
  for (var i = 0; i < els.length; i++) { els[i].textContent = n > 99 ? '99+' : String(n); els[i].hidden = !n; }
  setAppBadge(n);
}
// Remembers which notifications this tab has already seen; with announce=true, any notification
// that wasn't there before pops up as a toast (newest first, at most 2) so it isn't missed.
function noteSeenNotifications(announce) {
  var list = CACHE.notifications || [];
  if (SEEN_NOTIF_IDS && announce) {
    var fresh = list.filter(function (n) { return !n.read && !SEEN_NOTIF_IDS[n.id]; });
    fresh.slice(0, 2).forEach(function (n) { toast('🔔 ' + n.text); });
  }
  SEEN_NOTIF_IDS = {};
  list.forEach(function (n) { SEEN_NOTIF_IDS[n.id] = true; });
}
// Is the person typing/choosing something right now? Then a background refresh must not re-render.
function isUserEditing() {
  var a = document.activeElement;
  return !!(a && a.closest && a.closest('#app') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName));
}
function refreshNotifications() {
  if (!STATE) return;
  api('GET', '/api/notifications').then(function (r) {
    if (!r.ok || !STATE) return;
    var before = JSON.stringify((CACHE.notifications || []).map(function (n) { return n.id + (n.read ? 'r' : 'u'); }));
    CACHE.notifications = r.data.notifications;
    noteSeenNotifications(true);
    var after = JSON.stringify(CACHE.notifications.map(function (n) { return n.id + (n.read ? 'r' : 'u'); }));
    var showsList = ui.tab === 'mynotifs' || ui.tab === 'requests' || ui.tab === 'overview';
    if (before !== after && showsList && !ui.modal && !isUserEditing()) render();
    else updateBadges();
    if (ui.tab === 'mynotifs') markAllReadSoon();
  });
}
// An employee opening their התראות tab has seen them — clear the unread state shortly after
// (the unread highlight stays visible for this view; the badge goes away).
var _markReadTimer = null;
function markAllReadSoon() {
  if (!STATE || STATE.session.type !== 'employee' || !unreadCount() || _markReadTimer) return;
  _markReadTimer = setTimeout(function () {
    _markReadTimer = null;
    if (ui.tab !== 'mynotifs') return;
    var seen = CACHE.notifications || [];
    var upTo = seen.reduce(function (m, n) { return Math.max(m, n.ts || 0); }, 0);
    api('POST', '/api/notifications/read-all', { upTo: upTo }).then(function (r) {
      if (!r.ok) return;
      seen.forEach(function (n) { n.read = true; });
      updateBadges();
    });
  }, 1500);
}
function loadHours(mk, cb) {
  api('GET', '/api/hours/' + mk).then(function (r) { if (r.ok) CACHE.hours[mk] = r.data.hours; if (cb) cb(); render(); });
}
function loadEmployeesFull(cb) {
  api('GET', '/api/employees').then(function (r) { if (r.ok) CACHE.employeesFull = r.data.employees; if (cb) cb(); render(); });
}
function refreshBootstrapEmployees() {
  api('GET', '/api/bootstrap').then(function (r) { if (r.ok) { STATE.employees = r.data.employees; STATE.shiftTemplates = r.data.shiftTemplates; STATE.draftWeeks = r.data.draftWeeks; if (!isUserEditing()) render(); } });
}

/* ---------- true-hours (.xlsx) upload ---------- */
function arrayBufferToBase64(buf) {
  var bytes = new Uint8Array(buf);
  var binary = '';
  var chunk = 0x8000;
  for (var i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(binary);
}
function handleTruthFile(file) {
  if (!file) return;
  ui.truthBusy = true; ui.truthError = ''; render();
  var reader = new FileReader();
  reader.onload = function () {
    var b64;
    try { b64 = arrayBufferToBase64(reader.result); } catch (e) {
      ui.truthBusy = false; ui.truthError = 'שגיאה בקריאת הקובץ'; render(); return;
    }
    api('POST', '/api/hours/truth', { fileBase64: b64 }).then(function (r) {
      ui.truthBusy = false;
      if (!r.ok) {
        ui.truthError = (r.data && r.data.error === 'parse_failed')
          ? 'לא הצלחתי לקרוא את הקובץ — יש לוודא שזהו קובץ האקסל המקורי (דוח סיכום שעות) מהמערכת, בלי לשנות אותו'
          : 'שגיאה בעיבוד הקובץ';
        render(); return;
      }
      CACHE.truthHours = r.data;
      render();
    });
  };
  reader.onerror = function () { ui.truthBusy = false; ui.truthError = 'שגיאה בקריאת הקובץ'; render(); };
  reader.readAsArrayBuffer(file);
}

/* ---------- actions ---------- */
function closeModal() { ui.modal = null; render(); }

function handleAction(action, el, ev) {
  if (action === 'seg-mode') { ui.loginMode = el.getAttribute('data-mode'); ui.loginErr = ''; render(); return; }
  if (action === 'set-tab') { ui.tab = el.getAttribute('data-tab'); ui.modal = null; render(); ensureTabData(); return; }
  if (action === 'logout') { logout(); return; }
  if (action === 'toggle-push-notif') { if (!ui.pushBusy) { if (ui.pushSubscribed) unsubscribeFromPush(); else subscribeToPush(); } return; }
  if (action === 'close-modal') { closeModal(); return; }
  if (action === 'dismiss-push-banner') { lsSet('pushBannerDismissed', '1'); render(); return; }

  if (action === 'week-prev') { ui.currentWeek = addWeeks(ui.currentWeek, -1); render(); loadWeek(ui.currentWeek); return; }
  if (action === 'week-next') { ui.currentWeek = addWeeks(ui.currentWeek, 1); render(); loadWeek(ui.currentWeek); return; }
  if (action === 'week-gen-target') { ui.currentWeek = nextGenerationWeek(); render(); loadWeek(ui.currentWeek); return; }
  if (action === 'toggle-my-schedule-view') { ui.myScheduleView = ui.myScheduleView === 'all' ? 'mine' : 'all'; render(); return; }
  if (action === 'set-schedule-role') { ui.scheduleRole = el.getAttribute('data-role'); render(); return; }
  if (action === 'set-employees-gender') { ui.employeesGender = el.getAttribute('data-gender'); render(); return; }
  if (action === 'month-prev') { ui.currentMonth = addMonths(ui.currentMonth, -1); render(); loadHours(ui.currentMonth); return; }
  if (action === 'month-next') { ui.currentMonth = addMonths(ui.currentMonth, 1); render(); loadHours(ui.currentMonth); return; }

  if (action === 'generate-schedule') { ui.modal = { type: 'confirm-generate' }; render(); return; }
  if (action === 'confirm-generate-go') { closeModal(); runGenerate({}); return; }
  if (action === 'regenerate-force') { ui.modal = { type: 'confirm-regenerate' }; render(); return; }
  if (action === 'regenerate-keep') { closeModal(); runGenerate({ force: true, keepManual: true }); return; }
  if (action === 'regenerate-scratch') { closeModal(); runGenerate({ force: true }); return; }
  if (action === 'publish-week') { ui.modal = { type: 'confirm-publish' }; render(); return; }
  if (action === 'confirm-publish-go') {
    closeModal();
    var pubWk = ui.currentWeek;
    api('POST', '/api/schedule/' + pubWk + '/publish').then(function (r) {
      if (!r.ok) { toast('שגיאה באישור הלוז', 'err'); return; }
      CACHE.weeks[pubWk] = r.data.week;
      toast('✅ הלוז אושר ופורסם ל-' + r.data.employees + ' עובדים', 'ok');
      refreshBootstrapEmployees();
      render();
    });
    return;
  }
  if (action === 'goto-week') { ui.tab = 'schedule'; ui.currentWeek = el.getAttribute('data-week'); ui.modal = null; render(); loadWeek(ui.currentWeek); return; }
  if (action === 'avail-week-prev' || action === 'avail-week-next' || action === 'avail-week-target') {
    var base = ui.availWeek || nextGenerationWeek();
    ui.availWeek = action === 'avail-week-target' ? nextGenerationWeek() : addWeeks(base, action === 'avail-week-prev' ? -1 : 1);
    render(); loadAvailWeek(ui.availWeek); return;
  }
  if (action === 'set-avail-role') { ui.availRole = el.getAttribute('data-role'); render(); return; }
  if (action === 'avail-to-schedule') { ui.tab = 'schedule'; ui.currentWeek = ui.availWeek || nextGenerationWeek(); ui.scheduleRole = ui.availRole === 'store' ? 'store' : 'fuel'; render(); loadWeek(ui.currentWeek); return; }
  if (action === 'toggle-avail-panel') { ui.hideAvailPanel = !ui.hideAvailPanel; lsSet('hideAvailPanel', ui.hideAvailPanel ? '1' : ''); render(); return; }
  if (action === 'remove-assignment') {
    ui.modal = { type: 'confirm-remove', aid: el.getAttribute('data-aid') }; render(); return;
  }
  if (action === 'confirm-remove-go') {
    var aid = el.getAttribute('data-aid');
    closeModal();
    api('DELETE', '/api/assignment/' + aid).then(function (r) {
      if (r.ok) { toast(r.data.notified ? 'השיבוץ הוסר — נשלחה הודעה לעובד/ת' : 'השיבוץ הוסר', 'ok'); CACHE.swaps = null; loadWeek(ui.currentWeek); }
      else toast('שגיאה בהסרה', 'err');
    });
    return;
  }
  if (action === 'assign-slot') {
    var date = el.getAttribute('data-date'), tid = el.getAttribute('data-tid'), empId = el.value;
    if (!empId) return;
    doAssign(date, tid, empId, false);
    return;
  }
  if (action === 'confirm-assign-go') {
    var ca = ui.modal;
    closeModal();
    if (ca && ca.type === 'confirm-assign') doAssign(ca.date, ca.tid, ca.empId, true);
    return;
  }

  if (action === 'add-employee') { ui.modal = { type: 'employee-form' }; render(); return; }
  if (action === 'edit-employee') {
    var id = el.getAttribute('data-id');
    var emp = (CACHE.employeesFull || []).find(function (e) { return e.id === id; });
    ui.modal = { type: 'employee-form', employee: emp }; render(); return;
  }
  if (action === 'add-template') { ui.modal = { type: 'template-form' }; render(); return; }
  if (action === 'edit-template') {
    var tplId = el.getAttribute('data-id');
    var tpl = (STATE.shiftTemplates || []).find(function (x) { return x.id === tplId; });
    ui.modal = { type: 'template-form', template: tpl }; render(); return;
  }
  if (action === 'deactivate-template') {
    var tplId2 = el.getAttribute('data-id');
    var tpl2 = (STATE.shiftTemplates || []).find(function (x) { return x.id === tplId2; });
    api('PATCH', '/api/templates/' + tplId2, { active: !(tpl2 && tpl2.active) }).then(function (r) {
      if (r.ok) { toast('עודכן'); refreshBootstrapEmployees(); } else toast('שגיאה בעדכון', 'err');
    });
    return;
  }

  if (action === 'deactivate-employee') {
    var eid = el.getAttribute('data-id');
    var emp2 = (CACHE.employeesFull || []).find(function (e) { return e.id === eid; });
    api('PATCH', '/api/employees/' + eid, { active: !(emp2 && emp2.active) }).then(function (r) {
      if (r.ok) { toast('עודכן'); loadEmployeesFull(); refreshBootstrapEmployees(); }
    });
    return;
  }

  if (action === 'request-swap' || action === 'report-noshow') {
    closeModal();
    var aid2 = el.getAttribute('data-aid');
    var kind = action === 'report-noshow' ? 'noshow' : 'swap';
    api('POST', '/api/assignment/' + aid2 + '/swap-request', { kind: kind }).then(function (r) {
      if (r.ok) { toast('הבקשה נשלחה ל' + roleTeamPhrase(STATE.me.roleId), 'ok'); CACHE.swaps = null; loadSwaps(); loadWeek(ui.currentWeek); }
      else toast(r.data && r.data.error === 'already_open' ? 'כבר קיימת בקשה פתוחה למשמרת הזו' : 'שגיאה בשליחת הבקשה', 'err');
    });
    return;
  }
  if (action === 'claim-swap') {
    var sid = el.getAttribute('data-id');
    api('POST', '/api/swaps/' + sid + '/claim').then(function (r) {
      if (r.ok) { toast('לקחת את המשמרת!', 'ok'); CACHE.swaps = null; CACHE.weeks = {}; loadSwaps(); }
      else {
        var err = r.data && r.data.error;
        toast(err === 'overlap' ? 'אי אפשר — המשמרת חופפת למשמרת שכבר יש לך'
          : err === 'night_only' ? 'אי אפשר — את/ה מסומן/ת למשמרות לילה בלבד (אפשר לפנות למנהל/ת)'
          : err === 'after_night' ? 'אי אפשר — המשמרת צמודה למשמרת לילה שלך (אפשר לפנות למנהל/ת)'
          : err === 'not_open' ? 'המשמרת כבר נלקחה או שהבקשה בוטלה'
          : 'לא ניתן היה לקחת את המשמרת', 'err');
        CACHE.swaps = null; loadSwaps();
      }
    });
    return;
  }
  if (action === 'cancel-swap') {
    var csid = el.getAttribute('data-id');
    api('DELETE', '/api/swaps/' + csid).then(function (r) {
      if (r.ok) { toast('הבקשה בוטלה', 'ok'); CACHE.swaps = null; loadSwaps(); }
      else toast('לא ניתן היה לבטל את הבקשה', 'err');
    });
    return;
  }
  if (action === 'mark-notif-read') {
    var nid = el.getAttribute('data-id');
    api('POST', '/api/notifications/' + nid + '/read').then(function () { loadNotifications(); });
    return;
  }
  if (action === 'mark-all-read') {
    var upToAll = (CACHE.notifications || []).reduce(function (m, n) { return Math.max(m, n.ts || 0); }, 0);
    api('POST', '/api/notifications/read-all', { upTo: upToAll }).then(function (r) { if (r.ok) loadNotifications(); });
    return;
  }
  if (action === 'open-truth-picker') {
    var inp = document.getElementById('truthFileInput');
    if (inp) inp.click();
    return;
  }
  if (action === 'clear-truth-hours') { CACHE.truthHours = null; ui.truthError = ''; render(); return; }
}

// Generates the current week as a draft (only the manager sees it until it's approved).
function runGenerate(body) {
  var genWk = ui.currentWeek;
  api('POST', '/api/schedule/' + genWk + '/generate', body).then(function (r) {
    if (!r.ok) { toast('שגיאה בהפקת הלוז', 'err'); return; }
    if (r.data.skipped) { toast('כבר קיים לוז לשבוע זה', 'err'); return; }
    var miss = r.data.week.understaffed.length;
    toast('📝 הלוז הופק כטיוטה' + (miss ? (' — ' + miss + ' משמרות לא מאוישות') : '') + '. בדוק/י, שנה/י אם צריך, ואשר/י כדי שהעובדים יראו אותו.', miss ? 'err' : 'ok');
    CACHE.weeks[genWk] = r.data.week;
    refreshBootstrapEmployees();
    render();
  });
}

// Manual assignment. If it breaks one of the manager's own rules (night only / day after a
// night / set number of shifts), the server refuses until the manager confirms in a dialog.
function doAssign(date, tid, empId, override) {
  api('POST', '/api/schedule/' + ui.currentWeek + '/assign', { date: date, shiftTemplateId: tid, employeeId: empId, override: !!override }).then(function (r) {
    if (r.ok) {
      if (r.data.constraintConflict) toast('שובץ/ה — אבל בניגוד לזמינות שהעובד/ת הגיש/ה!', 'err');
      else toast(r.data.notified ? 'שובץ — נשלחה הודעה לעובד/ת ולצוות' : 'שובץ', 'ok');
      loadWeek(ui.currentWeek);
      return;
    }
    if (r.status === 409 && r.data && r.data.error === 'needs_confirmation') {
      ui.modal = { type: 'confirm-assign', date: date, tid: tid, empId: empId, warnings: r.data.warnings || [] };
      render();
      return;
    }
    toast(r.status === 409 ? 'העובד/ת כבר משובץ/ת למשמרת הזו' : 'שגיאה בשיבוץ', 'err');
    loadWeek(ui.currentWeek);
  });
}
// Inline edits in the employees table (shifts per week / night only) — saved right away.
function patchEmployeeInline(id, patch) {
  api('PATCH', '/api/employees/' + id, patch).then(function (r) {
    if (!r.ok) { toast('שגיאה בשמירה', 'err'); loadEmployeesFull(); return; }
    var list = CACHE.employeesFull || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) list[i] = Object.assign({}, list[i], r.data.employee); // keep the PIN on screen
    toast('נשמר', 'ok');
    refreshBootstrapEmployees();
  });
}

/* ---------- forms ---------- */
function handleSubmit(action, form) {
  var f = new FormData(form);
  if (action === 'login-form') {
    if (ui.loginMode === 'manager') login('manager', null, f.get('pin'));
    else login('employee', f.get('employeeId'), f.get('pin'));
    return;
  }
  if (action === 'submit-employee') {
    var payload = { name: f.get('name'), roleId: f.get('roleId'), pin: f.get('pin'), gender: f.get('gender') || null, isSenior: f.get('isSenior') === 'on',
      maxShiftsPerWeek: f.get('maxShiftsPerWeek') ? Number(f.get('maxShiftsPerWeek')) : null, nightOnly: f.get('nightOnly') === 'on' };
    var editing = ui.modal && ui.modal.employee;
    var call = editing ? api('PATCH', '/api/employees/' + ui.modal.employee.id, payload) : api('POST', '/api/employees', payload);
    call.then(function (r) {
      if (!r.ok) { toast('שגיאה בשמירה', 'err'); return; }
      toast('נשמר', 'ok'); closeModal(); loadEmployeesFull(); refreshBootstrapEmployees();
    });
    return;
  }
  if (action === 'submit-availability') {
    var target2 = nextGenerationWeek();
    var days2 = [0, 1, 2, 3, 4, 5, 6].map(function (d) { var ds = addDays(target2, d); return { date: ds, choice: f.get('choice-' + ds) }; });
    api('POST', '/api/availability', { weekStart: target2, days: days2 }).then(function (r) {
      if (r.status === 409) { toast('המועד האחרון להגשת הזמינות לשבוע זה כבר עבר — יש לפנות להנהלה', 'err'); return; }
      if (!r.ok) { toast('שגיאה', 'err'); return; }
      toast('הזמינות נשלחה', 'ok'); loadAvailability();
    });
    return;
  }
  if (action === 'submit-template') {
    var daysArr = f.getAll('days').map(Number);
    if (!daysArr.length) { toast('יש לבחור לפחות יום אחד', 'err'); return; }
    var payloadT = { roleId: f.get('roleId'), label: f.get('label'), start: f.get('start'), end: f.get('end'), needed: Number(f.get('needed')), days: daysArr };
    var editingT = ui.modal && ui.modal.template;
    var callT = editingT ? api('PATCH', '/api/templates/' + ui.modal.template.id, payloadT) : api('POST', '/api/templates', payloadT);
    callT.then(function (r) {
      if (!r.ok) { toast('שגיאה בשמירה — יש לוודא ששעות ההתחלה/סיום וכמות העובדים תקינים', 'err'); return; }
      toast('נשמר', 'ok'); closeModal(); refreshBootstrapEmployees();
    });
    return;
  }
  if (action === 'save-settings') {
    var payload3 = {
      companyName: f.get('companyName'), managerPin: f.get('managerPin'), managerEmail: f.get('managerEmail'),
      nightStart: f.get('nightStart'), nightEnd: f.get('nightEnd'),
      shabbatStartDay: Number(f.get('shabbatStartDay')), shabbatStartTime: f.get('shabbatStartTime'),
      shabbatEndDay: Number(f.get('shabbatEndDay')), shabbatEndTime: f.get('shabbatEndTime'),
      dailyOvertimeThreshold: Number(f.get('dailyOvertimeThreshold')), minRestHours: Number(f.get('minRestHours')),
      weeklyGenerationDow: Number(f.get('weeklyGenerationDow')),
      autoGenerate: f.get('autoGenerate') === 'on',
    };
    api('PATCH', '/api/settings', payload3).then(function (r) {
      if (r.ok) { STATE.settings = r.data.settings; toast('ההגדרות נשמרו', 'ok'); render(); }
      else if (r.data && r.data.error === 'invalid_shabbat') toast('הגדרת השבת ארוכה מיומיים — יש לבדוק את יום ושעת התחילה והסיום', 'err');
      else toast('שגיאה בשמירה', 'err');
    });
    return;
  }
}

/* ---------- event delegation ---------- */
document.addEventListener('click', function (e) {
  var actEl = e.target.closest('[data-action]');
  if (!actEl || actEl.tagName === 'FORM') return;
  var action = actEl.getAttribute('data-action');
  if (action === 'close-modal' && actEl.classList.contains('modal-bg') && e.target !== actEl) return;
  handleAction(action, actEl, e);
});
document.addEventListener('submit', function (e) {
  var form = e.target.closest('form[data-action]');
  if (!form) return;
  e.preventDefault();
  handleSubmit(form.getAttribute('data-action'), form);
});
document.addEventListener('change', function (e) {
  var el = e.target.closest('[data-action]');
  if (!el) return;
  if (el.getAttribute('data-action') === 'assign-slot') handleAction('assign-slot', el, e);
  if (el.getAttribute('data-action') === 'set-emp-target') patchEmployeeInline(el.getAttribute('data-id'), { maxShiftsPerWeek: el.value ? Number(el.value) : null });
  if (el.getAttribute('data-action') === 'set-emp-night') patchEmployeeInline(el.getAttribute('data-id'), { nightOnly: el.checked });
  if (el.getAttribute('data-action') === 'truth-file-picked') {
    var f = el.files && el.files[0];
    el.value = ''; // allow re-selecting the same file again later
    handleTruthFile(f);
  }
});
document.addEventListener('dragover', function (e) {
  var dz = e.target.closest && e.target.closest('[data-dropzone]');
  if (!dz) return;
  e.preventDefault();
  dz.classList.add('dragover');
});
document.addEventListener('dragleave', function (e) {
  var dz = e.target.closest && e.target.closest('[data-dropzone]');
  if (!dz) return;
  dz.classList.remove('dragover');
});
document.addEventListener('drop', function (e) {
  var dz = e.target.closest && e.target.closest('[data-dropzone]');
  if (!dz) return;
  e.preventDefault();
  dz.classList.remove('dragover');
  var files = e.dataTransfer && e.dataTransfer.files;
  if (files && files.length) handleTruthFile(files[0]);
});

/* ---------- swap-request gesture: long-press or horizontal swipe on a shift ---------- */
var GESTURE = null;
var GESTURE_HOLD_MS = 550;
var GESTURE_MOVE_CANCEL = 12;
var GESTURE_SWIPE_THRESHOLD = 70;
function gestureClear() {
  if (!GESTURE) return;
  if (GESTURE.timer) clearTimeout(GESTURE.timer);
  if (GESTURE.el) GESTURE.el.classList.remove('swap-pressing');
  GESTURE = null;
}
function gestureFire(aid) {
  gestureClear();
  ui.modal = { type: 'confirm-swap', aid: aid };
  render();
}
document.addEventListener('pointerdown', function (ev) {
  var el = ev.target.closest && ev.target.closest('[data-swap-aid]');
  if (!el) return;
  gestureClear();
  el.classList.add('swap-pressing');
  GESTURE = { aid: el.getAttribute('data-swap-aid'), el: el, startX: ev.clientX, startY: ev.clientY };
  GESTURE.timer = setTimeout(function () { if (GESTURE) gestureFire(GESTURE.aid); }, GESTURE_HOLD_MS);
});
document.addEventListener('pointermove', function (ev) {
  if (!GESTURE) return;
  var dx = ev.clientX - GESTURE.startX, dy = ev.clientY - GESTURE.startY;
  if (Math.abs(dx) > GESTURE_SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 1.3) { gestureFire(GESTURE.aid); return; }
  if (GESTURE.timer && (Math.abs(dx) > GESTURE_MOVE_CANCEL || Math.abs(dy) > GESTURE_MOVE_CANCEL)) { clearTimeout(GESTURE.timer); GESTURE.timer = null; }
});
document.addEventListener('pointerup', function () { gestureClear(); });
document.addEventListener('pointercancel', function () { gestureClear(); });

function ensureTabData() {
  if (!STATE) return;
  var tab = ui.tab;
  if (tab === 'schedule' || tab === 'myschedule') { if (!CACHE.weeks[ui.currentWeek]) loadWeek(ui.currentWeek); }
  if (tab === 'overview') { if (!CACHE.weeks[weekKeyOf(todayStr())]) loadWeek(weekKeyOf(todayStr())); if (!CACHE.swaps) loadSwaps(); }
  if (tab === 'employees' && !CACHE.employeesFull) loadEmployeesFull();
  if (tab === 'requests' && !CACHE.swaps) loadSwaps();
  if ((tab === 'requests' || tab === 'myavailability') && !CACHE.availability) loadAvailability();
  if ((tab === 'hours' || tab === 'myhours') && !CACHE.hours[ui.currentMonth]) loadHours(ui.currentMonth);
  if ((tab === 'mynotifs' || tab === 'overview' || tab === 'requests') && !CACHE.notifications) loadNotifications();
  if (tab === 'myswaps' && !CACHE.swaps) loadSwaps();
  if (tab === 'mynotifs') markAllReadSoon();
}

// Other people (an employee claiming a swap, requesting a swap, submitting availability)
// change shared data server-side without this tab knowing — there's no push/websocket here,
// so poll quietly in the background while a relevant tab is open. Full-list refreshes only
// (never while a modal/form is open) so nothing interrupts something the user is mid-typing.
// Notifications are refreshed on every tab (they drive the unread badge + the new-notification
// toast), but in a way that never re-renders over a form someone is filling in.
var LIVE_POLL_MS = 25000;
setInterval(function () {
  if (!STATE || !ui.tab) return;
  refreshNotifications();
  if (ui.modal || isUserEditing()) return;
  var tab = ui.tab;
  if (tab === 'schedule' || tab === 'myschedule') loadWeek(ui.currentWeek);
  if (tab === 'schedule') loadAvailWeek(ui.currentWeek);
  if (tab === 'availability') loadAvailWeek(ui.availWeek || nextGenerationWeek());
  if (tab === 'overview') { loadWeek(weekKeyOf(todayStr())); loadSwaps(); refreshBootstrapEmployees(); }
  if (tab === 'requests') { loadSwaps(); loadAvailability(); }
  if (tab === 'myswaps') loadSwaps();
}, LIVE_POLL_MS);
// Coming back to the app (unlocking the phone, switching back from another app) refreshes
// right away instead of waiting for the next poll.
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState !== 'visible' || !STATE) return;
  refreshNotifications();
  if (!ui.modal && !isUserEditing() && (ui.tab === 'schedule' || ui.tab === 'myschedule')) loadWeek(ui.currentWeek);
  if (!ui.modal && !isUserEditing() && (ui.tab === 'myswaps' || ui.tab === 'requests' || ui.tab === 'overview')) loadSwaps();
});

/* ============================================================ RENDER ============================================================ */
function render() {
  var app = document.getElementById('app');
  if (!STATE) { app.innerHTML = loginHtml(); return; }
  app.innerHTML = shellHtml();
}

function loginHtml() {
  var mode = ui.loginMode;
  var employeeOptions = (PUBLIC_EMPLOYEES || [])
    .map(function (e) { return '<option value="' + e.id + '">' + esc(e.name) + ' — ' + esc(roleLabel(e.roleId)) + '</option>'; }).join('');
  return '<div class="loginwrap"><div class="loginbox">'
    + '<h1>לוח משמרות תמרה</h1>'
    + '<div class="seg" style="width:100%;display:flex;margin-bottom:16px;">'
    + '<button type="button" style="flex:1" data-action="seg-mode" data-mode="employee" class="' + (mode === 'employee' ? 'active' : '') + '">כניסת עובד/ת</button>'
    + '<button type="button" style="flex:1" data-action="seg-mode" data-mode="manager" class="' + (mode === 'manager' ? 'active' : '') + '">כניסת מנהל/ת</button>'
    + '</div>'
    + '<form id="login-form" data-action="login-form">'
    + (mode === 'employee' ? ('<div class="field"><label>שם</label><select name="employeeId" required>' + (employeeOptions || '<option value="">אין עדיין עובדים רשומים</option>') + '</select></div>') : '')
    + '<div class="field"><label>קוד PIN</label><input type="password" inputmode="numeric" name="pin" required autocomplete="off"></div>'
    + (ui.loginErr ? '<div class="banner err">' + esc(ui.loginErr) + '</div>' : '')
    + '<button class="btn" type="submit" style="width:100%;justify-content:center;margin-top:8px;" ' + (ui.busy ? 'disabled' : '') + '>כניסה</button>'
    + '</form></div></div>';
}

function shellHtml() {
  var isMgr = STATE.session.type === 'manager';
  var tabs = isMgr
    ? [['overview', 'סקירה', '🏠'], ['availability', 'זמינות', '📝'], ['schedule', 'לוז שבועי', '📅'], ['employees', 'עובדים', '👥'], ['requests', 'בקשות', '📨'], ['hours', 'דוח שעות', '⏱️'], ['settings', 'הגדרות', '⚙️']]
    : [['myschedule', 'הלוז שלי', '📅'], ['myavailability', 'הזמינות שלי', '📝'], ['myswaps', 'החלפות', '🔁'], ['myhours', 'השעות שלי', '⏱️'], ['mynotifs', 'התראות', '🔔']];
  ensureTabDataOnce();
  var body;
  if (isMgr) {
    switch (ui.tab) {
      case 'overview': body = overviewHtml(); break;
      case 'schedule': body = scheduleHtml(); break;
      case 'employees': body = employeesHtml(); break;
      case 'requests': body = requestsHtml(); break;
      case 'availability': body = availabilityTabHtml(); break;
      case 'hours': body = hoursHtml(); break;
      case 'settings': body = settingsHtml(); break;
      default: body = '';
    }
  } else {
    switch (ui.tab) {
      case 'myschedule': body = myScheduleHtml(); break;
      case 'myavailability': body = myAvailabilityHtml(); break;
      case 'myswaps': body = mySwapsHtml(); break;
      case 'myhours': body = myHoursHtml(); break;
      case 'mynotifs': body = notifsHtml(); break;
      default: body = '';
    }
  }
  var unread = unreadCount();
  setAppBadge(unread);
  var pushBtn = ui.pushSupported === false ? '' : '<button class="iconbtn" data-action="toggle-push-notif" title="' + (ui.pushSubscribed ? 'התראות פעילות בטלפון — לחיצה לכיבוי' : 'הפעלת התראות בטלפון') + '"' + (ui.pushBusy ? ' disabled' : '') + '>' + (ui.pushSubscribed ? '🔔' : '🔕') + '</button>';
  return '<div class="topbar"><div class="brand">' + esc(STATE.settings.companyName || 'תמרה') + '<small>' + (isMgr ? 'ממשק ניהול' : esc(STATE.me ? STATE.me.name : '')) + '</small></div>'
    + '<div style="display:flex;gap:8px;">' + pushBtn + '<button class="btn secondary sm" data-action="logout">התנתקות</button></div></div>'
    + '<div class="tabbar">' + tabs.map(function (t) {
        var badge = t[0] === notifTabId() ? '<span class="tab-badge" data-badge' + (unread ? '' : ' hidden') + '>' + (unread > 99 ? '99+' : unread) + '</span>' : '';
        return '<button data-action="set-tab" data-tab="' + t[0] + '" class="' + (ui.tab === t[0] ? 'active' : '') + '"><span class="tab-ic">' + t[2] + badge + '</span><span class="tab-lb">' + t[1] + '</span></button>';
      }).join('') + '</div>'
    + '<div class="wrap">' + pushBannerHtml() + body + '</div>'
    + modalHtml();
}

// A clear invitation to turn on phone notifications — the small bell in the top bar alone is
// easy to miss, and without it nobody gets swap requests / schedule changes on their phone.
// iPhones only support notifications for the app added to the home screen, so there it explains
// how to do that instead. Shown on the first tab only, until enabled or dismissed.
function pushBannerHtml() {
  var firstTab = STATE.session.type === 'manager' ? 'overview' : 'myschedule';
  if (ui.tab !== firstTab || lsGet('pushBannerDismissed') === '1' || !STATE.pushPublicKey) return '';
  var dismiss = '<button class="iconbtn" data-action="dismiss-push-banner" title="סגירה">✕</button>';
  if (isIosDevice() && !isStandaloneApp()) {
    return '<div class="banner push-banner"><div><b>רוצה לקבל התראות לטלפון?</b> באייפון צריך קודם להתקין את האתר כאפליקציה: לוחצים על כפתור השיתוף ⬆️ בתחתית המסך ← "הוספה למסך הבית", ואז פותחים את "משמרות" מהאייקון החדש ולוחצים שם על 🔕.</div>' + dismiss + '</div>';
  }
  if (!ui.pushSupported || ui.pushSubscribed) return '';
  if (ui.pushPermission === 'denied') {
    return '<div class="banner warn push-banner"><div><b>ההתראות חסומות בדפדפן.</b> כדי לקבל התראות על החלפות ושינויים בלוז, יש לאפשר התראות לאתר בהגדרות הדפדפן/הטלפון, ואז ללחוץ על 🔕 למעלה.</div>' + dismiss + '</div>';
  }
  return '<div class="banner push-banner"><div><b>הפעלת התראות לטלפון</b> — כדי לדעת מיד על בקשות החלפה, שינויים בלוז ופרסום לוז חדש.</div>'
    + '<div style="display:flex;gap:6px;align-items:center;"><button class="btn sm" data-action="toggle-push-notif"' + (ui.pushBusy ? ' disabled' : '') + '>🔔 הפעלה</button>' + dismiss + '</div></div>';
}

var _lastEnsuredTab = null;
function ensureTabDataOnce() { if (_lastEnsuredTab !== ui.tab) { _lastEnsuredTab = ui.tab; ensureTabData(); } }

/* ---------- overview (manager) ---------- */
function overviewHtml() {
  var wk = weekKeyOf(todayStr());
  var week = CACHE.weeks[wk];
  // Recomputed live from the current assignments — not week.understaffed, which is a snapshot
  // frozen at generation time. Without this, fixing a gap with a manual assignment on the
  // schedule tab would leave a stale "missing" flag showing here forever.
  var liveUnderstaffed = [];
  if (week) {
    STATE.shiftTemplates.forEach(function (t) {
      if (!t.active || t.autoAssign === false) return;
      for (var dd = 0; dd < 7; dd++) {
        var dds = addDays(wk, dd);
        if (t.days.indexOf(dowOfDateStr(dds)) === -1) continue;
        var assignedCount = week.assignments.filter(function (a) { return a.date === dds && a.shiftTemplateId === t.id; }).length;
        var missingCount = t.needed - assignedCount;
        if (missingCount > 0) liveUnderstaffed.push({ date: dds, shiftTemplateId: t.id, missing: missingCount, start: t.start });
      }
    });
  }
  var understaffed = week ? liveUnderstaffed.length : null;
  var notifs = CACHE.notifications || [];
  var unread = notifs.filter(function (n) { return !n.read; }).length;
  var html = '';
  if (String(STATE.settings.managerPin) === '1234') {
    html += '<div class="banner err" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;"><div><b>קוד הכניסה של המנהל/ת הוא עדיין קוד ברירת המחדל (1234).</b> כל מי שמנחש אותו יכול להיכנס כמנהל/ת — מומלץ מאוד להחליף אותו.</div><button class="btn sm" data-action="set-tab" data-tab="settings">להחלפת הקוד</button></div>';
  }
  (STATE.draftWeeks || []).forEach(function (dw) {
    html += '<div class="status-bar draft"><div>📝 <b>הלוז לשבוע ' + weekLabel(dw) + ' ממתין לאישור שלך</b><div class="status-sub">העובדים עדיין לא רואים אותו.</div></div>'
      + '<button class="btn sm" data-action="goto-week" data-week="' + dw + '">לצפייה ואישור</button></div>';
  });
  if (!STATE.employees.length) {
    html += '<div class="card"><div class="card-head"><h2>ברוכים הבאים ללוח המשמרות</h2></div>'
      + '<div class="helpcard"><b>איך מתחילים:</b><ol>'
      + '<li>מוסיפים את העובדים הראשונים בלשונית <b>עובדים</b> — שם, תפקיד וקוד PIN אישי לכל אחד/ת.</li>'
      + '<li>כל עובד/ת נכנס/ת דרך אותו קישור בדיוק, בוחר/ת את השם שלו/ה ומקליד/ה את הקוד — ומגיש/ה משם את האילוצים.</li>'
      + '<li>בלשונית <b>לוז שבועי</b> לוחצים על "הפק לוז" — השיבוץ נעשה אוטומטית לפי האילוצים, בחלוקה הוגנת.</li>'
      + '</ol></div>'
      + '<div style="margin-top:14px;"><button class="btn" data-action="set-tab" data-tab="employees">בואו נתחיל — הוספת עובד/ת ראשון/ה</button></div>'
      + '</div>';
  }
  html += '<div class="kpis">'
    + '<div class="kpi kpi-neutral"><span class="kpi-ic">👥</span><div class="num">' + (STATE.employees.filter(function(e){return e.active;}).length) + '</div><div class="lbl">עובדים פעילים</div></div>'
    + '<div class="kpi ' + (understaffed ? 'kpi-warn' : 'kpi-ok') + '"><span class="kpi-ic">' + (understaffed ? '⚠️' : '✅') + '</span><div class="num">' + (understaffed == null ? '—' : understaffed) + '</div><div class="lbl">משמרות חסרות איוש (שבוע נוכחי)</div></div>'
    + '<div class="kpi ' + (unread ? 'kpi-accent' : 'kpi-neutral') + '"><span class="kpi-ic">🔔</span><div class="num">' + unread + '</div><div class="lbl">התראות שלא נקראו</div></div>'
    + '</div>';

  html += '<div class="card"><div class="card-head"><h2>סדר יום — ' + weekLabel(wk) + '</h2></div>';
  if (!week) {
    html += '<div class="empty">טוען…</div>';
  } else {
    var swaps = CACHE.swaps || [];
    var dayHtml = '';
    for (var d = 0; d < 7; d++) {
      var ds = addDays(wk, d);
      // Only real staffing problems and open requests belong here — understaffed slots,
      // no-shows, and open swap requests. Raw notification text (swap history, schedule-
      // generation status) already has its own home in "יומן התראות" (בקשות tab), so it
      // doesn't duplicate here.
      var issues = [];
      liveUnderstaffed.filter(function (u) { return u.date === ds; }).forEach(function (u) {
        var t = STATE.shiftTemplates.find(function (tt) { return tt.id === u.shiftTemplateId; });
        issues.push({ start: t ? timeToMinutes(t.start) : 0, html: '<span class="chip chip-err">חסר ' + u.missing + ' — ' + esc(t ? t.label : '') + '</span>' });
      });
      week.assignments.filter(function (a) { return a.date === ds && a.noShow; }).forEach(function (a) {
        var emp = STATE.employees.find(function (e) { return e.id === a.employeeId; });
        var t = STATE.shiftTemplates.find(function (tt) { return tt.id === a.shiftTemplateId; });
        issues.push({ start: t ? timeToMinutes(t.start) : 0, html: '<span class="chip chip-err">לא הגיע/ה — ' + esc(emp ? emp.name : '?') + (t ? ' (' + esc(t.label) + ')' : '') + '</span>' });
      });
      week.assignments.filter(function (a) { return a.date === ds; }).forEach(function (a) {
        var openSwap = swaps.find(function (s) { return s.assignmentId === a.id && s.status === 'open'; });
        if (openSwap) {
          var t = STATE.shiftTemplates.find(function (tt) { return tt.id === a.shiftTemplateId; });
          issues.push({ start: t ? timeToMinutes(t.start) : 0, html: '<span class="chip chip-open">בקשת החלפה פתוחה — ' + esc(t ? t.label : '') + '</span>' });
        }
      });
      (week.seniorIssues || []).filter(function (u) { return u.date === ds; }).forEach(function (u) {
        var t = STATE.shiftTemplates.find(function (tt) { return tt.id === u.shiftTemplateId; });
        issues.push({ start: t ? timeToMinutes(t.start) : 0, html: '<span class="chip chip-err">אין מתדלק/ת ותיק/ה — ' + esc(t ? t.label : '') + '</span>' });
      });
      issues.sort(function (a, b) { return a.start - b.start; });
      var chips = issues.map(function (i) { return i.html; });
      var hasIssue = chips.length > 0;
      dayHtml += '<div class="agenda-day' + (ds === todayStr() ? ' today' : '') + (hasIssue ? ' has-issue' : '') + '">'
        + '<div class="agenda-day-head">'
        + '<div class="agenda-day-title">' + dayDateHtml(ds) + '</div>'
        + '<span class="pill ' + (hasIssue ? 'pill-issue' : 'pill-clear') + '">' + (hasIssue ? (chips.length + ' תקלות') : 'הכול תקין') + '</span>'
        + '</div>'
        + (chips.length ? ('<div class="agenda-chips">' + chips.join('') + '</div>') : '')
        + '</div>';
    }
    html += '<div class="agenda">' + dayHtml + '</div>';
  }
  html += '</div>';
  return html;
}

function notifIcon(n) {
  if (n.severity === 'warning') return '⚠️';
  if (n.type === 'swap-claimed' || n.type === 'generated') return '✅';
  if (n.type === 'swap-open') return '🔁';
  if (n.type === 'understaffed') return '⚠️';
  if (n.type === 'shift-added') return '➕';
  if (n.type === 'shift-removed') return '➖';
  if (n.type === 'schedule-published') return '📅';
  if (n.type === 'schedule-changed') return '🔄';
  return 'ℹ️';
}
function notifDayLabel(ts) {
  var d = new Date(ts);
  var ds = dateStrOf(d.getFullYear(), d.getMonth() + 1, d.getDate());
  var t = todayStr();
  if (ds === t) return 'היום';
  if (ds === addDays(t, -1)) return 'אתמול';
  return dowName(dowOfDateStr(ds)) + ', ' + fmtDateShort(ds);
}
function notifListHtml(list) {
  if (!list || !list.length) return '<div class="empty">אין התראות</div>';
  var unreadCount = list.filter(function (n) { return !n.read; }).length;
  var groups = [];
  var lastLabel = null;
  list.forEach(function (n) {
    var label = notifDayLabel(n.ts);
    if (label !== lastLabel) { groups.push({ label: label, items: [] }); lastLabel = label; }
    groups[groups.length - 1].items.push(n);
  });
  var html = unreadCount
    ? '<div class="notif-filterbar"><button class="btn secondary sm" data-action="mark-all-read">סמן הכול כנקרא (' + unreadCount + ')</button></div>'
    : '';
  html += '<div class="notiflist">' + groups.map(function (g) {
    return '<div class="notifgroup-label">' + esc(g.label) + '</div>' + g.items.map(function (n) {
      var time = new Date(n.ts).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
      return '<div class="notifitem' + (n.read ? '' : ' unread') + (n.severity === 'warning' ? ' sev-warning' : '') + '">'
        + '<div class="nf-icon">' + notifIcon(n) + '</div>'
        + '<div class="nf-body"><div class="nf-text">' + esc(n.text).replace(/\n/g, '<br>') + '</div><div class="nf-time">' + time + '</div></div>'
        + (n.read ? '' : '<button class="iconbtn" data-action="mark-notif-read" data-id="' + n.id + '" title="סמן כנקרא">✓</button>')
        + '</div>';
    }).join('');
  }).join('') + '</div>';
  return html;
}

/* ---------- schedule (manager) ---------- */
function scheduleHtml() {
  var wk = ui.currentWeek;
  var week = CACHE.weeks[wk];
  var genDow = STATE.settings.weeklyGenerationDow;
  var deadline = deadlineForWeek(nextGenerationWeek(), genDow);

  var roles = [];
  STATE.shiftTemplates.forEach(function (t) { if (t.active && roles.indexOf(t.roleId) === -1) roles.push(t.roleId); });
  if (!roles.length) roles = ['fuel', 'store'];
  if (roles.indexOf(ui.scheduleRole) === -1) ui.scheduleRole = roles[0];
  var roleFilter = ui.scheduleRole;

  var html = '<div class="card"><div class="card-head">'
    + '<h2>לוז שבועי — ' + weekLabel(wk) + '</h2>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn secondary sm" data-action="week-prev">◀ שבוע קודם</button><button class="btn secondary sm" data-action="week-gen-target">שבוע להפקה</button><button class="btn secondary sm" data-action="week-next">שבוע הבא ▶</button></div>'
    + '</div>'
    + (roles.length > 1
        ? ('<div class="seg" style="margin-bottom:12px;">' + roles.map(function (r) {
            return '<button type="button" data-action="set-schedule-role" data-role="' + r + '" class="' + (r === roleFilter ? 'active' : '') + '">' + esc(roleLabelPlural(r)) + '</button>';
          }).join('') + '</div>')
        : '')
    + '<div class="helpcard">הפקת הלוז מיועדת ליום חמישי, לשבוע המתחיל ' + weekLabel(nextGenerationWeek()) + '. הגשת אילוצי עובדים לשבוע זה ננעלת ביום רביעי ' + fmtDateShort(deadline) + ' בשעה 23:59.</div>';

  if (!week) { html += '<div class="empty">טוען…</div></div>'; return html; }
  if (CACHE.availWeek[wk] === undefined) loadAvailWeek(wk);
  var availList = Array.isArray(CACHE.availWeek[wk]) ? CACHE.availWeek[wk] : [];
  var availBy = {};
  availList.forEach(function (a) { availBy[a.employeeId + '|' + a.date] = a.choice; });

  // Draft / published status — employees only see the week once it's approved.
  if (week.assignments.length) {
    if (week.published) {
      html += '<div class="status-bar published"><div>✅ <b>הלוז פורסם לעובדים</b>' + (week.publishedAt ? ' <span class="status-sub">(' + esc(new Date(week.publishedAt).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) + ')</span>' : '') + '<div class="status-sub">שינויים ידניים מעכשיו נשלחים לעובדים כהודעה.</div></div></div>';
    } else {
      html += '<div class="status-bar draft"><div>📝 <b>טיוטה — העובדים עדיין לא רואים את הלוז הזה.</b><div class="status-sub">אפשר לשנות ידנית (בלי שהעובדים יקבלו הודעות), ובסוף לאשר.</div></div>'
        + '<button class="btn" data-action="publish-week">✅ אישור ופרסום לעובדים</button></div>';
    }
  }

  var roleUnderstaffed = week.understaffed.filter(function (u) {
    var t = STATE.shiftTemplates.find(function (tt) { return tt.id === u.shiftTemplateId; });
    return t && t.roleId === roleFilter;
  });
  if (roleUnderstaffed.length) {
    html += '<div class="banner err">⚠️ יש ' + roleUnderstaffed.length + ' משמרות ' + esc(roleLabelPlural(roleFilter)) + ' ללא איוש מלא השבוע — ראה/י פירוט בכרטיסי הימים למטה וניתן לשבץ ידנית.</div>';
  }
  // How many shifts each employee of this team has this week, against the number set for them.
  var weekCount = {};
  week.assignments.forEach(function (a) { weekCount[a.employeeId] = (weekCount[a.employeeId] || 0) + 1; });
  var teamEmps = STATE.employees.filter(function (e) { return e.active && e.roleId === roleFilter; });
  if (teamEmps.length && week.assignments.length) {
    html += '<div class="quota-row"><span class="quota-title">משמרות השבוע:</span>' + teamEmps.map(function (e) {
      var n = weekCount[e.id] || 0, target = shiftTargetOf(e);
      var cls = target == null ? '' : (n === target ? ' ok' : (n < target ? ' short' : ' over'));
      return '<span class="quota-chip' + cls + '" title="' + (target == null ? 'גמיש' : ('הוגדרו ' + target + ' משמרות')) + '">' + esc(e.name) + (e.nightOnly ? ' 🌙' : '') + ' <b class="mono">' + n + (target != null ? '/' + target : '') + '</b></span>';
    }).join('') + '</div>';
  }
  html += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">'
    + (week.generatedAt ? '<button class="btn secondary sm" data-action="regenerate-force">🔄 הפק מחדש</button>'
        : ('<button class="btn" data-action="generate-schedule">' + (week.assignments.length ? 'הפק לוז (משלים סביב השיבוצים הידניים)' : 'הפק לוז') + '</button>'))
    // an explicit file name (with .xlsx) — some phones otherwise save it as just "download"
    + (week.assignments.length ? ('<a class="btn secondary sm" href="/api/schedule/' + wk + '/export.xlsx?role=' + roleFilter + '" download="' + esc('לוז ' + roleLabelPlural(roleFilter) + ' ' + wk + '.xlsx') + '">⬇️ ייצוא לאקסל — ' + esc(roleLabelPlural(roleFilter)) + '</a>') : '')
    + '</div></div>';

  // What the team submitted for this week — the basis for any manual decision.
  html += '<div class="card"><div class="card-head"><h2>הזמינות ש' + esc(roleTeamPhrase(roleFilter).replace('כל ', '')) + ' הגישו לשבוע הזה</h2>'
    + '<button class="btn secondary sm" data-action="toggle-avail-panel">' + (ui.hideAvailPanel ? 'הצג' : 'הסתר') + '</button></div>';
  if (!ui.hideAvailPanel) {
    if (CACHE.availWeek[wk] === 'loading' || CACHE.availWeek[wk] === undefined) html += '<div class="empty">טוען…</div>';
    else if (!teamEmps.length) html += '<div class="empty">אין עובדים פעילים</div>';
    else {
      var days7 = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return addDays(wk, d); });
      var submitted = teamEmps.filter(function (e) { return days7.some(function (ds) { return availBy[e.id + '|' + ds]; }); }).length;
      html += '<div class="status-sub" style="margin-bottom:8px;">הגישו ' + submitted + ' מתוך ' + teamEmps.length + ' (מי שלא הגיש/ה נחשב/ת זמין/ה כל השבוע).</div>'
        + '<div class="table-scroll"><table class="xltable"><thead><tr><th>עובד/ת</th>' + days7.map(function (ds) {
          return '<th style="white-space:nowrap;">' + dowName(dowOfDateStr(ds)) + '<br><span class="mono" style="font-weight:400;">' + fmtDateShort(ds) + '</span></th>';
        }).join('') + '</tr></thead><tbody>' + teamEmps.map(function (e) {
          return '<tr><td style="white-space:nowrap;">' + esc(e.name) + (e.nightOnly ? ' 🌙' : '') + '</td>' + days7.map(function (ds) { return '<td>' + availPillHtml(availBy[e.id + '|' + ds]) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>';
    }
  }
  html += '</div>';

  html += '<div class="card"><div class="calgrid">' + [0,1,2,3,4,5,6].map(function (d) {
    var ds = addDays(wk, d);
    var dow = dowOfDateStr(ds);
    var templates = STATE.shiftTemplates.filter(function (t) { return t.active && t.roleId === roleFilter && t.days.indexOf(dow) !== -1; })
      .sort(function (a, b) { return timeToMinutes(a.start) - timeToMinutes(b.start); }); // earliest shift first
    var body;
    if (!templates.length) {
      body = '<div class="calday-empty">אין משמרות מוגדרות</div>';
    } else {
      body = templates.map(function (t) {
        var assigned = week.assignments.filter(function (a) { return a.date === ds && a.shiftTemplateId === t.id; });
        var missing = t.needed - assigned.length;
        var manualOnly = t.autoAssign === false; // never auto-filled, never "missing" — just an optional manual add
        var canAddMore = missing > 0 || t.allowExtra; // e.g. store morning: fully staffed still keeps a manual "add one more" option
        var seniorIssue = t.roleId === 'fuel' && assigned.length > 0 && (week.seniorIssues || []).some(function (si) { return si.date === ds && si.shiftTemplateId === t.id; });
        return '<div class="calevent ' + roleClass(t.roleId) + '">'
          + '<div><span class="pill ' + roleClass(t.roleId) + '">' + esc(t.label) + '</span></div>'
          + '<div class="cal-time mono">' + t.start + '–' + t.end + '</div>'
          + '<div class="cal-emps">' + assigned.map(function (a) {
              var emp = STATE.employees.find(function (e) { return e.id === a.employeeId; });
              var ch = availBy[a.employeeId + '|' + ds];
              var against = availMark(ch, t) === '✗'; // placed on a shift they said they can't do
              var tip = (a.manual ? 'שובץ/ה ידנית — נשמר/ת בהפקה מחדש. ' : '') + (ch ? ('ביקש/ה ליום הזה: ' + AVAIL_CHOICE_LABEL[ch]) : 'לא הגיש/ה זמינות');
              return '<span class="cal-chip' + (against ? ' against' : '') + '" title="' + esc(tip) + '">' + (a.manual ? '✋ ' : '') + esc(emp ? emp.name : '?') + (emp && emp.isSenior ? ' ⭐' : '') + (against ? ' ⚠️' : '') + ' <button data-action="remove-assignment" data-aid="' + a.id + '">✕</button></span>';
            }).join('')
          + (missing > 0 && !manualOnly ? '<span class="cal-chip understaffed">חסר ' + missing + '</span>' : '')
          + (seniorIssue ? '<span class="cal-chip understaffed">אין ותיק/ה</span>' : '')
          + '</div>'
          + (canAddMore ? ('<select data-action="assign-slot" data-date="' + ds + '" data-tid="' + t.id + '"><option value="">+ שיבוץ ידני</option>' + STATE.employees.filter(function(e){return e.active && e.roleId===t.roleId;}).map(function(e){var tg=shiftTargetOf(e);var ch=availBy[e.id+'|'+ds];return '<option value="'+e.id+'">'+availMark(ch, t)+' '+esc(e.name)+(e.nightOnly?' 🌙':'')+' · '+(ch?('ביקש/ה: '+AVAIL_CHOICE_LABEL[ch]):'לא הגיש/ה')+' · '+(weekCount[e.id]||0)+(tg!=null?'/'+tg:'')+' משמרות</option>';}).join('') + '</select>') : '')
          + '</div>';
      }).join('');
    }
    return '<div class="calday' + (ds === todayStr() ? ' today' : '') + '"><div class="calday-head"><div class="dname">' + dowName(dow) + '</div><div class="ddate">' + fmtDateShort(ds) + '</div></div><div class="calday-body">' + body + '</div></div>';
  }).join('') + '</div></div>';
  return html;
}

/* ---------- employees (manager) ---------- */
function employeesHtml() {
  var all = CACHE.employeesFull || STATE.employees;
  var genderFilter = ui.employeesGender || 'all';
  var list = genderFilter === 'all' ? all : all.filter(function (e) { return e.gender === genderFilter; });
  return '<div class="card"><div class="card-head"><h2>עובדים</h2><button class="btn" data-action="add-employee">+ הוספת עובד/ת</button></div>'
    + '<div class="seg" style="margin-bottom:12px;">'
      + '<button type="button" data-action="set-employees-gender" data-gender="all" class="' + (genderFilter==='all'?'active':'') + '">הכול (' + all.length + ')</button>'
      + '<button type="button" data-action="set-employees-gender" data-gender="male" class="' + (genderFilter==='male'?'active':'') + '">זכר (' + all.filter(function(e){return e.gender==='male';}).length + ')</button>'
      + '<button type="button" data-action="set-employees-gender" data-gender="female" class="' + (genderFilter==='female'?'active':'') + '">נקבה (' + all.filter(function(e){return e.gender==='female';}).length + ')</button>'
    + '</div>'
    + '<div class="helpcard" style="margin-bottom:10px;"><b>משמרות בשבוע</b> — כמה משמרות העובד/ת יקבל/תקבל בהפקה האוטומטית (בדיוק המספר הזה, אם הזמינות וכללי המנוחה מאפשרים; "גמיש" = חלוקה הוגנת לפי שעות). <b>🌙 לילה בלבד</b> — ישובץ/תשובץ אוטומטית רק למשמרות לילה. בשיבוץ ידני אפשר לחרוג מהכללים האלה אחרי אישור.</div>'
    + '<div class="table-scroll"><table><thead><tr><th>שם</th><th>קוד PIN</th><th>תפקיד</th><th>משמרות בשבוע</th><th>לילה בלבד</th><th>מגדר</th><th>סטטוס</th><th></th></tr></thead><tbody>'
    + list.map(function (e) {
      return '<tr><td>' + esc(e.name) + (e.nightOnly ? ' 🌙' : '') + (e.isSenior ? ' <span class="pill avail-all" title="מתדלק/ת ותיק/ה">ותיק/ה</span>' : '') + '</td>'
        + '<td class="mono"><b>' + (e.pin ? esc(e.pin) : '<span style="color:var(--text-dim);">טוען…</span>') + '</b></td>'
        + '<td><span class="pill ' + roleClass(e.roleId) + '">' + esc(roleLabel(e.roleId)) + '</span></td>'
        + '<td>' + shiftTargetSelectHtml(e, 'class="inline-select" data-action="set-emp-target" data-id="' + e.id + '" aria-label="משמרות בשבוע"') + '</td>'
        + '<td style="text-align:center;"><input type="checkbox" class="inline-check" data-action="set-emp-night" data-id="' + e.id + '"' + (e.nightOnly ? ' checked' : '') + ' aria-label="לילה בלבד"></td>'
        + '<td><span class="pill ' + genderClass(e.gender) + '">' + esc(genderLabel(e.gender)) + '</span></td>'
        + '<td>' + (e.active ? 'פעיל/ה' : 'לא פעיל/ה') + '</td>'
        + '<td><button class="iconbtn" data-action="edit-employee" data-id="' + e.id + '">עריכה</button> <button class="iconbtn" data-action="deactivate-employee" data-id="' + e.id + '">' + (e.active ? 'השבתה' : 'הפעלה') + '</button></td></tr>';
    }).join('') + '</tbody></table></div>'
    + (list.length ? '' : '<div class="empty">' + (all.length ? 'אין עובדים בסינון הזה' : 'אין עדיין עובדים — הוסיפו את הראשון/ה') + '</div>')
    + '</div>';
}

/* ---------- requests (manager) ---------- */
function swapRowHtml(s) {
  var emp = STATE.employees.find(function (e) { return e.id === s.requesterId; });
  var t = STATE.shiftTemplates.find(function (tt) { return tt.id === s.shiftTemplateId; });
  var claimer = s.claimedBy ? STATE.employees.find(function (e) { return e.id === s.claimedBy; }) : null;
  return '<tr><td>' + esc(emp ? emp.name : '?') + '</td><td><span class="pill ' + roleClass(s.roleId) + '">' + esc(roleLabel(s.roleId)) + '</span></td><td>' + (s.kind === 'noshow' ? 'לא יכול/ה להגיע' : 'בקשת החלפה') + '</td>'
    + '<td style="white-space:nowrap;">' + dayDateHtml(s.date) + '</td>'
    + '<td>' + (t ? ('<span class="pill ' + roleClass(t.roleId) + '">' + esc(t.label) + '</span> <span class="mono">' + t.start + '–' + t.end + '</span>') : '—') + '</td>'
    + '<td><span class="pill status-' + s.status + '">' + (s.status === 'open' ? 'פתוח' : 'נענה') + '</span></td>'
    + '<td>' + (claimer ? esc(claimer.name) : '—') + '</td></tr>';
}
var SWAP_TABLE_HEAD = '<thead><tr><th>מבקש/ת</th><th>תפקיד</th><th>סוג</th><th style="white-space:nowrap;">יום ותאריך</th><th>משמרת</th><th>סטטוס</th><th>נענתה ע"י</th></tr></thead>';
// A candidates sub-row attached directly under its open request's row (instead of a dedicated
// column) — reads far better on both narrow phone screens and wide desktop tables.
function candidatesSubrowHtml(s, colspan) {
  var cands = s.candidates || [];
  return '<tr class="subrow"><td colspan="' + colspan + '">'
    + '<span class="subrow-label">מועמדים/ות להחלפה:</span> '
    + (cands.length ? cands.map(function (c) { return esc(c.name); }).join(', ') : '<span class="empty" style="padding:0;">אין מועמדים/ות זמינים/ות כרגע</span>')
    + '</td></tr>';
}

/* ---------- requests (manager): availability grid ---------- */
function availPillHtml(choice) {
  var labels = { all: 'כל היום', morning: 'בוקר', noon: 'צהריים', night: 'לילה', none: 'לא זמין/ה' };
  if (!choice) return '<span class="pill" title="לא הוגשה זמינות">—</span>';
  return '<span class="pill avail-' + choice + '">' + (labels[choice] || choice) + '</span>';
}
var AVAIL_CHOICE_LABEL = { all: 'כל היום', morning: 'בוקר', noon: 'צהריים', night: 'לילה', none: 'לא יכול/ה' };
// In the manual-assign dropdown: did this person say they can work this shift?
// ✓ yes · ✗ no (they marked another part of the day, or "can't") · ? didn't submit (= available)
function availMark(choice, t) {
  if (!choice) return '?';
  var start = timeToMinutes(t.start);
  var bucket = t.label && t.label.indexOf('ביניים') !== -1 ? 'all' : (start < 720 ? 'morning' : (start < 1020 ? 'noon' : 'night'));
  if (choice === 'all') return '✓';
  if (choice === 'none') return '✗';
  return choice === bucket ? '✓' : '✗';
}
/* ---------- manager: the availability employees submitted, as an organized list ---------- */
// Everything the team asked for in one place, before building the schedule: who submitted and
// who didn't, how many people are available for each part of each day, and each employee's
// seven choices in a row.
function availabilityTabHtml() {
  var wk = ui.availWeek || nextGenerationWeek();
  if (CACHE.availWeek[wk] === undefined) loadAvailWeek(wk);
  var loading = !Array.isArray(CACHE.availWeek[wk]);
  var by = {};
  (loading ? [] : CACHE.availWeek[wk]).forEach(function (a) { by[a.employeeId + '|' + a.date] = a.choice; });
  var days = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return addDays(wk, d); });
  var role = ui.availRole || 'fuel';
  var team = STATE.employees.filter(function (e) { return e.active && (role === 'all' || e.roleId === role); })
    .sort(function (a, b) { return a.name.localeCompare(b.name, 'he'); });
  var submittedIds = {};
  team.forEach(function (e) { if (days.some(function (ds) { return by[e.id + '|' + ds]; })) submittedIds[e.id] = true; });
  var notSubmitted = team.filter(function (e) { return !submittedIds[e.id]; });
  var deadline = deadlineForWeek(wk, STATE.settings.weeklyGenerationDow);
  var isTarget = wk === nextGenerationWeek();

  var html = '<div class="card"><div class="card-head"><h2>זמינות לשבוע ' + weekLabel(wk) + '</h2>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn secondary sm" data-action="avail-week-prev">◀ שבוע קודם</button>'
    + (isTarget ? '' : '<button class="btn secondary sm" data-action="avail-week-target">השבוע הבא להפקה</button>')
    + '<button class="btn secondary sm" data-action="avail-week-next">שבוע הבא ▶</button></div></div>'
    + '<div class="seg" style="margin-bottom:12px;">' + [['fuel', 'מתדלקים'], ['store', 'עובדי חנות'], ['all', 'כולם']].map(function (r) {
        return '<button type="button" data-action="set-avail-role" data-role="' + r[0] + '" class="' + (role === r[0] ? 'active' : '') + '">' + r[1] + '</button>';
      }).join('') + '</div>'
    + (isTarget ? '<div class="helpcard">העובדים יכולים להגיש ולשנות זמינות לשבוע הזה עד יום ' + dowName(dowOfDateStr(deadline)) + ' ' + fmtDateShort(deadline) + ' בשעה 23:59.</div>' : '');
  if (loading) return html + '<div class="empty">טוען…</div></div>';
  if (!team.length) return html + '<div class="empty">אין עובדים פעילים</div></div>';

  // who submitted / who didn't
  html += '<div class="avail-summary"><div class="avail-count"><b>' + (team.length - notSubmitted.length) + '</b> מתוך <b>' + team.length + '</b> הגישו זמינות</div>'
    + (notSubmitted.length
        ? '<div class="avail-missing">עדיין לא הגישו: ' + notSubmitted.map(function (e) { return '<span class="pill">' + esc(e.name) + '</span>'; }).join(' ') + '<div class="status-sub">מי שלא מגיש/ה נחשב/ת זמין/ה כל השבוע בהפקה.</div></div>'
        : '<div class="avail-missing ok">כולם הגישו ✓</div>')
    + '</div>';

  // per day: how many can work each part of the day
  html += '<h3 style="margin:14px 0 8px;">כמה זמינים בכל יום</h3><div class="avail-days">' + days.map(function (ds) {
    var c = { morning: 0, noon: 0, night: 0, none: 0, missing: 0 };
    team.forEach(function (e) {
      var ch = by[e.id + '|' + ds];
      if (!ch) { c.missing++; return; }
      if (ch === 'none') { c.none++; return; }
      if (ch === 'all' || ch === 'morning') c.morning++;
      if (ch === 'all' || ch === 'noon') c.noon++;
      if (ch === 'all' || ch === 'night') c.night++;
    });
    return '<div class="avail-day"><div class="avail-day-head">' + dayDateHtml(ds) + '</div>'
      + '<div>בוקר <b>' + c.morning + '</b> · צהריים <b>' + c.noon + '</b> · לילה <b>' + c.night + '</b></div>'
      + '<div class="status-sub">לא יכולים ' + c.none + (c.missing ? ' · לא הגישו ' + c.missing : '') + '</div></div>';
  }).join('') + '</div>';

  // one row per employee, their seven choices
  html += '<h3 style="margin:16px 0 8px;">מה כל עובד/ת ביקש/ה</h3><div class="avail-list">' + team.map(function (e) {
    var tg = shiftTargetOf(e);
    return '<div class="avail-row' + (submittedIds[e.id] ? '' : ' missing') + '"><div class="avail-name">' + esc(e.name) + (e.nightOnly ? ' 🌙' : '')
      + (role === 'all' ? ' <span class="pill ' + roleClass(e.roleId) + '">' + esc(roleLabel(e.roleId)) + '</span>' : '')
      + (tg != null ? ' <span class="status-sub">(' + tg + ' משמרות בשבוע)</span>' : '')
      + (submittedIds[e.id] ? '' : ' <span class="status-sub">— לא הגיש/ה</span>') + '</div>'
      + '<div class="avail-chips">' + days.map(function (ds) {
          var ch = by[e.id + '|' + ds];
          return '<span class="avail-chip avail-' + (ch || 'missing') + '"><span class="avail-chip-day">' + dowName(dowOfDateStr(ds)) + '</span>' + (ch ? AVAIL_CHOICE_LABEL[ch] : '—') + '</span>';
        }).join('') + '</div></div>';
  }).join('') + '</div>'
    + '<div style="margin-top:14px;"><button class="btn" data-action="avail-to-schedule">לבניית הלוז לשבוע הזה ←</button></div>';
  return html + '</div>';
}
function availabilityGridHtml() {
  var target = nextGenerationWeek();
  var avail = CACHE.availability || [];
  var byKey = {};
  avail.forEach(function (a) { byKey[a.employeeId + '|' + a.date] = a.choice; });
  var employees = (STATE.employees || []).filter(function (e) { return e.active; });
  var days = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return addDays(target, d); });
  var head = '<thead><tr><th>עובד/ת</th>' + days.map(function (ds) {
    return '<th style="white-space:nowrap;">' + dowName(dowOfDateStr(ds)) + '<br><span class="mono" style="font-weight:400;">' + fmtDateShort(ds) + '</span></th>';
  }).join('') + '</tr></thead>';
  var rows = employees.map(function (e) {
    return '<tr><td>' + esc(e.name) + '</td>' + days.map(function (ds) { return '<td>' + availPillHtml(byKey[e.id + '|' + ds]) + '</td>'; }).join('') + '</tr>';
  }).join('');
  return '<div class="card"><div class="card-head"><h2>זמינות שהוגשה לשבוע ' + weekLabel(target) + '</h2></div>'
    + (employees.length ? ('<table class="xltable">' + head + '<tbody>' + rows + '</tbody></table>') : '<div class="empty">אין עובדים פעילים</div>')
    + '</div>';
}

function requestsHtml() {
  var all = CACHE.swaps || [];
  var open = all.filter(function (s) { return s.status === 'open'; });
  var resolved = all.filter(function (s) { return s.status !== 'open'; });
  var notifs = CACHE.notifications || [];
  var unread = notifs.filter(function (n) { return !n.read; }).length;

  var html = '<div class="card"><div class="card-head"><h2>בקשות פתוחות' + (open.length ? ' — ' + open.length : '') + '</h2></div>'
    + (open.length
        ? ('<table class="xltable">' + SWAP_TABLE_HEAD + '<tbody>' + open.map(function (s) { return swapRowHtml(s) + candidatesSubrowHtml(s, 7); }).join('') + '</tbody></table>')
        : '<div class="empty">אין בקשות פתוחות כרגע — הכול מטופל</div>')
    + '</div>';

  html += '<div class="card"><div class="card-head"><h2>בקשות סגורות</h2></div>'
    + (resolved.length
        ? ('<table class="xltable">' + SWAP_TABLE_HEAD + '<tbody>' + resolved.map(swapRowHtml).join('') + '</tbody></table>')
        : '<div class="empty">אין עדיין היסטוריה</div>')
    + '</div>';

  html += '<div class="card"><div class="card-head"><h2>הזמינות שהעובדים הגישו</h2><button class="btn secondary sm" data-action="set-tab" data-tab="availability">לרשימה המלאה ←</button></div></div>';

  html += '<div class="card"><div class="card-head"><h2>יומן התראות' + (unread ? ' — ' + unread + ' חדשות' : '') + '</h2></div>' + notifListHtml(notifs) + '</div>';
  return html;
}

/* ---------- hours (manager) ---------- */
function hoursHtml() {
  var mk = ui.currentMonth;
  var data = CACHE.hours[mk];
  var html = '<div class="card"><div class="card-head"><h2>דוח שעות — ' + monthLabel(mk) + '</h2>'
    + '<div><button class="btn secondary sm" data-action="month-prev">◀</button> <button class="btn secondary sm" data-action="month-next">▶</button></div></div>';
  if (!data) { html += '<div class="empty">טוען…</div></div>'; return html; }
  var rows = Object.keys(data).map(function (empId) {
    var emp = STATE.employees.find(function (e) { return e.id === empId; });
    var b = data[empId];
    return '<tr><td>' + esc(emp ? emp.name : empId) + '</td><td class="mono">' + fmtHours(b.regular) + '</td><td class="mono">' + fmtHours(b.overtime) + '</td><td class="mono">' + fmtHours(b.night) + '</td><td class="mono">' + fmtHours(b.shabbat) + '</td><td class="mono"><b>' + fmtHours(b.total) + '</b></td></tr>';
  });
  html += (rows.length ? ('<table><thead><tr><th>עובד/ת</th><th>רגילות</th><th>נוספות</th><th>לילה</th><th>שבת</th><th>סה"כ</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>') : '<div class="empty">אין נתונים לחודש זה</div>');
  html += '</div>';
  html += truthDropzoneHtml();
  return html;
}

/* ---------- hours (manager): "true" hours from the fingerprint-system .xlsx export ---------- */
function truthDropzoneHtml() {
  var html = '<div class="card"><div class="card-head"><h2>דוח שעות אמת</h2>'
    + (CACHE.truthHours ? '<button class="btn secondary sm" data-action="clear-truth-hours">קובץ חדש</button>' : '')
    + '</div>'
    + '<div class="helpcard">גררו לכאן את קובץ האקסל של דוח סיכום השעות שמייצאת מערכת הכניסה־יציאה (טביעת אצבע), ונשווה אותו לעובדים באתר.</div>';
  if (!CACHE.truthHours) {
    html += '<div class="dropzone' + (ui.truthBusy ? ' busy' : '') + '" data-dropzone data-action="' + (ui.truthBusy ? '' : 'open-truth-picker') + '">'
      + '<input type="file" id="truthFileInput" data-action="truth-file-picked" accept=".xlsx" style="display:none">'
      + (ui.truthBusy
          ? '<div class="dropzone-icon">⏳</div><div>מעבד את הקובץ…</div>'
          : '<div class="dropzone-icon">📄</div><div>גררו קובץ אקסל לכאן, או הקליקו לבחירה</div>')
      + '</div>';
    if (ui.truthError) html += '<div class="err-msg">' + esc(ui.truthError) + '</div>';
  } else {
    html += truthHoursHtml();
  }
  html += '</div>';
  return html;
}

function truthHoursHtml() {
  var d = CACHE.truthHours;
  var matched = (d.matched || []).slice().sort(function (a, b) { return (a.name || '').localeCompare(b.name || '', 'he'); });
  var unmatched = d.unmatched || [];
  var html = '<div class="helpcard">קובץ המערכת מכיל רק חלוקה לשעות רגילות ושעות נוספות (שתי דרגות, לפי חוק) — אין בו פירוט נפרד לשעות לילה או שבת, ולכן דוח זה מציג את החלוקה הזו בלבד ולא את חלוקת רגילות/לילה/שבת/נוספות שמופיעה בדוח השעות הרגיל של האתר.</div>';
  html += matched.length
    ? ('<table class="xltable"><thead><tr><th>עובד/ת</th><th>ימי עבודה</th><th>רגילות</th><th>נוספות א׳</th><th>נוספות ב׳</th><th>חריגות</th><th>סה"כ בפועל</th></tr></thead><tbody>'
        + matched.map(function (m) {
            return '<tr><td>' + esc(m.name) + '</td><td class="mono">' + m.workDays + '</td><td class="mono">' + fmtHours(m.regular) + '</td><td class="mono">' + fmtHours(m.overtimeA) + '</td><td class="mono">' + fmtHours(m.overtimeB) + '</td><td class="mono">' + fmtHours(m.exceptional) + '</td><td class="mono"><b>' + fmtHours(m.totalHours) + '</b></td></tr>';
          }).join('') + '</tbody></table>')
    : '<div class="empty">לא נמצאו עובדים תואמים בקובץ</div>';
  if (unmatched.length) {
    html += '<div class="card-head" style="margin-top:16px;"><h3>לא זוהו באתר — ' + unmatched.length + '</h3></div>'
      + '<div class="helpcard">השמות הבאים מופיעים בקובץ אך לא נמצא עובד/ת תואמ/ת פעיל/ה באתר (למשל שם כתוב אחרת). אפשר לתקן את שם העובד/ת בעמוד "עובדים" כך שיתאים בדיוק לשם בקובץ, ואז להעלות את הקובץ שוב.</div>'
      + '<table class="xltable"><thead><tr><th>שם בקובץ</th><th>ימי עבודה</th><th>סה"כ שעות</th></tr></thead><tbody>'
      + unmatched.map(function (u) { return '<tr><td>' + esc(u.fileName) + '</td><td class="mono">' + u.workDays + '</td><td class="mono">' + fmtHours(u.totalHours) + '</td></tr>'; }).join('')
      + '</tbody></table>';
  }
  return html;
}

/* ---------- settings (manager) ---------- */
// A stored day value can be missing or a string ("5"); without this the <select> would show no
// match and silently fall back to its first option (Sunday), which then gets saved.
function dayOr(v, dflt) { var n = Number(v); return (v === null || v === undefined || v === '' || isNaN(n) || n < 0 || n > 6) ? dflt : n; }
function shabbatHoursOf(m) {
  var sd = dayOr(m.shabbatStartDay, 5), ed = dayOr(m.shabbatEndDay, 6);
  var st = timeToMinutes(m.shabbatStartTime || '16:00'), et = timeToMinutes(m.shabbatEndTime || '20:00');
  var mins = (((ed - sd) + 7) % 7) * 1440 + et - st;
  if (mins <= 0) mins += 7 * 1440;
  return mins / 60;
}
function settingsHtml() {
  var m = STATE.settings;
  var badShabbat = shabbatHoursOf(m) > 48;
  return '<div class="card"><form data-action="save-settings">'
    + '<h2>הגדרות</h2>'
    + '<div class="field-row"><div class="field"><label>שם החברה</label><input name="companyName" value="' + esc(m.companyName) + '"></div>'
    + '<div class="field"><label>קוד PIN למנהל/ת</label><input name="managerPin" value="' + esc(m.managerPin) + '" pattern="[0-9]{4,6}"></div>'
    + '<div class="field"><label>אימייל למנהל/ת</label><input type="email" name="managerEmail" value="' + esc(m.managerEmail) + '"></div></div>'
    + '<h3>שעות לילה</h3><div class="field-row"><div class="field"><label>תחילת לילה</label><input type="time" name="nightStart" value="' + esc(m.nightStart) + '"></div><div class="field"><label>סיום לילה</label><input type="time" name="nightEnd" value="' + esc(m.nightEnd) + '"></div></div>'
    + '<h3>שבת</h3>'
    + (badShabbat ? '<div class="banner warn">הגדרת השבת השמורה ארוכה מיומיים (' + Math.round(shabbatHoursOf(m)) + ' שעות) — כנראה נבחר יום לא נכון. כרגע דוח השעות מתעלם ממנה ומשתמש בברירת המחדל: שישי 16:00 עד שבת 20:00. יש לבדוק את הימים והשעות כאן ולשמור.</div>' : '')
    + '<div class="field-row"><div class="field"><label>יום תחילה</label><select name="shabbatStartDay">' + [0,1,2,3,4,5,6].map(function(d){return '<option value="'+d+'"'+(d===dayOr(m.shabbatStartDay,5)?' selected':'')+'>'+dowName(d)+'</option>';}).join('') + '</select></div>'
    + '<div class="field"><label>שעת תחילה</label><input type="time" name="shabbatStartTime" value="' + esc(m.shabbatStartTime) + '"></div>'
    + '<div class="field"><label>יום סיום</label><select name="shabbatEndDay">' + [0,1,2,3,4,5,6].map(function(d){return '<option value="'+d+'"'+(d===dayOr(m.shabbatEndDay,6)?' selected':'')+'>'+dowName(d)+'</option>';}).join('') + '</select></div>'
    + '<div class="field"><label>שעת סיום</label><input type="time" name="shabbatEndTime" value="' + esc(m.shabbatEndTime) + '"></div></div>'
    + '<h3>כללי שעות</h3><div class="field-row"><div class="field"><label>סף שעות נוספות ליום</label><input type="number" step="0.5" name="dailyOvertimeThreshold" value="' + esc(m.dailyOvertimeThreshold) + '"></div>'
    + '<div class="field"><label>מנוחה מינימלית (שעות)</label><input type="number" name="minRestHours" value="' + esc(m.minRestHours) + '"></div></div>'
    + '<h3>לוז שבועי אוטומטי</h3><div class="field"><label>יום הפקת הלוז</label><select name="weeklyGenerationDow">' + [0,1,2,3,4,5,6].map(function(d){return '<option value="'+d+'"'+(d===dayOr(m.weeklyGenerationDow,4)?' selected':'')+'>'+dowName(d)+'</option>';}).join('') + '</select></div>'
    + '<div class="field"><label><input type="checkbox" name="autoGenerate" style="width:auto;display:inline-block;"' + (m.autoGenerate === false ? '' : ' checked') + '> הפקה אוטומטית של הלוז</label></div>'
    + '<div class="helpcard">הגשת הזמינות לשבוע הבא ננעלת בלילה שלפני יום ההפקה (ברירת המחדל: רביעי ב-23:59). כשההפקה האוטומטית מסומנת, מיום ההפקה ואילך הלוז לשבוע הבא מופק לבד בכניסה הראשונה לאתר — אם עדיין לא הופק ידנית ולא התחלת לשבץ אותו ידנית. תמיד אפשר ללחוץ "הפק מחדש" אחר כך.</div>'
    + '<button class="btn" type="submit" style="margin-top:14px;">שמירה</button>'
    + '</form></div>'
    + templatesSettingsHtml();
}

/* ---------- settings (manager): shift-template structure (hours / headcount / add shift types) ---------- */
function templatesSettingsHtml() {
  var all = (STATE.shiftTemplates || []).filter(function (t) { return t.roleId === 'fuel' || t.roleId === 'store'; });
  var sorted = all.slice().sort(function (a, b) {
    if (a.roleId !== b.roleId) return a.roleId < b.roleId ? -1 : 1;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return timeToMinutes(a.start) - timeToMinutes(b.start);
  });
  var rows = sorted.map(function (t) {
    var daysStr = [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return t.days.indexOf(d) !== -1; }).map(dowName).join(', ');
    return '<tr>'
      + '<td><span class="pill ' + roleClass(t.roleId) + '">' + esc(roleLabel(t.roleId)) + '</span></td>'
      + '<td>' + esc(t.label) + '</td>'
      + '<td class="mono">' + esc(t.start) + '–' + esc(t.end) + '</td>'
      + '<td class="mono">' + t.needed + '</td>'
      + '<td>' + esc(daysStr) + '</td>'
      + '<td>' + (t.active ? 'פעילה' : '<span style="color:var(--text-dim);">מושבתת</span>') + '</td>'
      + '<td style="white-space:nowrap;"><button class="iconbtn" data-action="edit-template" data-id="' + t.id + '">עריכה</button> <button class="iconbtn" data-action="deactivate-template" data-id="' + t.id + '">' + (t.active ? 'השבתה' : 'הפעלה') + '</button></td>'
      + '</tr>';
  }).join('');
  return '<div class="card"><div class="card-head"><h2>משמרות</h2><button class="btn" data-action="add-template">+ הוספת משמרת</button></div>'
    + '<div class="helpcard">כאן אפשר לשנות את שעות כל משמרת ואת כמות העובדים הדרושה בה, ולהוסיף סוגי משמרות חדשים — למשל משמרת "ביניים" נוספת. משמרת מושבתת לא תיכלל בהפקה האוטומטית של הלוז הבא, אבל שיבוצים קודמים שלה נשארים בהיסטוריה כרגיל.</div>'
    + (rows ? ('<table class="xltable"><thead><tr><th>תפקיד</th><th>שם המשמרת</th><th>שעות</th><th>כמות נדרשת</th><th>ימים</th><th>סטטוס</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>') : '<div class="empty">אין משמרות מוגדרות</div>')
    + '</div>';
}

/* ---------- employee: my schedule ---------- */
// Read-only weekly grid of shifts (no assign/remove controls) — used by the employee
// "לוז כל הצוות" toggle so employees can see who else is working. Scoped to the viewer's own
// role (fuel attendants see only fuel shifts, store employees see only store shifts) — the two
// teams don't work together, so cross-role visibility would just be noise/confusion for them.
function teamScheduleHtml(wk, week) {
  var myRole = STATE.me.roleId;
  return '<div class="calgrid">' + [0, 1, 2, 3, 4, 5, 6].map(function (d) {
    var ds = addDays(wk, d);
    var dow = dowOfDateStr(ds);
    var templates = STATE.shiftTemplates.filter(function (t) { return t.active && t.roleId === myRole && t.days.indexOf(dow) !== -1; })
      .sort(function (a, b) { return timeToMinutes(a.start) - timeToMinutes(b.start); });
    var body;
    if (!templates.length) {
      body = '<div class="calday-empty">אין משמרות מוגדרות</div>';
    } else {
      body = templates.map(function (t) {
        var assigned = week.assignments.filter(function (a) { return a.date === ds && a.shiftTemplateId === t.id; });
        var missing = t.needed - assigned.length;
        var manualOnly = t.autoAssign === false;
        var seniorIssue = t.roleId === 'fuel' && assigned.length > 0 && (week.seniorIssues || []).some(function (si) { return si.date === ds && si.shiftTemplateId === t.id; });
        return '<div class="calevent ' + roleClass(t.roleId) + '">'
          + '<div><span class="pill ' + roleClass(t.roleId) + '">' + esc(t.label) + '</span></div>'
          + '<div class="cal-time mono">' + t.start + '–' + t.end + '</div>'
          + '<div class="cal-emps">' + (assigned.length
              ? assigned.map(function (a) {
                  var emp = STATE.employees.find(function (e) { return e.id === a.employeeId; });
                  return '<span class="cal-chip' + (a.employeeId === STATE.me.id ? ' understaffed' : '') + '">' + esc(emp ? emp.name : '?') + (emp && emp.isSenior ? ' ⭐' : '') + '</span>';
                }).join('')
              : '<span class="cal-chip">— לא שובץ —</span>')
          + (missing > 0 && !manualOnly ? '<span class="cal-chip understaffed">חסר ' + missing + '</span>' : '')
          + (seniorIssue ? '<span class="cal-chip understaffed">אין ותיק/ה</span>' : '')
          + '</div></div>';
      }).join('');
    }
    return '<div class="calday' + (ds === todayStr() ? ' today' : '') + '"><div class="calday-head"><div class="dname">' + dowName(dow) + '</div><div class="ddate">' + fmtDateShort(ds) + '</div></div><div class="calday-body">' + body + '</div></div>';
  }).join('') + '</div>';
}
function myScheduleHtml() {
  var wk = ui.currentWeek;
  var week = CACHE.weeks[wk];
  var viewAll = ui.myScheduleView === 'all';
  var html = '<div class="card"><div class="card-head"><h2>' + (viewAll ? ('הלוז של ' + roleTeamPhrase(STATE.me.roleId) + ' — ') : 'הלוז שלי — ') + weekLabel(wk) + '</h2>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;">'
    + '<button class="btn secondary sm" data-action="week-prev">◀</button> <button class="btn secondary sm" data-action="week-next">▶</button>'
    + '<button class="btn ' + (viewAll ? '' : 'secondary') + ' sm" data-action="toggle-my-schedule-view">' + (viewAll ? '👤 הלוז שלי' : '👥 לוז ' + roleTeamPhrase(STATE.me.roleId)) + '</button>'
    + '</div></div>';
  if (!week) { html += '<div class="empty">טוען…</div></div>'; return html; }
  if (!week.published || !week.assignments.length) { html += '<div class="empty">הלוז לשבוע זה עדיין לא פורסם</div></div>'; return html; }

  if (viewAll) { html += teamScheduleHtml(wk, week) + '</div>'; return html; }

  var mine = week.assignments.filter(function (a) { return a.employeeId === STATE.me.id; });
  var swaps = CACHE.swaps || [];
  html += '<div class="calgrid">' + [0,1,2,3,4,5,6].map(function (d) {
    var ds = addDays(wk, d);
    var dayAssignments = mine.filter(function (a) { return a.date === ds; }).sort(function (a, b) {
      var ta = STATE.shiftTemplates.find(function (tt) { return tt.id === a.shiftTemplateId; });
      var tb = STATE.shiftTemplates.find(function (tt) { return tt.id === b.shiftTemplateId; });
      return timeToMinutes(ta ? ta.start : '00:00') - timeToMinutes(tb ? tb.start : '00:00');
    });
    var body;
    if (!dayAssignments.length) {
      body = '<div class="calday-empty">אין משמרת</div>';
    } else {
      body = dayAssignments.map(function (a) {
        var t = STATE.shiftTemplates.find(function (tt) { return tt.id === a.shiftTemplateId; });
        var openReq = swaps.find(function (s) { return s.assignmentId === a.id && s.status === 'open'; });
        return '<div class="calevent ' + roleClass(t ? t.roleId : '') + '"' + (openReq ? '' : (' data-swap-aid="' + a.id + '"')) + '>'
          + '<div><span class="pill ' + roleClass(t ? t.roleId : '') + '">' + esc(t ? t.label : '') + '</span></div>'
          + '<div class="cal-time mono">' + (t ? t.start + '–' + t.end : '') + '</div>'
          + '<div style="margin-top:8px;">' + (openReq
              ? '<span class="pill status-open">בקשה פתוחה</span>'
              : '<div class="swap-hint">החזק/י לחיצה או גלול/י בצדדים לבקשת החלפה</div>')
          + '</div></div>';
      }).join('');
    }
    return '<div class="calday' + (ds === todayStr() ? ' today' : '') + '"><div class="calday-head"><div class="dname">' + dowName(dowOfDateStr(ds)) + '</div><div class="ddate">' + fmtDateShort(ds) + '</div></div><div class="calday-body">' + body + '</div></div>';
  }).join('') + '</div></div>';
  return html;
}

/* ---------- employee: my availability ---------- */
var AVAILABILITY_CHOICES = [['all', 'כל היום'], ['morning', 'בוקר'], ['noon', 'צהריים'], ['night', 'לילה'], ['none', 'לא יכול/ה']];
function myAvailabilityHtml() {
  var target = nextGenerationWeek();
  var deadline = deadlineForWeek(target, STATE.settings.weeklyGenerationDow);
  var list = CACHE.availability || [];
  var byDate = {};
  list.forEach(function (a) { if (a.employeeId === STATE.me.id) byDate[a.date] = a.choice; });
  var days = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return addDays(target, d); });
  var rows = days.map(function (ds) {
    var cur = byDate[ds] || '';
    return '<tr><td style="white-space:nowrap;">' + dayDateHtml(ds) + '</td><td>'
      + '<select name="choice-' + ds + '" required>'
      + '<option value=""' + (cur ? '' : ' selected') + ' disabled>יש לבחור זמינות</option>'
      + AVAILABILITY_CHOICES.map(function (c) { return '<option value="' + c[0] + '"' + (cur === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('')
      + '</select></td></tr>';
  }).join('');
  return '<div class="card"><div class="card-head"><h2>הזמינות שלי</h2></div>'
    + '<div class="helpcard">יש לסמן זמינות לכל יום בשבוע ' + weekLabel(target) + ' ולשלוח בסוף — עד יום רביעי ' + fmtDateShort(deadline) + ' בשעה 23:59. לאחר מכן יש לפנות להנהלה לעדכון ידני.</div>'
    + '<form data-action="submit-availability">'
    + '<table class="xltable"><thead><tr><th>יום ותאריך</th><th>זמינות</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<button class="btn" type="submit" style="margin-top:12px;">שליחת זמינות</button>'
    + '</form></div>';
}

/* ---------- employee: my swaps ---------- */
function mySwapRowHtml(s) {
  var emp = STATE.employees.find(function (e) { return e.id === s.requesterId; });
  var isMine = s.requesterId === STATE.me.id;
  var t = STATE.shiftTemplates.find(function (tt) { return tt.id === s.shiftTemplateId; });
  var claimer = s.claimedBy ? STATE.employees.find(function (e) { return e.id === s.claimedBy; }) : null;
  var lastCol = '';
  if (!isMine && s.status === 'open') lastCol = '<button class="btn sm" data-action="claim-swap" data-id="' + s.id + '">אני אקח/קח</button>';
  else if (isMine && s.status === 'open') lastCol = '<button class="btn sm danger" data-action="cancel-swap" data-id="' + s.id + '">ביטול בקשה</button>';
  else if (claimer) lastCol = 'נלקח ע"י ' + esc(claimer.name);
  return '<tr><td>' + esc(isMine ? 'אני' : (emp ? emp.name : '?')) + '</td><td>' + (s.kind === 'noshow' ? 'לא יכול/ה להגיע' : 'בקשת החלפה') + '</td>'
    + '<td style="white-space:nowrap;">' + dayDateHtml(s.date) + '</td>'
    + '<td>' + (t ? ('<span class="pill ' + roleClass(t.roleId) + '">' + esc(t.label) + '</span> <span class="mono">' + t.start + '–' + t.end + '</span>') : '—') + '</td>'
    + '<td><span class="pill status-' + s.status + '">' + (s.status === 'open' ? 'פתוח' : 'נענה') + '</span></td>'
    + '<td>' + lastCol + '</td></tr>';
}
function mySwapsHtml() {
  var swaps = (CACHE.swaps || []).filter(function (s) { return s.requesterId === STATE.me.id || s.roleId === STATE.me.roleId; });
  var open = swaps.filter(function (s) { return s.status === 'open'; });
  var closed = swaps.filter(function (s) { return s.status !== 'open'; });
  var head = '<thead><tr><th>מבקש/ת</th><th>סוג</th><th style="white-space:nowrap;">יום ותאריך</th><th>משמרת</th><th>סטטוס</th><th></th></tr></thead>';
  return '<div class="card"><div class="card-head"><h2>בקשות פתוחות' + (open.length ? ' — ' + open.length : '') + '</h2></div>'
    + (open.length ? ('<table class="xltable">' + head + '<tbody>' + open.map(function (s) { return mySwapRowHtml(s) + candidatesSubrowHtml(s, 6); }).join('') + '</tbody></table>') : '<div class="empty">אין בקשות פתוחות כרגע</div>')
    + '</div>'
    + '<div class="card"><div class="card-head"><h2>בקשות סגורות</h2></div>'
    + (closed.length ? ('<table class="xltable">' + head + '<tbody>' + closed.map(mySwapRowHtml).join('') + '</tbody></table>') : '<div class="empty">אין עדיין היסטוריה</div>')
    + '</div>';
}

/* ---------- employee: my hours ---------- */
function myHoursHtml() {
  var mk = ui.currentMonth;
  var data = CACHE.hours[mk];
  var html = '<div class="card"><div class="card-head"><h2>השעות שלי — ' + monthLabel(mk) + '</h2>'
    + '<div><button class="btn secondary sm" data-action="month-prev">◀</button> <button class="btn secondary sm" data-action="month-next">▶</button></div></div>';
  if (!data) { html += '<div class="empty">טוען…</div></div>'; return html; }
  var b = data[STATE.me.id];
  if (!b) { html += '<div class="empty">אין נתונים לחודש זה</div></div>'; return html; }
  html += '<div class="kpis"><div class="kpi"><div class="num">' + fmtHours(b.regular) + '</div><div class="lbl">רגילות</div></div>'
    + '<div class="kpi"><div class="num">' + fmtHours(b.overtime) + '</div><div class="lbl">נוספות</div></div>'
    + '<div class="kpi"><div class="num">' + fmtHours(b.night) + '</div><div class="lbl">לילה</div></div>'
    + '<div class="kpi"><div class="num">' + fmtHours(b.shabbat) + '</div><div class="lbl">שבת</div></div>'
    + '<div class="kpi"><div class="num"><b>' + fmtHours(b.total) + '</b></div><div class="lbl">סה"כ</div></div></div></div>';
  return html;
}

/* ---------- employee: notifications ---------- */
function notifsHtml() {
  return '<div class="card"><div class="card-head"><h2>התראות</h2></div>' + notifListHtml(CACHE.notifications || []) + '</div>';
}

/* ---------- modals ---------- */
function modalHtml() {
  if (!ui.modal) return '';
  var m = ui.modal;
  var inner = '';
  if (m.type === 'confirm-generate') {
    var hasManual = CACHE.weeks[ui.currentWeek] && CACHE.weeks[ui.currentWeek].assignments.length;
    inner = '<h3>הפקת לוז לשבוע ' + weekLabel(ui.currentWeek) + '</h3><p>המערכת תשבץ אוטומטית את העובדים לפי הזמינות שהגישו, מספר המשמרות שהוגדר לכל אחד והכללים.'
      + (hasManual ? ' <b>השיבוצים הידניים שכבר עשית יישארו בדיוק כמו שהם</b>, והמערכת תשלים סביבם.' : '') + '</p>'
      + '<p>📝 הלוז יופק <b>כטיוטה</b> — רק את/ה רואה אותו. אחרי שתבדוק/י ותשנה/י מה שצריך, לוחצים "אישור ופרסום" והוא יופיע לעובדים.</p>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button class="btn secondary" data-action="close-modal">ביטול</button><button class="btn" id="confirm-generate-go" data-action="confirm-generate-go">הפק לוז</button></div>';
  } else if (m.type === 'employee-form') {
    var e = m.employee;
    inner = '<h3>' + (e ? 'עריכת עובד/ת' : 'הוספת עובד/ת') + '</h3><form data-action="submit-employee">'
      + '<div class="field"><label>שם</label><input name="name" required value="' + (e ? esc(e.name) : '') + '"></div>'
      + '<div class="field"><label>תפקיד</label><select name="roleId"><option value="fuel"' + (e && e.roleId==='fuel'?' selected':'') + '>מתדלק/ת</option><option value="store"' + (e && e.roleId==='store'?' selected':'') + '>עובד/ת חנות</option>'
        + (e && e.roleId === 'office' ? '<option value="office" selected>פקיד/ה (תפקיד שהוסר — אפשר לבחור תפקיד אחר)</option>' : '') + '</select></div>'
      + '<div class="field"><label>קוד PIN אישי</label><input name="pin" pattern="[0-9]{4,6}" required value="' + (e ? esc(e.pin||'') : '') + '"></div>'
      + '<div class="field"><label>מגדר</label><select name="gender" required><option value="">בחר/י</option><option value="male"' + (e && e.gender==='male'?' selected':'') + '>זכר</option><option value="female"' + (e && e.gender==='female'?' selected':'') + '>נקבה</option></select></div>'
      + '<div class="field"><label>משמרות בשבוע</label>' + shiftTargetSelectHtml(e, 'name="maxShiftsPerWeek"') + '</div>'
      + '<div class="field"><label><input type="checkbox" name="nightOnly" style="width:auto;display:inline-block;"' + (e && e.nightOnly ? ' checked' : '') + '> 🌙 לילה בלבד <span style="font-weight:400;color:var(--text-dim);">(בהפקה האוטומטית ישובץ/תשובץ רק למשמרות לילה)</span></label></div>'
      + '<div class="field"><label><input type="checkbox" name="isSenior" style="width:auto;display:inline-block;"' + (e && e.isSeniorManual ? ' checked' : '') + '> מתדלק/ת ותיק/ה <span style="font-weight:400;color:var(--text-dim);">(רלוונטי למתדלקים בלבד — בכל משמרת מתדלקים חייב להיות משובץ לפחות מתדלק/ת ותיק/ה אחד/ת. כל מתדלק/ת מקבל/ת ותק אוטומטית אחרי חודשיים במערכת — אפשר גם לסמן ידנית מוקדם יותר)</span></label></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><button type="button" class="btn secondary" data-action="close-modal">ביטול</button><button class="btn" type="submit">שמירה</button></div>'
      + '</form>';
  } else if (m.type === 'template-form') {
    var tf = m.template;
    var tfDays = tf ? tf.days : [0, 1, 2, 3, 4, 5, 6];
    inner = '<h3>' + (tf ? 'עריכת משמרת' : 'הוספת משמרת') + '</h3><form data-action="submit-template">'
      + '<div class="field"><label>תפקיד</label><select name="roleId"><option value="fuel"' + (tf ? (tf.roleId === 'fuel' ? ' selected' : '') : ' selected') + '>מתדלקים</option><option value="store"' + (tf && tf.roleId === 'store' ? ' selected' : '') + '>עובדי חנות</option></select></div>'
      + '<div class="field"><label>שם המשמרת</label><input name="label" required value="' + (tf ? esc(tf.label) : '') + '" placeholder="למשל: ביניים מתדלקים"></div>'
      + '<div class="field-row"><div class="field"><label>שעת התחלה</label><input type="time" name="start" required value="' + (tf ? esc(tf.start) : '') + '"></div>'
      + '<div class="field"><label>שעת סיום</label><input type="time" name="end" required value="' + (tf ? esc(tf.end) : '') + '"></div>'
      + '<div class="field"><label>כמות עובדים נדרשת</label><input type="number" name="needed" min="1" required value="' + (tf ? tf.needed : 1) + '"></div></div>'
      + '<div class="field"><label>ימים שהמשמרת רצה בהם</label><div style="display:flex;gap:10px;flex-wrap:wrap;">' + [0, 1, 2, 3, 4, 5, 6].map(function (d) {
          return '<label style="display:flex;align-items:center;gap:4px;font-weight:400;"><input type="checkbox" name="days" value="' + d + '" style="width:auto;"' + (tfDays.indexOf(d) !== -1 ? ' checked' : '') + '> ' + dowName(d) + '</label>';
        }).join('') + '</div></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;"><button type="button" class="btn secondary" data-action="close-modal">ביטול</button><button class="btn" type="submit">שמירה</button></div>'
      + '</form>';
  } else if (m.type === 'confirm-regenerate') {
    var wR = CACHE.weeks[ui.currentWeek];
    var manualCount = wR ? wR.assignments.filter(function (a) { return a.manual; }).length : 0;
    inner = '<h3>הפקה מחדש — ' + weekLabel(ui.currentWeek) + '</h3>'
      + (wR && wR.published ? '<div class="banner warn">הלוז הזה כבר פורסם לעובדים. אחרי ההפקה מחדש הוא יחזור להיות טיוטה — העובדים לא יראו את השבוע הזה עד שתאשר/י אותו שוב.</div>' : '')
      + '<p>' + (manualCount ? ('יש בשבוע הזה ' + manualCount + ' שיבוצים שעשית ידנית (מסומנים ✋).') : 'אין בשבוע הזה שיבוצים ידניים.') + '</p>'
      + '<div style="display:flex;flex-direction:column;gap:8px;">'
      + '<button class="btn" data-action="regenerate-keep">הפק מחדש ושמור את השיבוצים הידניים שלי</button>'
      + '<button class="btn secondary" data-action="regenerate-scratch">הפק מחדש מאפס (גם השיבוצים הידניים יוחלפו)</button>'
      + '<button class="btn secondary" data-action="close-modal">ביטול</button></div>';
  } else if (m.type === 'confirm-publish') {
    var wP = CACHE.weeks[ui.currentWeek];
    var missP = 0;
    if (wP) STATE.shiftTemplates.forEach(function (t) {
      if (!t.active || t.autoAssign === false) return;
      for (var dd = 0; dd < 7; dd++) {
        var dds = addDays(ui.currentWeek, dd);
        if (t.days.indexOf(dowOfDateStr(dds)) === -1) continue;
        var n = wP.assignments.filter(function (a) { return a.date === dds && a.shiftTemplateId === t.id; }).length;
        if (n < t.needed) missP += t.needed - n;
      }
    });
    inner = '<h3>אישור ופרסום הלוז — ' + weekLabel(ui.currentWeek) + '</h3>'
      + '<p>אחרי האישור כל העובדים יראו את הלוז של השבוע הזה, ויקבלו הודעה (באתר ובטלפון) כמה משמרות יש להם.</p>'
      + (missP ? '<div class="banner warn">שים/י לב: עדיין ' + missP + ' משמרות לא מאוישות. אפשר לאשר בכל זאת ולהשלים אחר כך.</div>' : '')
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button class="btn secondary" data-action="close-modal">ביטול</button><button class="btn" data-action="confirm-publish-go">✅ אישור ופרסום</button></div>';
  } else if (m.type === 'confirm-assign') {
    var tA = STATE.shiftTemplates.find(function (tt) { return tt.id === m.tid; });
    var eA = STATE.employees.find(function (x) { return x.id === m.empId; });
    inner = '<h3>שיבוץ חריג</h3><p>לשבץ את <b>' + esc(eA ? eA.name : '?') + '</b> למשמרת' + (tA ? (' <b>' + esc(tA.label) + '</b>, ' + dayDateHtml(m.date)) : '') + '?</p>'
      + '<ul class="warn-list">' + (m.warnings || []).map(function (w) { return '<li>⚠️ ' + esc(RULE_WARNING_TEXT[w] || w) + '</li>'; }).join('') + '</ul>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button class="btn secondary" data-action="close-modal">ביטול</button><button class="btn" data-action="confirm-assign-go">לשבץ בכל זאת</button></div>';
  } else if (m.type === 'confirm-remove') {
    var weekObjR = CACHE.weeks[ui.currentWeek];
    var aObjR = weekObjR && weekObjR.assignments.find(function (x) { return x.id === m.aid; });
    var tR = aObjR ? STATE.shiftTemplates.find(function (tt) { return tt.id === aObjR.shiftTemplateId; }) : null;
    var eR = aObjR ? STATE.employees.find(function (e) { return e.id === aObjR.employeeId; }) : null;
    var future = aObjR && aObjR.date >= todayStr();
    inner = '<h3>הסרת שיבוץ</h3><p>להסיר את <b>' + esc(eR ? eR.name : '?') + '</b> מהמשמרת' + (tR ? (' <b>' + esc(tR.label) + '</b>, ' + dayDateHtml(aObjR.date)) : '') + '?'
      + (future ? '<br><span style="color:var(--text-dim);font-size:13px;">העובד/ת יקבל/תקבל על כך הודעה.</span>' : '') + '</p>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button class="btn secondary" data-action="close-modal">ביטול</button><button class="btn danger" data-action="confirm-remove-go" data-aid="' + esc(m.aid) + '">הסרה</button></div>';
  } else if (m.type === 'confirm-swap') {
    var aidC = m.aid;
    var weekObjC = CACHE.weeks[ui.currentWeek];
    var aObjC = weekObjC && weekObjC.assignments.find(function (x) { return x.id === aidC; });
    var tC = aObjC ? STATE.shiftTemplates.find(function (tt) { return tt.id === aObjC.shiftTemplateId; }) : null;
    inner = '<h3>בקשת החלפה</h3><p>לשלוח בקשת החלפה למשמרת' + (tC ? (' <b>' + esc(tC.label) + '</b>, ' + dayDateHtml(aObjC.date)) : '') + '?</p>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;"><button class="btn secondary" data-action="close-modal">ביטול</button><button class="btn" data-action="request-swap" data-aid="' + aidC + '">שליחת בקשה</button></div>';
  }
  return '<div class="modal-bg" data-action="close-modal"><div class="modal">' + inner + '</div></div>';
}

/* ---------- boot ---------- */
boot();
})();
