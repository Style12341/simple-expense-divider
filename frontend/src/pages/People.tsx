import { useParams, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { generateId, nowISO } from "../app/device";
import { useState, useCallback } from "react";
import type { Person } from "../domain/types";

function PersonAddForm({
  groupId,
  onAdded,
}: {
  groupId: string;
  onAdded: (person: Person) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    const now = nowISO();
    const person: Person = {
      id: generateId(),
      group_id: groupId,
      name: name.trim(),
      email: email.trim() || undefined,
      claim_status: "unclaimed",
      created_at: now,
      updated_at: now,
      sync_status: "pending",
    };
    await db.people.put(person);
    setName("");
    setEmail("");
    setSaving(false);
    onAdded(person);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <div className="flex flex-col sm:flex-row gap-2 items-end">
        <div className="flex-1">
          <label className="block text-sm font-medium text-slate-600 mb-1">
            Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alice"
            className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
        <div className="flex-1">
          <label className="block text-sm font-medium text-slate-600 mb-1">
            Email (optional)
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alice@example.com"
            className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="py-2 px-4 bg-blue-800 text-white font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 transition min-w-20"
        >
          {saving ? "..." : "Add"}
        </button>
      </div>
    </form>
  );
}

export default function People() {
  const { groupId } = useParams<{ groupId: string }>();
  const [added, setAdded] = useState(0);

  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);

  const people =
    useLiveQuery(
      () =>
        db.people
          .where({ group_id: groupId ?? "" })
          .filter((p) => !p.deleted_at)
          .toArray(),
      [groupId, added],
    ) ?? [];

  const handleDelete = useCallback(async (person: Person) => {
    if (!confirm(`Remove ${person.name}? Historical data is preserved.`)) return;
    await db.people.update(person.id, {
      deleted_at: nowISO(),
      updated_at: nowISO(),
    });
    setAdded((n) => n + 1);
  }, []);

  if (!groupId || !group) {
    return <p className="text-slate-500">Loading...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">
          People - {group.name}
        </h1>
        <Link
          to={`/groups/${groupId}`}
          className="text-sm text-blue-600 hover:text-blue-800"
        >
          Back to Dashboard
        </Link>
      </div>

      <PersonAddForm
        groupId={groupId}
        onAdded={() => setAdded((n) => n + 1)}
      />

      <section>
        <h2 className="text-lg font-semibold text-slate-700 mb-2">
          Members ({people.length})
        </h2>
        {people.length === 0 ? (
          <p className="text-slate-500 text-sm">No people yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {people.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between py-3"
              >
                <div>
                  <span className="font-medium text-slate-800">{p.name}</span>
                  {p.email && (
                    <span className="text-xs text-slate-500 ml-2">
                      {p.email}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => handleDelete(p)}
                  className="text-sm text-red-600 hover:text-red-800 transition"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
