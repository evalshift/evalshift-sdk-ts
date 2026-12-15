"""Run the installed EvalShift CLI against the example with only provider calls stubbed."""

import json
import os
import shutil
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


def offline(event, args):
    if event == "socket.connect":
        raise RuntimeError("The example must work without network access")


sys.addaudithook(offline)
os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "True"
from evalshift_cli.cli.main import app
from evalshift_cli.evaluators.tool_models import ToolCall, ToolTrace
from evalshift_cli.models.client import ModelClient, ToolCompletionResult
from typer.testing import CliRunner

ROOT = Path(__file__).resolve().parents[1]
calls = []


async def completion(self, **kwargs):
    calls.append(kwargs["model"])
    return ToolCompletionResult(
        trace=ToolTrace(
            calls=[
                ToolCall(
                    tool_name="lookup_order",
                    arguments={"order_id": "12345"},
                    sequence_index=0,
                )
            ],
            final_text=None,
        ),
        model_id=kwargs["model"],
        input_tokens=8,
        output_tokens=4,
        cost_usd=0,
        latency_ms=1,
        raw_provider_response={},
    )


def run(*args):
    print("evalshift", *args)
    result = CliRunner().invoke(app, list(args))
    if result.exit_code:
        raise RuntimeError(result.output) from result.exception
    return result.stdout


def check(directory):
    shutil.copyfile(ROOT / "examples/evalshift.yaml", "evalshift.yaml")
    subprocess.run(["node", str(ROOT / "examples/support.mjs")], check=True)
    (capture,) = (directory / ".evalshift/captures/support").glob("cap_*.json")
    listed = json.loads(run("capture", "list", "support", "--json"))
    assert capture.stem in json.dumps(listed)
    run("capture", "promote", capture.stem, "--as", "order-status")
    golden = directory / ".evalshift/suites/support/golden.jsonl"
    assert "lookup_order" in golden.read_text()
    with patch.object(ModelClient, "complete_with_tools", completion):
        run("compare", "--suite-name", "support", "--yes")
    assert len(set(calls)) == 2, calls
    (scores,) = (directory / ".evalshift/runs").glob("*/scores.jsonl")
    rows = [json.loads(line) for line in scores.read_text().splitlines()]
    (result,) = [
        r
        for r in rows
        if r["evaluator_name"] == "order_lookup"
        and r["kind"] == "tool_selection.conformance"
    ]
    assert result["example_id"] == "order-status"
    assert result["source_score"] == result["target_score"] == 1, result
    assert (scores.parent / "report.json").is_file()
    print(f"evalshift {version('evalshift')} promoted and scored both models")


with TemporaryDirectory() as temp:
    # Do not inherit credentials, hosted state, or an external capture store.
    env = {
        "PATH": os.environ["PATH"],
        "HOME": temp,
        "EVALSHIFT_CAPTURE": "1",
        "LITELLM_LOCAL_MODEL_COST_MAP": "True",
        "GEMINI_API_KEY": "stub",
    }
    with patch.dict(os.environ, env, clear=True):
        os.chdir(temp)
        try:
            check(Path(temp))
        finally:
            os.chdir(ROOT)
