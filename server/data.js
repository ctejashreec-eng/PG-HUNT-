import { randomUUID } from "node:crypto";

export async function createInitialState() {
  return { users: [], listings: [], enquiries: [] };
}
export function newId() {
  return randomUUID();
}