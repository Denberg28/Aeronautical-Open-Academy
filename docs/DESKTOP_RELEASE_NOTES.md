# Aeronautical Course Library 0.14.0-rc.1 — AE-Reviewer-inspired minimalist UI, new icon & simplified workflows

13 December 2026 · Windows x64 test candidate / prerelease (`pc-v0.14.0-rc.1`; stable `pc-v0.11.0` remains `Latest`)

## What is included

- **New Name & Aviation Suite Icon (`Aeronautical Course Library`):**
  - Renamed the Windows desktop application across window title, dialogs, sidebar, login modal, bridge errors, and export packages (`Aeronautical-Course-Library_YYYY-MM-DD_HH-mm-ss.aoa.json`, 100% backward-compatible when importing earlier `.aoa.json` exports).
  - Created a minimalist White & Navy Blue aviation icon (`desktop/assets/icon.svg`, `512×512` `icon.png`, and multi-size Windows `icon.ico` — open course book paired with a cambered airfoil wing and `#93B4E8` streamline in the `AE-Reviewer` design family), wired into the Electron window/taskbar icon, sidebar crest, and login modal.
- **`AE-Reviewer`-Inspired Minimalist White & Navy Blue UI (`desktop/ui/style.css`, `desktop/ui/app.js`):**
  - **Deep Navy Sidebar (`#0B1F44`) + Crisp White Canvas (`#F7F9FC` / `#FFFFFF`):** Adopted `AE-Reviewer`'s monochrome aviation palette with a crisp white left active bar (`inset 3px 0 0 #FFFFFF`), dark-navy folder hierarchy styling, and a compact translucent workspace summary card in the sidebar footer.
  - **Flat Navigation (Zero Hidden `MORE` Accordion):** Removed collapsible sidebar `<details>` groups so **My subjects**, **Drafts**, **Subject access**, **Accounts**, **Announcements**, **Settings**, and **Guide** are immediately visible with 1 click.
  - **Calm 2-Pane Default Layout:** The optional right side panel (Announcements & Subject Drafts) now starts minimized to a slim `44px` rail on fresh workspaces—maximizing reading and authoring width while remaining 1 click (`Alt+\`) away and still persisting each account's open/closed preference across logout & login. Removed the motivational `AT A GLANCE` filler card.
  - **Quieter Chrome & Calmer Cards:** Removed redundant `YOUR WORKSPACE` eyebrows, topbar `Repository /` prefix, topbar calendar date stamp, and repetitive green `Published` badge spam across every published entry card (status badges now appear only when an entry is `Draft`, `Scheduled`, or `Hidden with material`).
  - **Scannable Guide & Shortcuts View:** Replaced dense help paragraphs with a crisp 2-column `<kbd>` keyboard-shortcut reference and concise workflow summary.
- **Full `0.13.x` Authoring, Presentation & Transfer Feature Set Preserved:**
  - Streamlined subject toolbar (`All / Materials / Assessments / Drafts` filter pills + top `+ Add`), `My subjects` search (`Ctrl+K` / `/`), `Ctrl+Enter` save / `Escape` cancel, upgraded fullscreen classroom presenter (`Play`, rich HTML & embedded figures, `Space`/`PageDown`/`PageUp`/`F`), portable SHA-256 `.aoa.json` export/import, rich content paste/snip images, multi-level drag-and-drop, admin hierarchical folders, per-subject instructor access control, scheduling, protected PDFs, and account password management.

## Installation, compatibility and rollback

Extract the entire Windows x64 ZIP and run `Academy.exe`. Keep all files beside the executable. Local synthetic test accounts are `admin/admin` and `instructor/instructor`.

SQLite schema 15 and the shared backend (`server/**`) remain unchanged; existing PC databases upgrading from schema `< 15` automatically save a consistent `academy-before-pc-0.12.sqlite` backup first. Never copy a Windows local database onto the main schema-8 API. Close and back up `local-test-workspace` before upgrading; rollback to `pc-v0.13.0-rc.4`–`pc-v0.12.0-rc.2` requires no schema downgrade, while rollback to `pc-v0.11.0` requires its matching schema-14 backup.

## Verification scope and limits

This is a **test candidate / prerelease** (`pc-v0.14.0-rc.1`); stable `pc-v0.11.0` remains `Latest`. Automated gates on the exact final source require all 60 backend/migration tests, 12 desktop unit/bridge/forms/shared-API/transfer tests, all 11 native Windows Electron UI suites (`ui.mjs`, `motion.mjs`, `subject-delete.mjs`, `parity.mjs`, `reader.mjs`, `schedule.mjs`, `access-control.mjs`, `folders.mjs`, `presenter.mjs`, `rich-editor.mjs`, `transfer.mjs`), native and packaged executable IPC smoke tests, package manifest/SHA-256 verification (including `icon.svg`/`icon.png`/`icon.ico`), zero high-severity dependency audit issues, and paired Android verification. Exact automated results are supplied in `windows-verification.json` and `release-verification.json`. Physical Windows 10/11 save/open dialogs, clipboard/DPI/accessibility testing, live organization HTTPS deployment, real external provider sign-in, and Authenticode code signing remain **NOT TESTED**; the executable is unsigned and stable production readiness is not claimed.
