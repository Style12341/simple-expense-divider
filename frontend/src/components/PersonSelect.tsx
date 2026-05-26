import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";

interface PersonSelectProps {
  groupId: string;
  selectedIds: Set<string>;
  onChange: (selected: Set<string>) => void;
  label?: string;
  multiple?: boolean;
}

/** Reusable person multi-select for group people */
export function PersonSelect({
  groupId,
  selectedIds,
  onChange,
  label = "People",
  multiple = true,
}: PersonSelectProps) {
  const people =
    useLiveQuery(
      () =>
        db.people
          .where({ group_id: groupId })
          .filter((p) => !p.deleted_at)
          .toArray(),
      [groupId],
    ) ?? [];

  const toggle = (personId: string) => {
    const next = new Set(selectedIds);
    if (next.has(personId)) {
      next.delete(personId);
    } else {
      if (!multiple) {
        next.clear();
      }
      next.add(personId);
    }
    onChange(next);
  };

  return (
    <div>
      <label className="block text-sm font-medium text-slate-600 mb-1">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        {people.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => toggle(p.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
              selectedIds.has(p.id)
                ? "bg-blue-100 border-blue-400 text-blue-800"
                : "bg-white border-slate-300 text-slate-600 hover:border-slate-400"
            }`}
          >
            {p.name}
          </button>
        ))}
        {people.length === 0 && (
          <span className="text-sm text-slate-400">
            No people in group. Add people first.
          </span>
        )}
      </div>
    </div>
  );
}
