import { useParams, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { useState, useEffect, useCallback, useMemo } from "react";
import { computeAndSaveSettlement } from "../settlement/settlement";
import { computeBalances } from "../settlement/balances";
import type { BalanceMap, SettlementTransaction } from "../domain/types";
import { usePeople } from "../hooks/usePeople";
import { useGroup } from "../hooks/useGroup";
import { formatMoney } from "../lib/money";
import { Button } from "../components/ui/button";

type ExportFormat = "text" | "json" | "csv";

export default function Export() {
  const { groupId } = useParams<{ groupId: string }>();

  const group = useGroup(groupId ?? "");
  const people = usePeople(groupId ?? "");
  const expensesCount =
    useLiveQuery(
      () =>
        db.expenses
          .where({ group_id: groupId ?? "" })
          .filter((e) => !e.deleted_at)
          .count(),
      [groupId],
    ) ?? 0;

  const [balances, setBalances] = useState<BalanceMap>({});
  const [transactions, setTransactions] = useState<SettlementTransaction[]>([]);
  const [copied, setCopied] = useState(false);
  const [format, setFormat] = useState<ExportFormat>("text");

  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);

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

  const hasExpenses = expensesCount > 0;

  const exportContent = useMemo(() => {
    if (!hasExpenses) return { text: `Settlement for ${group.name}\n\nNo expenses in this group.`, json: "[]", csv: "From,To,Amount,Currency\n" };

    if (format === "json") {
      const data = {
        group: { name: group.name, currency: group.default_currency },
        balances: Object.entries(balances).flatMap(([personId, currencies]) =>
          Object.entries(currencies).map(([currency, balance]) => ({
            person: peopleById[personId]?.name ?? personId.slice(0, 8),
            person_id: personId,
            currency,
            balance,
          }))
        ),
        transactions: transactions.map((tx) => ({
          from: peopleById[tx.from_person_id]?.name ?? tx.from_person_id.slice(0, 8),
          from_person_id: tx.from_person_id,
          to: peopleById[tx.to_person_id]?.name ?? tx.to_person_id.slice(0, 8),
          to_person_id: tx.to_person_id,
          amount: tx.amount,
          currency: tx.currency,
        })),
      };
      return { text: JSON.stringify(data, null, 2), json: JSON.stringify(data), csv: "" };
    }

    if (format === "csv") {
      let csv = "From,To,Amount (minor units),Currency\n";
      for (const tx of transactions) {
        const fromName = peopleById[tx.from_person_id]?.name ?? tx.from_person_id.slice(0, 8);
        const toName = peopleById[tx.to_person_id]?.name ?? tx.to_person_id.slice(0, 8);
        csv += `"${fromName}","${toName}",${tx.amount},${tx.currency}\n`;
      }
      // Also add balance summary
      csv += "\nPerson,Currency,Balance (minor units)\n";
      for (const [personId, currencies] of Object.entries(balances)) {
        const name = peopleById[personId]?.name ?? personId.slice(0, 8);
        for (const [currency, balance] of Object.entries(currencies)) {
          if (balance !== 0) {
            csv += `"${name}",${currency},${balance}\n`;
          }
        }
      }
      return { text: csv, json: "[]", csv };
    }

    // text format
    let text = `Settlement for ${group.name}\n\nBalances:\n`;
    for (const [personId, currencies] of Object.entries(balances)) {
      const person = peopleById[personId];
      const name = person?.name ?? personId.slice(0, 8);
      for (const [currency, balance] of Object.entries(currencies)) {
        if (balance > 0) text += `${name} receives ${formatMoney(balance, currency)}\n`;
        else if (balance < 0) text += `${name} pays ${formatMoney(-balance, currency)}\n`;
      }
    }
    text += "\nTransactions:\n";
    if (transactions.length === 0) {
      text += "All settled!\n";
    } else {
      for (const tx of transactions) {
        const fromName = peopleById[tx.from_person_id]?.name ?? tx.from_person_id.slice(0, 8);
        const toName = peopleById[tx.to_person_id]?.name ?? tx.to_person_id.slice(0, 8);
        text += `${fromName} -> ${toName}: ${formatMoney(tx.amount, tx.currency)}\n`;
      }
    }
    return { text, json: "[]", csv: "" };
  }, [format, balances, transactions, peopleById, group, hasExpenses]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportContent.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = exportContent.text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([exportContent.text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `settlement-${group.name.replace(/\s+/g, "-").toLowerCase()}.${format === "csv" ? "csv" : format === "json" ? "json" : "txt"}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h1 className="text-2xl font-bold text-slate-800">Export</h1>
        <Link to={`/groups/${groupId}`} className="text-sm text-blue-600 hover:text-blue-800">
          Back to Dashboard
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-input overflow-hidden">
          {(["text", "json", "csv"] as ExportFormat[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={`px-3 py-1.5 text-sm font-medium min-h-[44px] transition-colors ${
                format === f
                  ? "bg-primary text-primary-foreground"
                  : "bg-transparent hover:bg-muted"
              }`}
            >
              {f.toUpperCase()}
            </button>
          ))}
        </div>
        <Button onClick={handleCopy}>{copied ? "Copied!" : "Copy"}</Button>
        <Button variant="secondary" onClick={handleDownload}>Download</Button>
        <Button variant="outline" size="sm" onClick={refresh}>Refresh</Button>
      </div>

      <pre className="bg-white border border-slate-200 rounded-lg p-4 text-sm text-slate-800 whitespace-pre-wrap font-mono max-h-[60vh] overflow-auto">
        {exportContent.text}
      </pre>
    </div>
  );
}
