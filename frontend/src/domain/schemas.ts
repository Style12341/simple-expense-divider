import { z } from "zod";

export const moneyAmount = z.number().int().min(0, "Amount must not be negative");

export const personName = z.string().min(1, "Name is required");

export const groupName = z.string().min(1, "Group name is required");

export const currencyCode = z.string().length(3, "Currency must be a 3-letter code");

export const personSchema = z.object({
  id: z.string().uuid(),
  group_id: z.string().uuid(),
  name: personName,
  email: z.string().email().optional().or(z.literal("")),
  claim_status: z.enum(["unclaimed", "claimed"]),
  claimed_by_member_id: z.string().uuid().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().optional(),
  sync_status: z.enum(["synced", "pending", "conflict"]),
});

export const groupSchema = z.object({
  id: z.string().uuid(),
  name: groupName,
  default_currency: currencyCode,
  share_enabled: z.boolean(),
  share_code: z.string().optional(),
  share_token_hash: z.string().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().optional(),
  sync_status: z.enum(["synced", "pending", "conflict"]),
});

export const expensePayerSchema = z.object({
  expense_id: z.string(),
  person_id: z.string().uuid(),
  amount_paid: moneyAmount,
});

export const expenseDebtorSchema = z.object({
  expense_id: z.string(),
  person_id: z.string().uuid(),
  amount_owed: moneyAmount,
  source: z.enum(["direct", "derived_from_items"]),
});

export const expenseItemDebtorSchema = z.object({
  expense_item_id: z.string().optional(),
  person_id: z.string().uuid(),
  amount_owed: moneyAmount,
  weight: z.number().optional(),
  percentage: z.number().optional(),
});

export const expenseItemSchema = z.object({
  id: z.string().optional(),
  description: z.string().min(1, "Item description is required"),
  amount: moneyAmount.refine((v) => v > 0, "Item amount must be positive"),
  kind: z.enum(["regular", "rest"]),
  position: z.number().int().min(0),
  debtors: z.array(expenseItemDebtorSchema).min(1, "Each item needs at least one debtor"),
});

export type ExpenseItemDebtorInput = z.infer<typeof expenseItemDebtorSchema>;
export type ExpenseItemInput = z.infer<typeof expenseItemSchema>;

export const expenseSchema = z
  .object({
    description: z.string().min(1, "Description is required"),
    amount: moneyAmount.refine((v) => v > 0, "Expense amount must be positive"),
    currency: currencyCode,
    date: z.string().min(1, "Date is required"),
    split_mode: z.enum(["expense_level", "itemized"]),
    notes: z.string().optional(),
    payers: z.array(expensePayerSchema).min(1, "At least one payer is required"),
    debtors: z.array(expenseDebtorSchema).min(1, "At least one debtor is required"),
  })
  .refine(
    (data) => {
      const payerTotal = data.payers.reduce((sum, p) => sum + p.amount_paid, 0);
      return payerTotal === data.amount;
    },
    (data) => {
      const payerTotal = data.payers.reduce((sum, p) => sum + p.amount_paid, 0);
      return {
        message: `Payer total (${payerTotal}) does not match expense amount (${data.amount})`,
        path: ["payers"],
      };
    },
  )
  .refine(
    (data) => {
      const debtorTotal = data.debtors.reduce((sum, d) => sum + d.amount_owed, 0);
      return debtorTotal === data.amount;
    },
    (data) => {
      const debtorTotal = data.debtors.reduce((sum, d) => sum + d.amount_owed, 0);
      return {
        message: `Debtor total (${debtorTotal}) does not match expense amount (${data.amount})`,
        path: ["debtors"],
      };
    },
  );

export type PersonInput = z.infer<typeof personSchema>;
export type GroupInput = z.infer<typeof groupSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
