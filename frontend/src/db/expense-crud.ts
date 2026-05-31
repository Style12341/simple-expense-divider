import { db } from "./database";
import { generateId, nowISO, getOrCreateDeviceIdentity } from "../app/device";
import type {
  Expense,
  ExpensePayer,
  ExpenseDebtor,
  ExpenseItem,
  ExpenseItemDebtor,
  SyncOperation,
  Group,
  SplitMode,
} from "../domain/types";
import { validateExpense } from "../domain/validation";
import type { ExpenseItemInput } from "../domain/schemas";

interface CreateExpenseParams {
  group: Group;
  description: string;
  amount: number;
  date: string;
  notes?: string;
  splitMode?: SplitMode;
  payers: { person_id: string; amount_paid: number }[];
  debtors: { person_id: string; amount_owed: number; source?: string }[];
  items?: ExpenseItemInput[];
  deviceId: string;
}

/** Create expense in a Dexie transaction: expense + payers + debtors + items + sync operation */
export async function createExpense(params: CreateExpenseParams): Promise<Expense> {
  const now = nowISO();
  const expenseId = generateId();
  const splitMode = params.splitMode ?? "expense_level";

  const payers: ExpensePayer[] = params.payers.map((p) => ({
    expense_id: expenseId,
    person_id: p.person_id,
    amount_paid: p.amount_paid,
  }));

  const debtors: ExpenseDebtor[] = params.debtors.map((d) => ({
    expense_id: expenseId,
    person_id: d.person_id,
    amount_owed: d.amount_owed,
    source: (d.source as "direct" | "derived_from_items") ?? "direct",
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
    split_mode: splitMode,
    notes: params.notes,
    base_version: 1,
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };

  // Build items if itemized
  const expenseItems: ExpenseItem[] = [];
  const itemDebtors: ExpenseItemDebtor[] = [];
  if (params.items && params.items.length > 0) {
    for (const item of params.items) {
      const itemId = item.id ?? generateId();
      expenseItems.push({
        id: itemId,
        expense_id: expenseId,
        description: item.description,
        amount: item.amount,
        kind: item.kind,
        position: item.position,
        created_at: now,
        updated_at: now,
        sync_status: "pending",
      });
      for (const d of item.debtors) {
        itemDebtors.push({
          expense_item_id: itemId,
          person_id: d.person_id,
          amount_owed: d.amount_owed,
          weight: d.weight,
          percentage: d.percentage,
        });
      }
    }
  }

  const syncOp: SyncOperation = {
    id: generateId(),
    group_id: params.group.id,
    entity_type: "expense",
    entity_id: expenseId,
    action: "create_expense",
    payload: JSON.stringify({ expense, payers, debtors, items: expenseItems, item_debtors: itemDebtors }),
    client_created_at: now,
    device_id: params.deviceId,
    base_version: 1,
  };

  const tables: any[] = [db.expenses, db.expense_payers, db.expense_debtors, db.sync_operations];
  if (expenseItems.length > 0) {
    tables.push(db.expense_items, db.expense_item_debtors);
  }

  await db.transaction("rw", tables, async () => {
    await db.expenses.put(expense);
    await db.expense_payers.bulkPut(payers);
    await db.expense_debtors.bulkPut(debtors);
    if (expenseItems.length > 0) {
      await db.expense_items.bulkPut(expenseItems);
      await db.expense_item_debtors.bulkPut(itemDebtors);
    }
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
  const splitMode = params.splitMode ?? "expense_level";

  const allTables: any[] = [db.expenses, db.expense_payers, db.expense_debtors, db.sync_operations];
  if (splitMode === "itemized") {
    allTables.push(db.expense_items, db.expense_item_debtors);
  }

  await db.transaction("rw", allTables, async () => {
    const old = await db.expenses.get(params.expenseId);
    if (!old || old.deleted_at) {
      throw new Error("Expense not found");
    }

    // Soft-delete old expense
    await db.expenses.update(params.expenseId, {
      deleted_at: now,
      updated_at: now,
    });

    // Soft-delete old items and their debtors
    if (splitMode === "itemized") {
      const oldItems = await db.expense_items.where({ expense_id: params.expenseId }).toArray();
      for (const item of oldItems) {
        await db.expense_items.update(item.id, { deleted_at: now, updated_at: now });
        // Delete old item debtors so removed people don't reappear
        await db.expense_item_debtors.where({ expense_item_id: item.id }).delete();
      }
    }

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
      source: (d.source as "direct" | "derived_from_items") ?? "direct",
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
      split_mode: splitMode,
      notes: params.notes,
      base_version: params.currentVersion + 1,
      created_at: now,
      updated_at: now,
      sync_status: "pending",
    };

    // Build items if itemized
    const expenseItems: ExpenseItem[] = [];
    const itemDebtors: ExpenseItemDebtor[] = [];
    if (params.items && params.items.length > 0 && splitMode === "itemized") {
      for (const [idx, item] of params.items.entries()) {
        const itemId = item.id && !item.id.startsWith("item_") ? item.id : generateId();
        expenseItems.push({
          id: itemId,
          expense_id: newId,
          description: item.description || `Item ${idx + 1}`,
          amount: item.amount,
          kind: item.kind ?? "regular",
          position: idx,
          created_at: now,
          updated_at: now,
          sync_status: "pending",
        });
        for (const d of item.debtors ?? []) {
          itemDebtors.push({
            expense_item_id: itemId,
            person_id: d.person_id,
            amount_owed: d.amount_owed,
          });
        }
      }
    }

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
        items: expenseItems,
        item_debtors: itemDebtors,
      }),
      client_created_at: now,
      device_id: params.deviceId,
      base_version: params.currentVersion + 1,
    };

    await db.expenses.put(expense);
    await db.expense_payers.bulkPut(payers);
    await db.expense_debtors.bulkPut(debtors);
    await db.sync_operations.put(syncOp);
    if (expenseItems.length > 0) {
      await db.expense_items.bulkPut(expenseItems);
      await db.expense_item_debtors.bulkPut(itemDebtors);
    }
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
