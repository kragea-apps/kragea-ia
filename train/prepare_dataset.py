#!/usr/bin/env python3
"""Junta las rondas de data/rounds/*.jsonl en train/train.jsonl (sin duplicados).

Uso:
    python3 train/prepare_dataset.py

Cada linea de cada ronda debe ser un JSON con la forma:
    {"messages":[{"role":"user","content":"..."},{"role":"assistant","content":"..."}]}
"""
import glob
import hashlib
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROUNDS = sorted(glob.glob(os.path.join(ROOT, "data", "rounds", "*.jsonl")))
OUT = os.path.join(ROOT, "train", "train.jsonl")


def main() -> None:
    seen = set()
    rows = []
    for path in ROUNDS:
        with open(path, encoding="utf-8") as fh:
            for n, line in enumerate(fh, 1):
                line = line.strip()
                if not line or line.startswith("//"):
                    continue
                try:
                    item = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise SystemExit(f"{path}:{n}: JSON invalido ({exc})") from exc
                msgs = item.get("messages")
                if not isinstance(msgs, list) or len(msgs) < 2:
                    raise SystemExit(f"{path}:{n}: falta 'messages' con user y assistant")
                if not any(m.get("role") == "assistant" and m.get("content") for m in msgs):
                    raise SystemExit(f"{path}:{n}: no hay respuesta del asistente")
                key = hashlib.sha1(json.dumps(msgs, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
                if key in seen:
                    continue
                seen.add(key)
                rows.append(item)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        for item in rows:
            fh.write(json.dumps(item, ensure_ascii=False) + "\n")
    print(f"rondas: {len(ROUNDS)}  ejemplos: {len(rows)}  ->  {OUT}")


if __name__ == "__main__":
    main()
