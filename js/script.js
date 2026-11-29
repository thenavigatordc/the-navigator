/* The Navigator — site behavior. Content lives in data/site.json and is edited from admin.html. */
(async function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);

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
  const SITE = DATA.site || {}, SERVICES = DATA.services || {}, CLASSES = DATA.classes || [], TEXT = DATA.text || {}, PHOTOS = DATA.photos || {};
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const OWNER_EMAIL = String(SITE.ownerEmail || "").trim().toLowerCase();
  const FORM_ENDPOINT = "https://formsubmit.co/ajax/" + encodeURIComponent(OWNER_EMAIL);
  const emailIsSet = /@/.test(OWNER_EMAIL) && !/example\.com$/i.test(OWNER_EMAIL);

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
  };

  /* ---------- services ---------- */
  function renderServices() {
    const order = ["community", "energetic", "private"];
    $("#serviceGrid").innerHTML = order.map((key) => {
      const s = SERVICES[key];
      const isPrivate = key === "private";
      const btn = isPrivate
        ? '<a href="#private" class="btn btn-ghost btn-block">Request a Consultation</a>'
        : `<a href="#classes" class="btn btn-red btn-block">See Dates &amp; Book</a>`;
      return `<article class="service${key === "energetic" ? " featured" : ""}">
        ${key === "energetic" ? '<span class="tag">Most popular</span>' : ""}
        ${isPrivate ? '<span class="tag">Consultation first</span>' : ""}
        <h3>${esc(s.name)}</h3>
        <p class="tagline">${esc(s.tagline)}</p>
        <div class="price-row"><span class="price">${esc(s.price)}</span><span class="length">${esc(s.length)}</span></div>
        <p class="desc">${esc(s.description)}</p>
        ${btn}
      </article>`;
    }).join("");
    $("#privatePrice").textContent = SERVICES.private.price;
    $("#privatePayLink").href = SERVICES.private.squareLink;
  }

  /* ---------- classes ---------- */
  const upcoming = CLASSES
    .filter((c) => SERVICES[c.service] && parseDate(c.date) >= today)
    .sort((a, b) => parseDate(a.date) - parseDate(b.date));

  function renderClasses() {
    const list = $("#classList");
    if (!upcoming.length) {
      list.innerHTML = `<div class="empty-classes"><h3>New dates coming soon</h3>
        <p>Want to be first to know? <a href="#contact">Send a quick note</a> and Danitra will reach out.</p></div>`;
      return;
    }
    list.innerHTML = upcoming.map((c) => {
      const s = SERVICES[c.service];
      const d = parseDate(c.date);
      const loc = c.address
        ? `<a href="https://maps.google.com/?q=${encodeURIComponent(c.location + " " + c.address)}" target="_blank" rel="noopener">${esc(c.location)}</a>`
        : esc(c.location);
      return `<article class="class-card" id="class-${esc(c.id)}">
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
          </p>
          ${c.note ? `<p class="note">${esc(c.note)}</p>` : ""}
        </div>
        <div class="class-side">
          <span class="price">${esc(s.price)}</span>
          <button class="btn btn-red" type="button" data-book="${esc(c.id)}">Book This Class</button>
        </div>
      </article>`;
    }).join("");
  }

  /* ---------- contact list ---------- */
  function renderContact() {
    const items = [];
    if (emailIsSet) items.push(`<li><span>Email</span><a href="mailto:${esc(OWNER_EMAIL)}">${esc(OWNER_EMAIL)}</a></li>`);
    if (SITE.phone) items.push(`<li><span>Phone</span><a href="tel:${esc(SITE.phone.replace(/[^\d+]/g, ""))}">${esc(SITE.phone)}</a></li>`);
    if (SITE.instagram) items.push(`<li><span>Instagram</span><a href="${esc(SITE.instagram)}" target="_blank" rel="noopener">Follow on Instagram</a></li>`);
    if (SITE.facebook) items.push(`<li><span>Facebook</span><a href="${esc(SITE.facebook)}" target="_blank" rel="noopener">Follow on Facebook</a></li>`);
    $("#contactList").innerHTML = items.join("");
  }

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
    $("#bookTitle").textContent = s.name;
    $("#bookMeta").textContent = `${fmtLong(d)} · ${c.time} · ${c.location} · ${s.price}`;
    bookForm.reset();
    bookForm.elements.class.value = s.name;
    bookForm.elements.class_date.value = fmtLong(d);
    bookForm.elements.class_time.value = c.time;
    bookForm.elements.class_location.value = c.location + (c.address ? ", " + c.address : "");
    bookForm.elements.price.value = s.price;
    $(".guest-field", bookForm).hidden = c.service !== "community";
    setStatus(bookForm, "");
    $("#bookFormView").hidden = false;
    $("#bookDoneView").hidden = true;
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
    setTimeout(() => bookForm.elements.name.focus(), 50);
  }
  function closeBooking() { dlg.open && dlg.close ? dlg.close() : dlg.removeAttribute("open"); }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-book]");
    if (b) openBooking(b.dataset.book);
  });
  $(".dialog-close").addEventListener("click", closeBooking);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) closeBooking(); });

  /* ---------- form sending (FormSubmit.co: emails owner + auto-reply to client) ---------- */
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

  function buildPayload(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    if (data._honey) return null; // spam bot
    delete data._honey;
    const first = (data.name || "").trim().split(/\s+/)[0] || "there";
    const kind = form.dataset.kind;
    let subject, reply;

    if (kind === "booking") {
      const s = SERVICES[currentClass.service];
      subject = `New Class Booking: ${data.class} — ${data.class_date} — ${data.name}`;
      reply =
        `Hi ${first},\n\nThank you for reserving your seat! Here are your details:\n\n` +
        `${data.class}\n${data.class_date}\n${data.class_time}\n${data.class_location}\nPrice: ${data.price}\n\n` +
        `If you haven't already, please complete your payment to lock in your seat:\n${s.squareLink}\n\n` +
        `Questions? Just reply to this email.\n\nSee you soon,\nDanitra — The Navigator\nReal work for real people in real time.`;
      data.payment_link = s.squareLink;
    } else if (kind === "consultation") {
      subject = `New Private Navigation Consultation Request — ${data.name}`;
      reply =
        `Hi ${first},\n\nThank you for requesting a Private Navigation consultation. ` +
        `I've received your request and will reach out by ${String(data.preferred_contact || "phone").toLowerCase()} ` +
        `to set up a day and time that works for you.\n\nTalk soon,\nDanitra — The Navigator\nReal work for real people in real time.`;
    } else {
      subject = `New Inquiry (${data.interest}) — ${data.name}`;
      reply =
        `Hi ${first},\n\nThank you for reaching out about: ${data.interest}. ` +
        `I've received your message and will get back to you soon.\n\nDanitra — The Navigator\nReal work for real people in real time.`;
    }
    return Object.assign(data, {
      _subject: subject,
      _template: "table",
      _captcha: "false",
      _replyto: data.email,
      _autoresponse: reply,
      submitted_from: location.href.split("#")[0],
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!validate(form)) { setStatus(form, "Please fill in the highlighted fields.", "err"); return; }
    const payload = buildPayload(form);
    if (!payload) return;

    if (!emailIsSet) {
      setStatus(form, "Booking email isn't set up yet — add the email address on the Owner login page.", "err");
      return;
    }
    const btn = form.querySelector("button[type=submit]");
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = "Sending…";
    setStatus(form, "");

    try {
      const res = await fetch(FORM_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || String(out.success) !== "true") throw new Error(out.message || "Send failed");
      onSuccess(form, payload);
    } catch (err) {
      console.error("Form error:", err);
      setStatus(form, "", "err");
      const msg = String(err.message || "");
      const mail = `<a href="mailto:${esc(OWNER_EMAIL)}?subject=${encodeURIComponent(payload._subject)}">${esc(OWNER_EMAIL)}</a>`;
      if (/activat/i.test(msg)) {
        // First-time setup: FormSubmit emailed the owner an "Activate Form" link.
        $(".form-status", form).innerHTML =
          `This booking form is almost ready. The site owner needs to click <strong>Activate Form</strong> in the email from FormSubmit sent to ${esc(OWNER_EMAIL)} (check spam). Until then, please email ${mail}.`;
      } else {
        $(".form-status", form).innerHTML =
          `Sorry — that didn't go through. Please try again, or email ${mail}.` +
          (msg ? `<br><small style="font-weight:400;opacity:.75">Details: ${esc(msg)}</small>` : "");
      }
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  }

  function onSuccess(form, payload) {
    const kind = form.dataset.kind;
    if (kind === "booking") {
      $("#doneEmail").textContent = payload.email;
      $("#donePay").href = SERVICES[currentClass.service].squareLink;
      $("#bookFormView").hidden = true;
      $("#bookDoneView").hidden = false;
      $("#donePay").focus();
      return;
    }
    form.reset();
    setStatus(form,
      kind === "consultation"
        ? `Thank you! Check your email for a confirmation — Danitra will reach out to schedule your consultation.`
        : `Thank you! Your message was sent and a confirmation is on its way to your inbox.`,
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

  /* ---------- next class card in the hero ---------- */
  function renderNextClass() {
    const c = upcoming[0]; if (!c) return;
    const d = parseDate(c.date);
    $("#nextName").textContent = SERVICES[c.service].name;
    $("#nextWhen").textContent = `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${c.location}`;
    const a = $("#nextClass"); a.href = "#book-" + c.id; a.hidden = false;
  }

  /* ---------- init ---------- */
  renderText();
  renderNextClass();
  renderServices();
  renderClasses();
  renderContact();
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
  handleHash();
  window.addEventListener("hashchange", handleHash);
})();
