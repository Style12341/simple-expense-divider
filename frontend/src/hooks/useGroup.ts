import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import type { Group } from "../domain/types";

export function useGroup(groupId: string): Group | undefined {
  return useLiveQuery(() => db.groups.get(groupId), [groupId]);
}
