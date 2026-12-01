import React from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Navigation,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { AgentFinding, ResponseRecommendation } from '../types/disaster';

interface AgenticResponseViewProps {
  agents: AgentFinding[];
  recommendations: ResponseRecommendation[];
  onRunAgents: () => Promise<void>;
  isRunning: boolean;
  errorMsg: string | null;
}

export const AgenticResponseView: React.FC<AgenticResponseViewProps> = ({
  agents,
  recommendations,
  onRunAgents,
  isRunning,
  errorMsg,
}) => {
  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#1E2738] bg-[#111622] rounded-lg px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Multi-Agent AI Coordination & Resource Deployment
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Specialized agents synthesize precursor telemetry, UAV vision detections, georeferencing, and road accessibility
          </p>
        </div>
        <button
          onClick={onRunAgents}
          disabled={isRunning}
          className="px-4 py-2 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin' : ''}`} />
          {isRunning ? 'Coordinating Agents...' : 'Re-Run Agentic Pipeline'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded border border-rose-500/40 bg-rose-950/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* 5 Specialized Agent Stages */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {agents.map((agent, idx) => (
          <div
            key={agent.agentId}
            className="border border-[#1E2738] bg-[#111622] rounded-lg p-4 flex flex-col justify-between space-y-3"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono text-slate-400">
                <span>0{idx + 1}. Agent</span>
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  {agent.status}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Bot className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-100 leading-snug">
                    {agent.agentName}
                  </h3>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {agent.role}
                  </div>
                </div>
              </div>
              <p className="text-xs font-medium text-cyan-300 leading-snug pt-1">
                {agent.headline}
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                {agent.rationale}
              </p>
            </div>

            <div className="pt-2 border-t border-[#1E2738] text-[11px] font-mono text-slate-300 space-y-1">
              {agent.keyMetrics.map((m, i) => (
                <div key={i} className="truncate">
                  · {m}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Explainable Resource Allocation & Dispatch Table */}
      <div className="border border-[#1E2738] bg-[#111622] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2738] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Truck className="w-4 h-4 text-amber-400" />
            Explainable Emergency Response & Dispatch Plan
          </h3>
          <span className="text-xs font-mono text-slate-400">
            Ranked by life-safety urgency & corridor access
          </span>
        </div>

        <div className="divide-y divide-[#1E2738]">
          {recommendations.map((rec) => (
            <div
              key={rec.priority}
              className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
            >
              <div className="lg:col-span-4 space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="text-cyan-400 font-semibold">
                    Priority #{rec.priority}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span
                    className={
                      rec.urgency === 'Immediate'
                        ? 'text-rose-400 font-semibold'
                        : rec.urgency === 'High'
                        ? 'text-amber-400 font-semibold'
                        : 'text-cyan-300'
                    }
                  >
                    {rec.urgency}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-100">
                  {rec.sectorName}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed pt-1">
                  {rec.explainableReason}
                </p>
              </div>

              <div className="lg:col-span-4 space-y-1.5 text-xs">
                <div className="text-slate-400 font-medium flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                  Accessible Dispatch Route ({rec.accessibility})
                </div>
                <div className="font-mono text-slate-200 bg-[#0B0E14] border border-[#1E2738] rounded p-2.5">
                  {rec.recommendedRoute}
                </div>
              </div>

              <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col justify-between gap-2 text-xs">
                <div>
                  <div className="text-slate-400 font-medium mb-1">
                    Assigned Units & Equipment
                  </div>
                  <div className="text-slate-200 font-mono">
                    {rec.assignedResources.join(' · ')}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 font-mono text-amber-400 pt-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Estimated Arrival: {rec.etaMinutes} min</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
