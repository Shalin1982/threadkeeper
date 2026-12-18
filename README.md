# ThreadKeeper

ThreadKeeper downloads and organises text messages for disputes: tenancy, family law, employment, insurance or building claims. It reads the phone's own message records, lets you search, star, tag and annotate them, and exports dated, numbered PDF and CSV records.

It runs entirely in your web browser from local files. **No messages are uploaded anywhere** and no internet connection is needed. The page carries a content security policy that blocks every outbound request a script could make, so this does not rest on trust alone (`tests/e2e-network.js` checks it).

## Start it

Online: **https://shalin1982.github.io/threadkeeper/** (published with GitHub Pages from the `main` branch). The page loads from GitHub, but everything you import stays in that browser on that device.

Offline: download this repository and open `index.html` in Chrome, Edge, Firefox or Safari (double-click it). Use a current desktop browser. Chrome or Edge is recommended for choosing a whole folder and for the page numbers in PDFs.

## What it can import

| Phone | What | How to get it |
|---|---|---|
| iPhone | iMessage, SMS/MMS, group chats, photos (including HEIC), contact names, call history, WhatsApp | Make a backup in Finder (Mac) or Apple Devices / iTunes (Windows), then choose the backup folder. Encrypted backups are supported: you are asked for the backup password |
| Android | SMS, MMS (with pictures), call log | Export with the free *SMS Backup & Restore* app, then choose the `.xml` files |
| Any phone | WhatsApp chat | In WhatsApp, use *Export chat* (with media), then choose the `.zip` or `.txt` |
| Advanced | A copied `sms.db`, a Mac's Messages database (`chat.db`), `ChatStorage.sqlite`, `AddressBook.sqlitedb` or `CallHistory.storedata` | Choose the file directly |

iPhone backup locations:

- Windows (Apple Devices app or Microsoft Store iTunes): `C:\Users\<you>\Apple\MobileSync\Backup`
- Windows (older iTunes): `C:\Users\<you>\AppData\Roaming\Apple Computer\MobileSync\Backup`
- Mac: `~/Library/Application Support/MobileSync/Backup`

You can choose the whole `Backup` folder. Every backup found inside it is imported.

**Encrypted or not?** Apple only includes call history (and some app data) in *encrypted* backups, so tick **Encrypt local backup** if you want calls. ThreadKeeper asks for the backup password and decrypts the backup in the browser with Web Crypto (iOS 10.2 and later). The password is not saved. It is the password chosen when encryption was turned on, not the phone passcode.

Importing the same phone again later adds only the new messages. Your stars, tags and notes are kept.

**Import only the people you need.** A phone holds years of conversations with everyone you know. Before anything is saved, ThreadKeeper can list the people in a source by message count so you tick the ones your matter is about (with or without the group chats they are in). It asks by itself when a source has more than 30 conversations, or tick *Let me choose which people to import*. A partial import is recorded on the source and stated on every export and in the brief. A Messages database of several hundred megabytes (hundreds of thousands of messages) imports in a desktop browser; the limit is about 1.9 GB.

## Organising

- **Conversations**: every thread, with search across names, numbers and message text. iMessage and SMS with the same person are merged into one thread, as on the iPhone. Filter a thread by date range, text, tag or starred.
- **Timeline**: everything with one person across iMessage, SMS, WhatsApp and phone calls, in date order.
- **Evidence**: starred messages and calls. Each gets an exhibit number (E1, E2, …) in date order. Add tags and notes to any item.
- **Sources**: every import, with its date, counts and a SHA-256 fingerprint of each original database file.
- **Case details**: case name, your name, who it is prepared for, the other party, the date to count contact patterns from (for example the date you separated), children, any protection order with **who it protects** and its conditions, and questions for your solicitor. These print on every export.

## Case builder (domestic and family violence, family law)

For someone preparing a protection order or family law matter in Queensland. Choose the other party in **Case details**, then open **Case builder**:

- **Review possible behaviours**: the other party's messages are checked against wording linked to 12 kinds of behaviour (threats, threats of self-harm, the children, degrading language, monitoring, isolation, economic control, coercion, turning up or watching, property or pets, sexual or image-based abuse, threats to expose). Each suggestion is shown with the messages before and after it. Confirm it or mark it not relevant; confirmed messages become exhibits. Categories can also be ticked on any message by hand.
  - Reactions (*Liked “…”*) quote the other person's words, so they are never scanned.
  - Everyday phrases such as “where are you” are counted by month and not listed one by one. They are put up for review only as a run: three or more within an hour with no reply.
  - “Confirm all” is offered only for a short list of specific matches.
- **Contact patterns**: messages and calls each month, late-night messages (11pm–5am), runs of 5 or more messages without a reply, 3 or more calls within 30 minutes, counted from the start date in your case details.
  - *Contact after you asked them to stop* is counted only from a date **you confirm**: ThreadKeeper lists your messages that might be such a request and you pick the one that was, or type a date. It never picks one for you.
  - *Contact since a protection order was served* is counted only against the person the order binds. If you are the respondent, the other party's messages are not counted, and you are shown your own contact since service on screen.
- **Incidents**: record each incident in your own words (what happened, effect on you or the children, who it was reported to, reference numbers, witnesses) and link the messages and calls that go with it, including incidents that happened in person.
- **How the other side may read this thread**: the other party has the same messages. This section runs the same word matching on your own messages to them, and lists messages where they asked you to stop contact or to use email, an app or lawyers, with what you sent afterwards. It is shown on screen only and is never printed or exported.
- **Solicitor brief (PDF)**: cover marked confidential, parties and orders, summary of concerns with the law each may be relevant to, chronology, contact patterns, evidence grouped by behaviour, incidents, every exhibit shown with the surrounding messages, how the records were obtained (worded from what was actually imported, with SHA-256 fingerprints), your questions, and plain-English summaries of the law. **Preview brief** shows it on screen first. Until you tick the declaration that you have read every exhibit and incident, the brief is marked **DRAFT** on every page, and it states how many suggestions are still unreviewed. A **chronology CSV** is also available.
- **Safety**: helplines are shown at the top, and **Quick exit** (or Esc twice) leaves the page immediately.

Law referred to: Domestic and Family Violence Protection Act 2012 (Qld) ss 8, 10, 11, 12 and 177; Criminal Code (Qld) s 334C (coercive control, from 26 May 2025) and chapter 33A (stalking); Family Law Act 1975 (Cth) ss 4AB (including economic or financial abuse, from 10 June 2025), 60CC and 121. The summaries in `js/legal.js` are plain English, not the statutory text, and should be checked against the authorised versions at legislation.qld.gov.au and legislation.gov.au. The detection is word matching that suggests items for the user to review; it does not decide whether conduct is violence or breaks a law, and it is not legal advice.

## Exporting

**Export** works on whatever is on screen: a filtered conversation, a timeline or the evidence list. You can export everything shown or only the starred items, for any date range.

- **PDF**: has a cover page (case details, period, item counts, time zone and source fingerprints), then the messages either as chat bubbles or as a table. Messages are numbered and exhibit numbers, pictures, tags and notes are included. Pages are numbered. The PDF is made through the browser's print window, so choose **Save as PDF**.
- **CSV**: one row per message or call, with exact ISO timestamps, delivered and read times, attachments, tags, notes and record IDs. It opens in Excel.

## Limits

- Encrypted backups made before iOS 10.2 (2016) are not supported.
- HEIC photos are converted to JPEG for display and PDFs. The decoder (about 1.3 MB) loads the first time one is shown.
- Videos and other files over 25 MB stay viewable while the page is open. They are not kept after a restart, so re-import the backup to see them again.
- Data is kept in this browser's storage on this computer. Clearing the browser's site data deletes it. **Sources → Delete all ThreadKeeper data** removes it on purpose.

## Development

Plain HTML, CSS and JavaScript with no build step. Third-party code in `vendor/`:

- [sql.js](https://github.com/sql-js/sql.js) (MIT, `vendor/sql.js-LICENSE`) reads SQLite databases. Its WebAssembly binary is embedded in `vendor/sql-wasm-binary.js` so the app works when opened from a local file.
- [heic2any](https://github.com/alexcorvi/heic2any) (MIT, bundling libheif under LGPL-3.0, `vendor/heic2any-LICENSE.md`) converts HEIC photos.

Backup decryption (`js/ioscrypto.js`) and the property-list reader (`js/plist.js`) are ThreadKeeper's own code.

Tests. Every message, name and number in them is made up. **Never add real messages to this repository: it is public.**

```sh
node tests/unit-legal.js                          # pattern matching and contact pattern analysis. Plain Node, no dependencies
```

End-to-end tests (need Python 3, Node and Playwright with Chromium). The scripts exit non-zero if a check fails, a page error is logged, or a browser pop-up opens:

```sh
python3 tests/make_fixtures.py /tmp/tk/fixtures   # builds a fake iPhone backup, a WhatsApp export and Android XML files
node tests/e2e.js /tmp/tk                         # imports them, organises, exports PDF/CSV into /tmp/tk
node tests/e2e-encrypted.js /tmp/tk               # imports the encrypted backup (password: test-password)
node tests/e2e-case.js /tmp/tk                    # case builder: review, stop date, order direction, own side, brief preview and PDF, chronology CSV
node tests/e2e-pick.js /tmp/tk                    # choosing which people to import
node tests/e2e-network.js                         # nothing leaves the page: a local server counts requests that arrive
python3 tests/make_large_db.py /tmp/tk/large-chat.db && node tests/e2e-large.js /tmp/tk   # about 600 MB, takes a minute, not part of the everyday run
```

Set `TK_APP=http://localhost:8000/` to run the browser tests against a served copy.

`make_fixtures.py` needs the Python `cryptography` package. It builds the encrypted backup with that library, independently of the browser code, so the test checks ThreadKeeper's decryption against a separate implementation.
