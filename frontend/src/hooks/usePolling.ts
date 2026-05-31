import { useEffect, useRef, useCallback } from "react";
import { db } from "../db/database";
import { api } from "../lib/api";

interface SyncOpResponse {
  id: string;
  group_id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  payload: string;
  client_created_at: string;
  device_id: string;
  member_id?: string;
  base_version?: number;
  server_sequence: number;
  server_received_at: string;
}

const POLL_INTERVAL_MS = 30_000;
const MAX_BACKOFF_MS = 120_000;
const BASE_BACKOFF_MS = 5_000;

/**
 * Poll the sync/pull endpoint for a group every 30s.
 * Applies pulled operations to IndexedDB.
 * Stops on unmount. Polls immediately on tab focus.
 * Uses exponential backoff on errors.
 */
export function usePolling(groupId: string | undefined) {
  const lastSeq = useRef<number>(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const backoffRef = useRef<number>(BASE_BACKOFF_MS);
  const mountedRef = useRef(true);

  const applyOperation = useCallback(async (op: SyncOpResponse) => {
    const payload = op.payload ? JSON.parse(op.payload) : {};

    switch (op.entity_type) {
      case "expense": {
        if (op.action === "create_expense" || op.action === "update_expense") {
          const { expense, payers, debtors } = payload;
          if (expense) {
            await db.expenses.put({ ...expense, sync_status: "synced" });
          }
          if (payers) {
            for (const p of payers) {
              await db.expense_payers.put(p);
            }
          }
          if (debtors) {
            for (const d of debtors) {
              await db.expense_debtors.put(d);
            }
          }
        }
        if (op.action === "delete_expense") {
          await db.expenses.update(op.entity_id, {
            deleted_at: op.server_received_at,
            updated_at: op.server_received_at,
            sync_status: "synced",
          });
        }
        break;
      }
      case "person": {
        if (payload.person) {
          if (op.action === "create_person" || op.action === "update_person") {
            await db.people.put({ ...payload.person, sync_status: "synced" });
          }
          if (op.action === "delete_person") {
            await db.people.update(op.entity_id, {
              deleted_at: op.server_received_at,
              updated_at: op.server_received_at,
              sync_status: "synced",
            });
          }
          if (op.action === "claim_person" || op.action === "unclaim_person") {
            const existing = await db.people.get(op.entity_id);
            if (existing) {
              await db.people.update(op.entity_id, {
                ...payload.person,
                sync_status: "synced",
              });
            }
          }
        }
        break;
      }
      case "group": {
        if (op.action === "create_group" || op.action === "update_group") {
          if (payload.group) {
            await db.groups.put({ ...payload.group, sync_status: "synced" });
          }
        }
        break;
      }
    }
  }, []);

  const poll = useCallback(async () => {
    if (!groupId || !mountedRef.current) return;

    try {
      const ops = await api.get<SyncOpResponse[]>(
        `/groups/${groupId}/sync/pull?after=${lastSeq.current}`,
      );

      if (ops && ops.length > 0) {
        for (const op of ops) {
          await applyOperation(op);
          if (op.server_sequence > lastSeq.current) {
            lastSeq.current = op.server_sequence;
          }
        }
        // Update sync_state in IndexedDB
        await db.sync_state.put({
          group_id: groupId,
          last_pulled_seq: lastSeq.current,
          last_pushed_seq: 0,
        });
      }

      // Reset backoff on success
      backoffRef.current = BASE_BACKOFF_MS;
    } catch (_err) {
      // Exponential backoff
      backoffRef.current = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);
      if (mountedRef.current && intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = setInterval(poll, backoffRef.current);
      }
    }
  }, [groupId, applyOperation]);

  useEffect(() => {
    if (!groupId) return;
    mountedRef.current = true;

    // Initial poll
    poll();

    // Regular polling
    intervalRef.current = setInterval(poll, POLL_INTERVAL_MS);

    // Poll on tab focus
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      mountedRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [groupId, poll]);
}
