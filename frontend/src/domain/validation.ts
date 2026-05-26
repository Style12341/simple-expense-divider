import type { ExpensePayer, ExpenseDebtor } from "./types";
import { db } from "../db/database";

export function validateMoneyInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Money value must be a finite number");
  }
  if (!Number.isInteger(value)) {
    throw new Error("Money value must be an integer (minor units). Got: " + value);
  }
  if (value < 0) {
    throw new Error("Money value must not be negative");
  }
  return value;
}

export function toMinorUnits(displayValue: string, decimals = 2): number {
  const normalized = displayValue.replace(/[^0-9.\-]/g, "");
  const num = Number(normalized);
  if (!Number.isFinite(num)) throw new Error("Invalid money amount: " + displayValue);
  return Math.round(num * Math.pow(10, decimals));
}

export function formatMoney(minorUnits: number, currency: string, decimals = 2): string {
  const major = minorUnits / Math.pow(10, decimals);
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(major);
}

export interface PersonValidationError {
  field: string;
  message: string;
}

export function validatePerson(
  name: string,
  _groupId: string,
  existingPeople: { id: string; name: string; deleted_at?: string }[],
): PersonValidationError[] {
  const errors: PersonValidationError[] = [];
  if (!name || name.trim().length === 0) {
    errors.push({ field: "name", message: "Name is required" });
  }
  const activePeople = existingPeople.filter((p) => !p.deleted_at);
  const duplicate = activePeople.find(
    (p) => p.name.toLowerCase().trim() === name.toLowerCase().trim(),
  );
  if (duplicate) {
    errors.push({ field: "name", message: `A person named "${name}" already exists in this group` });
  }
  return errors;
}

export function validateGroup(name: string): string | null {
  if (!name || name.trim().length === 0) return "Group name is required";
  return null;
}

export interface ExpenseValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateExpense(
  expense: { amount: number },
  payers: ExpensePayer[],
  debtors: ExpenseDebtor[],
): ExpenseValidationResult {
  const errors: string[] = [];
  if (expense.amount <= 0) errors.push("Expense amount must be positive");
  const payerTotal = payers.reduce((sum, p) => sum + p.amount_paid, 0);
  if (payerTotal !== expense.amount) {
    errors.push(`Payer total (${payerTotal}) does not match expense amount (${expense.amount})`);
  }
  const debtorTotal = debtors.reduce((sum, d) => sum + d.amount_owed, 0);
  if (debtorTotal !== expense.amount) {
    errors.push(`Debtor total (${debtorTotal}) does not match expense amount (${expense.amount})`);
  }
  if (payers.length === 0) errors.push("At least one payer is required");
  if (debtors.length === 0) errors.push("At least one debtor is required");
  return { valid: errors.length === 0, errors };
}

export async function assertPersonInGroup(personId: string, groupId: string): Promise<void> {
  const person = await db.people.get(personId);
  if (!person || person.deleted_at || person.group_id !== groupId) {
    throw new Error(`Person ${personId} not found in group ${groupId}`);
  }
}
