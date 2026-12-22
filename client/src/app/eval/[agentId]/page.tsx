/* /eval/:agentId — per-agent eval dashboard. Thin route: the view owns data and layout. */
"use client";

import { useParams } from "next/navigation";
import { AgentEvalDashboard } from "./_components/AgentEvalDashboard";

export default function AgentEvalPage() {
  const { agentId } = useParams<{ agentId: string }>();
  return <AgentEvalDashboard agentId={agentId} />;
}
