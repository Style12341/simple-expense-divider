import Dexie, { type Table } from "dexie";
import type {
  Group,
  Person,
  GroupMember,
  Expense,
  ExpensePayer,
  ExpenseDebtor,
  ExpenseItem,
  ExpenseItemDebtor,
  SettlementTransaction,
  ManualPayment,
  SyncOperation,
  SyncState,
  DeviceIdentity,
} from "../domain/types";

export class ExpenseDividerDB extends Dexie {
  groups!: Table<Group, string>;
  people!: Table<Person, string>;
  group_members!: Table<GroupMember, string>;
  expenses!: Table<Expense, string>;
  expense_payers!: Table<ExpensePayer, string>;
  expense_debtors!: Table<ExpenseDebtor, string>;
  expense_items!: Table<ExpenseItem, string>;
  expense_item_debtors!: Table<ExpenseItemDebtor, string>;
  settlement_transactions!: Table<SettlementTransaction, string>;
  manual_payments!: Table<ManualPayment, string>;
  sync_operations!: Table<SyncOperation, string>;
  sync_state!: Table<SyncState, string>;
  device_identity!: Table<DeviceIdentity, string>;

  constructor() {
    super("ExpenseDividerDB");

    this.version(2).stores({
      groups: "id, deleted_at",
      people: "id, group_id, deleted_at",
      group_members: "id, group_id, device_id",
      expenses: "id, group_id, deleted_at, date",
      expense_payers: "[expense_id+person_id], expense_id",
      expense_debtors: "[expense_id+person_id], expense_id",
      expense_items: "id, expense_id, position",
      expense_item_debtors: "[expense_item_id+person_id], expense_item_id",
      settlement_transactions: "id, group_id",
      manual_payments: "id, group_id, from_person_id, to_person_id, deleted_at",
      sync_operations: "id, group_id, entity_id, action",
      sync_state: "group_id",
      device_identity: "id",
    });
  }
}

export const db = new ExpenseDividerDB();
