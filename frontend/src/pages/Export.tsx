import { useParams, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { useState, useEffect, useCallback } from "react";
import { computeAndSaveSettlement } from "../settlement/settlement";
import { computeBalances } from "../settlement/balances";
import type { BalanceMap, SettlementTransaction } from "../domain/types";

function formatMoneyUser(minorUnits: number, currency: string): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(minorUnits / 100);
}

export default function Export() {
  const { groupId } = useParams<{ groupId: string }>();

  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);
  const people =
    useLiveQuery(
      () =>
        db.people
          .where({ group_id: groupId ?? "" })
          .filter((p) => !p.deleted_at)
          .toArray(),
      [groupId],
    ) ?? [];
  const expenses =
    useLiveQuery(
      () =>
        db.expenses
          .where({ group_id: groupId ?? "" })
          .filter((e) => !e.deleted_at)
          .count(),
      [groupId],
    ) ?? 0;

  const [balances, setBalances] = useState<BalanceMap>({});
  const [transactions, setTransactions] = useState<SettlementTransaction[]>(
    [],
  );
  const [copied, setCopied] = useState(false);

  const peopleById = Object.fromEntries(people.map((p) => [p.id, p]));

  const refresh = useCallback(async () => {
    if (!groupId) return;
    const bals = await computeBalances(groupId);
    setBalances(bals);
    const txs = await computeAndSaveSettlement(groupId);
    setTransactions(txs);
  }, [groupId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!groupId || !group) {
    return <p className="text-slate-500">Loading...</p>;
  }

  // Generate text export
  const hasExpenses = expenses > 0;

  let textExport = "";
  if (!hasExpenses) {
    textExport = `Settlement for ${group.name}\n\nNo expenses in this group.`;
  } else {
    textExport = `Settlement for ${group.name}\n\nBalances:\n`;

    // Per-person balances per currency
    for (const [personId, currencies] of Object.entries(balances)) {
      const person = peopleById[personId];
      const name = person?.name ?? personId.slice(0, 8);
      for (const [currency, balance] of Object.entries(currencies)) {
        if (balance > 0) {
          textExport += `${name} receives ${formatMoneyUser(balance, currency)}\n`;
        } else if (balance < 0) {
          textExport += `${name} pays ${formatMoneyUser(-balance, currency)}\n`;
        }
      }
    }

    textExport += "\nTransactions:\n";
    if (transactions.length === 0) {
      textExport += "All settled!\n";
    } else {
      for (const tx of transactions) {
        const fromPerson = peopleById[tx.from_person_id];
        const toPerson = peopleById[tx.to_person_id];
        const fromName = fromPerson?.name ?? tx.from_person_id.slice(0, 8);
        const toName = toPerson?.name ?? tx.to_person_id.slice(0, 8);
        const status = tx.status === "paid" ? " [PAID]" : "";
        textExport += `${fromName} -> ${toName}: ${formatMoneyUser(tx.amount, tx.currency)}${status}\n`;
      }
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textExport);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for non-HTTPS
      const ta = document.createElement("textarea");
      ta.value = textExport;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Export</h1>
        <Link
          to={`/groups/${groupId}`}
          className="text-sm text-blue-600 hover:text-blue-800"
        >
          Back to Dashboard
        </Link>
      </div>

      <div className="flex gap-3">
        <button
          onClick={handleCopy}
          className="py-2 px-4 bg-blue-800 text-white font-medium rounded-md hover:bg-blue-700 transition"
        >
          {copied ? "Copied!" : "Copy to Clipboard"}
        </button>
        <button
          onClick={refresh}
          className="py-2 px-4 bg-slate-200 text-slate-700 font-medium rounded-md hover:bg-slate-300 transition"
        >
          Refresh
        </button>
      </div>

      <pre className="bg-white border border-slate-200 rounded-lg p-4 text-sm text-slate-800 whitespace-pre-wrap font-mono">
        {textExport}
      </pre>
    </div>
  );
}
