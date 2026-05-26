import { useParams } from "react-router-dom";

export default function Join() {
  const { token } = useParams<{ token: string }>();
  return <div>Join group — coming soon (token: {token})</div>;
}
