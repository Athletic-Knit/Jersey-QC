# Deployment guide (for IT)

How Jersey QC is run, updated and repaired. How the scripts work inside is in [features/SERVERS.md](features/SERVERS.md).

**The one rule:** never edit, save or restart anything in the production folder while making or testing a change. Changes are made in development and reach production only by a promotion (who decides: `CLAUDE.md`, "READ FIRST"). (On 17 Nov 2026 an edit made in the production folder broke the server in the middle of a demo.)

The system is a first prototype, in UAT with one station.

**Contents:** [The PCs](#the-pcs) · [Stages](#stages-folders-and-ports) · [Quick help: something is wrong](#something-is-wrong) · [Stop, start, restart](#stop-start-and-restart-the-server) · [The admin panel](#the-admin-panel-look-here-first) · [Promotion](#promotion) · [Data and backups](#data-files) · [Restore a backup](#restore-a-backup) · [Printers](#printers) · [Firewall and network](#firewall-and-network) · [Stations](#stations) · [Set up a new server PC](#set-up-a-new-server-pc)

## The PCs

This table is the one place that says which PC does what. When the server moves, change it here.

| PC | What it is |
|---|---|
| **AK-NB-165** | **The server PC, for now** (it will move to another PC). The production and testing servers are started and stopped here. The production log and data are only here. |
| **AK-KIOSK-01** | **The station PC**: a browser, the camera, the push button, and the Zebra label printer (its Windows queue is "Copy 1"). No server runs here. |
| **AK-NB-164** | The development PC. |
| Board PCs | Any PC with a browser. Nothing is installed. |

Run `hostname` first, to be sure which PC you are on. What the development PC shows about "the server" is its own copy, never production's.

## Stages, folders and ports

The code is on GitHub, `https://github.com/Athletic-Knit/Jersey-QC`. Each stage is its own clone, with its own branch, packages (`node_modules`), settings (`.env.local`) and data.

| Stage | Branch | Folder | Port | Data file |
|---|---|---|---|---|
| Production | `production` | `C:\JerseyQC` on the server PC | 5173 | `data\hub.json` |
| Testing | `testing` | `C:\JerseyQC-testing` on the server PC | 5175 | `data\hub.json` (its own) |
| Development | `development` | `%USERPROFILE%\JerseyQC-dev` | 5174 | `data\hub-test.json` |

- All are HTTPS with a self-signed certificate (a browser gives a page the camera only over HTTPS). The first time a PC opens one, the browser warns: Advanced, then Continue.
- The testing server is hardly used now. Every change still passes through the `testing` **branch**, because the production script takes its changes from there.
- Development and testing print only with `JQC_STAGE_PRINT=1` in their own `.env.local`. That file is often a copy of production's, so with this line they print on the station's real printer.

## Something is wrong

Look at the admin panel's **Health** and **Server log** first ([below](#the-admin-panel-look-here-first)).

| Problem | Check |
|---|---|
| Stations cannot open the page | Does `https://localhost:5173` open on the server PC? Is someone logged in on it (the server starts at log-on)? Is the firewall rule there? Is the station using an old address? |
| The page opens but every scan says SCAN FAILED | Server log, the `[anthropic]` lines. "no API key": `.env.local` has no `CLAUDE_API_KEY`. 401: the key is wrong. "no answer": the server PC cannot reach `api.anthropic.com` |
| "The hub is not saving anything" | The data file cannot be read: [When the data file cannot be read](#when-the-data-file-cannot-be-read) |
| "Board offline" at a station | The station cannot reach the hub. If the whole server is down, scans fail too |
| Stations show Resume | The server was restarted: a promotion, a restart by hand, or a crash (the task starts it again within a minute). Press Resume. After a crash, read `data\server-previous.log` |
| A setting in `.env.local` seems to do nothing | The server reads it only when it starts: [restart the server](#stop-start-and-restart-the-server) |
| Labels do not print, print elsewhere, or take 30 s | [Printers](#printers) |
| Every order number says "not in Paragon or on the website" | `AK_ROSTERS_TOKEN` is missing or wrong in `.env.local`. The screen cannot tell the difference |
| A promotion refuses to run | Read what it says: wrong branch, changes made by hand, GitHub not reached, the server would not stop |
| NOT SAVING in a station's header | The browser's storage on that PC is full. The operator uses **Finish later**, which puts the order on the server; then clear the browser's data for this site |
| Some stations' orders are not on the board | An old server is still running on another PC, and a station still uses its address. Only one server may run |
| The certificate warning comes back | The self-signed certificate lasts 30 days, and a new one is also made when a promotion changes the packages. Advanced, Continue, and allow the camera again. A certificate from IT ends this: [Certificate](#certificate) |

## Stop, start and restart the server

A Windows scheduled task called **"Jersey QC server"** starts the production server, hidden, when the user logs on to the server PC, and starts it again within a minute if it stops by failing. **That user must stay logged in.**

All of this is in PowerShell on the server PC. Stations show **Resume** afterwards.

**Stop:**

```powershell
schtasks /end /tn "Jersey QC server"
curl.exe -sk -X POST https://localhost:5173/api/server/stop
```

The first line stops the task, so it does not start the server again. The second asks the server to stop, so it saves everything first. If the second line answers nothing, the server had already stopped.

**Check that it has stopped** (wait a few seconds; `000` means nothing answers):

```powershell
curl.exe -sk -o NUL -w "%{http_code}" https://localhost:5173/
```

**Start:**

```powershell
schtasks /run /tn "Jersey QC server"
```

It builds the app first, so give it up to a minute. The check above then says `200`. Always run this line after a stop: do not count on the task to do it.

**Only as a last resort**, when it still answers after 30 seconds. This can lose the last second or two of work:

```powershell
Get-NetTCPConnection -LocalPort 5173 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

**After changing `.env.local`:** nothing happens until the server is restarted. Stop, check, start.

**Testing and development** run in the window their `.bat` file opened. Ctrl+C in that window stops them cleanly; double-click the `.bat` to start again.

**The log** is `data\server.log`. Each start moves the last run's log to `data\server-previous.log`.

## The admin panel: look here first

`https://<server>:5173/?view=admin`, or **Admin** on the sign-in screen. It asks for your name and the admin password (`JQC_ADMIN_PASSWORD` in `.env.local`; without that line the panel is off).

| Tab | Use it to |
|---|---|
| **Health** | See problems at the top, in red: is the hub saving, which version is running, which stations are live, how old the newest backup is |
| **Server log** | Read the last 200 lines without opening a file |
| **Printers** | See which queue each station's labels go to and why, choose another, see the last print's error, print a test label |
| **Data** | **Back up now**; release an order that is stuck on a station |

On production the panel is **read only** unless `.env.local` has `JQC_ADMIN_WRITE=1`: you can look, but choosing a printer, the test label and Back up now are greyed. The rest of the panel is in [features/ADMIN.md](features/ADMIN.md).

## Promotion

Who may ask for a promotion, and when, is in `CLAUDE.md` ("READ FIRST"). Do it when nobody is scanning: **every promotion to production stops the server and starts it again.**

1. **Development to testing** (on GitHub only; any PC with the project): double-click `promote-testing.bat`.
2. **Testing to production** (on the server PC): double-click `C:\JerseyQC\Servers\Production server.bat`. It shows what would move and asks for one **Y**.

Step 2 refuses if the production folder has changes made by hand. Then it:

1. copies the data into `data\backups\<date_time>\`;
2. stops the server;
3. takes the new version and sends the `production` branch to GitHub (if GitHub does not answer, it says so and how to send it later);
4. installs the packages if they changed (a minute or two);
5. starts the server and waits up to a minute for it to answer;
6. prints the line that undoes it. **Copy that line.**

The same by hand, in `C:\JerseyQC`:

```powershell
powershell -ExecutionPolicy Bypass -File tools\promote.ps1 -Production -Check
powershell -ExecutionPolicy Bypass -File tools\promote.ps1 -Production
```

`-Check` only shows. Without it, it asks for `YES`.

**If the packages could not be installed**, the server stays stopped. Check the internet connection, run `npm.cmd ci` in `C:\JerseyQC`, then start the task.

**To go back** to the version before: stop the server, run the `git reset --hard <old version>` it printed, run `npm.cmd ci` if it said so, start the server, then `git push --force-with-lease origin production`.

**The files to double-click**

| File | Where | What it does |
|---|---|---|
| `Servers\Production server.bat` | server PC | The promotion above. With nothing to promote it only makes sure the server runs |
| `Servers\Testing server.bat` | server PC | Promotes development to testing, takes it into `C:\JerseyQC-testing` and runs the testing server **in that window** |
| `Servers\Development server.bat` | a development PC | Takes the newest `development` and runs the development server **in that window** |
| `promote-testing.bat` | any | Development to testing, on GitHub only, no question |
| `promote.bat` | server PC | Testing to production, **no question asked** |
| `pull-testing.bat` | `C:\JerseyQC-testing` | The testing folder takes what is on `testing` |
| `clear-prints.bat` | the PC the Zebra plugs into | Throws away every label waiting to print |
| `Start Station (kiosk).bat` | a station PC | Opens the station ([Stations](#stations)) |
| `Start Jersey QC.bat` | server PC | Runs the server in a window; if it already runs, only opens the page |

## Data files

In the stage's `data\` folder, never in git:

| Path | What it is |
|---|---|
| `hub.json` | Everything the hub holds: stations, orders sent and planned, shipments, open boxes, and 90 days of scans (photos of the newest 14) |
| `hub-orders\<id>.json` | Each order put aside with Finish later, whole |
| `hub-admin.json` | The admin panel's settings and change log: operator names and their PINs (scrambled), printers, defaults, flags, labels |
| `hub-ai.json` | How many reads were made, for the cost page |
| `backups\<date_time>\` | Copies of all of the above, the newest 20 |
| `server.log`, `server-previous.log` | This run's log and the last run's |
| `pg-<stage>\`, `photos-<stage>\` | The database copy, when it is on ([DATABASE.md](DATABASE.md)) |

A backup is made by every promotion to production, every testing pull, and **Back up now** in the admin panel. **The backups are on the same disk as the data.** If the disk dies, both are gone: copy `data\backups\` to another place now and then.

### When the data file cannot be read

As it starts, the hub tries four times to read `hub.json`.

- **It is there but cannot be opened:** the hub is *blocked*. It writes nothing over the file, and every request is answered "the hub is not saving anything", which the stations and the board show.
- **It opens but is broken** (a write cut short): it is renamed `hub.json.unreadable-<code>` and the hub starts empty.

What to do:

1. Read `data\server.log` for the reason.
2. Find what holds the file (antivirus, a sync program, an editor) and free it. If the file is broken, [restore a backup](#restore-a-backup).
3. Do not delete a `hub.json.unreadable-…` file: it may still be saved by a developer.
4. Restart the server.

## Restore a backup

> **Not tried yet: written from the scripts.** Try it once on the testing server before you need it.

A restore takes the hub back to the moment of the backup. Scans made after it are lost from the server, except those of an order still open at a station: the station sends its whole order again.

In PowerShell on the server PC, in `C:\JerseyQC`:

1. **Pick the backup.** `Get-ChildItem data\backups` (the name is the date and time).
2. **Stop the server** and check it has stopped ([above](#stop-start-and-restart-the-server)). Never copy files under a running server: it writes its own copy over them.
3. **Move today's files out of the way. Do not delete them.**

   ```powershell
   New-Item -ItemType Directory data\before-restore
   Move-Item data\hub.json data\before-restore
   Move-Item data\hub-orders data\before-restore
   ```

4. **Copy the backup in.** These two always go together: `hub.json` lists the orders put aside, and `hub-orders` holds them.

   ```powershell
   Copy-Item data\backups\<date_time>\hub.json data\
   Copy-Item data\backups\<date_time>\hub-orders data\ -Recurse
   ```

   (A backup with no `hub-orders` folder had no order put aside.)
5. **`hub-admin.json`: only if the settings are what is broken.** It holds the operators and their PINs, the printers, the flags and the labels. An older copy brings the older settings back. Move and copy it the same way.
6. **Start the server.**
7. **Check:** admin panel, Health (the hub is saving, no red lines) and Data (the orders put aside); the board's Orders for the last days. Press Resume at the station.

If today's `hub.json` can still be read, a developer can put both together instead of losing what came after the backup, with the server stopped (later files win):

```powershell
node tools\merge-hub-data.mjs --out data\hub.json data\backups\<date_time>\hub.json data\before-restore\hub.json
```

Then copy any order file that is only in `data\before-restore\hub-orders\` back into `data\hub-orders\`.

The Postgres database, if it is on, is a copy of the hub and is not in these backups. It keeps what it had; its check against the hub may then report differences.

## Printers

The labels go to a **Zebra ZD411** (203 dpi) with the **2 x 3 in** roll. The **server** sends every label, to a Windows print queue. With the Zebra on the station PC, the server PC reaches it as a shared printer (`\\<station PC>\<share name>`). What prints when, and what each label looks like, is in [features/LABELS.md](features/LABELS.md).

### Which queue is used

The first that is set wins:

1. **The admin panel**, Printers, "Tickets and lists": the station's own, then the one for every station. Used exactly as written. A shared printer is typed as `\\PC\Name`; if the server does not know it yet, press **Save anyway**.
2. `.env.local`, this station's own: `JERSEY_FLAG_PRINTER_STATION1`.
3. `.env.local`, every station: `JERSEY_FLAG_PRINTER`, with the two rules below.
4. None of these: the sticker printer, found the same way: the admin panel's, then `JERSEY_PRINTER_STATION1`, then `JERSEY_PRINTER`, then the first Zebra queue on the server PC.

Two rules apply to the names for every station in `.env.local` (`JERSEY_FLAG_PRINTER` and `JERSEY_PRINTER`), not to a station's own line and not to the panel:

- **It names a printer on another PC, but the server PC has a Zebra queue of its own:** the server PC's own is used. **Watch out:** an old Zebra queue left on the server PC takes the labels away from the station's printer. Choose the printer in the admin panel, or remove the old queue.
- **It names a Zebra queue on the server PC that Windows has marked offline:** another connected Zebra queue on that PC is used. (A Zebra moved to another USB port gets a new queue, "… (Copy 1)", and the old one goes offline.)

To see the answer: admin panel, Printers, or open `https://localhost:5173/api/hub/print?station=st-station1` on the server PC and read `flagPrinter`.

### Labels do not print

1. Find the queue in use (above). Check **that** queue.
2. Is the Zebra on, loaded and not paused? For a shared printer: is that PC on, awake and on the domain network?
3. On the **server PC**, `tools\printer-check.ps1` follows the path a label takes and times each step: the PC's name, its ports 445 and 135, opening the printer, one test label (`-NoPrint` leaves that out).

   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\printer-check.ps1 -Printer "<that queue>"
   ```

   Always give `-Printer`. Without it the script checks `JERSEY_PRINTER`, which may not be the queue in use.
4. A label that gets no answer is given up after 30 seconds, and the station says why. Slow every time usually means the server PC has an old address for the other PC (seen on 12 Nov 2026 when a PC moved from cable to Wi-Fi: 28 s a label). `ipconfig /flushdns` on the server PC, or go back to the cable.

Labels sent while the Zebra is unplugged wait in Windows and **all print when it is plugged back in**. `clear-prints.bat`, run on the PC the Zebra plugs into, throws them away and says "Cleared: N / Left: 0".

### A new roll, or labels in the wrong place

**Calibrate** after loading a roll of another length, or when labels creep: with the printer on and ready, hold **PAUSE** and **CANCEL** together for 2 seconds. It feeds a few labels and stops at the top of the next one. (Check the ZD411 guide the first time.)

| What you see | What it means |
|---|---|
| A ticket spread over several labels | The printer is not calibrated, or the roll is shorter than 2 x 3 in |
| A small ticket at the top of the label, nothing under it | The label was laid out for a smaller roll. Settings → Label printer at the station must say 2 x 3 in |
| Thin lines of the garment drawing faint or broken | Clean the print head first. Then tell the developers (`OUTLINE_DOTS`, `DETAIL_DOTS` in `src/lib/labels.js`) before making the printer darker, which darkens every label |

The station sends its own roll with every print. The size lines in `.env.local` (`JERSEY_FLAG_LABEL_SIZE`) are used only for a print that names none; set `2x3`.

## Firewall and network

**In**, on the server PC (5174 on a development PC). The `Servers` files offer to add the rule. By hand, as administrator:

```powershell
netsh advfirewall firewall add rule name="Jersey QC 5173" dir=in action=allow protocol=TCP localport=5173 profile=domain,private
```

Testing is the same with 5175.

**Out:**

| From | To | For |
|---|---|---|
| Server PC | `api.anthropic.com` | Reading the garments |
| Server PC | `www.athleticknit.com` | The website's rosters |
| Server PC | `github.com` | Taking a new version |
| Server PC | `registry.npmjs.org` | Installing packages in a promotion |
| Server PC | Google BigQuery (`*.googleapis.com`) | Paragon's orders, once connected ([PARAGON-CONNECT.md](PARAGON-CONNECT.md)) |
| Server PC | the station PC, ports 445 and 135 | A shared label printer |
| Station and board PCs | the server PC, port 5173 | Everything |
| Station and board PCs | `cdnjs.cloudflare.com` | Reading and making Excel files, the order form PDF |

All are HTTPS (443) except where a port is given.

### Certificate

With a certificate from IT for the server's name, the browsers stop warning. Put the two files on the server PC, outside git, and in `.env.local`:

```
JQC_TLS_CERT=C:\path\to\server.crt
JQC_TLS_KEY=C:\path\to\server.key
```

Both lines are needed. Restart the server. It is not renewed by itself.

## Stations

A station is a PC with a browser (Edge or Chrome), a camera over the table, a push button that sends Enter, and a mouse.

**Setting one up:** copy `Start Station (kiosk).bat` to the PC and run it. It opens Edge in kiosk mode: full screen, no address bar. Alt+F4 closes it.

- The first time it asks for the server address (`https://<server PC's name>:5173`) and which station this is: `station1`, `station2`, `station3`, or `packing` for the Packer (not used yet). It keeps the answers in `%APPDATA%\JerseyQC\station.cfg`. **Delete that file to be asked again.**
- Use the server PC's **name**, not its number: the number changes when a PC moves between Wi-Fi and cable.
- Accept the certificate warning (Advanced, Continue) and allow the camera.
- To open it at log-on, put a shortcut to it in the Startup folder (Win+R, `shell:startup`).
- It uses its own browser profile (`%APPDATA%\JerseyQC\edge-profile`), apart from anyone's own browsing.
- `Jersey QC Station.exe` is the same launcher as a program, made by `tools\build-station-exe.ps1`.

**The addresses:** a station is `https://<server>:5173/?station=station1`; the board is `https://<server>:5173/`.

The open order is saved in the station's browser, so a reload or a crash offers **Resume**. It is saved **for that address**: if the server's address changes, an order left open is not offered at the new one.

A Stream Deck at a station: [features/STREAM-DECK.md](features/STREAM-DECK.md) (not used yet).

## Set up a new server PC

> **Not tried yet: written from the scripts.** Do part A days before, with no effect on anyone. Do part B when nobody is scanning.

**Think first:** every station and board PC opens the app by the server PC's name. If IT can give the server a name of its own (for example `jerseyqc`), with a certificate for it, the next move needs no change on any other PC.

### A. Get it ready (nothing changes yet)

1. **The PC:** Windows, always on, never sleeping, on the domain network by cable, with one user who stays logged in. Do all of this as that user.
2. **Install Git for Windows and Node.js.** Node 24 is what runs now; the app needs 22.12 or newer (or 20.19 and newer 20s).
3. **Get the code.** The folder must be exactly `C:\JerseyQC` (the scripts expect it) and must not be in OneDrive. Git asks for a GitHub sign-in that may also push: a promotion sends the `production` branch back.

   ```powershell
   git clone --branch production https://github.com/Athletic-Knit/Jersey-QC.git C:\JerseyQC
   cd C:\JerseyQC
   npm.cmd ci
   ```

   In PowerShell write `npm.cmd`: Windows may block plain `npm`. Never add `--omit=dev`, and do not set `NODE_ENV`: the server needs those packages to build the app.
4. **Settings.** Copy `C:\JerseyQC\.env.local` from the old server PC by hand (a USB stick or a shared folder, never e-mail or chat: it holds the keys). Then, in the new copy:
   - **Put `#` in front of `DATABASE_URL`** if there is one. Two servers must never write one database. It is dealt with in part B.
   - Look at the printer lines: a queue name means a queue on **this** PC. Remove `JQC_TLS_CERT` and `JQC_TLS_KEY` if that certificate is for the old PC's name.
5. **Firewall:** add the rule for 5173 ([above](#firewall-and-network)).
6. **Try it, in a window:**

   ```powershell
   npm.cmd start
   ```

   Open `https://localhost:5173` on this PC, then `https://<new PC>:5173` from another. In the admin panel: Health has no red lines except about data, and Printers finds the station's Zebra. For the shared printer, run `tools\printer-check.ps1` too. **Do not scan or send an order:** this data is thrown away. Stop it with Ctrl+C.
7. **Put the trial data out of the way:** `Rename-Item C:\JerseyQC\data data-trial` (on the **new** PC; delete it when all is done). The real data takes its place in part B.

### B. The move

1. **At every station, no order may stay open.** Finish it, or press **⏸ Finish later**. An open order lives in the browser under the old address and would not come with you; an order put aside is on the server and does. Then sign out, and close the stations and the board.
2. **Stop the old server for good**, on the old PC: stop it and check ([above](#stop-start-and-restart-the-server)), then turn its task off, or it starts again at the next log-on:

   ```powershell
   schtasks /change /tn "Jersey QC server" /disable
   ```

   Close the testing server's window there too. **From here, only one server may ever write the data.**
3. **Copy the data:** the whole `C:\JerseyQC\data` folder from the old PC to `C:\JerseyQC\data` on the new one. It must have `hub.json`, `hub-admin.json` and `hub-orders\`. Without `hub-admin.json` the operators, their PINs, the printers, the flags and the labels are gone. Leave the old folder as it is: it is the way back.
4. **The database**, only if `DATABASE_URL` was set: install Postgres and move the database ([DATABASE.md](DATABASE.md), "Setting it up"), then take the `#` away. Without it everything else works.
5. **Start the server as a task**, on the new PC, as the user who stays logged in:

   ```powershell
   cd C:\JerseyQC
   powershell -ExecutionPolicy Bypass -File tools\install-autostart.ps1
   schtasks /run /tn "Jersey QC server"
   ```

6. **Check:** Health says production, this PC's name, the right version, the hub saving. Data shows the orders put aside. Print a test label.
7. **Change the address on every PC:**
   - **Each station PC:** delete `%APPDATA%\JerseyQC\station.cfg`, run `Start Station (kiosk).bat`, type the new address and the station. Accept the certificate, allow the camera. What was set at that PC (camera, light or dark, its own keys, a Stream Deck) is kept per address, so set it again.
   - **Each board PC:** open the new address, accept the certificate, change the bookmark or shortcut.
8. **Try one order** from start to finish, with a label, and pick up an order that was put aside.
9. **Restart the PC** once and see that the server comes back after log-on.
10. **Change the table** in [The PCs](#the-pcs).

The testing server: run `Servers\Testing server.bat` on the new PC. It makes `C:\JerseyQC-testing` by itself (and promotes development to testing, as always).

**To go back** the same day: stop the new server and turn its task off; copy the new `data` folder back to the old PC (after keeping the old one under another name); on the old PC `schtasks /change /tn "Jersey QC server" /enable`, start it, and give the stations the old address again. Never run both.

## For developers

- How the servers and scripts work, and running one on your own PC: [features/SERVERS.md](features/SERVERS.md).
- All the settings of `.env.local`: the table in [README.md](../README.md).
- The rules for changes, branches and promotions: [CLAUDE.md](../CLAUDE.md).
