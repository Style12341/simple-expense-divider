import { useParams, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { getJoinInfo, joinGroup } from "../db/share-crud";
import { getDeviceId } from "../db/expense-crud";
import type { JoinInfo } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";

export default function Join() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [info, setInfo] = useState<JoinInfo | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [claimPersonId, setClaimPersonId] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    getJoinInfo(token)
      .then((data) => setInfo(data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);

  const handleJoin = async () => {
    if (!token || !displayName.trim()) return;
    setError(null);
    setJoining(true);
    try {
      const deviceId = await getDeviceId();
      await joinGroup(token, {
        display_name: displayName.trim(),
        device_id: deviceId,
        claim_person_id: claimPersonId,
      });
      navigate(info ? `/groups/${info.group_id}` : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Join failed");
    } finally {
      setJoining(false);
    }
  };

  if (loading) return <p className="text-slate-500">Loading group info...</p>;
  if (error && !info) {
    return (
      <div className="text-center py-12">
        <h1 className="text-2xl font-bold text-slate-800 mb-2">Invalid or Expired Link</h1>
        <p className="text-slate-500">{error}</p>
      </div>
    );
  }
  if (!info) return <p className="text-slate-500">Group not found.</p>;

  return (
    <div className="max-w-md mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Join {info.group_name}</h1>
        <p className="text-sm text-slate-500">Currency: {info.group_currency}</p>
      </div>

      {error && (
        <div className="text-red-600 text-sm bg-red-50 p-3 rounded-md">{error}</div>
      )}

      <div>
        <label className="block text-sm font-medium text-slate-600 mb-1">
          Your display name
        </label>
        <Input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Enter your name"
        />
      </div>

      {info.people.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-600 mb-2">
            Who are you? (optional)
          </h3>
          <div className="flex flex-wrap gap-2">
            {info.people.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  setClaimPersonId(claimPersonId === p.id ? undefined : p.id)
                }
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition border ${
                  claimPersonId === p.id
                    ? "bg-blue-100 border-blue-400 text-blue-800"
                    : "bg-white border-slate-300 text-slate-600 hover:border-slate-400"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <Button
        onClick={handleJoin}
        disabled={joining || !displayName.trim()}
        className="w-full"
      >
        {joining ? "Joining..." : "Join Group"}
      </Button>

      <p className="text-xs text-slate-400 text-center">
        By joining, you'll appear in the group as "{displayName || "..."}"
        {claimPersonId && " and claim the selected person"}.
      </p>
    </div>
  );
}
