"""API, Security, and Real Gemini Interactions API Tool-Calling Test Suite."""

from __future__ import annotations

from types import SimpleNamespace

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health_network_and_presets_endpoints():
    r_h = client.get("/api/health")
    assert r_h.status_code == 200
    h = r_h.json()
    assert h["status"] == "ok"
    assert isinstance(h["gemini_configured"], bool)
    assert h["model"] == "gemini-helium"

    r_net = client.get("/api/network")
    assert r_net.status_code == 200
    body = r_net.json()
    assert len(body["network"]["nodes"]) == 24
    assert len(body["network"]["assets"]) == 4
    assert body["system_assets"] > 6000.0
    assert len(body["vulnerability_rankings"]) == 24

    r_pre = client.get("/api/presets")
    assert r_pre.status_code == 200
    presets = r_pre.json()
    assert set(presets.keys()) == {
        "regional_duration_run",
        "core_hub_collapse",
        "hidden_midtier_domino",
    }


def test_simulate_compare_and_optimize_endpoints():
    presets = client.get("/api/presets").json()
    preset1 = presets["regional_duration_run"]

    r_sim = client.post("/api/simulate", json={"shock_spec": preset1["shock_spec"]})
    assert r_sim.status_code == 200
    sim = r_sim.json()
    assert sim["metrics"]["default_count"] >= 1
    assert sim["metrics"]["contagion_amplification_factor"] > 1.0

    r_cmp = client.post(
        "/api/compare",
        json={
            "shock_spec": preset1["shock_spec"],
            "policies": [preset1["suggested_policy"]],
        },
    )
    assert r_cmp.status_code == 200
    delta = r_cmp.json()["deltas"][0]
    assert delta["losses_prevented"] > 100.0
    assert delta["defaults_prevented"] >= 5
    assert delta["containment_roi"] > 2.0

    r_opt = client.post(
        "/api/optimize",
        json={"shock_spec": preset1["shock_spec"], "budget": 50.0},
    )
    assert r_opt.status_code == 200
    opt = r_opt.json()
    assert len(opt["deltas"]) >= 5
    assert opt["best_roi"] > 1.5
    for d in opt["deltas"]:
        assert d["public_capital_deployed"] <= 50.0 + 1e-3


def test_monte_carlo_200_runs_speed_and_var_cvar():
    presets = client.get("/api/presets").json()
    r_mc = client.post(
        "/api/monte-carlo",
        json={
            "shock_spec": presets["regional_duration_run"]["shock_spec"],
            "n_runs": 200,
            "seed": 42,
        },
    )
    assert r_mc.status_code == 200
    mc = r_mc.json()
    assert mc["n_runs"] == 200
    assert mc["cvar_99"] >= mc["var_95"] - 1e-6
    assert mc["var_95"] >= mc["mean_loss"] - 1e-6
    assert len(mc["histogram"]) == 12
    assert len(mc["node_default_probs"]) == 24
    assert mc["elapsed_ms"] < 15000.0


def test_agents_returns_honest_503_when_key_missing(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    r_h = client.get("/api/health")
    assert r_h.json()["gemini_configured"] is False

    r = client.post(
        "/api/agents/analyze",
        json={"prompt": "Simulate a 300 bps rate hike", "budget": 50.0},
    )
    assert r.status_code == 503
    assert "GEMINI_API_KEY" in r.json()["detail"]


def test_gemini_interactions_tool_loop_and_multi_turn(monkeypatch):
    """Verify the Interactions API function_call -> real Python engine -> function_result loop."""
    import google.genai as genai

    calls_seen: list[dict] = []

    class _FakeInteractions:
        def create(self, **kwargs):
            calls_seen.append(kwargs)
            # Turn 1 of initial analysis: emit two real tool calls
            if len(calls_seen) == 1:
                return SimpleNamespace(
                    id="int_turn1_tools",
                    usage=SimpleNamespace(total_tokens=420),
                    steps=[
                        SimpleNamespace(
                            type="function_call",
                            id="call_sim_1",
                            name="run_stress_simulation",
                            arguments={
                                "name": "Regional Rate & Run",
                                "shocks": [
                                    {"shock_type": "INTEREST_RATE_HIKE", "magnitude": 0.03},
                                    {
                                        "shock_type": "DEPOSIT_RUN",
                                        "target_ids": ["REG_1", "REG_2"],
                                        "magnitude": 0.40,
                                    },
                                ],
                            },
                        ),
                        SimpleNamespace(
                            type="function_call",
                            id="call_opt_1",
                            name="optimize_containment_budget",
                            arguments={
                                "shock_name": "Regional Rate & Run",
                                "shocks": [
                                    {"shock_type": "INTEREST_RATE_HIKE", "magnitude": 0.03},
                                    {
                                        "shock_type": "DEPOSIT_RUN",
                                        "target_ids": ["REG_1", "REG_2"],
                                        "magnitude": 0.40,
                                    },
                                ],
                                "budget": 50.0,
                            },
                        ),
                    ],
                    output_text=None,
                )
            # Turn 2: model receives function_results and produces grounded narrative
            if len(calls_seen) == 2:
                assert kwargs["previous_interaction_id"] == "int_turn1_tools"
                assert kwargs["input"][0]["type"] == "function_result"
                return SimpleNamespace(
                    id="int_turn1_final",
                    usage=SimpleNamespace(total_tokens=680),
                    steps=[SimpleNamespace(type="model_output")],
                    output_text="## Executive Summary\nGrounded analysis of REG_1 and REG_2 cascade.",
                )
            # Multi-turn follow-up using previous_interaction_id
            assert kwargs["previous_interaction_id"] == "int_turn1_final"
            return SimpleNamespace(
                id="int_turn2_final",
                usage=SimpleNamespace(total_tokens=310),
                steps=[SimpleNamespace(type="model_output")],
                output_text="## Follow-Up Counterfactual\nDelayed intervention at round 2 raises losses.",
            )

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            self.interactions = _FakeInteractions()

    monkeypatch.setenv("GEMINI_API_KEY", "test_valid_format_key_12345")
    monkeypatch.setattr(genai, "Client", _FakeClient)

    r1 = client.post(
        "/api/agents/analyze",
        json={"prompt": "300 bps rate hike + 40% run on REG_1 and REG_2", "budget": 50.0},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["interaction_id"] == "int_turn1_final"
    assert d1["telemetry"]["model"] == "gemini-helium"
    assert d1["telemetry"]["total_tokens"] == 1100
    assert [t["name"] for t in d1["telemetry"]["tools_called"]] == [
        "run_stress_simulation",
        "optimize_containment_budget",
    ]
    assert d1["baseline_run"]["metrics"]["default_count"] == 9
    assert d1["optimization"]["best_roi"] > 2.0
    assert len(d1["citations"]) >= 1

    # Stateful follow-up turn via previous_interaction_id
    r2 = client.post(
        "/api/agents/analyze",
        json={
            "prompt": "What if we cut budget in half and intervene at round 2?",
            "previous_interaction_id": d1["interaction_id"],
            "budget": 25.0,
        },
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["interaction_id"] == "int_turn2_final"
    assert "Follow-Up" in d2["narrative_markdown"]


def test_security_cors_and_pydantic_input_bounds():
    r_ok = client.get("/api/network", headers={"Origin": "http://localhost:5173"})
    assert r_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    r_bad = client.get("/api/network", headers={"Origin": "https://untrusted.example.com"})
    assert r_bad.headers.get("access-control-allow-origin") is None

    assert client.post("/api/monte-carlo", json={"n_runs": 50000}).status_code == 422
    assert (
        client.post(
            "/api/simulate",
            json={"shock_spec": {"name": "x", "shocks": []}, "config": {"max_rounds": 100}},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/optimize",
            json={"shock_spec": {"name": "x", "shocks": []}, "budget": -10.0},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/simulate",
            json={
                "shock_spec": {
                    "name": "bad",
                    "shocks": [{"shock_type": "DEPOSIT_RUN", "magnitude": 9.9}],
                }
            },
        ).status_code
        == 422
    )
    assert (
        client.post("/api/agents/analyze", json={"prompt": "a" * 1001, "budget": 50.0}).status_code
        == 422
    )
    assert (
        client.post("/api/agents/analyze", json={"prompt": "", "budget": 50.0}).status_code == 422
    )
    r_unk = client.post(
        "/api/simulate",
        json={
            "shock_spec": {
                "name": "Unknown Node",
                "shocks": [
                    {"shock_type": "NODE_DEFAULT", "target_ids": ["NO_SUCH_BANK"], "magnitude": 1.0}
                ],
            }
        },
    )
    assert r_unk.status_code == 422
    assert "NO_SUCH_BANK" in r_unk.json()["detail"]
