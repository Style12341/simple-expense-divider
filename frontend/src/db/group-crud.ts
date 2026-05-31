import { db } from "./database";
import { generateId, nowISO } from "../app/device";
import type { Group, SyncOperation } from "../domain/types";

interface CreateGroupParams {
  name: string;
  defaultCurrency: string;
}

export async function createGroup(params: CreateGroupParams): Promise<Group> {
  const now = nowISO();
  const group: Group = {
    id: generateId(),
    name: params.name.trim(),
    default_currency: params.defaultCurrency,
    share_enabled: false,
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };
  await db.groups.put(group);
  return group;
}

export async function updateGroup(
  id: string,
  data: Partial<Pick<Group, "name" | "default_currency" | "share_enabled">>,
): Promise<void> {
  const now = nowISO();
  await db.groups.update(id, {
    ...data,
    updated_at: now,
  });
}

export async function deleteGroup(id: string): Promise<void> {
  const now = nowISO();
  await db.groups.update(id, {
    deleted_at: now,
    updated_at: now,
  });
}

export async function createGroupWithSync(params: CreateGroupParams & { deviceId: string }): Promise<Group> {
  const now = nowISO();
  const groupId = generateId();
  const group: Group = {
    id: groupId,
    name: params.name.trim(),
    default_currency: params.defaultCurrency,
    share_enabled: false,
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };

  const syncOp: SyncOperation = {
    id: generateId(),
    group_id: groupId,
    entity_type: "group",
    entity_id: groupId,
    action: "create_group",
    payload: JSON.stringify(group),
    client_created_at: now,
    device_id: params.deviceId,
  };

  await db.transaction("rw", [db.groups, db.sync_operations], async () => {
    await db.groups.put(group);
    await db.sync_operations.put(syncOp);
  });

  return group;
}
