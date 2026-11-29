/**
 * THE NAVIGATOR: BOOKING SYSTEM (Google Apps Script)
 * ------------------------------------------------------------------
 * Lives inside a Google Sheet in Danitra's Google account.
 *  • Saves every class booking, consultation request and inquiry as a row
 *  • Counts booked spots so the website can show "X spots left"
 *  • Stops new bookings when a class is full
 *  • Emails Danitra about each one, and sends the customer a confirmation,
 *    both from her own Gmail
 *
 * To CANCEL a booking and free up the spot: change its "Status" cell
 * in the Bookings tab to "Cancelled".
 *
 * Setup steps are in booking-system/SETUP.md in the website repository.
 */

// Where the website's content file lives (classes, prices, spot limits).
const SITE_JSON_URL = 'https://thenavigatordc.github.io/the-navigator/data/site.json';

const SHEET_NAME = 'Bookings';
const HEADERS = ['Received', 'Type', 'Status', 'Class ID', 'Class / Service', 'Date', 'Time', 'Location',
  'Name', 'Email', 'Phone', 'Guest', 'Preferred contact', 'Best times', 'Organization', 'Interested in', 'Message'];
const SIGNATURE = 'Danitra Clup\nThe Navigator\nReal work for real people in real time.';

/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, booked: bookedCounts_() });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, message: 'Bad request.' }); }
  if (d._honey) return json_({ ok: true }); // spam bot
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.email || '').trim())) return json_({ ok: false, message: 'Please enter a valid email address.' });
  if (!String(d.name || '').trim()) return json_({ ok: false, message: 'Please enter your name.' });

  const site = siteData_();
  const owner = String((site.site && site.site.ownerEmail) || Session.getEffectiveUser().getEmail()).trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (d.type === 'booking') return booking_(d, site, owner);
    if (d.type === 'consultation') return consultation_(d, site, owner);
    return inquiry_(d, owner);
  } finally {
    lock.releaseLock();
  }
}

/* ---------------------------- handlers ---------------------------- */

function booking_(d, site, owner) {
  const cls = (site.classes || []).find(function (c) { return c.id === d.classId; });
  if (!cls) return json_({ ok: false, message: 'This class is no longer available. Please refresh the page.' });
  const svc = (site.services || {})[cls.service] || {};
  const cap = parseInt(cls.capacity, 10) || 0;
  const booked = bookedCounts_()[cls.id] || 0;
  if (cap && booked >= cap) return json_({ ok: false, full: true, message: 'Sorry, this class just filled up.' });

  const when = longDate_(cls.date);
  const where = cls.location + (cls.address ? ', ' + cls.address : '');
  sheet_().appendRow([new Date(), 'booking', 'Booked', cls.id, svc.name, when, cls.time, where,
    d.name, d.email, d.phone || '', d.guest_name || '', '', '', '', '', d.message || '']);

  const left = cap ? cap - booked - 1 : null;
  mailOwner_(owner, d, 'New booking: ' + svc.name + ', ' + when + ' (' + d.name + ')', [
    ['Class', svc.name], ['Date', when], ['Time', cls.time], ['Location', where], ['Price', svc.price],
    ['Name', d.name], ['Email', d.email], ['Phone', d.phone], ['Guest', d.guest_name], ['Message', d.message],
    ['Spots', cap ? (cap - left) + ' of ' + cap + ' booked' : 'No limit set'],
  ]);
  mailClient_(owner, d.email, 'You\'re booked: ' + svc.name + ' on ' + when,
    'Hi ' + first_(d.name) + ',\n\n' +
    'Thank you for reserving your seat! I\'m so glad you\'re joining me. Here are your details:\n\n' +
    svc.name + '\n' + when + '\n' + cls.time + '\n' + where + '\nPrice: ' + svc.price + '\n\n' +
    (svc.squareLink ? 'If you haven\'t already, please complete your payment to hold your seat:\n' + svc.squareLink + '\n\n' : '') +
    'Questions? Just reply to this email.\n\nSee you soon,\n' + SIGNATURE);

  return json_({ ok: true, spotsLeft: left });
}

function consultation_(d, site, owner) {
  const svc = (site.services || {})[d.serviceId] || {};
  const what = svc.name || 'a consultation';
  sheet_().appendRow([new Date(), 'consultation', 'New', d.serviceId || '', what, '', '', '',
    d.name, d.email, d.phone || '', '', d.preferred_contact || '', d.best_times || '', '', '', d.message || '']);
  mailOwner_(owner, d, 'New consultation request: ' + what + ' (' + d.name + ')', [
    ['For', what], ['Name', d.name], ['Email', d.email], ['Phone', d.phone],
    ['Best way to reach', d.preferred_contact], ['Best times', d.best_times], ['Message', d.message],
  ]);
  mailClient_(owner, d.email, 'I received your consultation request',
    'Hi ' + first_(d.name) + ',\n\n' +
    'Thank you for requesting a consultation for ' + what + '. I\'ve received your request, and I\'ll reach out by ' +
    String(d.preferred_contact || 'phone').toLowerCase() + ' to set up a day and time that works for you.\n\n' +
    'Talk soon,\n' + SIGNATURE);
  return json_({ ok: true });
}

function inquiry_(d, owner) {
  sheet_().appendRow([new Date(), 'inquiry', 'New', '', '', '', '', '',
    d.name, d.email, d.phone || '', '', '', '', d.organization || '', d.interest || '', d.message || '']);
  mailOwner_(owner, d, 'New inquiry: ' + (d.interest || 'General') + ' (' + d.name + ')', [
    ['Interested in', d.interest], ['Name', d.name], ['Email', d.email], ['Phone', d.phone],
    ['Organization', d.organization], ['Message', d.message],
  ]);
  mailClient_(owner, d.email, 'Thank you for reaching out',
    'Hi ' + first_(d.name) + ',\n\n' +
    'Thank you for reaching out about: ' + (d.interest || 'working together') + '. ' +
    'I\'ve received your message and I\'ll get back to you soon.\n\n' + SIGNATURE);
  return json_({ ok: true });
}

/* ---------------------------- helpers ----------------------------- */

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#B5121B').setFontColor('#ffffff');
  }
  return sh;
}

function bookedCounts_() {
  const rows = sheet_().getDataRange().getValues();
  const out = {};
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r[1] !== 'booking') continue;
    if (/^cancel/i.test(String(r[2]))) continue;
    out[r[3]] = (out[r[3]] || 0) + 1;
  }
  return out;
}

function siteData_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('site');
  if (hit) return JSON.parse(hit);
  const txt = UrlFetchApp.fetch(SITE_JSON_URL + '?v=' + Date.now(), { muteHttpExceptions: true }).getContentText();
  const data = JSON.parse(txt);
  try { cache.put('site', txt, 60); } catch (e) {}
  return data;
}

function mailOwner_(owner, d, subject, rows) {
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1B1718">' +
    '<h2 style="color:#B5121B;margin:0 0 12px">' + esc_(subject) + '</h2>' +
    '<table cellpadding="8" style="border-collapse:collapse">' +
    rows.filter(function (r) { return r[1]; }).map(function (r) {
      return '<tr><td style="border-bottom:1px solid #eee;font-weight:bold;vertical-align:top">' + esc_(r[0]) +
        '</td><td style="border-bottom:1px solid #eee">' + esc_(r[1]).replace(/\n/g, '<br>') + '</td></tr>';
    }).join('') + '</table>' +
    '<p style="color:#666;font-size:13px">Reply to this email to answer ' + esc_(first_(d.name)) + ' directly. ' +
    'All bookings are saved in your "Navigator Bookings" Google Sheet.</p></div>';
  MailApp.sendEmail({ to: owner, replyTo: d.email, subject: subject, htmlBody: html, name: 'The Navigator Website' });
}

function mailClient_(owner, to, subject, body) {
  MailApp.sendEmail({ to: to, replyTo: owner, subject: subject, body: body, name: 'Danitra Clup | The Navigator' });
}

function longDate_(s) {
  const p = String(s).split('-').map(Number);
  const dt = new Date(p[0], p[1] - 1, p[2]);
  return Utilities.formatDate(dt, Session.getScriptTimeZone(), 'EEEE, MMMM d, yyyy');
}
function first_(n) { return String(n || '').trim().split(/\s+/)[0] || 'there'; }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Run this once from the editor (select "setup" → Run) to create the Bookings tab and approve permissions. */
function setup() {
  sheet_();
  siteData_();
  Logger.log('Ready. Booked so far: ' + JSON.stringify(bookedCounts_()));
}
