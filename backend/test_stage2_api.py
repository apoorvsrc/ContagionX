"""Stage 2 Verification Suite: All 7 FastAPI Endpoints, Containment ROI, 200-Run Monte Carlo, and 4-Agent AI."""

from __future__ import annotations

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_network_and_presets_endpoints():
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

    # 3. POST /api/simulate
    r_sim = client.post("/api/simulate", json={"shock_spec": preset1["shock_spec"]})
    assert r_sim.status_code == 200
    sim = r_sim.json()
    assert sim["metrics"]["default_count"] >= 1
    assert sim["metrics"]["contagion_amplification_factor"] > 1.0

    # 4. POST /api/compare
    r_cmp = client.post(
        "/api/compare",
        json={
            "shock_spec": preset1["shock_spec"],
            "policies": [preset1["suggested_policy"]],
        },
    )
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()
    delta = cmp_data["deltas"][0]
    assert delta["losses_prevented"] > 100.0
    assert delta["defaults_prevented"] >= 5
    assert delta["containment_roi"] > 2.0

    # 5. POST /api/optimize
    r_opt = client.post(
        "/api/optimize",
        json={"shock_spec": preset1["shock_spec"], "budget": 50.0},
    )
    assert r_opt.status_code == 200
    opt = r_opt.json()
    assert len(opt["deltas"]) >= 5
    assert opt["best_roi"] > 2.0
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
    # Must be fast (well under 3 seconds; target ~1s)
    assert mc["elapsed_ms"] < 3000.0, f"Monte Carlo too slow: {mc['elapsed_ms']}ms"


def test_agents_analyze_nl_and_run_id_modes():
    # Mode A: Natural-language scenario prompt
    r_nl = client.post(
        "/api/agents/analyze",
        json={
            "prompt": "Simulate a 300 bps rate hike + 40% uninsured deposit run on Silicon Coast Bank and regional banks",
            "budget": 50.0,
        },
    )
    assert r_nl.status_code == 200
    nl = r_nl.json()
    assert [s["agent"] for s in nl["stages"]] == [
        "Scenario Translator",
        "Contagion Analyst",
        "Crisis Strategist",
        "Risk Auditor",
    ]
    assert len(nl["citations"]) >= 1
    assert "ContagionX Executive Crisis Briefing" in nl["briefing_markdown"]
    assert nl["sensitivity_audit"]["elasticity_multiplier"] == 1.5

    # Mode B: Analyze an existing completed run_id from in-memory NetworkStore
    run_id = nl["baseline_run"]["run_id"]
    r_id = client.post(
        "/api/agents/analyze",
        json={"run_id": run_id, "budget": 50.0},
    )
    assert r_id.status_code == 200
    by_id = r_id.json()
    assert by_id["baseline_run"]["run_id"] == run_id
    assert len(by_id["stages"]) == 4


def test_security_cors_and_pydantic_input_bounds():
    # CORS allows localhost:5173 and does not reflect untrusted origins
    r_ok = client.get("/api/network", headers={"Origin": "http://localhost:5173"})
    assert r_ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    r_bad = client.get("/api/network", headers={"Origin": "https://untrusted.example.com"})
    assert r_bad.headers.get("access-control-allow-origin") is None

    # Out-of-bounds Monte Carlo n_runs (> 1000) -> 422
    assert client.post("/api/monte-carlo", json={"n_runs": 5000}).status_code == 422

    # Out-of-bounds max_rounds (> 25) -> 422
    assert (
        client.post(
            "/api/simulate",
            json={"shock_spec": {"name": "x", "shocks": []}, "config": {"max_rounds": 100}},
        ).status_code
        == 422
    )

    # Negative budget -> 422
    assert (
        client.post(
            "/api/optimize",
            json={"shock_spec": {"name": "x", "shocks": []}, "budget": -10.0},
        ).status_code
        == 422
    )

    # Out-of-bounds shock magnitude -> 422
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

    # Oversized natural-language prompt (> 1000 chars) -> 422
    assert (
        client.post("/api/agents/analyze", json={"prompt": "a" * 1001, "budget": 50.0}).status_code
        == 422
    )

    # Empty prompt -> 422
    assert (
        client.post("/api/agents/analyze", json={"prompt": "", "budget": 50.0}).status_code == 422
    )

    # 50,000 Monte Carlo runs -> 422
    assert client.post("/api/monte-carlo", json={"n_runs": 50000}).status_code == 422

    # Unknown institution ID -> 422 (zero 500s)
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


def test_dual_mode_ai_unset_key_and_graceful_rate_limit_fallback(monkeypatch):
    # (a) GEMINI_API_KEY unset -> grounded_deterministic fallback with HTTP 200 and accurate numbers
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    r_unset = client.post(
        "/api/agents/analyze",
        json={"prompt": "300 bps rate hike and 40% run on REG_1 and REG_2", "budget": 50.0},
    )
    assert r_unset.status_code == 200
    body_unset = r_unset.json()
    assert body_unset["llm_mode"] == "grounded_deterministic"
    assert body_unset["baseline_run"]["metrics"]["total_equity_destroyed"] > 100.0
    assert body_unset["optimization"]["best_roi"] > 1.5

    # (b) GEMINI_API_KEY set but Gemini raises rate-limit/timeout -> graceful fallback with HTTP 200 (zero 500s)
    import google.genai as genai

    class _FailingModels:
        def generate_content(self, *args, **kwargs):
            raise TimeoutError("429 Resource Exhausted / Timeout")

    class _FailingClient:
        def __init__(self, *args, **kwargs):
            self.models = _FailingModels()

    monkeypatch.setenv("GEMINI_API_KEY", "test_dummy_key_for_fallback")
    monkeypatch.setattr(genai, "Client", _FailingClient)

    r_err = client.post(
        "/api/agents/analyze",
        json={"prompt": "250 bps rate hike + deposit run on Silicon Coast Bank", "budget": 50.0},
    )
    assert r_err.status_code == 200
    body_err = r_err.json()
    assert body_err["llm_mode"] == "grounded_deterministic"
    assert len(body_err["stages"]) == 4
