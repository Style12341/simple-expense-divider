import { useParams, Link, useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { nowISO } from "../app/device";
import { useMemo, useState, useEffect, useRef } from "react";
import type { Group } from "../domain/types";
import { computeBalances } from "../settlement/balances";
import { computeAndSaveSettlement, markSettlementPaid } from "../settlement/settlement";

// ---- Balances ----
function BalanceSummary({ groupId }: { groupId: string }) {
  const [balances, setBalances] = useState<Record<string, Record<string, number>>>({});
  const people = useLiveQuery(() => db.people.where({ group_id: groupId }).filter((p) => !p.deleted_at).toArray(), [groupId]) ?? [];
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);
  useEffect(() => { computeBalances(groupId).then(setBalances); }, [groupId]);

  const entries = Object.entries(balances).flatMap(([pid, currencies]) =>
    Object.entries(currencies).map(([cur, bal]) => ({ person_id: pid, currency: cur, balance: bal })),
  );

  if (entries.length === 0) return <p className="text-sm text-slate-500">No balances yet. Add expenses to see who owes what.</p>;

  return (
    <ul className="divide-y divide-slate-100">
      {entries.map(({ person_id, currency, balance }) => {
        const person = peopleById[person_id];
        return (
          <li key={`${person_id}-${currency}`} className="flex justify-between py-2 text-sm">
            <span className="text-slate-700">{person?.name ?? person_id.slice(0, 8)}</span>
            <span className={balance > 0 ? "text-green-700 font-medium" : balance < 0 ? "text-red-700 font-medium" : "text-slate-500"}>
              {balance > 0 ? "+" : ""}{(balance / 100).toFixed(2)} {currency}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// ---- Settlement ----
function SettlementSection({ groupId }: { groupId: string }) {
  const transactions = useLiveQuery(() => db.settlement_transactions.where({ group_id: groupId }).toArray(), [groupId]) ?? [];
  const people = useLiveQuery(() => db.people.where({ group_id: groupId }).filter((p) => !p.deleted_at).toArray(), [groupId]) ?? [];
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);

  const handleRecalculate = async () => {
    await computeAndSaveSettlement(groupId);
  };

  const handleMarkPaid = async (txId: string) => {
    await markSettlementPaid(txId);
  };

  // Auto-compute on first load if no transactions exist
  const initialized = useRef(false);
  useEffect(() => {
    if (!initialized.current && transactions.length === 0) {
      initialized.current = true;
      computeAndSaveSettlement(groupId);
    }
  }, [groupId, transactions.length]);

  if (transactions.length === 0) return (
    <div className="space-y-2">
      <p className="text-sm text-slate-500">All settled! No pending debts.</p>
      <button onClick={handleRecalculate} className="text-xs text-blue-600 hover:text-blue-800">Recalculate</button>
    </div>
  );

  const pending = transactions.filter((t) => t.status === "pending");
  const paid = transactions.filter((t) => t.status === "paid");

  return (
    <div className="space-y-3">
      {pending.length > 0 && (
        <ul className="divide-y divide-slate-200">
          {pending.map((tx) => {
            const from = peopleById[tx.from_person_id];
            const to = peopleById[tx.to_person_id];
            return (
              <li key={tx.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-700">
                  {from?.name ?? tx.from_person_id.slice(0, 8)} → {to?.name ?? tx.to_person_id.slice(0, 8)}
                  : {(tx.amount / 100).toFixed(2)} {tx.currency}
                </span>
                <button onClick={() => handleMarkPaid(tx.id)} className="text-xs text-blue-600 hover:text-blue-800 font-medium">Mark paid</button>
              </li>
            );
          })}
        </ul>
      )}
      {paid.length > 0 && (
        <details className="text-sm">
          <summary className="text-slate-500 cursor-pointer">Paid ({paid.length})</summary>
          <ul className="divide-y divide-slate-100 mt-1">
            {paid.map((tx) => {
              const from = peopleById[tx.from_person_id];
              const to = peopleById[tx.to_person_id];
              return (
                <li key={tx.id} className="flex justify-between py-1 text-xs text-slate-400">
                  <span>{from?.name ?? tx.from_person_id.slice(0, 8)} → {to?.name ?? tx.to_person_id.slice(0, 8)}</span>
                  <span>{(tx.amount / 100).toFixed(2)} {tx.currency}</span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <button onClick={handleRecalculate} className="text-xs text-blue-600 hover:text-blue-800">Recalculate from expenses</button>
    </div>
  );
}

// ---- Main ----
function GroupHeader({ group }: { group: Group }) {
  const navigate = useNavigate();
  const handleDeleteGroup = async () => {
    if (!confirm(`Delete "${group.name}"? This will hide the group.`)) return;
    await db.groups.update(group.id, { deleted_at: nowISO(), updated_at: nowISO() });
    navigate("/");
  };
  return (
    <div className="flex items-start justify-between mb-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">{group.name}</h1>
        <p className="text-sm text-slate-500">Currency: {group.default_currency}</p>
      </div>
      <button onClick={handleDeleteGroup} className="text-sm text-red-600 hover:text-red-800 transition">Delete Group</button>
    </div>
  );
}

function QuickActions({ groupId }: { groupId: string }) {
  return (
    <div className="grid grid-cols-3 gap-2 mb-6">
      <Link to={`/groups/${groupId}/expenses/new`} className="py-3 px-3 bg-blue-800 text-white text-sm font-medium rounded-lg text-center hover:bg-blue-700 transition">Add Expense</Link>
      <Link to={`/groups/${groupId}/people`} className="py-3 px-3 bg-slate-200 text-slate-700 text-sm font-medium rounded-lg text-center hover:bg-slate-300 transition">People</Link>
      <Link to={`/groups/${groupId}/export`} className="py-3 px-3 bg-slate-200 text-slate-700 text-sm font-medium rounded-lg text-center hover:bg-slate-300 transition">Export</Link>
    </div>
  );
}

export default function GroupDashboard() {
  const { groupId } = useParams<{ groupId: string }>();
  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);
  const expenses = useLiveQuery(() => db.expenses.where({ group_id: groupId ?? "" }).filter((e) => !e.deleted_at).reverse().sortBy("date"), [groupId]);

  if (!groupId) return <p className="text-red-600">Invalid group ID</p>;
  if (!group) return <p className="text-slate-500">Loading...</p>;
  if (group.deleted_at) return <p className="text-slate-500">This group has been deleted.</p>;

  return (
    <div className="space-y-6">
      <GroupHeader group={group} />
      <QuickActions groupId={groupId} />

      <section>
        <h2 className="text-lg font-semibold text-slate-700 mb-2">Balances</h2>
        <BalanceSummary groupId={groupId} />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-700 mb-2">Settlement</h2>
        <SettlementSection groupId={groupId} />
      </section>

      <section>
        <h2 className="text-lg font-semibold text-slate-700 mb-2">Expenses ({expenses?.length ?? 0})</h2>
        {expenses && expenses.length > 0 ? (
          <ul className="divide-y divide-slate-200">
            {expenses.map((exp) => (
              <li key={exp.id} className="py-2 flex items-center justify-between">
                <div>
                  <span className="font-medium text-slate-800">{exp.description}</span>
                  <div className="text-xs text-slate-500">{new Date(exp.date).toLocaleDateString()} - {(exp.amount / 100).toFixed(2)} {exp.currency}</div>
                </div>
                <Link to={`/groups/${groupId}/expenses/${exp.id}/edit`} className="text-sm text-blue-600 hover:text-blue-800">Edit</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No expenses yet.</p>
        )}
      </section>
    </div>
  );
}
