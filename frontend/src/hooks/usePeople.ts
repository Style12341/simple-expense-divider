import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import type { Person } from "../domain/types";

export function usePeople(groupId: string): Person[] {
  return (
    useLiveQuery(
      () =>
        db.people
          .where({ group_id: groupId })
          .filter((p) => !p.deleted_at)
          .toArray(),
      [groupId],
    ) ?? []
  );
}
