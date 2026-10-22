# -*- coding: utf-8 -*-
import json
from pathlib import Path

paths = [
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\15e98f31-db5d-4be9-9da4-698cdb11138b\15e98f31-db5d-4be9-9da4-698cdb11138b.jsonl"),
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\16b3d39b-5a69-43a1-af18-8b977dc8de3a\16b3d39b-5a69-43a1-af18-8b977dc8de3a.jsonl"),
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\83785fc1-42d3-41ee-ab78-9695d8ea17aa\83785fc1-42d3-41ee-ab78-9695d8ea17aa.jsonl"),
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\a92a5e29-7529-470a-be49-a943b6e23235\a92a5e29-7529-470a-be49-a943b6e23235.jsonl"),
]
# also subagents
for parent in [
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\15e98f31-db5d-4be9-9da4-698cdb11138b\subagents"),
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\16b3d39b-5a69-43a1-af18-8b977dc8de3a\subagents"),
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\83785fc1-42d3-41ee-ab78-9695d8ea17aa\subagents"),
    Path(r"C:\Users\Administrator\.cursor\projects\d-porject-Zt-dismantling\agent-transcripts\a92a5e29-7529-470a-be49-a943b6e23235\subagents"),
]:
    if parent.exists():
        paths.extend(sorted(parent.glob("*.jsonl")))

out_dir = Path(r"d:\porject\Zt_dismantling\tmp-recover-jdy")
out_dir.mkdir(exist_ok=True)

target = "JdyBusinessDataService.java"
ops = []
for p in paths:
    if not p.exists():
        print("missing", p)
        continue
    with p.open("r", encoding="utf-8") as f:
        for i, line in enumerate(f, 1):
            try:
                obj = json.loads(line)
            except Exception:
                continue
            msg = obj.get("message") or {}
            content = msg.get("content")
            if not content or isinstance(content, str):
                continue
            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") != "tool_use":
                    continue
                name = block.get("name")
                inp = block.get("input") or {}
                path = inp.get("path") or ""
                if target not in path:
                    continue
                if name == "StrReplace":
                    ops.append({
                        "source": str(p),
                        "line": i,
                        "name": name,
                        "old": inp.get("old_string", ""),
                        "new": inp.get("new_string", ""),
                        "replace_all": inp.get("replace_all", False),
                    })
                elif name == "Write":
                    ops.append({
                        "source": str(p),
                        "line": i,
                        "name": name,
                        "contents": inp.get("contents") or "",
                    })

print(f"Total ops: {len(ops)}")
for idx, op in enumerate(ops):
    src = Path(op["source"]).name
    print(f"--- op {idx} line={op['line']} name={op['name']} src={src} ---")
    if op["name"] == "StrReplace":
        print("OLD len", len(op["old"]), "NEW len", len(op["new"]))
        # print first method names found
        for key in [
            "downloadPaymentApplicationImages",
            "listPaymentApplicationFromDb",
            "listSettlementFromDb",
            "listPickTopPhotoFromDb",
            "listDisassemblyFromDb",
            "listComprehensiveDisassemblyFromDb",
            "listBusinessData",
        ]:
            if key in op["new"]:
                print("  contains in NEW:", key)
            if key in op["old"]:
                print("  contains in OLD:", key)
    else:
        print("Write len", len(op["contents"]))

with (out_dir / "ops.json").open("w", encoding="utf-8") as f:
    json.dump(ops, f, ensure_ascii=False, indent=2)

# Also dump each new_string that looks substantial
for idx, op in enumerate(ops):
    if op["name"] != "StrReplace":
        continue
    if len(op["new"]) < 200:
        continue
    (out_dir / f"op_{idx:03d}_new.java").write_text(op["new"], encoding="utf-8")
    (out_dir / f"op_{idx:03d}_old.java").write_text(op["old"], encoding="utf-8")

print("saved ops and substantial snippets to", out_dir)
