import Dexie, { type Table } from "dexie";

export type Note = {
  id?: number; title: string; body: string; createdAt: number; updatedAt: number;
  pinned: boolean; archived: boolean; tags: string[];
};
export type Task = { id?: number; text: string; done: boolean; due?: string; createdAt: number };
export type Reminder = { id?: number; title: string; at: string; notified?: boolean };

class NoteDeskDB extends Dexie {
  notes!: Table<Note, number>;
  tasks!: Table<Task, number>;
  reminders!: Table<Reminder, number>;
  constructor() {
    super("NoteDeskDB");
    this.version(1).stores({
      notes: "++id, title, updatedAt, pinned, archived",
      tasks: "++id, done, due, createdAt",
      reminders: "++id, at, notified"
    });
  }
}
export const db = new NoteDeskDB();
