import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "react-router-dom";
import { db } from "../db/database";
import { createGroupWithSync } from "../db/group-crud";
import { getDeviceId } from "../db/expense-crud";
import { validateGroup } from "../domain/validation";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Card, CardContent } from "../components/ui/card";

function GroupList() {
  const groups = useLiveQuery(() => db.groups.filter((g) => !g.deleted_at).toArray());
  if (!groups || groups.length === 0) {
    return <p className="text-slate-500 text-center py-8">No groups yet. Create one to get started.</p>;
  }
  return (
    <ul className="space-y-2">
      {groups.map((g) => (
        <li key={g.id}>
          <Link to={`/groups/${g.id}`}>
            <Card className="hover:border-blue-400 hover:shadow-sm transition cursor-pointer">
              <CardContent>
                <div className="font-semibold text-slate-800">{g.name}</div>
                <div className="text-xs text-slate-500 mt-1">Created {new Date(g.created_at).toLocaleDateString()}</div>
              </CardContent>
            </Card>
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
      const deviceId = await getDeviceId();
      await createGroupWithSync({
        name: name.trim(),
        defaultCurrency: currency,
        deviceId,
      });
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
        <Input id="group-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bariloche Trip" autoFocus />
      </div>
      <div>
        <label htmlFor="group-currency" className="block text-sm font-medium text-slate-600 mb-1">Currency</label>
        <select id="group-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
          <option value="USD">USD</option>
          <option value="EUR">EUR</option>
          <option value="ARS">ARS</option>
          <option value="GBP">GBP</option>
          <option value="BRL">BRL</option>
          <option value="MXN">MXN</option>
        </select>
      </div>
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <Button type="submit" disabled={saving} className="w-full">
        {saving ? "Creating..." : "Create Group"}
      </Button>
    </form>
  );
}

export default function Home() {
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
