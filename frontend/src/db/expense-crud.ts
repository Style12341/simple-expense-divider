import { db } from "./database";
import { generateId, nowISO, getOrCreateDeviceIdentity } from "../app/device";
import type {
  Expense,
  ExpensePayer,
  ExpenseDebtor,
  SyncOperation,
  Group,
} from "../domain/types";
import { validateExpense } from "../domain/validation";

interface CreateExpenseParams {
  group: Group;
  description: string;
  amount: number;
  date: string;
  notes?: string;
  payers: { person_id: string; amount_paid: number }[];
  debtors: { person_id: string; amount_owed: number }[];
  deviceId: string;
}

/** Create expense in a Dexie transaction: expense + payers + debtors + sync operation */
export async function createExpense(params: CreateExpenseParams): Promise<Expense> {
  const now = nowISO();
  const expenseId = generateId();

  const payers: ExpensePayer[] = params.payers.map((p) => ({
    expense_id: expenseId,
    person_id: p.person_id,
    amount_paid: p.amount_paid,
  }));

  const debtors: ExpenseDebtor[] = params.debtors.map((d) => ({
    expense_id: expenseId,
    person_id: d.person_id,
    amount_owed: d.amount_owed,
    source: "direct" as const,
  }));

  const validation = validateExpense(
    { amount: params.amount },
    payers,
    debtors,
  );
  if (!validation.valid) {
    throw new Error(validation.errors.join("; "));
  }

  const expense: Expense = {
    id: expenseId,
    group_id: params.group.id,
    description: params.description,
    amount: params.amount,
    currency: params.group.default_currency,
    date: params.date,
    split_mode: "expense_level",
    notes: params.notes,
    base_version: 1,
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };

  const syncOp: SyncOperation = {
    id: generateId(),
    group_id: params.group.id,
    entity_type: "expense",
    entity_id: expenseId,
    action: "create_expense",
    payload: JSON.stringify({ expense, payers, debtors }),
    client_created_at: now,
    device_id: params.deviceId,
    base_version: 1,
  };

  await db.transaction("rw", [db.expenses, db.expense_payers, db.expense_debtors, db.sync_operations], async () => {
    await db.expenses.put(expense);
    await db.expense_payers.bulkPut(payers);
    await db.expense_debtors.bulkPut(debtors);
    await db.sync_operations.put(syncOp);
  });

  return expense;
}

/** Update expense: soft-delete old, create new version */
export async function updateExpense(params: CreateExpenseParams & {
  expenseId: string;
  currentVersion: number;
}): Promise<Expense> {
  const now = nowISO();

  await db.transaction("rw", [db.expenses, db.expense_payers, db.expense_debtors, db.sync_operations], async () => {
    const old = await db.expenses.get(params.expenseId);
    if (!old || old.deleted_at) {
      throw new Error("Expense not found");
    }

    await db.expenses.update(params.expenseId, {
      deleted_at: now,
      updated_at: now,
    });

    const newId = generateId();
    const payers: ExpensePayer[] = params.payers.map((p) => ({
      expense_id: newId,
      person_id: p.person_id,
      amount_paid: p.amount_paid,
    }));
    const debtors: ExpenseDebtor[] = params.debtors.map((d) => ({
      expense_id: newId,
      person_id: d.person_id,
      amount_owed: d.amount_owed,
      source: "direct" as const,
    }));

    const validation = validateExpense({ amount: params.amount }, payers, debtors);
    if (!validation.valid) {
      throw new Error(validation.errors.join("; "));
    }

    const expense: Expense = {
      id: newId,
      group_id: params.group.id,
      description: params.description,
      amount: params.amount,
      currency: params.group.default_currency,
      date: params.date,
      split_mode: "expense_level",
      notes: params.notes,
      base_version: params.currentVersion + 1,
      created_at: now,
      updated_at: now,
      sync_status: "pending",
    };

    const syncOp: SyncOperation = {
      id: generateId(),
      group_id: params.group.id,
      entity_type: "expense",
      entity_id: newId,
      action: "update_expense",
      payload: JSON.stringify({
        old_id: params.expenseId,
        expense,
        payers,
        debtors,
      }),
      client_created_at: now,
      device_id: params.deviceId,
      base_version: params.currentVersion + 1,
    };

    await db.expenses.put(expense);
    await db.expense_payers.bulkPut(payers);
    await db.expense_debtors.bulkPut(debtors);
    await db.sync_operations.put(syncOp);
  });

  return { id: params.expenseId } as Expense;
}

/** Soft-delete an expense */
export async function deleteExpense(
  expenseId: string,
  groupId: string,
  deviceId: string,
): Promise<void> {
  const now = nowISO();
  await db.expenses.update(expenseId, {
    deleted_at: now,
    updated_at: now,
  });

  const syncOp: SyncOperation = {
    id: generateId(),
    group_id: groupId,
    entity_type: "expense",
    entity_id: expenseId,
    action: "delete_expense",
    payload: JSON.stringify({ id: expenseId, deleted_at: now }),
    client_created_at: now,
    device_id: deviceId,
  };
  await db.sync_operations.put(syncOp);
}

/** Fetch the device ID from the identity table, auto-initializing if needed */
export async function getDeviceId(): Promise<string> {
  const identity = await db.device_identity.get("self");
  if (identity) return identity.id;
  // Race condition recovery: identity not yet written, create it now
  return getOrCreateDeviceIdentity();
}
