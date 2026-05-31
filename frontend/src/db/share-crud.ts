import { db } from "./database";
import { api, type ShareResponse, type JoinInfo, type JoinRequest, type GroupMember } from "../lib/api";

export async function enableShare(groupId: string): Promise<ShareResponse> {
  const result = await api.post<ShareResponse>(`/groups/${groupId}/share`, {});
  // Update local group state
  await db.groups.update(groupId, {
    share_enabled: true,
    share_code: result.code,
    updated_at: new Date().toISOString(),
  });
  return result;
}

export async function disableShare(groupId: string): Promise<void> {
  await api.delete(`/groups/${groupId}/share`);
  await db.groups.update(groupId, {
    share_enabled: false,
    share_code: undefined,
    share_token_hash: undefined,
    updated_at: new Date().toISOString(),
  });
}

export async function getJoinInfo(token: string): Promise<JoinInfo> {
  return api.get<JoinInfo>(`/join/${token}`);
}

export async function joinGroup(token: string, data: JoinRequest): Promise<GroupMember> {
  return api.post<GroupMember>(`/join/${token}`, data);
}

export async function claimPerson(
  groupId: string,
  personId: string,
  memberId: string,
): Promise<void> {
  await api.post(`/groups/${groupId}/people/${personId}/claim`, {
    member_id: memberId,
  });
}

export async function unclaimPerson(
  groupId: string,
  personId: string,
): Promise<void> {
  await api.post(`/groups/${groupId}/people/${personId}/unclaim`, {});
}
