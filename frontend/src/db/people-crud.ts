import { db } from "./database";
import { generateId, nowISO } from "../app/device";
import type { Person, SyncOperation } from "../domain/types";

interface CreatePersonParams {
  groupId: string;
  name: string;
  email?: string;
}

export async function createPerson(params: CreatePersonParams): Promise<Person> {
  const now = nowISO();
  const person: Person = {
    id: generateId(),
    group_id: params.groupId,
    name: params.name.trim(),
    email: params.email?.trim() || undefined,
    claim_status: "unclaimed",
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };
  await db.people.put(person);
  return person;
}

export async function updatePerson(
  id: string,
  data: Partial<Pick<Person, "name" | "email">>,
): Promise<void> {
  const now = nowISO();
  await db.people.update(id, {
    ...data,
    updated_at: now,
  });
}

export async function deletePerson(id: string): Promise<void> {
  const now = nowISO();
  await db.people.update(id, {
    deleted_at: now,
    updated_at: now,
  });
}

export async function createPersonWithSync(params: CreatePersonParams & { deviceId: string }): Promise<Person> {
  const now = nowISO();
  const personId = generateId();
  const person: Person = {
    id: personId,
    group_id: params.groupId,
    name: params.name.trim(),
    email: params.email?.trim() || undefined,
    claim_status: "unclaimed",
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };

  const syncOp: SyncOperation = {
    id: generateId(),
    group_id: params.groupId,
    entity_type: "person",
    entity_id: personId,
    action: "create_person",
    payload: JSON.stringify(person),
    client_created_at: now,
    device_id: params.deviceId,
  };

  await db.transaction("rw", [db.people, db.sync_operations], async () => {
    await db.people.put(person);
    await db.sync_operations.put(syncOp);
  });

  return person;
}
