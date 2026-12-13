# Aeronautical Course Library 0.14.0-rc.2 — Final security, RBAC & workflow review

13 December 2026 · Windows x64 test candidate / prerelease (`pc-v0.14.0-rc.2`; stable `pc-v0.11.0` remains `Latest`)

## What is included

- **Final Security & RBAC Hardening (`desktop/main.mjs`, `desktop/bridge.mjs`, `desktop/ui/editor.js`):**
  - **Account-bound, TTL-enforced import staging (`academy:preview-import` / `academy:commit-import`):** Pending import previews are now cleared on every new login as well as logout, strictly bound to the staging `bridge.account.id`, and expired after 15 minutes to prevent cross-session import confusion.
  - **Editor Instructor PDF upload authorization (`academy:upload-material`):** Fixed local pre-dialog RBAC check to honor authoritative server `item.can_edit === true` so assigned Editor Instructors on Administrator-owned subjects can upload PDFs cleanly while preserving strict read-only rejection.
  - **Strict raster data-URI whitelist in rich editor sanitizer (`desktop/ui/editor.js`):** Restricted retained `keepEditorControls` inline `img.src` values exclusively to base64 `png`/`jpeg`/`webp`/`gif` data URIs, rejecting `data:image/svg+xml`.
  - **Resilient non-JSON HTTP error handling (`desktop/bridge.mjs`):** `fetch()`, `uploadMaterial()`, and `uploadImage()` now handle HTML/plain-text gateway errors (`502`/`504`/`403`) cleanly without throwing raw JSON `SyntaxError` messages.
- **Final Branding Consistency (`desktop/main.mjs`, `desktop/ui/app.js`):**
  - Updated OS save/open file dialog titles & filter labels (`Aeronautical Course Library Export`, `Export course library backup`, `Import subject or library package`) and remaining folder/nested-entry messages to **Aeronautical Course Library**.
- **Complete `0.14.0-rc.1` `AE-Reviewer`-Inspired Feature Set Included:**
  - Custom White & Navy Blue aviation icon (`icon.svg`, `icon.png`, `icon.ico`), deep-navy flat sidebar (no hidden `MORE` accordion), calm 2-pane default layout (`Alt+\` optional side panel with per-account persistence), quieter topbar & entry cards, scannable `<kbd>` shortcut **Guide**, streamlined subject toolbar (`All / Materials / Assessments / Drafts` pills + quick `+ Add`), `My subjects` search (`Ctrl+K` / `/`), `Ctrl+Enter` save / `Escape` cancel, fullscreen classroom presenter (`Play`, rich HTML & figures, `Space`/`PageDown`/`PageUp`/`F`), portable SHA-256 `.aoa.json` export/import, rich content paste/snip images, multi-level entry drag-and-drop, admin hierarchical folders, per-subject instructor access control, scheduling, protected PDFs, and password management.

## Installation, compatibility and rollback

Extract the entire Windows x64 ZIP and run `Academy.exe`. Keep all files beside the executable. Local synthetic test accounts are `admin/admin` and `instructor/instructor`.

SQLite schema 15 and the shared backend (`server/**`) remain unchanged; existing PC databases upgrading from schema `< 15` automatically save a consistent `academy-before-pc-0.12.sqlite` backup first. Never copy a Windows local database onto the main schema-8 API. Close and back up `local-test-workspace` before upgrading; rollback to `pc-v0.14.0-rc.1`–`pc-v0.12.0-rc.2` requires no schema downgrade, while rollback to `pc-v0.11.0` requires its matching schema-14 backup.

## Verification scope and limits

This is a **test candidate / prerelease** (`pc-v0.14.0-rc.2`); stable `pc-v0.11.0` remains `Latest`. Automated gates on the exact final source require all 60 backend/migration tests, 12 desktop unit/bridge/forms/shared-API/transfer tests, all 11 native Windows Electron UI suites (`ui.mjs`, `motion.mjs`, `subject-delete.mjs`, `parity.mjs`, `reader.mjs`, `schedule.mjs`, `access-control.mjs`, `folders.mjs`, `presenter.mjs`, `rich-editor.mjs`, `transfer.mjs`), native and packaged executable IPC smoke tests, package manifest/SHA-256 verification (including `icon.svg`/`icon.png`/`icon.ico`), zero high-severity dependency audit issues, and paired Android verification. Exact automated results are supplied in `windows-verification.json` and `release-verification.json`. Physical Windows 10/11 save/open dialogs, clipboard/DPI/accessibility testing, live organization HTTPS deployment, real external provider sign-in, and Authenticode code signing remain **NOT TESTED**; the executable is unsigned and stable production readiness is not claimed.
