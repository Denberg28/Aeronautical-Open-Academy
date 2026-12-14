# Aeronautical Course Library 0.14.0-rc.4 — Slide presenter tools, deployment-ready login & storage/sync optimization

14 December 2026 · Windows x64 test candidate / prerelease (`pc-v0.14.0-rc.4`; stable `pc-v0.11.0` remains `Latest`)

## What is included

- **Native Fullscreen Slide Presenter with Laser, Pen, Eraser & Zoom (`desktop/ui/presenter.js`, `desktop/main.mjs`, `desktop/preload.cjs`, `desktop/ui/style.css`):**
  - Added trusted native fullscreen IPC (`academy:set-fullscreen`) so clicking **Play** or pressing `F` enters true edge-to-edge OS fullscreen cleanly and restores the previous window state on exit.
  - Upgraded the presentation deck with slide tools: **Pointer (`V`)**, glowing fading-trail **Laser pointer (`L`)**, smooth vector **Pen (`P`)** with 4 ink colors (Red, Blue, Navy, Gold), per-slide annotation persistence, **Undo (`Ctrl+Z`)**, **Clear (`C`)**, stroke **Eraser (`E`)**, and **Zoom Out (`-`) / Reset (`0`) / Zoom In (`+`)** from `60%` to `200%` (CSP-strict via CSS attributes and HiDPI `<canvas>`, zero inline styles).
- **Deployment-Ready Login & 5-Character Minimum Password Policy (`desktop/ui/index.html`, `desktop/ui/app.js`, `server/src/security.mjs`):**
  - Removed the default **Admin** / **Instructor** quick-fill demo buttons and pre-filled credential values from the sign-in window; added double-submit protection and automatic username focus on launch.
  - Lowered password minimum length from `15` to **`5` characters** (`5–128` characters) across server validation, Settings password updates, Admin account creation, and Admin password resets (the **Generate** button continues to offer strong passphrases).
- **Response, Data Storage & Data Sync Optimizations (`server/src/store.mjs`, `server/src/server.mjs`, `desktop/bridge.mjs`, `desktop/ui/editor.js`, `desktop/ui/app.js`):**
  - **Response optimization:** Eliminated N+1 SQLite queries in `GET /v1/subjects` (pre-loaded instructor grants) and `GET /v1/subjects/:id` (batched `progress`/`attempts`/`submissions` Maps, cutting up to 800 queries per 200-item subject down to 4); added transparent `gzip` compression for JSON payloads ≥ 4 KiB; throttled `sessions.last_seen` DB writes to 5-second granularity to reduce multi-user SQLite write contention; added LRU + in-flight deduplication in `editor.js` `hydrateImages`.
  - **Data storage optimization:** Added safe WAL performance pragmas (`synchronous=NORMAL`, `temp_store=MEMORY`, `cache_size=-16000`, `wal_autocheckpoint=1000`), idempotent covering indexes (`announcements_active`, `item_images_orphan`, `audit_created`), expired `security_limits` cleanup on login, stale orphan draft image pruning on archive, and `PRAGMA optimize` + `PRAGMA wal_checkpoint(TRUNCATE)` on clean shutdown (schema version 15 unchanged).
  - **Data sync optimization:** Added strong SHA-256 `ETag` + `If-None-Match` (`304 Not Modified`) on authenticated `GET` endpoints paired with a session-scoped, write-invalidated conditional cache in `AcademyBridge`, coalesced concurrent `sync()` calls, and eliminated the duplicate `/v1/me` call during **Sync**.
- **All `0.14.0-rc.1`–`0.14.0-rc.3` Features & Fixes Included:**
  - Embedded multi-resolution `icon.ico` & Win32 `VS_VERSION_INFO` in `Academy.exe`, zero-overlap scrollable multi-folder sidebar, compact central pane with inline link chips, rich editor paste/snip images, multi-level entry drag-and-drop, admin folders, per-subject access control, scheduling, protected PDFs, and portable SHA-256 `.aoa.json` export/import.

## Installation, compatibility and rollback

Extract the entire Windows x64 ZIP and run `Academy.exe`. Keep all files beside the executable. Local first-run synthetic accounts remain `admin`/`admin` and `instructor`/`instructor` when using **Local test workspace**; for real deployment, connect to your organization's HTTPS server with individually assigned accounts.

SQLite schema 15 remains unchanged; existing PC databases upgrading from schema `< 15` automatically save a consistent `academy-before-pc-0.12.sqlite` backup first. Never copy a Windows local database onto the main schema-8 API. Close the app cleanly (which runs a WAL checkpoint) and back up `local-test-workspace` before upgrading; rollback to `pc-v0.14.0-rc.3`–`pc-v0.12.0-rc.2` requires no schema downgrade, while rollback to `pc-v0.11.0` requires its matching schema-14 backup.

## Verification scope and limits

This is a **test candidate / prerelease** (`pc-v0.14.0-rc.4`); stable `pc-v0.11.0` remains `Latest`. Automated gates on the exact final source require all 62 backend/migration tests (including 5-character password policy and ETag/304 + gzip tests), 13 desktop unit/bridge/forms/shared-API/transfer tests (including bridge ETag/304 sync cache and concurrent sync coalescing), all 11 native Windows Electron UI suites (updated for real credential login without demo buttons, verifying Laser/Pen/Eraser/Zoom slide presenter tools and 5-character password rotation), native and packaged executable IPC smoke tests, package manifest/SHA-256 + embedded PE `icon.ico` & `VS_VERSION_INFO` verification, zero high-severity dependency audit issues, and paired Android verification. Exact automated results are supplied in `windows-verification.json` and `release-verification.json`. Physical Windows 10/11 multi-monitor fullscreen, save/open dialogs, clipboard/DPI/accessibility testing, live organization HTTPS deployment, real external provider sign-in, and Authenticode code signing remain **NOT TESTED**; the executable is unsigned and stable production readiness is not claimed.
