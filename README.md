# The Navigator — Website

A free, fast website for **Danitra / The Navigator** that runs on **GitHub Pages**.

- Class schedule with **Book This Class** buttons
- When someone books: **Danitra gets an email** and **the client gets a confirmation email**, then they pay through **Square**
- **Private Navigation** — clients request a free consultation; Danitra sets the day/time by phone or email
- Speaking / inquiry form
- **Owner login** (`admin.html`) so Danitra can edit classes, times, prices, text and photos herself
- **QR code maker** for flyers (`qr.html`)

---

## 1. Put it on GitHub (one time, ~5 minutes)

1. Sign in at **github.com**.
2. Click **+** (top right) → **New repository**.
   - Name it `the-navigator` (or anything you like). Set it to **Public**. Click **Create repository**.
3. On the new repo page click **uploading an existing file**.
4. Unzip the website folder on your computer, then drag **everything inside it** (`index.html`, `style.css`, `qr.html`, `README.md`, the `js` folder and the `images` folder) into the upload box. Click **Commit changes**.
   - ⚠️ Upload the *contents* of the folder, not the folder itself — `index.html` must be at the top level.
5. Go to **Settings → Pages**. Under *Branch*, choose **main** and **/ (root)** → **Save**.
6. Wait 1–2 minutes. The site will be live at:
   `https://YOUR-USERNAME.github.io/the-navigator/`

## 2. Owner login — how Danitra edits the site

Everything is edited from **Owner Login**. The link is at the very bottom of the website, or go to
`https://YOUR-USERNAME.github.io/the-navigator/admin.html`

**First time (about 3 minutes), make a website key:**
1. Sign in to github.com → open https://github.com/settings/personal-access-tokens/new
2. Token name: *Website editor*. Expiration: the longest option.
3. Repository access: **Only select repositories**, then pick `the-navigator`.
4. Permissions → Repository permissions → **Contents: Read and write**.
5. Click **Generate token**, copy it, and paste it into the Owner Login page. Leave "Keep me logged in" checked.

The key works like a password and only has access to this one website. When it expires, GitHub emails a reminder. Make a new one with the same steps.

**In the editor she can:**
- **Classes:** add, duplicate, delete, and change type, date, start/end time, location, address, and notes
- **Services & Prices:** names, descriptions, prices, Square links
- **Contact & Email:** which email gets bookings, phone, Instagram, Facebook
- **Page Text:** headline, tagline, bio, speaking intro
- **Photos:** swap the top photo and the About photo

Click **Save Changes** and the live site updates in about a minute.

## 3. Turn on the booking emails (one time)

Emails are sent free through **FormSubmit.co**, with no account needed.

1. Log in at **admin.html** → **Contact & Email** → enter Danitra's email → **Save Changes**.
2. Wait a minute, then submit a **test booking** on the live site.
3. FormSubmit emails her an **"Activate Form"** button. She clicks it **once** (check spam!).
4. Test again. Danitra gets the booking details, and the client gets an automatic confirmation with the Square payment link.

## 4. Square payments

| Service | Price | Square link |
|---|---|---|
| Community Conversation | $50 | https://square.link/u/eRc9vAok |
| Energetic Consultation Class | $150 | https://square.link/u/hykWMbVS |
| Private Navigation | $2,000 | https://square.link/u/n7RceiDl |

Flow: client fills in the booking form → emails go out → the site shows **Pay Securely with Square**. Square sends its own payment receipt. Private Navigation is not booked directly — the site asks for a free consultation first; the $2,000 link is shown only as "already completed your consultation? pay here."

## 5. QR codes for flyers

Open `https://YOUR-USERNAME.github.io/the-navigator/qr.html`

Choose where the code should go — the whole site, the class schedule, the consultation form, the speaking form, or **straight to one specific class's booking form** — then **Download SVG** (best for print) or PNG. Drop it into the "YOUR QR CODE HERE" box on the flyer. Always test-scan before printing.

## Files

```
index.html      the website
style.css       colors & layout (red/white, yellow accent)
qr.html         flyer QR code maker
admin.html      ← OWNER LOGIN: edit everything here
data/site.json  all the content (the editor saves to this file)
js/script.js    booking/email logic (no need to touch)
js/qrcode.js    QR library (no need to touch)
images/         photos & flyers
```

