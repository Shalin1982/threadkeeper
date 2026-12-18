# ThreadKeeper

ThreadKeeper downloads and organises text messages for disputes: tenancy, family law, employment, insurance or building claims. It reads the phone's own message records, lets you search, star, tag and annotate them, and exports dated, numbered PDF and CSV records.

It runs entirely in your web browser from local files. **No messages are uploaded anywhere** and no internet connection is needed.

## Start it

Open `index.html` in Chrome, Edge, Firefox or Safari (double-click it). Use a current desktop browser. Chrome or Edge is recommended for choosing a whole folder and for the page numbers in PDFs.

## What it can import

| Phone | What | How to get it |
|---|---|---|
| iPhone | iMessage, SMS/MMS, group chats, photos (including HEIC), contact names, call history, WhatsApp | Make a backup in Finder (Mac) or Apple Devices / iTunes (Windows), then choose the backup folder. Encrypted backups are supported: you are asked for the backup password |
| Android | SMS, MMS (with pictures), call log | Export with the free *SMS Backup & Restore* app, then choose the `.xml` files |
| Any phone | WhatsApp chat | In WhatsApp, use *Export chat* (with media), then choose the `.zip` or `.txt` |
| Advanced | A copied `sms.db`, `ChatStorage.sqlite`, `AddressBook.sqlitedb` or `CallHistory.storedata` | Choose the file directly |

iPhone backup locations:

- Windows (Apple Devices app or Microsoft Store iTunes): `C:\Users\<you>\Apple\MobileSync\Backup`
- Windows (older iTunes): `C:\Users\<you>\AppData\Roaming\Apple Computer\MobileSync\Backup`
- Mac: `~/Library/Application Support/MobileSync/Backup`

You can choose the whole `Backup` folder. Every backup found inside it is imported.

**Encrypted or not?** Apple only includes call history (and some app data) in *encrypted* backups, so tick **Encrypt local backup** if you want calls. ThreadKeeper asks for the backup password and decrypts the backup in the browser with Web Crypto (iOS 10.2 and later). The password is not saved. It is the password chosen when encryption was turned on, not the phone passcode.

Importing the same phone again later adds only the new messages. Your stars, tags and notes are kept.

## Organising

- **Conversations**: every thread, with search across names, numbers and message text. iMessage and SMS with the same person are merged into one thread, as on the iPhone. Filter a thread by date range, text, tag or starred.
- **Timeline**: everything with one person across iMessage, SMS, WhatsApp and phone calls, in date order.
- **Evidence**: starred messages and calls. Each gets an exhibit number (E1, E2, …) in date order. Add tags and notes to any item.
- **Sources**: every import, with its date, counts and a SHA-256 fingerprint of each original database file.
- **Case details**: case name, your name, who it is prepared for and a reference number. These print on every export.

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

End-to-end test (needs Python 3, Node and Playwright with Chromium):

```sh
python3 tests/make_fixtures.py /tmp/tk/fixtures   # builds a fake iPhone backup, a WhatsApp export and Android XML files
node tests/e2e.js /tmp/tk                         # imports them, organises, exports PDF/CSV into /tmp/tk
node tests/e2e-encrypted.js /tmp/tk               # imports the encrypted backup (password: test-password)
```

`make_fixtures.py` needs the Python `cryptography` package. It builds the encrypted backup with that library, independently of the browser code, so the test checks ThreadKeeper's decryption against a separate implementation.
