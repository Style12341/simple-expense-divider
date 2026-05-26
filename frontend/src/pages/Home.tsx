import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "react-router-dom";
import { db } from "../db/database";
import { generateId, nowISO } from "../app/device";
import { validateGroup } from "../domain/validation";
import type { Group } from "../domain/types";

function GroupList() {
  const groups = useLiveQuery(() => db.groups.filter((g) => !g.deleted_at).toArray());
  if (!groups || groups.length === 0) {
    return <p className="text-slate-500 text-center py-8">No groups yet. Create one to get started.</p>;
  }
  return (
    <ul className="space-y-2">
      {groups.map((g) => (
        <li key={g.id}>
          <Link to={`/groups/${g.id}`} className="block p-4 bg-white rounded-lg border border-slate-200 hover:border-blue-400 hover:shadow-sm transition">
            <div className="font-semibold text-slate-800">{g.name}</div>
            <div className="text-xs text-slate-500 mt-1">Created {new Date(g.created_at).toLocaleDateString()}</div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function GroupCreateForm() {
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const validationError = validateGroup(name);
    if (validationError) { setError(validationError); return; }
    setSaving(true);
    try {
      const now = nowISO();
      const group: Group = {
        id: generateId(),
        name: name.trim(),
        default_currency: currency,
        share_enabled: false,
        created_at: now,
        updated_at: now,
        sync_status: "pending",
      };
      await db.groups.put(group);
      setName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 bg-white p-4 rounded-lg border border-slate-200">
      <h2 className="font-semibold text-slate-700">Create Group</h2>
      <div>
        <label htmlFor="group-name" className="block text-sm font-medium text-slate-600 mb-1">Name</label>
        <input id="group-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bariloche Trip" className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" autoFocus />
      </div>
      <div>
        <label htmlFor="group-currency" className="block text-sm font-medium text-slate-600 mb-1">Currency</label>
        <select id="group-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent">
          <option value="USD">USD</option>
          <option value="EUR">EUR</option>
          <option value="ARS">ARS</option>
          <option value="GBP">GBP</option>
          <option value="BRL">BRL</option>
          <option value="MXN">MXN</option>
        </select>
      </div>
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <button type="submit" disabled={saving} className="w-full py-2 px-4 bg-blue-800 text-white font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 transition">
        {saving ? "Creating..." : "Create Group"}
      </button>
    </form>
  );
}

export default function Home() {
  // Initialize device identity on app launch
  useEffect(() => {
    import("../app/device").then((m) => m.getOrCreateDeviceIdentity());
  }, []);

  return (
    <div className="space-y-6">
      <GroupCreateForm />
      <GroupList />
    </div>
  );
}
