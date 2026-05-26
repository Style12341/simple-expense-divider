// Domain types — all entities from spec section 5.
// Money fields use integer minor units. IDs are UUID v4 strings generated client-side.
// Field names in snake_case for JSON serialization parity with Go backend.

export interface Group {
  id: string;
  name: string;
  default_currency: string;
  share_enabled: boolean;
  share_code?: string;
  share_token_hash?: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  sync_status: "synced" | "pending" | "conflict";
}

export interface Person {
  id: string;
  group_id: string;
  name: string;
  email?: string;
  claim_status: "unclaimed" | "claimed";
  claimed_by_member_id?: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  sync_status: "synced" | "pending" | "conflict";
}

export interface GroupMember {
  id: string;
  group_id: string;
  display_name: string;
  linked_person_id?: string;
  device_id: string;
  created_at: string;
  last_seen_at: string;
  sync_status: "synced" | "pending" | "conflict";
}

export type SplitMode = "expense_level" | "itemized";

export interface Expense {
  id: string;
  group_id: string;
  description: string;
  amount: number; // integer minor units
  currency: string;
  date: string;
  split_mode: SplitMode;
  notes?: string;
  base_version: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  sync_status: "synced" | "pending" | "conflict";
}

export interface ExpensePayer {
  expense_id: string;
  person_id: string;
  amount_paid: number; // integer minor units
}

export type DebtorSource = "direct" | "derived_from_items";

export interface ExpenseDebtor {
  expense_id: string;
  person_id: string;
  amount_owed: number; // integer minor units
  source: DebtorSource;
}

export type ItemKind = "regular" | "rest";

export interface ExpenseItem {
  id: string;
  expense_id: string;
  description: string;
  amount: number; // integer minor units
  kind: ItemKind;
  position: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  sync_status: "synced" | "pending" | "conflict";
}

export interface ExpenseItemDebtor {
  expense_item_id: string;
  person_id: string;
  amount_owed: number; // integer minor units
  weight?: number;
  percentage?: number;
}

export interface SettlementTransaction {
  id: string;
  group_id: string;
  from_person_id: string;
  to_person_id: string;
  amount: number; // integer minor units
  currency: string;
  created_at: string;
}

export interface ManualPayment {
  id: string;
  group_id: string;
  from_person_id: string;
  to_person_id: string;
  amount: number; // integer minor units
  currency: string;
  date: string;
  notes?: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
  sync_status: "synced" | "pending" | "conflict";
}

export interface SyncOperation {
  id: string;
  group_id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  payload: string; // JSON
  client_created_at: string;
  device_id: string;
  member_id?: string;
  base_version?: number;
  server_sequence?: number;
  server_received_at?: string;
}

export interface SyncState {
  group_id: string;
  last_pulled_seq: number;
  last_pushed_seq: number;
}

export interface DeviceIdentity {
  id: string; // singleton
  first_seen_at: string;
  last_seen_at: string;
}

/** Map of person_id → net balance, in integer minor units per currency. */
export type BalanceMap = Record<string, Record<string, number>>;

/** Split allocation: person_id → amount */
export type SplitAllocation = Record<string, number>;
