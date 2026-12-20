import type {
  AgentAnalysisResponse,
  CompareResponse,
  HealthResponse,
  InterventionSpec,
  MonteCarloResponse,
  NetworkPayload,
  PresetEntry,
  RunResult,
  ShockSpec,
} from "./types";

// Relative /api base URL by default (Vite dev proxy forwards /api -> :8000; Cloud Run serves same-origin)
const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) detail = body.detail;
    } catch {
      const txt = await res.text();
      if (txt) detail = txt;
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<HealthResponse>("/api/health"),

  getNetwork: () => req<NetworkPayload>("/api/network"),

  getPresets: () => req<Record<string, PresetEntry>>("/api/presets"),

  simulate: (shock_spec: ShockSpec, intervention_spec?: InterventionSpec | null) =>
    req<RunResult>("/api/simulate", {
      method: "POST",
      body: JSON.stringify({ shock_spec, intervention_spec: intervention_spec ?? null }),
    }),

  compare: (shock_spec: ShockSpec, policies: InterventionSpec[]) =>
    req<CompareResponse>("/api/compare", {
      method: "POST",
      body: JSON.stringify({ shock_spec, policies }),
    }),

  optimize: (shock_spec: ShockSpec, budget = 50) =>
    req<CompareResponse>("/api/optimize", {
      method: "POST",
      body: JSON.stringify({ shock_spec, budget }),
    }),

  monteCarlo: (shock_spec?: ShockSpec | null, n_runs = 200, seed = 42) =>
    req<MonteCarloResponse>("/api/monte-carlo", {
      method: "POST",
      body: JSON.stringify({ shock_spec: shock_spec ?? null, n_runs, seed }),
    }),

  analyzeAgents: (params: {
    prompt?: string;
    run_id?: string;
    previous_interaction_id?: string;
    budget?: number;
  }) =>
    req<AgentAnalysisResponse>("/api/agents/analyze", {
      method: "POST",
      body: JSON.stringify(params),
    }),
};
