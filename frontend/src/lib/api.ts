const API_BASE = "http://localhost:8080/api/v1";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  delete: <T>(path: string) =>
    request<T>(path, { method: "DELETE" }),
};

export interface ShareResponse {
  share_url: string;
  code: string;
}

export interface JoinInfo {
  group_id: string;
  group_name: string;
  group_currency: string;
  people: Array<{
    id: string;
    group_id: string;
    name: string;
    email?: string;
    claim_status: string;
  }>;
}

export interface JoinRequest {
  display_name: string;
  device_id: string;
  claim_person_id?: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  display_name: string;
  linked_person_id?: string;
  device_id: string;
  created_at: string;
  last_seen_at: string;
}
