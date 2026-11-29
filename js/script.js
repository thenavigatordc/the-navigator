/* The Navigator — site behavior. Content lives in data/site.json and is edited from admin.html. */
(async function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- load content (edited from admin.html) ---------- */
  let DATA;
  try {
    const r = await fetch("data/site.json?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    DATA = await r.json();
  } catch (e) {
    console.error("Could not load data/site.json", e);
    $("#classList").innerHTML = '<div class="empty-classes"><h3>Schedule is loading…</h3><p>Please refresh the page.</p></div>';
    return;
  }
  const SITE = DATA.site || {}, TEXT = DATA.text || {}, PHOTOS = DATA.photos || {};
  const SERVICES = DATA.services || {}, CLASSES = DATA.classes || [];
  // Older data had no "kind": private = consultation, everything else = class.
  Object.entries(SERVICES).forEach(([k, s]) => { if (!s.kind) s.kind = k === "private" ? "consultation" : "class"; });

  const OWNER_EMAIL = String(SITE.ownerEmail || "").trim().toLowerCase();
  const BOOKING_API = String(SITE.bookingApi || "").trim();
  const FORM_ENDPOINT = "https://formsubmit.co/ajax/" + encodeURIComponent(OWNER_EMAIL);
  const emailIsSet = /@/.test(OWNER_EMAIL) && !/example\.com$/i.test(OWNER_EMAIL);
  const SIGN = "Danitra Culp\nThe Navigator\nReal work for real people in real time.";

  /* ---------- dates ---------- */
  function parseDate(str) {
    const [y, m, d] = String(str).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const fmtLong = (d) => d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  /* ---------- icons ---------- */
  const icon = {
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/></svg>',
    seat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.2c2.4.1 4 1.6 4.5 4.3"/></svg>',
  };

  /* ---------- spots (booked counts come from the Google Sheet booking system) ---------- */
  let booked = null; // { classId: count } or null when unknown
  async function loadBooked() {
    if (!BOOKING_API) return;
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(BOOKING_API + (BOOKING_API.includes("?") ? "&" : "?") + "t=" + Date.now(), { signal: ctl.signal });
      const out = await r.json();
      if (out && out.ok) booked = out.booked || {};
    } catch (e) { console.warn("Could not load spots left", e); }
  }
  function capacityOf(c) { return parseInt(c.capacity, 10) || 0; }
  function spotsLeft(c) {
    const cap = capacityOf(c);
    if (!cap || !booked) return null;
    return Math.max(0, cap - (booked[c.id] || 0));
  }
  const showsCount = (c) => c.showSpots !== false;
  function spotsBadge(c) {
    const cap = capacityOf(c);
    if (!cap) return "";
    const left = spotsLeft(c);
    if (!showsCount(c)) return left === 0 ? `<span class="spots full">${icon.seat}Sold out</span>` : "";
    if (left === null) return `<span class="spots">${icon.seat}Limited spots</span>`;
    if (left === 0) return `<span class="spots full">${icon.seat}Sold out</span>`;
    if (left <= 3) return `<span class="spots low">${icon.seat}Only ${left} ${left === 1 ? "spot" : "spots"} left</span>`;
    return `<span class="spots">${icon.seat}${left} spots left</span>`;
  }

  /* ---------- services & products ---------- */
  // Classes and consultations show under "Work with me"; products get their own "Shop" area below them.
  const serviceList = () => Object.entries(SERVICES).filter(([, s]) => s && s.name);
  const consultServices = () => serviceList().filter(([, s]) => s.kind === "consultation");
  const hasDates = (key) => CLASSES.some((c) => c.service === key && parseDate(c.date) >= today);

  function serviceCard([key, s]) {
    let btn;
    if (s.kind === "consultation") btn = `<a href="#private" class="btn btn-ghost btn-block" data-consult="${esc(key)}">Request a Consultation</a>`;
    else if (s.kind === "product") btn = s.squareLink
      ? `<a href="${esc(s.squareLink)}" class="btn btn-red btn-block" target="_blank" rel="noopener">Buy Now</a>`
      : `<a href="#contact" class="btn btn-ghost btn-block">Ask About This</a>`;
    else btn = hasDates(key)
      ? `<a href="#classes" class="btn btn-red btn-block">See Dates &amp; Book</a>`
      : `<a href="#contact" class="btn btn-ghost btn-block">Ask About Upcoming Dates</a><p class="soon">New dates coming soon</p>`;
    const pics = (s.photos || []).map((p) => (typeof p === "string" ? p : p && p.src)).filter(Boolean).slice(0, 2);
    const media = pics.length ? `<div class="svc-media"><img src="${esc(pics[0])}" alt="${esc(s.name)}" loading="lazy">${pics.length > 1
      ? `<div class="svc-thumbs">${pics.map((p, i) => `<button type="button" data-pic="${esc(p)}" aria-label="Show photo ${i + 1}"${i ? "" : ' aria-pressed="true"'}><img src="${esc(p)}" alt=""></button>`).join("")}</div>` : ""}</div>` : "";
    return `<article class="service${s.badge ? " featured" : ""}${s.kind === "product" ? " product" : ""}${pics.length ? " has-media" : ""}">
      ${s.badge ? `<span class="tag">${esc(s.badge)}</span>` : ""}
      ${media}
      <h3>${esc(s.name)}</h3>
      ${s.tagline ? `<p class="tagline">${esc(s.tagline)}</p>` : ""}
      <div class="price-row"><span class="price">${esc(s.price)}</span><span class="length">${esc(s.length)}</span></div>
      <p class="desc">${esc(s.description)}</p>
      ${btn}
    </article>`;
  }

  function renderServices() {
    const all = serviceList();
    const offers = all.filter(([, s]) => s.kind !== "product");
    const products = all.filter(([, s]) => s.kind === "product");
    $("#serviceGrid").innerHTML = offers.map(serviceCard).join("");
    $("#serviceGrid").hidden = !offers.length;
    $("#shopGrid").innerHTML = products.map(serviceCard).join("");
    $("#shop").hidden = !products.length;
    document.querySelectorAll('[data-nav="shop"]').forEach((a) => (a.hidden = !products.length));
    const words = ["", "One way", "Two ways", "Three ways", "Four ways", "Five ways", "Six ways"];
    $("#servicesCount").textContent = words[offers.length] ? `${words[offers.length]} to begin` : "Ways to begin";
  }

  /* ---------- refund policy ---------- */
  const STD_DAYS = (() => { const n = parseInt(SITE.refundDays, 10); return n >= 0 ? n : 14; })();
  const refundDaysOf = (c) => { const n = parseInt(c && c.refundDays, 10); return n >= 0 ? n : STD_DAYS; };
  const policyLine = (days) => `Cancellations made within ${days} days of the class are nonrefundable. Refund requests made more than ${days} days before the class are reviewed and approved at my discretion.`;
  function renderPolicy() {
    const special = [...new Set(upcoming.map(refundDaysOf).filter((d) => d !== STD_DAYS))];
    const extra = String(TEXT.refundNote || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    $("#policyText").innerHTML =
      `<p>You can cancel your reservation anytime using the cancellation link in your confirmation email.</p>` +
      `<p>${esc(policyLine(STD_DAYS))}</p>` +
      (special.length ? `<p>Some classes have a different window. When that's the case, it's shown when you book.</p>` : "") +
      extra.map((p) => `<p>${esc(p)}</p>`).join("");
  }

  /* ---------- photo reel: rotates in the big hero photo; the red card behind shows the next one ---------- */
  function renderReel() {
    const g = DATA.gallery || {};
    if (g.where === "section" || g.where === "both") renderReelSection();
    if (g.where === "section") return;
    const extra = g.show === false ? [] : (g.items || []).filter((x) => x && x.src).map((x) => x.src);
    const pics = [PHOTOS.hero || $("#heroPhoto").getAttribute("src"), ...extra].filter((v, i, a) => v && a.indexOf(v) === i);
    if (pics.length < 2) return;
    pics.forEach((src) => { const im = new Image(); im.src = src; }); // preload
    const a = $("#heroPhoto"), b = $("#heroPhoto2"), next = $("#heroNext");
    let idx = 0, showingB = false, timer = null;
    const setNext = () => { next.style.backgroundImage = `url("${pics[(idx + 1) % pics.length].replace(/"/g, "%22")}")`; next.classList.remove("pop"); void next.offsetWidth; next.classList.add("pop"); };
    next.hidden = false; setNext();
    function advance() {
      idx = (idx + 1) % pics.length;
      const front = showingB ? a : b;
      front.src = pics[idx];
      const show = () => { b.classList.toggle("on", !showingB); showingB = !showingB; setTimeout(setNext, 450); };
      front.complete ? show() : (front.onload = show);
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const restart = () => { clearInterval(timer); if (!still) timer = setInterval(() => { if (!document.hidden) advance(); }, 5000); };
    next.addEventListener("click", () => { advance(); restart(); });
    restart();
  }

  function renderReelSection() {
    const g = DATA.gallery || {};
    const items = (g.items || []).filter((x) => x && x.src);
    const on = g.show !== false && items.length > 0;
    $("#moments").hidden = !on;
    document.querySelectorAll('[data-nav="moments"]').forEach((a) => (a.hidden = !on));
    if (!on) return;
    if (g.title && g.title.trim()) $("#reelTitle").textContent = g.title.trim();
    const track = $("#reelTrack"), dots = $("#reelDots"), reel = $("#reel");
    track.innerHTML = items.map((x, i) => `<figure class="reel-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${items.length}">
        <div class="bg" style="background-image:url('${esc(x.src)}')"></div>
        <img src="${esc(x.src)}" alt="${esc(x.caption || "Photo from a Navigator event")}" ${i ? 'loading="lazy"' : ""}>
        ${x.caption ? `<figcaption>${esc(x.caption)}</figcaption>` : ""}
      </figure>`).join("");
    dots.innerHTML = items.map((_, i) => `<button type="button" role="tab" aria-label="Photo ${i + 1}" aria-selected="${i === 0}"></button>`).join("");
    reel.classList.toggle("single", items.length < 2);
    if (items.length < 2) return;

    let idx = 0, timer = null;
    const go = (i) => { idx = (i + items.length) % items.length; track.scrollTo({ left: idx * track.clientWidth }); };
    const mark = () => [...dots.children].forEach((d, i) => d.setAttribute("aria-selected", i === idx));
    track.addEventListener("scroll", () => { idx = Math.round(track.scrollLeft / track.clientWidth); mark(); }, { passive: true });
    $(".reel-btn.prev", reel).addEventListener("click", () => { go(idx - 1); restart(); });
    $(".reel-btn.next", reel).addEventListener("click", () => { go(idx + 1); restart(); });
    dots.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { go([...dots.children].indexOf(b)); restart(); } });
    track.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(idx + 1); if (e.key === "ArrowLeft") go(idx - 1); });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function restart() { clearInterval(timer); if (!still) timer = setInterval(() => { if (!document.hidden) go(idx + 1); }, 5000); }
    ["mouseenter", "touchstart", "focusin"].forEach((ev) => reel.addEventListener(ev, () => clearInterval(timer), { passive: true }));
    ["mouseleave", "focusout"].forEach((ev) => reel.addEventListener(ev, restart));
    restart();
  }

  function renderPrivate() {
    const list = consultServices();
    const section = $("#private");
    if (!list.length) { section.hidden = true; document.querySelectorAll('a[href="#private"]').forEach((a) => (a.hidden = true)); return; }
    const [, main] = list[0];
    $("#privateName").textContent = main.name;
    $("#privatePrice").textContent = main.price;
    $("#privateTagline").textContent = main.tagline || "";
    const sel = $("#c-service");
    sel.innerHTML = list.map(([k, s]) => `<option value="${esc(k)}">${esc(s.name)} (${esc(s.price)})</option>`).join("");
    $("#c-service-wrap").hidden = list.length < 2;
    const pay = list.filter(([, s]) => s.squareLink);
    $("#privatePay").innerHTML = pay.length
      ? "Already completed your consultation? " + pay.map(([, s]) => `<a href="${esc(s.squareLink)}" target="_blank" rel="noopener">Pay for ${esc(s.name)} through Square</a>`).join(" · ")
      : "";
  }

  /* ---------- classes ---------- */
  const upcoming = CLASSES
    .filter((c) => SERVICES[c.service] && SERVICES[c.service].kind === "class" && parseDate(c.date) >= today)
    .sort((a, b) => parseDate(a.date) - parseDate(b.date));

  function renderClasses() {
    const list = $("#classList");
    if (!upcoming.length) {
      list.innerHTML = `<div class="empty-classes"><h3>New dates coming soon</h3>
        <p>Want to be the first to know? <a href="#contact">Send me a quick note</a> and I'll reach out.</p></div>`;
      return;
    }
    list.innerHTML = upcoming.map((c) => {
      const s = SERVICES[c.service];
      const d = parseDate(c.date);
      const full = spotsLeft(c) === 0;
      const loc = c.address
        ? `<a href="https://maps.google.com/?q=${encodeURIComponent(c.location + " " + c.address)}" target="_blank" rel="noopener">${esc(c.location)}</a>`
        : esc(c.location);
      return `<article class="class-card${full ? " is-full" : ""}" id="class-${esc(c.id)}">
        <div class="date-block" aria-hidden="true">
          <div class="m">${d.toLocaleDateString("en-US", { month: "short" })}</div>
          <div class="d">${d.getDate()}</div>
          <div class="w">${d.toLocaleDateString("en-US", { weekday: "short" })}</div>
        </div>
        <div class="class-info">
          <h3>${esc(s.name)}</h3>
          <p class="meta">
            <span>${icon.clock}<span class="sr">${esc(fmtLong(d))} · </span>${esc(c.time)}</span>
            <span>${icon.pin}${loc}</span>
            ${spotsBadge(c)}
          </p>
          ${c.note ? `<p class="note">${esc(c.note)}</p>` : ""}
        </div>
        <div class="class-side">
          <span class="price">${esc(s.price)}</span>
          ${full
            ? `<button class="btn btn-outline" type="button" disabled>Sold Out</button>`
            : `<button class="btn btn-red" type="button" data-book="${esc(c.id)}">Book This Class</button>`}
        </div>
      </article>`;
    }).join("");
  }

  /* ---------- next class card in the hero ---------- */
  function renderNextClass() {
    const c = upcoming.find((x) => spotsLeft(x) !== 0); const a = $("#nextClass");
    if (!c) { a.hidden = true; return; }
    const d = parseDate(c.date);
    $("#nextName").textContent = SERVICES[c.service].name;
    const left = spotsLeft(c);
    $("#nextWhen").textContent = `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${c.location}` +
      (showsCount(c) && left !== null && left <= 5 ? ` · ${left} ${left === 1 ? "spot" : "spots"} left` : "");
    a.href = "#book-" + c.id; a.hidden = false;
  }

  /* ---------- contact list ---------- */
  function renderContact() {
    const items = [];
    if (emailIsSet) items.push(`<li><span>Email</span><a href="mailto:${esc(OWNER_EMAIL)}">${esc(OWNER_EMAIL)}</a></li>`);
    if (SITE.phone) items.push(`<li><span>Phone</span><a href="tel:${esc(SITE.phone.replace(/[^\d+]/g, ""))}">${esc(SITE.phone)}</a></li>`);
    if (SITE.instagram) items.push(`<li><span>Instagram</span><a href="${esc(SITE.instagram)}" target="_blank" rel="noopener">Follow me on Instagram</a></li>`);
    if (SITE.facebook) items.push(`<li><span>Facebook</span><a href="${esc(SITE.facebook)}" target="_blank" rel="noopener">Follow me on Facebook</a></li>`);
    $("#contactList").innerHTML = items.join("");
  }

  /* ---------- editable text & photos ---------- */
  function renderText() {
    document.querySelectorAll("[data-text]").forEach((el) => {
      const v = TEXT[el.dataset.text];
      if (typeof v === "string" && v.trim()) el.textContent = v;
    });
    const bio = Array.isArray(TEXT.aboutBio) ? TEXT.aboutBio : String(TEXT.aboutBio || "").split(/\n\s*\n/);
    $("#aboutBio").innerHTML = bio.filter((p) => p.trim()).map((p) => `<p>${esc(p.trim())}</p>`).join("");
    if (PHOTOS.hero) $("#heroPhoto").src = PHOTOS.hero;
    if (PHOTOS.about) $("#aboutPhoto").src = PHOTOS.about;
  }

  function renderAll() { renderClasses(); renderNextClass(); }

  /* ---------- booking dialog ---------- */
  const dlg = $("#bookDialog");
  const bookForm = $("#bookForm");
  let currentClass = null;

  function openBooking(id) {
    const c = upcoming.find((x) => x.id === id);
    if (!c) return;
    currentClass = c;
    const s = SERVICES[c.service];
    const d = parseDate(c.date);
    const left = spotsLeft(c);
    $("#bookTitle").textContent = s.name;
    $("#bookMeta").textContent = `${fmtLong(d)} · ${c.time} · ${c.location} · ${s.price}` + (showsCount(c) && left !== null ? ` · ${left} ${left === 1 ? "spot" : "spots"} left` : "");
    $("#bookPolicy").innerHTML = `<strong>Refund policy:</strong> ${esc(policyLine(refundDaysOf(c)))} <a href="#policy" data-close>Full policy</a>`;
    bookForm.reset();
    setStatus(bookForm, "");
    const fullNow = left === 0;
    bookForm.querySelector("button[type=submit]").disabled = fullNow;
    if (fullNow) setStatus(bookForm, "This class is sold out. Send me a note below and I'll let you know when there's a new date.", "err");
    $(".guest-field", bookForm).hidden = !/guest|friend|bring/i.test((c.note || "") + " " + (s.description || ""));
    $("#bookFormView").hidden = false;
    $("#bookDoneView").hidden = true;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    setTimeout(() => bookForm.elements.name.focus(), 50);
  }
  function closeBooking() { dlg.open && dlg.close ? dlg.close() : dlg.removeAttribute("open"); }

  document.addEventListener("click", (e) => {
    const pic = e.target.closest("[data-pic]");
    if (pic) {
      const box = pic.closest(".svc-media"); box.querySelector(":scope > img").src = pic.dataset.pic;
      box.querySelectorAll("[data-pic]").forEach((x) => x.setAttribute("aria-pressed", x === pic));
    }
    const b = e.target.closest("[data-book]");
    if (b) openBooking(b.dataset.book);
    const k = e.target.closest("[data-consult]");
    if (k && $("#c-service")) $("#c-service").value = k.dataset.consult;
  });
  $(".dialog-close").addEventListener("click", closeBooking);
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeBooking(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) closeBooking(); });

  /* ---------- form sending ---------- */
  function setStatus(form, msg, kind) {
    const el = $(".form-status", form);
    el.textContent = msg;
    el.className = "form-status" + (kind ? " " + kind : "");
  }

  function validate(form) {
    let ok = true;
    form.querySelectorAll("[required]").forEach((f) => {
      const bad = !f.value.trim() || (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value.trim()));
      f.classList.toggle("invalid", bad);
      if (bad && ok) { f.focus(); ok = false; }
    });
    return ok;
  }

  function formData(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    data.type = form.dataset.kind;
    if (data.type === "booking") data.classId = currentClass.id;
    if (data.type === "consultation") data.serviceId = data.serviceId || (consultServices()[0] || [])[0] || "";
    return data;
  }

  // Google Sheet booking system (preferred): saves the booking, counts spots, sends emails from Danitra's Gmail.
  async function sendViaSheet(data) {
    const res = await fetch(BOOKING_API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) });
    const out = await res.json();
    if (!out.ok) { const e = new Error(out.message || "Send failed"); e.full = !!out.full; throw e; }
    return out;
  }

  // Fallback when the Google Sheet isn't connected yet: FormSubmit.co
  async function sendViaFormSubmit(data) {
    if (!emailIsSet) throw new Error("Booking email isn't set up yet. Add the email address on the Owner login page.");
    const first = (data.name || "").trim().split(/\s+/)[0] || "there";
    let subject, reply;
    if (data.type === "booking") {
      const c = currentClass, s = SERVICES[c.service];
      subject = `New booking: ${s.name}, ${fmtLong(parseDate(c.date))} (${data.name})`;
      reply = `Hi ${first},\n\nThank you for reserving your seat! I'm so glad you're joining me. Here are your details:\n\n` +
        `${s.name}\n${fmtLong(parseDate(c.date))}\n${c.time}\n${c.location}${c.address ? ", " + c.address : ""}\nPrice: ${s.price}\n\n` +
        (s.squareLink ? `If you haven't already, please complete your payment to hold your seat:\n${s.squareLink}\n\n` : "") +
        `Need to cancel? Just reply to this email.\nRefund policy: ${policyLine(refundDaysOf(c))}\n\n` +
        `Questions? Just reply to this email.\n\nSee you soon,\n${SIGN}`;
      Object.assign(data, { class: s.name, date: fmtLong(parseDate(c.date)), time: c.time, location: c.location, price: s.price });
    } else if (data.type === "consultation") {
      const s = SERVICES[data.serviceId] || {};
      subject = `New consultation request: ${s.name || "Consultation"} (${data.name})`;
      reply = `Hi ${first},\n\nThank you for requesting a consultation${s.name ? " for " + s.name : ""}. I've received your request, and I'll reach out by ${String(data.preferred_contact || "phone").toLowerCase()} to set up a day and time that works for you.\n\nTalk soon,\n${SIGN}`;
    } else {
      subject = `New inquiry: ${data.interest} (${data.name})`;
      reply = `Hi ${first},\n\nThank you for reaching out about: ${data.interest}. I've received your message and I'll get back to you soon.\n\n${SIGN}`;
    }
    const res = await fetch(FORM_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(Object.assign({}, data, { _subject: subject, _template: "table", _captcha: "false", _replyto: data.email, _autoresponse: reply })),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || String(out.success) !== "true") throw new Error(out.message || "Send failed");
    return out;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!validate(form)) { setStatus(form, "Please fill in the highlighted fields.", "err"); return; }
    const data = formData(form);
    if (data._honey) return;
    delete data._honey;

    const btn = form.querySelector("button[type=submit]");
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = "Sending…";
    setStatus(form, "");
    try {
      const out = BOOKING_API ? await sendViaSheet(data) : await sendViaFormSubmit(data);
      onSuccess(form, data, out);
    } catch (err) {
      console.error("Form error:", err);
      const msg = String(err.message || "");
      const mail = `<a href="mailto:${esc(OWNER_EMAIL)}">${esc(OWNER_EMAIL)}</a>`;
      setStatus(form, "", "err");
      if (err.full) {
        $(".form-status", form).innerHTML = `Sorry, this class just filled up. Email me at ${mail} and I'll let you know about the next date.`;
        if (booked && currentClass) { booked[currentClass.id] = capacityOf(currentClass); renderAll(); }
      } else if (/activat/i.test(msg)) {
        $(".form-status", form).innerHTML = `My booking form is almost ready. Until then, please email me at ${mail}.`;
      } else {
        $(".form-status", form).innerHTML = `Sorry, that didn't go through. Please try again, or email me at ${mail}.` +
          (msg ? `<br><small style="font-weight:400;opacity:.75">Details: ${esc(msg)}</small>` : "");
      }
    } finally {
      btn.textContent = label;
      btn.disabled = !!(currentClass && form === bookForm && spotsLeft(currentClass) === 0);
    }
  }

  function onSuccess(form, data, out) {
    const kind = form.dataset.kind;
    if (kind === "booking") {
      if (booked) { booked[currentClass.id] = (booked[currentClass.id] || 0) + 1; renderAll(); }
      const s = SERVICES[currentClass.service];
      $("#doneEmail").textContent = data.email;
      const pay = $("#donePay"), payWrap = $("#donePayWrap");
      if (s.squareLink) { pay.href = s.squareLink; payWrap.hidden = false; } else payWrap.hidden = true;
      $("#bookFormView").hidden = true;
      $("#bookDoneView").hidden = false;
      (s.squareLink ? pay : $(".dialog-close")).focus();
      return;
    }
    form.reset();
    setStatus(form,
      kind === "consultation"
        ? "Thank you! Check your email for a confirmation. I'll reach out soon to schedule your consultation."
        : "Thank you! Your message was sent, and a confirmation is on its way to your inbox.",
      "ok");
  }

  [bookForm, $("#consultForm"), $("#inquiryForm")].forEach((f) => {
    f.addEventListener("submit", handleSubmit);
    f.addEventListener("input", (e) => e.target.classList.remove("invalid"));
  });

  /* ---------- mobile menu ---------- */
  const menuBtn = $(".menu-btn"), nav = $("#nav");
  menuBtn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", open);
  });
  nav.addEventListener("click", (e) => {
    if (e.target.closest("a")) { nav.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); }
  });

  /* ---------- init ---------- */
  renderText();
  renderServices();
  renderPolicy();
  renderReel();
  renderPrivate();
  renderContact();
  renderAll();
  $("#year").textContent = new Date().getFullYear();

  // QR / deep links: #book-<class id> opens that class's booking form; #consult jumps to the consultation form.
  function handleHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith("book-")) {
      const id = h.slice(5);
      document.getElementById("class-" + id)?.scrollIntoView();
      openBooking(id);
    } else if (h === "consult") {
      $("#private").scrollIntoView();
      setTimeout(() => $("#consultForm").elements.name.focus(), 400);
    }
  }
  window.addEventListener("hashchange", handleHash);

  // Spots left arrive a moment later from the Google Sheet.
  await loadBooked();
  if (booked) renderAll();
  handleHash();
})();
