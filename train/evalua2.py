#!/usr/bin/env python3
"""Bateria de codigo (se ejecuta el codigo) y de comprension de instrucciones.
Uso: evalua2.py <codigo|comprension> <etiqueta> [via] [a:b]
via: mezclar (por defecto) | groq | groq20 | gemini | cohere | workers | or:<modelo>
"""
import json, os, re, subprocess, sys, tempfile, time

W = "https://kragea-ia.botgros12345.workers.dev"
PASE = "k7f3a91c2e5b6d84"
BASE = os.path.dirname(os.path.abspath(__file__))

def pide(msgs, via="mezclar", timeout=90):
    cab = f"X-Kragea: {PASE}.{int(time.time())//3600}"
    if via == "mezclar":
        body = {"mezclar": True, "messages": msgs, "max_tokens": 900}
    elif via in ("groq", "groq20"):
        body = {"mezclar": True, "solo": "groq", "modeloGH": "openai/gpt-oss-120b" if via == "groq" else "openai/gpt-oss-20b", "messages": msgs, "max_tokens": 900}
    elif via == "gemini":
        body = {"mezclar": True, "solo": "gemini", "messages": msgs, "max_tokens": 900}
    elif via == "cohere":
        body = {"mezclar": True, "solo": "cohere", "messages": msgs, "max_tokens": 900}
    elif via == "workers":
        body = {"mezclar": True, "solo": "workers", "messages": msgs, "max_tokens": 900}
    elif via.startswith("or:"):
        body = {"mezclar": True, "solo": "openrouter", "modeloGH": via[3:], "messages": msgs, "max_tokens": 900}
    else:
        raise SystemExit("via desconocida: " + via)
    t0 = time.time()
    out = subprocess.run(["curl", "-s", "-m", str(timeout), "-X", "POST", W, "-H", cab,
                          "-H", "Content-Type: text/plain", "--data-binary", json.dumps(body)],
                         capture_output=True, text=True).stdout
    seg = round(time.time() - t0, 2)
    try:
        return (json.loads(out).get("texto") or ""), seg
    except Exception:
        return "", seg

def saca_codigo(t):
    bloques = re.findall(r"```(?:python|py)?\s*\n(.*?)```", t or "", re.S)
    if bloques:
        return "\n\n".join(bloques)
    return t or ""

def prueba_codigo(it, codigo):
    if not codigo.strip():
        return 0, "sin codigo"
    fuente = codigo + "\n\n" + "\n".join(it["pruebas"]) + "\nprint('TODO_OK')\n"
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "t.py")
        open(p, "w").write(fuente)
        r = subprocess.run([sys.executable, p], capture_output=True, text=True, timeout=20)
    if "TODO_OK" in r.stdout:
        return 1, "pruebas ok"
    err = (r.stderr or "").strip().splitlines()
    return 0, (err[-1] if err else "sin salida")[:120]

def main(que, etiqueta, via="mezclar", rango=None):
    bat = json.load(open(os.path.join(BASE, "bateria2.json")))
    items = bat[que]
    if rango:
        a, b = [int(x) for x in rango.split(":")]
        items = items[a:b]
    filas, puntos, segs = [], 0, []
    for it in items:
        msgs = list(it.get("historial") or []) + [{"role": "user", "content": it["q"]}]
        txt, seg = pide(msgs, via)
        segs.append(seg)
        if que == "codigo":
            if "pruebas" in it:
                p, nota = prueba_codigo(it, saca_codigo(txt))
            else:
                p = 1 if any(x in (txt or "") for x in it["texto"]) else 0
                nota = (txt or "")[:80]
        else:
            low = (txt or "").lower()
            ok_todos = all(e.lower() in low for e in it["esperado"])
            ok_alguno = (not it.get("alguno")) or any(e.lower() in low for e in it["alguno"])
            p = 1 if ok_todos and ok_alguno and (txt or "").strip() else 0
            nota = (txt or "")[:100]
            if p and it.get("extra") == "corto" and len((txt or "").split(".")) > 5:
                p, nota = 0, "demasiado largo: " + nota
        puntos += p
        filas.append({"id": it["id"], "punto": p, "seg": seg, "nota": nota})
        print(f'{it["id"]:4} {"OK " if p else "FALLA"} {seg:5.1f}s  {nota[:90]}')
    total = len(items)
    res = {"bateria": que, "via": via, "etiqueta": etiqueta, "cuando": time.strftime("%Y-%m-%dT%H:%M:%S"),
           "aciertos": puntos, "total": total, "pct": round(100*puntos/total, 1),
           "seg_medio": round(sum(segs)/max(len(segs), 1), 2), "filas": filas}
    print(f"\n{que}/{via} {etiqueta}: {puntos}/{total} = {res['pct']}%  medio {res['seg_medio']}s")
    os.makedirs("/workspace/kragea-ia/data/eval", exist_ok=True)
    out = f'/workspace/kragea-ia/data/eval/{que}-{via.replace(":","_").replace("/","_")}-{etiqueta}.json'
    json.dump(res, open(out, "w"), ensure_ascii=False, indent=1)
    print("guardado", out)

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "mezclar",
         sys.argv[4] if len(sys.argv) > 4 else None)
