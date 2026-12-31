# NoteDesk — Personal Productivity PWA

A local-first personal workspace for notes, tasks, voice recording, sketching, reminders and a simple calendar.

## Current starter build

- Installable PWA shell and service worker
- Responsive dark/light interface
- Notes stored in IndexedDB (Dexie), with search and pinning
- Tasks with strike-through completion
- Reminders with browser notifications while the app is running
- Voice recording and browser speech recognition where supported
- Sketchpad with PNG export
- Monthly calendar overview
- Focus timer with 15/25/45/60-minute presets
- Stopwatch
- Live world clocks for Lahore, London, Dubai, New York, Toronto and Tokyo
- JSON export
- Google Drive backup integration scaffold

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Build

```bash
npm run build
npm run preview
```

The production files are generated in `dist/`.

## Deploy through GitHub

1. Create a new GitHub repository, for example `notedesk-pwa`.
2. Upload the contents of this folder to the repository root.
3. In Cloudflare Pages, connect the repository.
4. Framework preset: **Vite**.
5. Build command: `npm run build`.
6. Build output directory: `dist`.
7. Deploy.

Use HTTPS hosting for microphone access, notifications and PWA installation. GitHub Pages provides HTTPS.

## Google Drive setup

This starter includes the Google Drive file-backup flow, but it requires your own Google Cloud OAuth configuration.

1. Open Google Cloud Console and create/select a project.
2. Enable **Google Drive API**.
3. Configure the OAuth consent screen.
4. Create an OAuth Client ID of type **Web application**.
5. Add your local and deployed HTTPS origins to Authorized JavaScript origins.
6. Add the client ID as `VITE_GOOGLE_CLIENT_ID` in a local `.env` file and in your hosting environment variables.
7. Load Google Identity Services in `index.html` by adding this before the Vite script:

```html
<script src="https://accounts.google.com/gsi/client" async defer></script>
```

8. Rebuild and deploy.

The app requests the restricted `drive.file` scope, which limits access to files created/opened by this app. The backup is stored as `notedesk-backup.json`.

**Security:** Never commit OAuth client secrets, private keys, or access tokens. A browser OAuth client ID is public by design; it is not a client secret.

## Important limitations in this initial build

- Drive backup is manual, not yet automatic or bidirectional.
- Restore from Drive is not implemented yet.
- Google access tokens are held in memory for the current session.
- Browser speech recognition support varies. Some browsers require an internet connection and may send speech to their recognition provider.
- Recording is stored as a temporary browser object URL in this starter; it is not yet persisted in IndexedDB.
- Reminders are checked while the app is open. Reliable background notifications require a server-side push service or another scheduled backend.
- The calendar currently shows the month and upcoming reminders; full event editing and calendar sync are later milestones.
- Focus timer and stopwatch run in the open app tab; they are not background services.
- The sketchpad currently exports PNG; attaching saved drawings to notes is a later milestone.

## Recommended next milestones

1. Persist audio and sketches in IndexedDB and attach them to notes.
2. Implement Drive restore, conflict handling and automatic backup scheduling.
3. Add full calendar event CRUD and recurring reminders.
4. Add rich-text editing, folders, tags and archive.
5. Add robust background notifications and optional Google Calendar integration.

## Updated workspace features

- Notes include rich-text controls (font family, size, bold/italic/underline, text colour and lists) and a Trash area with restore/permanent-delete actions.
- Mind maps & brainstorming provides a separate idea-board workspace; idea cards are saved locally.
- Reminder display supports a 12/24-hour preference.
- Sketchpad includes adjustable pen colour and width plus line, rectangle and circle tools.
- Focus timer and stopwatch show running status in the sidebar while the app is open.
- World clock locations can be added and removed from the available time-zone list.
- Voice capture keeps completed transcript segments when transcription is paused, while audio recording can continue. The final audio can be played and downloaded, and the transcript can be saved as a note.

Browser limitations still apply: speech recognition depends on browser support, and background timers/notifications are not guaranteed after the browser closes.

## Additional workspace features

- **Mind maps:** create nested idea branches in four directions, drag cards to arrange them, edit or remove branches, and save the map automatically in this browser.
- **Sketchpad:** pen, eraser, line, rectangle and ellipse tools, undo, automatic local saving, a saved-sketch preview and PNG export.
- **Voice recordings:** completed audio recordings and transcripts are stored locally in the browser database and can be replayed or deleted from the Voice page.
- **Calendar:** browse months, select a date and view or edit reminders assigned to that day.
- **Focus and world clock:** choose a custom focus duration and add from a larger list of time zones.
- **Passcode lock:** optionally lock the NoteDesk interface on this browser. This is a convenience lock only; it does not encrypt the locally stored notes.

Your notes, tasks, reminders, recordings, mind map and sketch data remain in browser-local storage. Clearing browser site data can remove local content, so export or back up important information.
