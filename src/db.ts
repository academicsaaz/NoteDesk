import Dexie, { type Table } from "dexie";

export type Note = {
  id?: number; title: string; body: string; createdAt: number; updatedAt: number;
  pinned: boolean; archived: boolean; tags: string[];
};
export type Task = { id?: number; text: string; done: boolean; due?: string; createdAt: number };
export type Reminder = { id?: number; title: string; at: string; notified?: boolean };
export type VoiceRecording = { id?: number; name: string; mimeType: string; blob: Blob; transcript: string; createdAt: number };

class NoteDeskDB extends Dexie {
  notes!: Table<Note, number>;
  tasks!: Table<Task, number>;
  reminders!: Table<Reminder, number>;
  recordings!: Table<VoiceRecording, number>;
  constructor() {
    super("NoteDeskDB");
    this.version(1).stores({
      notes: "++id, title, updatedAt, pinned, archived",
      tasks: "++id, done, due, createdAt",
      reminders: "++id, at, notified"
    });
    this.version(2).stores({
      notes: "++id, title, updatedAt, pinned, archived",
      tasks: "++id, done, due, createdAt",
      reminders: "++id, at, notified",
      recordings: "++id, createdAt, name"
    });
  }
}
export const db = new NoteDeskDB();
