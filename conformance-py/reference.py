"""Cross-check Node's wire output with the SDK and the actual CLI models."""

import json
import os
import sys
import traceback
from importlib.metadata import version
from pathlib import Path

from evalshift.capture.span import SpanTree
from evalshift.capture.toolset import fingerprint_tools, normalize_tools
from evalshift.trace import schema
from evalshift.trace.serialize import build_capture, canonical_hash, envelope_to_dict
from evalshift_cli.captures.models import CaptureEnvelope
from evalshift_cli.traces.models import AgentTrace, TraceEventAdapter
from pydantic import ValidationError

source = json.loads(Path("conformance/SOURCE.json").read_text())
assert version("evalshift-sdk") == source["sdk_version"]
if root := os.environ.get("EVALSHIFT_REFERENCE_ROOT"):
    assert Path(schema.__file__).resolve().is_relative_to(Path(root).resolve()), (
        schema.__file__
    )
assert schema.SCHEMA_VERSION in schema.SUPPORTED_SCHEMA_VERSIONS


def validate(data):
    assert set(data) == set(schema.ENVELOPE_KEYS) == set(CaptureEnvelope.model_fields)
    assert data["schema_version"] == schema.SCHEMA_VERSION
    envelope = CaptureEnvelope.model_validate(data)
    trace = data["trace"]
    assert set(trace) == set(schema.AGENT_TRACE_FIELDS) == set(AgentTrace.model_fields)
    assert "schema_version" not in trace
    assert (
        AgentTrace.model_validate_json(envelope.trace.model_dump_json())
        == envelope.trace
    )
    for event in trace["events"]:
        model = TraceEventAdapter.validate_python(event)
        assert (
            set(event)
            == set(schema.EVENT_FIELDS[event["type"]])
            == set(type(model).model_fields)
        )
        assert set(schema.BASE_EVENT_FIELDS) <= set(event)
        if event["type"] == "guardrail":
            for verdict in schema.GUARDRAIL_VERDICTS:
                TraceEventAdapter.validate_python(dict(event, verdict=verdict))
    return envelope


def rejects(fn, obj):
    try:
        fn(obj)
    except ValidationError:
        return
    raise AssertionError("CLI accepted invalid data")


def check_files(captures):
    events = []
    for data in captures:
        envelope = validate(data)
        events.extend(envelope.trace.events)
        for role in schema.TRACE_ROLES:
            AgentTrace.model_validate(dict(data["trace"], role=role))
        rejects(AgentTrace.model_validate, dict(data["trace"], schema_version="2.1.0"))
    assert any(
        item["conversation_id"] == "thread" and item["turn_index"] == 1
        for item in captures
    )
    assert any(event.type == "error" and event.message == "failed" for event in events)
    call = next(e for e in events if e.type == "model_call" and e.requested_tool_calls)
    assert call.tools_offered == ["search"] and call.toolset_ref.startswith("sha256:")
    assert call.requested_tool_calls[0].arguments == {"q": "weather"}
    bare = call.model_dump(
        exclude={"tools_offered", "toolset_ref", "requested_tool_calls"}
    )
    old = TraceEventAdapter.validate_python(bare)
    assert old.toolset_ref is old.tools_offered is old.requested_tool_calls is None
    bare["requested_tool_calls"] = [{"name": "search"}]
    default = TraceEventAdapter.validate_python(bare).requested_tool_calls[0]
    assert default.arguments == {} and default.call_id is None
    bare["requested_tool_calls"][0]["extra"] = True
    rejects(TraceEventAdapter.validate_python, bare)


def reference(case):
    if "captures" in case:
        check_files(case["captures"])
        return {}
    value = case["value"]
    tools = normalize_tools(case["raw"])
    tree = SpanTree()
    spans = {}
    for op in case["ops"]:
        key = op["id"]
        if op["op"] == "open":
            spans[key] = tree.open_span(
                op["kind"],
                span_id=key,
                start_ts=op["ts"],
                data=op["data"],
                parent_call_id=op["parent"],
            )
        else:
            tree.close_span(spans[key], end_ts=op["ts"], **op["update"])
    envelope = build_capture(
        tree,
        suite="parity",
        agent_input=value,
        capture_id="cap_test",
        created_at="2026-06-16T12:00:00+00:00",
    )
    wire = case["actual"]["envelope"]
    validate(wire)
    if case.get("allKinds"):
        assert {event["type"] for event in wire["trace"]["events"]} == set(
            schema.EVENT_TYPES
        )
    return {
        "expected": {
            "text": json.dumps(
                value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
            ),
            "hash": canonical_hash(value),
            "tools": tools,
            "fingerprint": fingerprint_tools(tools),
            "envelope": envelope_to_dict(envelope),
        }
    }


for line in sys.stdin:
    try:
        print(json.dumps(reference(json.loads(line)), allow_nan=False))
    except Exception:
        print(json.dumps({"error": traceback.format_exc()}))
