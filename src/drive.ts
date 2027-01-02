
import { db } from "./db";

declare global {
  interface Window {
    google?: any;
  }
}

const BACKUP_NAME = "notedesk-sync.json";
const SYNC_INTERVAL_MS = 20000;

const LOCAL_KEYS = [
  "notedesk-theme",
  "notedesk-accent",
  "notedesk-voice-transcript",
  "notedesk-focus-duration",
  "notedesk-focus-remaining",
  "notedesk-stopwatch",
  "notedesk-24h",
  "notedesk-zones",
  "notedesk-ideas",
  "notedesk-mindmap-library-v4",
  "notedesk-mindmap-v3",
  "notedesk-sketch-v4",
  "notedesk-sketch-v3",
  "notedesk-sketch-v2"
];

type StoredRecording = {
  id?: number;
  name: string;
  mimeType: string;
  transcript: string;
  createdAt: number;
  blobBase64: string;
};

type Tombstone = {
  table: "notes" | "tasks" | "reminders" | "recordings";
  id: number;
  deletedAt: number;
};

type Snapshot = {
  app: "NoteDesk";
  version: 4;
  exportedAt: string;
  notes: any[];
  tasks: any[];
  reminders: any[];
  recordings: StoredRecording[];
  tombstones: Tombstone[];
  localStorage: Record<string, string>;
};

let accessToken: string | null = null;
let syncTimer: number | null = null;
let syncBusy = false;
let syncCallback: ((message: string) => void) | undefined;
let lastLocalFingerprint = "";
let lastRemoteModified = "";
let lastSnapshot: Snapshot | null = null;
let oauthClientId = "";
let tokenExpiresAt = 0;
let tokenRefreshTimer: number | null = null;
let tokenRefreshInFlight: Promise<void> | null = null;
let applyingRemote = false;

const TOMBSTONE_KEY = "notedesk-sync-tombstones-v1";

function readTombstones(): Tombstone[] {
  try {
    const value = JSON.parse(
      localStorage.getItem(TOMBSTONE_KEY) || "[]"
    );

    return Array.isArray(value)
      ? value.filter(
          (x: any) =>
            x &&
            Number.isFinite(x.id) &&
            Number.isFinite(x.deletedAt)
        )
      : [];
  } catch {
    return [];
  }
}

function writeTombstones(items: Tombstone[]) {
  const map = new Map<string, Tombstone>();

  for (const item of items) {
    const key = `${item.table}:${item.id}`;
    const old = map.get(key);

    if (!old || item.deletedAt > old.deletedAt) {
      map.set(key, item);
    }
  }

  localStorage.setItem(
    TOMBSTONE_KEY,
    JSON.stringify([...map.values()])
  );
}

function installDeletionHooks() {
  (["notes", "tasks", "reminders", "recordings"] as const)
    .forEach(tableName => {
      const table = (db as any)[tableName];

      if (!table || (table as any).__noteDeskTombstoneHook) {
        return;
      }

      table.hook("deleting").subscribe((primaryKey: number) => {
        if (applyingRemote || typeof primaryKey !== "number") {
          return;
        }

        const all = readTombstones();

        all.push({
          table: tableName,
          id: primaryKey,
          deletedAt: Date.now()
        });

        writeTombstones(all);
      });

      (table as any).__noteDeskTombstoneHook = true;
    });
}

installDeletionHooks();

function scheduleTokenRefresh() {
  if (tokenRefreshTimer !== null) {
    window.clearTimeout(tokenRefreshTimer);
  }

  if (!accessToken || !tokenExpiresAt) {
    return;
  }

  const delay = Math.max(
    5000,
    tokenExpiresAt - Date.now() - 5 * 60 * 1000
  );

  tokenRefreshTimer = window.setTimeout(() => {
    void refreshAccessToken().catch(() => {
      syncCallback?.(
        "Google needs you to reconnect. Your local changes are safe; click Connect Google Drive to resume syncing."
      );
    });
  }, delay);
}

function refreshAccessToken(): Promise<void> {
  if (tokenRefreshInFlight) {
    return tokenRefreshInFlight;
  }

  if (!oauthClientId || !window.google?.accounts?.oauth2) {
    return Promise.reject(
      new Error("Reconnect Google Drive to continue syncing.")
    );
  }

  tokenRefreshInFlight = new Promise<void>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: oauthClientId,
      scope: "https://www.googleapis.com/auth/drive.file",

      callback: (response: any) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error || "Google requires you to reconnect."
            )
          );
          return;
        }

        const token: string = response.access_token;

        accessToken = token;

        tokenExpiresAt =
          Date.now() +
          Math.max(60, Number(response.expires_in) || 3600) * 1000;

        scheduleTokenRefresh();

        // This Promise returns void, so resolve without an argument.
        resolve();
      },

      error_callback: (error: any) =>
        reject(
          new Error(
            error?.message || "Google requires you to reconnect."
          )
        )
    });

    try {
      client.requestAccessToken({ prompt: "" });
    } catch (error) {
      reject(error);
    }
  }).finally(() => {
    tokenRefreshInFlight = null;
  });

  return tokenRefreshInFlight;
}

async function authorizedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  if (!accessToken) {
    throw new Error(
      "Google Drive is disconnected. Reconnect to resume syncing."
    );
  }

  if (tokenExpiresAt && Date.now() >= tokenExpiresAt - 60_000) {
    await refreshAccessToken();
  }

  let response = await fetch(input, {
    ...init,
    headers: {
      ...(init?.headers || {}),
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (response.status === 401) {
    await refreshAccessToken();

    response = await fetch(input, {
      ...init,
      headers: {
        ...(init?.headers || {}),
        Authorization: `Bearer ${accessToken}`
      }
    });
  }

  return response;
}

function headers() {
  if (!accessToken) {
    throw new Error(
      "Google Drive is disconnected. Reconnect to resume syncing."
    );
  }

  return {
    Authorization: `Bearer ${accessToken}`
  };
}

export function connectGoogleDrive(
  clientId: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!clientId.trim()) {
      return reject(
        new Error("Enter your Google OAuth Client ID.")
      );
    }

    if (!window.google?.accounts?.oauth2) {
      return reject(
        new Error("Google Identity Services library is not loaded.")
      );
    }

    oauthClientId = clientId.trim();

    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: oauthClientId,
      scope: "https://www.googleapis.com/auth/drive.file",

      callback: (response: any) => {
        if (response.error || !response.access_token) {
          accessToken = null;

          reject(
            new Error(response.error || "Google connection failed.")
          );
        } else {
          // Store the token in a non-null string variable.
          const token: string = response.access_token;

          accessToken = token;

          tokenExpiresAt =
            Date.now() +
            Math.max(60, Number(response.expires_in) || 3600) * 1000;

          scheduleTokenRefresh();

          // This Promise returns a string.
          resolve(token);
        }
      }
    });

    client.requestAccessToken();
  });
}

function toBase64(bytes: ArrayBuffer): string {
  const data = new Uint8Array(bytes);
  let binary = "";
  const chunk = 0x8000;

  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(
      ...data.subarray(i, i + chunk)
    );
  }

  return btoa(binary);
}

function fromBase64(value: string): ArrayBuffer {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes.buffer;
}

async function collectSnapshot(): Promise<Snapshot> {
  const localStorageData: Record<string, string> = {};

  for (const key of LOCAL_KEYS) {
    const value = localStorage.getItem(key);

    if (value !== null) {
      localStorageData[key] = value;
    }
  }

  const recordings = await db.recordings.toArray();

  const stored: StoredRecording[] = await Promise.all(
    recordings.map(async r => ({
      id: r.id,
      name: r.name,
      mimeType: r.mimeType,
      transcript: r.transcript,
      createdAt: r.createdAt,
      blobBase64: toBase64(await r.blob.arrayBuffer())
    }))
  );

  return {
    app: "NoteDesk",
    version: 4,
    exportedAt: new Date().toISOString(),
    notes: await db.notes.toArray(),
    tasks: await db.tasks.toArray(),
    reminders: await db.reminders.toArray(),
    recordings: stored,
    tombstones: readTombstones(),
    localStorage: localStorageData
  };
}

function validSnapshot(value: any): value is Snapshot {
  return (
    !!value &&
    value.app === "NoteDesk" &&
    Array.isArray(value.notes) &&
    Array.isArray(value.tasks) &&
    Array.isArray(value.reminders) &&
    Array.isArray(value.recordings) &&
    (value.tombstones === undefined ||
      Array.isArray(value.tombstones)) &&
    value.localStorage &&
    typeof value.localStorage === "object"
  );
}

async function findRemote(): Promise<{
  id: string;
  modifiedTime: string;
} | null> {
  const q = encodeURIComponent(
    `name='${BACKUP_NAME}' and trashed=false`
  );

  const response = await authorizedFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=10&orderBy=modifiedTime desc&fields=files(id,modifiedTime)`,
    { headers: headers() }
  );

  if (!response.ok) {
    throw new Error(
      `Could not check Google Drive (${response.status}).`
    );
  }

  const result = await response.json();
  const file = result.files?.[0];

  return file
    ? {
        id: file.id,
        modifiedTime: file.modifiedTime || ""
      }
    : null;
}

async function downloadRemote(id: string): Promise<Snapshot> {
  const response = await authorizedFetch(
    `https://www.googleapis.com/drive/v3/files/${id}?alt=media`,
    { headers: headers() }
  );

  if (!response.ok) {
    throw new Error(
      `Could not download the Drive sync file (${response.status}).`
    );
  }

  const value = await response.json();

  if (!validSnapshot(value)) {
    throw new Error(
      "The NoteDesk sync file is invalid or uses an unsupported format."
    );
  }

  if (!Array.isArray(value.tombstones)) {
    value.tombstones = [];
  }

  value.version = 4;

  return value;
}

async function uploadSnapshot(
  snapshot: Snapshot,
  id?: string
) {
  const metadata = {
    name: BACKUP_NAME,
    mimeType: "application/json"
  };

  const boundary = "notedesk_sync_boundary_2027";

  const body =
    `--${boundary}\r\n` +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    `${JSON.stringify(snapshot)}\r\n` +
    `--${boundary}--`;

  const url = id
    ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,modifiedTime`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime";

  const response = await authorizedFetch(url, {
    method: id ? "PATCH" : "POST",
    headers: {
      ...headers(),
      "Content-Type": `multipart/related; boundary=${boundary}`
    },
    body
  });

  if (!response.ok) {
    throw new Error(
      `Google Drive sync upload failed (${response.status}).`
    );
  }

  return response.json();
}

function mergeById(
  local: any[],
  remote: any[],
  kind: "notes" | "tasks" | "reminders" | "recordings"
) {
  const map = new Map<number, any>();

  for (const item of [...remote, ...local]) {
    if (typeof item.id !== "number") {
      continue;
    }

    const old = map.get(item.id);

    const time = (x: any) =>
      kind === "notes"
        ? Number(x.updatedAt || x.createdAt || 0)
        : kind === "reminders"
          ? new Date(x.at || 0).getTime()
          : Number(x.createdAt || 0);

    if (!old || time(item) >= time(old)) {
      map.set(item.id, item);
    }
  }

  return [...map.values()];
}

function itemTime(
  item: any,
  kind: "notes" | "tasks" | "reminders" | "recordings"
) {
  if (kind === "notes") {
    return Number(item.updatedAt || item.createdAt || 0);
  }

  if (kind === "reminders") {
    return Number(item.updatedAt || item.createdAt || 0);
  }

  return Number(item.updatedAt || item.createdAt || 0);
}

function mergeSnapshots(
  local: Snapshot,
  remote: Snapshot
): Snapshot {
  const tombstoneMap = new Map<string, Tombstone>();

  for (const t of [
    ...(remote.tombstones || []),
    ...(local.tombstones || [])
  ]) {
    const key = `${t.table}:${t.id}`;
    const old = tombstoneMap.get(key);

    if (!old || t.deletedAt > old.deletedAt) {
      tombstoneMap.set(key, t);
    }
  }

  const tombstones = [...tombstoneMap.values()];

  const deleted = (
    table: Tombstone["table"],
    item: any
  ) => {
    if (typeof item.id !== "number") {
      return false;
    }

    const t = tombstoneMap.get(`${table}:${item.id}`);

    return !!t && t.deletedAt >= itemTime(item, table as any);
  };

  const localStorageData = {
    ...remote.localStorage,
    ...local.localStorage
  };

  return {
    app: "NoteDesk",
    version: 4,
    exportedAt: new Date().toISOString(),

    notes: mergeById(
      local.notes,
      remote.notes,
      "notes"
    ).filter(x => !deleted("notes", x)),

    tasks: mergeById(
      local.tasks,
      remote.tasks,
      "tasks"
    ).filter(x => !deleted("tasks", x)),

    reminders: mergeById(
      local.reminders,
      remote.reminders,
      "reminders"
    ).filter(x => !deleted("reminders", x)),

    recordings: mergeById(
      local.recordings,
      remote.recordings,
      "recordings"
    ).filter(x => !deleted("recordings", x)),

    tombstones,
    localStorage: localStorageData
  };
}

async function applySnapshot(snapshot: Snapshot) {
  applyingRemote = true;

  try {
    await db.transaction(
      "rw",
      db.notes,
      db.tasks,
      db.reminders,
      db.recordings,
      async () => {
        await db.notes.clear();
        await db.tasks.clear();
        await db.reminders.clear();
        await db.recordings.clear();

        if (snapshot.notes.length) {
          await db.notes.bulkPut(snapshot.notes);
        }

        if (snapshot.tasks.length) {
          await db.tasks.bulkPut(snapshot.tasks);
        }

        if (snapshot.reminders.length) {
          await db.reminders.bulkPut(snapshot.reminders);
        }

        if (snapshot.recordings.length) {
          await db.recordings.bulkPut(
            await Promise.all(
              snapshot.recordings.map(async r => ({
                id: r.id,
                name: r.name,
                mimeType: r.mimeType,
                transcript: r.transcript,
                createdAt: r.createdAt,
                blob: new Blob(
                  [fromBase64(r.blobBase64)],
                  { type: r.mimeType || "audio/webm" }
                )
              }))
            )
          );
        }
      }
    );

    writeTombstones(snapshot.tombstones || []);

    for (const key of LOCAL_KEYS) {
      localStorage.removeItem(key);
    }

    for (const [key, value] of Object.entries(
      snapshot.localStorage
    )) {
      if (
        LOCAL_KEYS.includes(key) &&
        typeof value === "string"
      ) {
        localStorage.setItem(key, value);
      }
    }
  } finally {
    applyingRemote = false;
  }
}

async function syncOnce() {
  if (syncBusy || !accessToken) {
    return;
  }

  syncBusy = true;

  try {
    const local = await collectSnapshot();
    const fingerprint = JSON.stringify(local);
    const remoteFile = await findRemote();

    if (!remoteFile) {
      const uploaded = await uploadSnapshot(local);

      lastRemoteModified = uploaded.modifiedTime || "";
      lastSnapshot = local;
      lastLocalFingerprint = fingerprint;

      syncCallback?.(
        "Google Drive sync is active. First backup uploaded."
      );

      return;
    }

    if (remoteFile.modifiedTime !== lastRemoteModified) {
      const remote = await downloadRemote(remoteFile.id);

      if (!lastSnapshot) {
        const merged = mergeSnapshots(local, remote);

        await applySnapshot(merged);

        const uploaded = await uploadSnapshot(
          merged,
          remoteFile.id
        );

        lastRemoteModified =
          uploaded.modifiedTime || remoteFile.modifiedTime;

        lastSnapshot = merged;
        lastLocalFingerprint = JSON.stringify(merged);

        syncCallback?.(
          "Connected and merged this device with your Drive data."
        );

        return;
      }

      const localChanged =
        fingerprint !== lastLocalFingerprint;

      const remoteChanged =
        JSON.stringify(remote) !== JSON.stringify(lastSnapshot);

      if (remoteChanged && !localChanged) {
        await applySnapshot(remote);

        lastSnapshot = remote;

        lastLocalFingerprint = JSON.stringify(
          await collectSnapshot()
        );

        lastRemoteModified = remoteFile.modifiedTime;

        syncCallback?.(
          "Synced changes from Google Drive."
        );

        return;
      }

      if (remoteChanged && localChanged) {
        const merged = mergeSnapshots(local, remote);

        await applySnapshot(merged);

        const uploaded = await uploadSnapshot(
          merged,
          remoteFile.id
        );

        lastSnapshot = merged;

        lastLocalFingerprint = JSON.stringify(
          await collectSnapshot()
        );

        lastRemoteModified =
          uploaded.modifiedTime || remoteFile.modifiedTime;

        syncCallback?.(
          "Synced and merged changes from both devices."
        );

        return;
      }
    }

    if (fingerprint !== lastLocalFingerprint) {
      const uploaded = await uploadSnapshot(
        local,
        remoteFile.id
      );

      lastSnapshot = local;
      lastLocalFingerprint = fingerprint;

      lastRemoteModified =
        uploaded.modifiedTime || remoteFile.modifiedTime;

      syncCallback?.(
        "Your latest changes are synced to Google Drive."
      );
    }
  } catch (error: any) {
    const message =
      error?.message || "Automatic sync paused.";

    syncCallback?.(message);

    if (/401|403/.test(message)) {
      syncCallback?.(
        "Google authorization needs attention. Local data is safe; reconnect Google Drive to continue."
      );
    }
  } finally {
    syncBusy = false;
  }
}

export function startAutoSync(
  onStatus?: (message: string) => void
) {
  stopAutoSync();

  syncCallback = onStatus;

  lastLocalFingerprint = "";
  lastRemoteModified = "";
  lastSnapshot = null;

  void syncOnce();

  syncTimer = window.setInterval(() => {
    void syncOnce();
  }, SYNC_INTERVAL_MS);

  window.addEventListener("online", handleOnline);
}

function handleOnline() {
  void syncOnce();
}

export function stopAutoSync() {
  if (syncTimer !== null) {
    window.clearInterval(syncTimer);
  }

  syncTimer = null;

  window.removeEventListener("online", handleOnline);
}

export async function backupToDrive() {
  if (!accessToken) {
    throw new Error("Connect Google Drive first.");
  }

  const snapshot = await collectSnapshot();
  const remote = await findRemote();

  const result = await uploadSnapshot(
    snapshot,
    remote?.id
  );

  lastSnapshot = snapshot;
  lastLocalFingerprint = JSON.stringify(snapshot);
  lastRemoteModified = result.modifiedTime || "";

  return result;
}

export async function restoreFromDrive() {
  if (!accessToken) {
    throw new Error("Connect Google Drive first.");
  }

  const remote = await findRemote();

  if (!remote) {
    throw new Error(
      "No NoteDesk sync file was found in Google Drive."
    );
  }

  const snapshot = await downloadRemote(remote.id);

  await applySnapshot(snapshot);

  lastSnapshot = snapshot;

  lastLocalFingerprint = JSON.stringify(
    await collectSnapshot()
  );

  lastRemoteModified = remote.modifiedTime;

  return {
    notes: snapshot.notes.length,
    tasks: snapshot.tasks.length,
    reminders: snapshot.reminders.length
  };
}

export async function uploadAudioToDrive(
  blob: Blob,
  filename: string
) {
  const metadata = {
    name: filename,
    mimeType: blob.type || "audio/webm"
  };

  const boundary = "notedesk_audio_boundary";

  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${blob.type || "audio/webm"}\r\n\r\n`,
    blob,
    `\r\n--${boundary}--`
  ]);

  const response = await authorizedFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        ...headers(),
        "Content-Type": `multipart/related; boundary=${boundary}`
      },
      body
    }
  );

  if (!response.ok) {
    throw new Error(
      "Could not upload the recording to Google Drive."
    );
  }

  return response.json();
}
