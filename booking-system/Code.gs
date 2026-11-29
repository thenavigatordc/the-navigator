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
 * in the Bookings tab to "Cancelled". Customers can also cancel themselves
 * with the link in their confirmation email (cancel.html on the website).
 *
 * Setup steps are in booking-system/SETUP.md in the website repository.
 */

// Where the website's content file lives (classes, prices, spot limits).
const SITE_JSON_URL = 'https://thenavigatordc.github.io/the-navigator/data/site.json';

// The "Navigator Bookings" Google Sheet (the long ID in its web address).
const SHEET_ID = '1rEuObDo_YoM1s7Diz6dFLGaNinBAujrHZ1A9obbLIH8';
const SHEET_NAME = 'Bookings';
const HEADERS = ['Received', 'Type', 'Status', 'Class ID', 'Class / Service', 'Date', 'Time', 'Location',
  'Name', 'Email', 'Phone', 'Guest', 'Preferred contact', 'Best times', 'Organization', 'Interested in', 'Message',
  'Booking code', 'Cancellation'];
const COL_STATUS = 3, COL_CODE = 18, COL_CANCEL = 19;
const DEFAULT_REFUND_DAYS = 14;
const SIGNATURE = 'Danitra Culp\nThe Navigator\nReal work for real people in real time.';

/* ------------------------------------------------------------------ */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'lookup') return lookup_(p.b);
  try { refreshSpots_(); } catch (err) { console.warn(err); }
  return json_({ ok: true, booked: bookedCounts_() });
}

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, message: 'Bad request.' }); }
  if (d._honey) return json_({ ok: true }); // spam bot
  if (d.type === 'cancel') {
    const lk = LockService.getScriptLock();
    lk.waitLock(20000);
    try { return cancel_(d); } finally { lk.releaseLock(); }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.email || '').trim())) return json_({ ok: false, message: 'Please enter a valid email address.' });
  if (!String(d.name || '').trim()) return json_({ ok: false, message: 'Please enter your name.' });

  const site = siteData_();
  try { refreshSpots_(site); } catch (err) { console.warn(err); }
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
  const code = Utilities.getUuid().replace(/-/g, '');
  const days = refundDays_(cls, site);
  const cancelUrl = siteUrl_(site) + 'cancel.html?b=' + code;
  sheet_().appendRow([new Date(), 'booking', 'Booked', cls.id, svc.name, when, cls.time, where,
    d.name, d.email, d.phone || '', d.guest_name || '', '', '', '', '', d.message || '', code, '']);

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
    'Need to cancel? You can cancel your reservation here:\n' + cancelUrl + '\n\n' +
    'Refund policy: ' + policy_(days) + '\n\n' +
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

/* -------------------------- cancellations -------------------------- */

function policy_(days) {
  return 'Cancellations made within ' + days + ' days of the class are nonrefundable. ' +
    'Refund requests made more than ' + days + ' days before the class are reviewed and approved at my discretion.';
}

function refundDays_(cls, site) {
  const own = parseInt(cls && cls.refundDays, 10);
  if (own >= 0) return own;
  const std = parseInt(site && site.site && site.site.refundDays, 10);
  return std >= 0 ? std : DEFAULT_REFUND_DAYS;
}

function siteUrl_(site) {
  let u = String((site.site && site.site.siteUrl) || SITE_JSON_URL.replace(/data\/site\.json$/, ''));
  return u.endsWith('/') ? u : u + '/';
}

function daysUntil_(ymd) {
  const tz = Session.getScriptTimeZone();
  const t = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd').split('-').map(Number);
  const c = String(ymd).split('-').map(Number);
  return Math.round((Date.UTC(c[0], c[1] - 1, c[2]) - Date.UTC(t[0], t[1] - 1, t[2])) / 86400000);
}

function findBooking_(code) {
  if (!/^[a-f0-9]{32}$/.test(String(code || ''))) return null;
  const sh = sheet_();
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][1] === 'booking' && String(rows[i][COL_CODE - 1]) === code) return { sh: sh, row: i + 1, r: rows[i] };
  }
  return null;
}

function bookingInfo_(found, site) {
  const r = found.r;
  const cls = (site.classes || []).find(function (c) { return c.id === r[3]; });
  const days = refundDays_(cls, site);
  const until = cls ? daysUntil_(cls.date) : null;
  return {
    first: first_(r[8]), className: r[4], date: r[5], time: r[6], location: r[7],
    status: String(r[COL_STATUS - 1] || ''), cancelled: /^cancel/i.test(String(r[COL_STATUS - 1])),
    past: until !== null && until < 0, daysUntil: until, refundDays: days,
    refundable: until === null || until > days, policy: policy_(days),
  };
}

function lookup_(code) {
  const found = findBooking_(code);
  if (!found) return json_({ ok: false, message: 'I couldn\'t find that reservation. Please use the link in your confirmation email, or reply to that email.' });
  return json_({ ok: true, booking: bookingInfo_(found, siteData_()) });
}

function cancel_(d) {
  const site = siteData_();
  const owner = String((site.site && site.site.ownerEmail) || Session.getEffectiveUser().getEmail()).trim();
  const found = findBooking_(d.code);
  if (!found) return json_({ ok: false, message: 'I couldn\'t find that reservation. Please reply to your confirmation email and I\'ll help.' });
  const b = bookingInfo_(found, site);
  if (b.cancelled) return json_({ ok: true, already: true, booking: b });
  if (b.past) return json_({ ok: false, message: 'This class has already taken place, so it can\'t be cancelled online. Please reply to your confirmation email.' });

  const wantsRefund = b.refundable && !!d.refund;
  const reason = String(d.reason || '').trim().slice(0, 500);
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'M/d/yyyy h:mm a');
  const refundText = !b.refundable ? 'Nonrefundable (within ' + b.refundDays + ' days)'
    : wantsRefund ? 'REFUND REQUESTED' : 'No refund requested';
  found.sh.getRange(found.row, COL_STATUS).setValue('Cancelled');
  found.sh.getRange(found.row, COL_CANCEL).setValue('Cancelled by customer ' + stamp + ' · ' + refundText + (reason ? ' · Reason: ' + reason : ''));
  try { refreshSpots_(site); } catch (err) { console.warn(err); }

  const r = found.r;
  mailOwner_(owner, { name: r[8], email: r[9] },
    (wantsRefund ? 'Refund request + cancellation: ' : 'Cancellation: ') + r[4] + ', ' + r[5] + ' (' + r[8] + ')', [
    ['Class', r[4]], ['Date', r[5]], ['Time', r[6]], ['Name', r[8]], ['Email', r[9]], ['Phone', r[10]],
    ['Refund', wantsRefund ? 'They are requesting a refund (cancelled ' + b.daysUntil + ' days before the class). This is your call. Issue it in Square if you approve.'
      : !b.refundable ? 'Not eligible: cancelled ' + b.daysUntil + ' day' + (b.daysUntil === 1 ? '' : 's') + ' before the class (inside your ' + b.refundDays + '-day window).'
      : 'They did not ask for a refund.'],
    ['Reason', reason], ['Seat', 'Their seat is open again on your website. The sheet says Cancelled.'],
  ]);
  mailClient_(owner, r[9], 'Your reservation is cancelled: ' + r[4] + ' on ' + r[5],
    'Hi ' + first_(r[8]) + ',\n\n' +
    'Your reservation for ' + r[4] + ' on ' + r[5] + ' has been cancelled.\n\n' +
    (wantsRefund ? 'I received your refund request and will review it personally. I\'ll be in touch soon.\n\n'
      : !b.refundable ? 'Because this cancellation was made within ' + b.refundDays + ' days of the class, it is nonrefundable, per my refund policy.\n\n'
      : '') +
    'I hope to see you at a future class. Questions? Just reply to this email.\n\n' + SIGNATURE);

  b.cancelled = true; b.status = 'Cancelled';
  return json_({ ok: true, booking: b, refundRequested: wantsRefund });
}

/* ---------------------------- helpers ----------------------------- */

function sheet_() {
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold').setBackground('#B5121B').setFontColor('#ffffff');
  } else if (sh.getRange(1, COL_CODE).getValue() !== 'Booking code') {
    // Older sheets: add the new columns on the right.
    sh.getRange(1, COL_CODE, 1, 2).setValues([['Booking code', 'Cancellation']])
      .setFontWeight('bold').setBackground('#B5121B').setFontColor('#ffffff');
    sh.setColumnWidth(COL_CODE, 120); sh.setColumnWidth(COL_CANCEL, 320);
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
  MailApp.sendEmail({ to: to, replyTo: owner, subject: subject, body: body, name: 'Danitra Culp | The Navigator' });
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
  setupStatusDropdown();
  setupKeySheet();
  refreshSpots_(null, true);
  Logger.log('Ready. Booked so far: ' + JSON.stringify(bookedCounts_()));
}

/** Adds the Status dropdown, colors and a help note to the Bookings tab. Safe to run again. */
function setupStatusDropdown() {
  const sh = sheet_();
  const STATUSES = ['Booked', 'Paid', 'Cancelled', 'New', 'Contacted', 'Scheduled', 'Done'];
  const range = sh.getRange(2, 3, Math.max(sh.getMaxRows() - 1, 1000), 1);
  range.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(STATUSES, true)
    .setAllowInvalid(false)
    .setHelpText('Pick a status. Only "Cancelled" frees up a spot in a class.')
    .build());
  const colors = { Booked: ['#FFF4CC', '#7A5B00'], Paid: ['#D9F2E3', '#1E6B3A'], Cancelled: ['#EEEEEE', '#777777'],
    New: ['#DCEBFF', '#1A4E8A'], Contacted: ['#EDE3FF', '#5B3A9A'], Scheduled: ['#FFE5D6', '#9A4A12'], Done: ['#D9F2E3', '#1E6B3A'] };
  const rules = sh.getConditionalFormatRules().filter(function (r) {
    const rg = r.getRanges()[0]; return !(rg && rg.getColumn() === 3);
  });
  STATUSES.forEach(function (s) {
    const b = SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s)
      .setBackground(colors[s][0]).setFontColor(colors[s][1]).setRanges([range]);
    if (s === 'Cancelled') b.setStrikethrough(true);
    rules.push(b.build());
  });
  sh.setConditionalFormatRules(rules);
  sh.getRange(1, 3).setNote(
    'STATUS OPTIONS\n\n' +
    'Class bookings:\n' +
    '• Booked: reserved a seat, payment not confirmed yet\n' +
    '• Paid: payment received in Square\n' +
    '• Cancelled: frees up the spot on the website\n\n' +
    'Consultations & inquiries:\n' +
    '• New: just came in\n' +
    '• Contacted: you reached out\n' +
    '• Scheduled: day and time set\n' +
    '• Done: finished');
  sh.setColumnWidth(3, 120);
  Logger.log('Status dropdown ready.');
}

/** Turns the second tab into an easy "Key" with the status colors and quick tips. Safe to run again. */
function setupKeySheet() {
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  let key = ss.getSheetByName('Key') || ss.getSheetByName('Sheet1') || ss.insertSheet('Key');
  key.setName('Key');
  key.clear(); key.clearConditionalFormatRules();
  key.setHiddenGridlines(true);
  const RED = '#B5121B';

  key.getRange('A1').setValue('THE NAVIGATOR · BOOKINGS KEY')
    .setFontSize(16).setFontWeight('bold').setFontColor(RED);
  key.getRange('A2').setValue('Change a booking by clicking its Status cell on the Bookings tab and picking from the list.')
    .setFontColor('#555555').setFontStyle('italic');

  const rows = [
    ['STATUS', 'WHAT IT MEANS', 'WHEN TO USE IT'],
    ['CLASS BOOKINGS', '', ''],
    ['Booked', 'Seat reserved, payment not confirmed yet', 'Set automatically when someone books'],
    ['Paid', 'Payment received in Square', 'After you see their payment in Square'],
    ['Cancelled', 'Booking cancelled — frees the spot on the website', 'They cancel, or never pay'],
    ['CONSULTATIONS & INQUIRIES', '', ''],
    ['New', 'Just came in', 'Set automatically'],
    ['Contacted', 'You reached out to them', 'After you call, text or email'],
    ['Scheduled', 'Day and time are set', 'After you book the session'],
    ['Done', 'Finished', 'After the session or reply is complete'],
  ];
  const start = 4;
  key.getRange(start, 1, rows.length, 3).setValues(rows).setVerticalAlignment('middle').setWrap(true);
  key.getRange(start, 1, 1, 3).setBackground(RED).setFontColor('#ffffff').setFontWeight('bold');
  [start + 1, start + 5].forEach(function (r) {
    key.getRange(r, 1, 1, 3).merge().setBackground('#F4F1F0').setFontWeight('bold').setFontColor('#1B1718');
  });
  const colors = { Booked: ['#FFF4CC', '#7A5B00'], Paid: ['#D9F2E3', '#1E6B3A'], Cancelled: ['#EEEEEE', '#777777'],
    New: ['#DCEBFF', '#1A4E8A'], Contacted: ['#EDE3FF', '#5B3A9A'], Scheduled: ['#FFE5D6', '#9A4A12'], Done: ['#D9F2E3', '#1E6B3A'] };
  rows.forEach(function (r, i) {
    const c = colors[r[0]]; if (!c) return;
    const cell = key.getRange(start + i, 1);
    cell.setBackground(c[0]).setFontColor(c[1]).setFontWeight('bold').setHorizontalAlignment('center');
    if (r[0] === 'Cancelled') cell.setFontLine('line-through');
  });
  key.getRange(start, 1, rows.length, 3).setBorder(true, true, true, true, true, true, '#E8E2E1', SpreadsheetApp.BorderStyle.SOLID);

  const tips = [
    ['QUICK TIPS'],
    ['• Only "Cancelled" opens a spot back up. Every other status keeps the seat taken.'],
    ['• Customers can cancel themselves with the link in their confirmation email. Their Status changes to Cancelled automatically, and the "Cancellation" column (far right) says if they asked for a refund. You also get an email.'],
    ['• Refunds are your call. Approve one by refunding it in Square.'],
    ['• Each booking also comes to your email. Reply to that email to answer the customer directly.'],
    ['• Set spot limits in your website Owner Login → Classes → Spot limit.'],
    ['• Need a deleted booking back? File → Version history in this sheet.'],
  ];
  const t = start + rows.length + 2;
  key.getRange(t, 1, tips.length, 1).setValues(tips);
  key.getRange(t, 1).setFontWeight('bold').setFontColor(RED);
  for (let i = 0; i < tips.length; i++) key.getRange(t + i, 1, 1, 3).merge().setWrap(true);

  key.setColumnWidth(1, 170); key.setColumnWidth(2, 330); key.setColumnWidth(3, 300);
  key.setRowHeights(start, rows.length, 30);
  key.getRange('A1:C40').setFontFamily('Arial');
  ss.setActiveSheet(ss.getSheetByName(SHEET_NAME));
  ss.moveActiveSheet(1);
  Logger.log('Key tab ready.');
}

/**
 * Keeps the "Spots" tab in sync with the website's upcoming classes.
 * Booked counts are live formulas, so changing a Status to "Cancelled" updates them instantly.
 * Runs automatically whenever someone visits the website or books; also safe to run by hand.
 */
function refreshSpots_(site, force) {
  site = site || siteData_();
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const classes = (site.classes || [])
    .filter(function (c) { return c.date >= today && (site.services || {})[c.service]; })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  const rows = classes.map(function (c) {
    return [site.services[c.service].name, longDate_(c.date), c.time, c.location, parseInt(c.capacity, 10) || '', c.id];
  });
  const sig = 'layout2|' + JSON.stringify(rows);
  const props = PropertiesService.getScriptProperties();
  const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Spots');
  if (!force && sh && props.getProperty('spotsSig') === sig) return;

  if (!sh) { sh = ss.insertSheet('Spots', 1); }
  sh.clear(); sh.clearConditionalFormatRules();
  sh.setHiddenGridlines(true);
  const RED = '#B5121B';
  sh.getRange('A1').setValue('SPOTS LEFT').setFontSize(16).setFontWeight('bold').setFontColor(RED);
  sh.getRange('A2').setValue('Updates automatically. Set spot limits in your website Owner Login → Classes.')
    .setFontColor('#555555').setFontStyle('italic');
  // Spots left sits right next to the class name so it is always on screen.
  const head = ['Class', 'Spots left', 'Booked', 'Spot limit', 'Date', 'Time', 'Location', 'Class ID'];
  sh.getRange(4, 1, 1, head.length).setValues([head]).setBackground(RED).setFontColor('#ffffff').setFontWeight('bold');
  if (rows.length) {
    sh.getRange(5, 1, rows.length, 1).setValues(rows.map(function (r) { return [r[0]]; }));
    sh.getRange(5, 4, rows.length, 5).setValues(rows.map(function (r) { return [r[4], r[1], r[2], r[3], r[5]]; }));
    const f = [];
    for (let i = 0; i < rows.length; i++) {
      const n = 5 + i;
      f.push([
        '=IF($D' + n + '="","No limit",IF($D' + n + '-$C' + n + '<=0,"Sold out",$D' + n + '-$C' + n + '))',
        '=COUNTIFS(' + SHEET_NAME + '!$D:$D,$H' + n + ',' + SHEET_NAME + '!$B:$B,"booking",' + SHEET_NAME + '!$C:$C,"<>Cancelled")',
      ]);
    }
    sh.getRange(5, 2, rows.length, 2).setFormulas(f);
    const body = sh.getRange(5, 1, rows.length, head.length);
    body.setVerticalAlignment('middle').setBorder(true, true, true, true, true, true, '#E8E2E1', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange(5, 2, rows.length, 3).setHorizontalAlignment('center').setNumberFormat('0');
    const left = sh.getRange(5, 2, rows.length, 1);
    left.setFontWeight('bold').setFontSize(12);
    sh.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Sold out').setBackground('#F8D7DA').setFontColor(RED).setRanges([left]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenNumberLessThanOrEqualTo(3).setBackground('#FFF4CC').setFontColor('#7A5B00').setRanges([left]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(3).setBackground('#D9F2E3').setFontColor('#1E6B3A').setRanges([left]).build(),
    ]);
    sh.setRowHeights(5, rows.length, 28);
  } else {
    sh.getRange('A5').setValue('No upcoming classes yet. Add them in your website Owner Login → Classes.').setFontColor('#555555');
  }
  sh.getRange(5, 8, Math.max(rows.length, 1), 1).setFontColor('#999999').setFontSize(9);
  sh.setColumnWidth(1, 210); sh.setColumnWidth(2, 90); sh.setColumnWidth(3, 70); sh.setColumnWidth(4, 80);
  sh.setColumnWidth(5, 200); sh.setColumnWidth(6, 150); sh.setColumnWidth(7, 180); sh.setColumnWidth(8, 140);
  sh.setFrozenRows(4); sh.setFrozenColumns(2);
  props.setProperty('spotsSig', sig);
}

/** Run by hand to rebuild the Spots tab right now. */
function refreshSpotsNow() {
  refreshSpots_(null, true);
  Logger.log('Spots tab ready.');
}
