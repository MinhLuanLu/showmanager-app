# 🐓 ShowManager

**Run a poultry or pigeon show from your own PC:** exhibitors, animals, fees, catalogue numbers, judges, results
and every printed list, in one simple web interface.

ShowManager replaces an old Microsoft Access program ("ShowManager.accde") that many clubs used for their shows.
It runs **locally**: a small Node.js server with a **SQLite** database file and a **React** interface in your browser.
No account, no cloud, no internet needed while you work.

![Dashboard](docs/screenshots/dashboard.png)

## Features

- **Exhibitors & animals.** Register an exhibitor and their animals on one page. Breed and colour are searchable,
  colours are filtered to the breed, and pressing Enter adds the next animal.
- **Fees.** Entry fee, price per animal (senior/junior), catalogues, postage and collections are calculated
  automatically. Track what has been paid.
- **Catalogue numbers.** One click, sorted by group → breed → variant → colour → males first → young first → exhibitor (or random).
- **Judges.** Assign judges to breeds and catalogue ranges, with a list of animals that still have no judge.
- **Results.** Fast keyboard entry (type points, press Enter, move to the next animal) or Excel import.
- **20 printable reports**, printed or saved as PDF from the browser: catalogue (with or without results), cash cards, registration
  confirmations, judge catalogues, score cards (4 per A4 page), cage labels (70×37 mm), accounts, unpaid, missing
  vaccination, transport, exhibitors per club, prize list, top scores, group winners, best pair, best collection,
  statistics and animals for sale.
- **Excel export** of animals and exhibitors.
- **Backup** with one click. **Start a new show** keeps exhibitor addresses and clears last year's animals.
- English and Danish interface.

| Exhibitor & animals | Entering results |
|---|---|
| ![Exhibitor](docs/screenshots/exhibitor.png) | ![Results](docs/screenshots/results.png) |
| **Judge assignments** | **Printed catalogue** |
| ![Judges](docs/screenshots/judges.png) | ![Catalogue](docs/screenshots/catalogue.png) |

*(Screenshots use invented demo data.)*

## Quick start

You need **[Node.js 22.13 or newer](https://nodejs.org)**.

```bash
git clone <this repository>
cd showmanager-app
npm install
npm run demo      # optional: fill the database with invented demo data
npm run build
npm start         # open http://localhost:5174
```

On Windows you can also double-click **`Start ShowManager.bat`**, which does all of this for you and opens the browser.

### Coming from the old Access program?

Put the app folder next to your Access files (`showmanager_db.accdb` and `ShowManager_Texts.accdb`) and run:

```bash
npm run import
# or point to the files directly:
npm run import -- "C:\path\showmanager_db.accdb" "C:\path\ShowManager_Texts.accdb"
```

This copies breeds, colours, groups, clubs, judges, show settings and texts (and any exhibitors and animals) into
SQLite. It needs Windows with Microsoft Access or the free *Access Database Engine* installed.
⚠ Import **replaces** existing reference data.

## How a show runs

1. **Show setup.** Name, dates, prices, texts for cash cards and emails.
2. **Exhibitors.** Add each exhibitor and their animals. Enter payments as they arrive.
3. **Catalogue.** When registration closes, generate the catalogue numbers.
4. **Judges.** Assign judges to breeds and catalogue ranges.
5. **Reports & printing.** Catalogue, cash cards, judge catalogues, score cards, cage labels…
6. **Results.** Enter points and prizes, then print the prize list and catalogue with results.

Next year: *Show setup → Start a new show* (a backup is made automatically first).

### Fee formula

```
entry fee (if the exhibitor has animals)
+ animals × price (senior or junior)
+ catalogues × catalogue price
+ postage (if the catalogue is posted)
+ collections × collection price
+ manual adjustment (extra fee / discount)
```

## Your data

- Everything is stored in **`data/showmanager.db`**. Copy that file to back up or to move to another PC.
  *Show setup → Download backup* does the same from the browser; automatic backups go to `data/backups/`.
- The server only listens on `localhost`, so other computers on the network can't reach it.
- `data/` and Access files are in `.gitignore`. **Never commit them**: they contain names, addresses and emails.
- Run the app on one PC at a time. It works inside OneDrive/Dropbox folders, but not from two PCs at once.

## Test version on GitHub Pages (no server)

There is also a frontend-only build for trying the app out. It runs the same SQLite database **inside the browser**
(sql.js / WebAssembly) and saves it in that browser's IndexedDB, so no server is needed.

```bash
npm run dev:static     # try it locally
npm run build:static   # output in dist-static/
```

`.github/workflows/pages.yml` publishes it on every push to `main`. Turn it on once in the repository:
**Settings → Pages → Source: GitHub Actions**. It then appears at `https://<user>.github.io/<repo>/`.

Limits of the test version: each browser has its own separate data (nothing is shared between people or devices),
clearing site data deletes it, and anyone with the link can open the page. **Do not put real exhibitors' personal
data in it.** *Show setup* has *Download backup* / *Restore backup* (`.db` files, the same format as the server version).

## Development

```bash
npm run dev     # API on :5174 + Vite dev server on :5173 with hot reload
npm test        # API + calculation tests (in-memory database)
```

| Folder | Contents |
|---|---|
| `server/` | Express API and SQLite (Node's built-in `node:sqlite`, so no native modules to compile) |
| `src/local/` | Browser-only database + API for the GitHub Pages test version (`server/shared.js` is shared with the server) |
| `src/pages/` | The screens |
| `src/reports/` | Printable reports and the best pair / best collection calculations |
| `scripts/` | Access import, demo data, dev runner |
| `migrations/` | All database tables as numbered SQL files, for SQLite (used now) and PostgreSQL (for a future server database). See [migrations/README.md](migrations/README.md) |

Known limitations: group pictures from the Access version are not imported, and there is no direct email sending
(the *Email* button opens your mail program with the text filled in).

## License

[MIT](LICENSE)
