#!/usr/bin/env python3
"""Genera una tanda de ejemplos de entrenamiento y la añade a data/rounds.

Uso:  COHERE_KEY=... python3 train/auto_ronda.py [objetivo]

- Reparte los temas entre conocimiento general, matematicas paso a paso, logica,
  seguimiento de restricciones (letra prohibida, numero de parrafos) y correccion
  de imagenes ("hazlo mas realista").
- Valida el formato de cada linea, descarta duplicados y no escribe nada a medias.
- La clave nunca va en el repositorio: se pasa por la variable COHERE_KEY.
"""
import json
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROUNDS = os.path.join(ROOT, "data", "rounds")
KEY = os.environ.get("COHERE_KEY", "")

CATEGORIAS = [
    ("matematicas con razonamiento paso a paso", 3),
    ("problemas de logica y deduccion", 3),
    ("porcentajes, fracciones y proporciones", 2),
    ("seguimiento de restricciones: pedir texto sin usar una letra concreta, o con un numero exacto de parrafos, y cumplirlo", 3),
    ("correccion de imagenes: el usuario pide un cambio sobre la imagen anterior y se describe el prompt actualizado", 2),
    ("conocimiento general util y explicaciones claras", 4),
    ("escritura y redaccion en espanol de Espana", 2),
    ("tecnologia, informatica y seguridad digital", 2),
    ("salud, habitos y vida diaria", 2),
    ("historia, geografia y cultura", 2),
]

PROMPT = """Eres un generador de datos para entrenar un asistente llamado Kraken IA.
Escribe {n} ejemplos nuevos y variados, en espanol de Espana, sobre: {tema}.
Formato: una linea JSON por ejemplo, exactamente:
{{"messages":[{{"role":"user","content":"peticion concreta"}},{{"role":"assistant","content":"respuesta correcta y bien escrita"}}]}}
Reglas: en matematicas y logica muestra el razonamiento paso a paso y termina con el resultado; en las restricciones cumplelas de verdad; sin datos personales, marcas ni precios; nunca uses la palabra gratis ni gratuito; sin texto fuera del JSON."""


def existentes():
    vistos = set()
    for nombre in os.listdir(ROUNDS):
        if not nombre.endswith(".jsonl"):
            continue
        with open(os.path.join(ROUNDS, nombre), encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    vistos.add(json.loads(line)["messages"][0]["content"].strip().lower())
                except Exception:
                    pass
    return vistos


def pide(tema, n):
    body = json.dumps({
        "model": "command-a-03-2025",
        "messages": [{"role": "user", "content": PROMPT.format(n=n, tema=tema)}],
        "max_tokens": 1600,
        "temperature": 0.95,
    }).encode()
    req = urllib.request.Request(
        "https://api.cohere.com/v2/chat",
        data=body,
        headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        j = json.load(r)
    return "".join(c.get("text", "") for c in j.get("message", {}).get("content", []))


def limpia(linea):
    linea = linea.strip().strip(",").strip()
    i = linea.find("{")
    if i < 0:
        return None
    linea = linea[i:]
    j = linea.rfind("}")
    if j > 0:
        linea = linea[: j + 1]
    try:
        it = json.loads(linea)
        m = it["messages"]
        if m[0].get("role") != "user" or m[1].get("role") != "assistant":
            return None
        q, a = m[0]["content"].strip(), m[1]["content"].strip()
    except Exception:
        return None
    if len(q) < 12 or len(a) < 50 or len(a) > 900:
        return None
    low = (q + a).lower()
    if "gratis" in low or "gratuito" in low:
        return None
    return {"messages": [{"role": "user", "content": q}, {"role": "assistant", "content": a}]}


def main():
    if not KEY:
        raise SystemExit("falta COHERE_KEY")
    objetivo = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    vistos = existentes()
    salida = os.path.join(ROUNDS, "auto-%s.jsonl" % time.strftime("%Y%m%d-%H%M"))
    total = 0
    with open(salida, "a", encoding="utf-8") as out:
        for tema, n in CATEGORIAS:
            try:
                txt = pide(tema, n)
            except Exception as exc:
                print("fallo", tema, exc, flush=True)
                continue
            for linea in txt.replace("```json", "```").split("\n"):
                item = limpia(linea)
                if not item:
                    continue
                q = item["messages"][0]["content"].lower()
                if q in vistos:
                    continue
                vistos.add(q)
                out.write(json.dumps(item, ensure_ascii=False) + "\n")
                total += 1
            out.flush()
            print("total", total, flush=True)
            if total >= objetivo:
                break
    print("FIN", total, "->", salida, flush=True)


if __name__ == "__main__":
    main()
