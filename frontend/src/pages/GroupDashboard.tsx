import { useParams, Link, useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { useMemo, useEffect, useRef, useState } from "react";
import type { Group } from "../domain/types";
import { computeBalances } from "../settlement/balances";
import { computeAndSaveSettlement, createManualPayment, deleteManualPayment } from "../settlement/settlement";
import { usePeople } from "../hooks/usePeople";
import { useGroup } from "../hooks/useGroup";
import { useExpenses } from "../hooks/useExpenses";
import { deleteGroup } from "../db/group-crud";
import { enableShare, disableShare } from "../db/share-crud";
import { Button, buttonVariants } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";

function BalanceSummary({ groupId }: { groupId: string }) {
  const balances = useLiveQuery(() => computeBalances(groupId), [groupId]) ?? {};
  const people = usePeople(groupId);
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);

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

function SettlementSection({ groupId }: { groupId: string }) {
  const transactions = useLiveQuery(() => db.settlement_transactions.where({ group_id: groupId }).toArray(), [groupId]) ?? [];
  const manualPayments = useLiveQuery(() => db.manual_payments.where({ group_id: groupId }).filter((p) => !p.deleted_at).toArray(), [groupId]) ?? [];
  const people = usePeople(groupId);
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);

  const handleRecordPayment = async (tx: { from_person_id: string; to_person_id: string; amount: number; currency: string }) => {
    await createManualPayment({
      groupId,
      fromPersonId: tx.from_person_id,
      toPersonId: tx.to_person_id,
      amount: tx.amount,
      currency: tx.currency,
    });
  };

  const handleDeletePayment = async (id: string) => {
    await deleteManualPayment(id, groupId);
  };

  const initialized = useRef(false);
  useEffect(() => {
    if (!initialized.current && transactions.length === 0 && manualPayments.length === 0) {
      initialized.current = true;
      computeAndSaveSettlement(groupId);
    }
  }, [groupId, transactions.length, manualPayments.length]);

  if (transactions.length === 0 && manualPayments.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-slate-500">All settled. No debts.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {manualPayments.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Recorded Payments</h3>
          <ul className="divide-y divide-slate-100 text-sm">
            {manualPayments.map((mp) => {
              const from = peopleById[mp.from_person_id];
              const to = peopleById[mp.to_person_id];
              return (
                <li key={mp.id} className="flex items-center justify-between py-1.5">
                  <span className="text-slate-600">
                    {from?.name ?? mp.from_person_id.slice(0, 8)} → {to?.name ?? mp.to_person_id.slice(0, 8)}
                    : {(mp.amount / 100).toFixed(2)} {mp.currency}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">{mp.date}</span>
                    <Button variant="ghost" size="icon-xs" onClick={() => handleDeletePayment(mp.id)}>×</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {transactions.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">To Settle</h3>
          <ul className="divide-y divide-slate-200">
            {transactions.map((tx) => {
              const from = peopleById[tx.from_person_id];
              const to = peopleById[tx.to_person_id];
              return (
                <li key={tx.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-slate-700">
                    {from?.name ?? tx.from_person_id.slice(0, 8)} → {to?.name ?? tx.to_person_id.slice(0, 8)}
                    : {(tx.amount / 100).toFixed(2)} {tx.currency}
                  </span>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => handleRecordPayment(tx)}
                  >
                    Record as paid
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function GroupHeader({ group }: { group: Group }) {
  const navigate = useNavigate();
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [shareLoading, setShareLoading] = useState(false);

  const handleDeleteGroup = async () => {
    if (!confirm(`Delete "${group.name}"? This will hide the group.`)) return;
    await deleteGroup(group.id);
    navigate("/");
  };

  const handleToggleShare = async () => {
    setShareLoading(true);
    try {
      if (group.share_enabled) {
        await disableShare(group.id);
      } else {
        const result = await enableShare(group.id);
        setShareUrl(result.share_url);
        setShareDialogOpen(true);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Share operation failed");
    } finally {
      setShareLoading(false);
    }
  };

  const copyShareLink = () => {
    navigator.clipboard.writeText(shareUrl).catch(() => {});
  };

  return (
    <>
      <div className="flex items-start justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">{group.name}</h1>
          <p className="text-sm text-slate-500">Currency: {group.default_currency}</p>
          {group.share_enabled && group.share_code && (
            <p className="text-xs text-green-600">Shared • Code: {group.share_code}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            variant={group.share_enabled ? "destructive" : "secondary"}
            size="sm"
            onClick={handleToggleShare}
            disabled={shareLoading}
          >
            {group.share_enabled ? "Disable Share" : "Share"}
          </Button>
          <Button variant="destructive" size="sm" onClick={handleDeleteGroup}>Delete Group</Button>
        </div>
      </div>

      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share Group</DialogTitle>
            <DialogDescription>
              Share this link with others to invite them to the group.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input
              type="text"
              readOnly
              value={shareUrl}
              className="flex-1 text-sm"
            />
            <Button variant="secondary" size="sm" onClick={copyShareLink}>
              Copy
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setShareDialogOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function QuickActions({ groupId }: { groupId: string }) {
  return (
    <div className="grid grid-cols-3 gap-2 mb-6">
      <Link to={`/groups/${groupId}/expenses/new`} className={buttonVariants({ className: "py-3 h-auto" })}>Add Expense</Link>
      <Link to={`/groups/${groupId}/people`} className={buttonVariants({ variant: "secondary", className: "py-3 h-auto" })}>People</Link>
      <Link to={`/groups/${groupId}/export`} className={buttonVariants({ variant: "secondary", className: "py-3 h-auto" })}>Export</Link>
    </div>
  );
}

export default function GroupDashboard() {
  const { groupId } = useParams<{ groupId: string }>();
  const group = useGroup(groupId ?? "");
  const expenses = useExpenses(groupId ?? "");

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
