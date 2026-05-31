import { useParams, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { createPerson, deletePerson } from "../db/people-crud";
import { usePeople } from "../hooks/usePeople";
import { useState, useCallback } from "react";
import type { Person } from "../domain/types";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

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
    try {
      const person = await createPerson({
        groupId,
        name: name.trim(),
        email: email.trim() || undefined,
      });
      setName("");
      setEmail("");
      setSaving(false);
      onAdded(person);
    } catch {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {error && <p className="text-red-600 text-sm">{error}</p>}
      <div className="flex flex-col sm:flex-row gap-2 items-end">
        <div className="flex-1">
          <label className="block text-sm font-medium text-slate-600 mb-1">
            Name
          </label>
          <Input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alice"
          />
        </div>
        <div className="flex-1">
          <label className="block text-sm font-medium text-slate-600 mb-1">
            Email (optional)
          </label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alice@example.com"
          />
        </div>
        <Button
          type="submit"
          disabled={saving || !name.trim()}
        >
          {saving ? "..." : "Add"}
        </Button>
      </div>
    </form>
  );
}

export default function People() {
  const { groupId } = useParams<{ groupId: string }>();

  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);
  const people = usePeople(groupId ?? "");

  const handleDelete = useCallback(async (personId: string, name: string) => {
    if (!confirm(`Remove ${name}? Historical data is preserved.`)) return;
    await deletePerson(personId);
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
        onAdded={() => {}}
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
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => handleDelete(p.id, p.name)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
