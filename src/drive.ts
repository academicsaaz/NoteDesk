/**
 * Google Drive backup integration.
 *
 * Setup:
 * 1. Create a Google Cloud project and enable Google Drive API.
 * 2. Configure OAuth consent screen and create a Web OAuth client.
 * 3. Add your deployed origin to Authorized JavaScript origins.
 * 4. Set VITE_GOOGLE_CLIENT_ID in your local .env file / hosting secrets.
 * 5. Load Google Identity Services (GIS) in index.html before using this module.
 *
 * This uses the narrow drive.file scope. Tokens are kept in memory, not committed.
 */
import { db } from "./db";

declare global { interface Window { google?: any } }
let accessToken: string | null = null;
const BACKUP_NAME = "notedesk-backup.json";

export function connectGoogleDrive(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) return reject(new Error("Google Identity Services library is not loaded."));
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: "https://www.googleapis.com/auth/drive.file",
      callback: (response: any) => {
        if (response.error) reject(new Error(response.error));
        else { accessToken = response.access_token; resolve(accessToken!); }
      }
    });
    client.requestAccessToken();
  });
}

export async function backupToDrive() {
  if (!accessToken) throw new Error("Connect Google Drive first.");
  const payload = {
    app: "NoteDesk", version: 1, exportedAt: new Date().toISOString(),
    notes: await db.notes.toArray(), tasks: await db.tasks.toArray(),
    reminders: await db.reminders.toArray(),
    ideas: JSON.parse(localStorage.getItem("notedesk-ideas") || "[]")
  };
  const search = await fetch(`https://www.googleapis.com/drive/v3/files?q=name='${BACKUP_NAME}' and trashed=false&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!search.ok) throw new Error("Could not find the Drive backup file.");
  const found = await search.json();
  const metadata = { name: BACKUP_NAME, mimeType: "application/json" };
  const boundary = "notedesk_boundary";
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(payload)}\r\n--${boundary}--`;
  const fileId = found.files?.[0]?.id;
  const endpoint = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
  const response = await fetch(endpoint, {
    method: fileId ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body
  });
  if (!response.ok) throw new Error("Drive backup failed. Check Google API configuration and permissions.");
  return await response.json();
}


/** Upload one voice recording into the user's Google Drive. */
export async function uploadAudioToDrive(blob: Blob, filename: string) {
  if (!accessToken) throw new Error("Connect Google Drive first in Backup & settings.");
  const metadata = { name: filename, mimeType: blob.type || "audio/webm" };
  const boundary = "notedesk_audio_boundary";
  const prefix = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${blob.type || "audio/webm"}\r\n\r\n`;
  const suffix = `\r\n--${boundary}--`;
  const body = new Blob([prefix, blob, suffix]);
  const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body
  });
  if (!response.ok) throw new Error("Could not upload the recording to Google Drive. Reconnect Drive and try again.");
  return await response.json();
}
