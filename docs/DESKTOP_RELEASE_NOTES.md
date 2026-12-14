# Aeronautical Course Library 0.14.0-rc.3 — Sidebar overlap fix, embedded app icon & compact central pane

14 December 2026 · Windows x64 test candidate / prerelease (`pc-v0.14.0-rc.3`; stable `pc-v0.11.0` remains `Latest`)

## What is included

- **Sidebar Overlap Fix (`desktop/ui/style.css`):**
  - Confined vertical scrolling to `.sidebar-nav` (`flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden;`) with `flex-shrink: 0` on `.sidebar-head` and `.sidebar-foot` (`.sidebar { overflow: hidden; }`). Navigation items (`Announcements`, `Settings`, `Guide`) can no longer paint over the bottom workspace card even with 6–20+ folders at compact laptop heights.
  - Compacted sidebar nav rows, folder rows, and the bottom workspace status card to a crisp 2-line footer (`● LOCAL · v0.14.0-rc.3` + subject count, `Aeronautical Course Library`) with zero text truncation at default sidebar width.
- **Windows Executable Icon & PE Metadata Fix (`desktop/tools/package-win.mjs`, `desktop/tools/verify-package.mjs`):**
  - Embedded all 7 multi-resolution frames (`16×16`–`256×256`) of `desktop/assets/icon.ico` directly into `Academy.exe` Win32 PE icon resources (`RT_GROUP_ICON` / `RT_ICON`) and populated PE `VS_VERSION_INFO` (`ProductName`, `FileDescription`, `InternalName`, `OriginalFilename`, `FileVersion`, `ProductVersion`) using `resedit@3.1.1` (build-time `devDependency` only; zero shipped runtime footprint).
  - `verify-package.mjs` now hashes every embedded PE `RT_ICON` resource against `desktop/assets/icon.ico` and asserts `ProductName === "Aeronautical Course Library"` on the packaged `Academy.exe`.
- **Compact Central Pane & UI Detail Cleanup (`desktop/ui/app.js`, `desktop/ui/style.css`):**
  - Trimmed topbar height (`60px` → `48px`) and omitted redundant `.account-role` text when the display name already matches the role (e.g., `Administrator` no longer repeats `Administrator` underneath).
  - Compacted the pinned subject hero (`padding: 10px 20px`, `19px` title, proper singular/plural counts omitting zero entries such as `0 activities & quizzes · 0 examinations`), scrollable center padding, filter/search toolbar (with compact icon-only Refresh), entry cards, nested tree indents, minimized entry rows, and add-entry strips while preserving the 16 px / 1.4 line-height reading-copy standard.
  - Redesigned attached resource links (`.resource-link`) from bulky full-width stacked boxes into compact inline pill chips (`Google Slides · docs.google.com`) that wrap neatly side-by-side.
- **All `0.14.0-rc.1`–`0.14.0-rc.2` Security, RBAC & Course Library Capabilities Preserved:**
  - Account-bound TTL-enforced `.aoa.json` import staging, Editor Instructor PDF upload authorization, raster-only data-URI sanitization, resilient non-JSON gateway error handling, fullscreen classroom presenter (`Play`), rich content paste/snip images, multi-level entry drag-and-drop, admin hierarchical folders, per-subject access control, scheduling, protected PDFs, and password management.

## Installation, compatibility and rollback

Extract the entire Windows x64 ZIP and run `Academy.exe`. Keep all files beside the executable. Local synthetic test accounts are `admin/admin` and `instructor/instructor`.

SQLite schema 15 and the shared backend (`server/**`) remain unchanged; existing PC databases upgrading from schema `< 15` automatically save a consistent `academy-before-pc-0.12.sqlite` backup first. Never copy a Windows local database onto the main schema-8 API. Close and back up `local-test-workspace` before upgrading; rollback to `pc-v0.14.0-rc.2`–`pc-v0.12.0-rc.2` requires no schema downgrade, while rollback to `pc-v0.11.0` requires its matching schema-14 backup.

## Verification scope and limits

This is a **test candidate / prerelease** (`pc-v0.14.0-rc.3`); stable `pc-v0.11.0` remains `Latest`. Automated gates on the exact final source require all 60 backend/migration tests, 12 desktop unit/bridge/forms/shared-API/transfer tests, all 11 native Windows Electron UI suites (including the new multi-folder 1280×700 zero-overlap sidebar regression test in `folders.mjs`), native and packaged executable IPC smoke tests, package manifest/SHA-256 + embedded PE `icon.ico` & `VS_VERSION_INFO` verification, zero high-severity dependency audit issues, and paired Android verification. Exact automated results are supplied in `windows-verification.json` and `release-verification.json`. Physical Windows 10/11 File Explorer icon cache refresh, save/open dialogs, clipboard/DPI/accessibility testing, live organization HTTPS deployment, real external provider sign-in, and Authenticode code signing remain **NOT TESTED**; the executable is unsigned and stable production readiness is not claimed.
