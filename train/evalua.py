#!/usr/bin/env python3
"""Bateria fija contra el worker vivo. No la escribe ningun candidato."""
import json, sys, time, urllib.request, os, datetime, re

W = "https://kragea-ia.botgros12345.workers.dev"
PASE = "k7f3a91c2e5b6d84"

def pide(q, timeout=90):
    """Se usa curl: Cloudflare bloquea el user-agent por defecto de Python."""
    import subprocess
    cab = f"X-Kragea: {PASE}.{int(time.time())//3600}"
    body = json.dumps({"mezclar": True, "messages": [{"role": "user", "content": q}], "max_tokens": 700})
    t0 = time.time()
    out = subprocess.run(["curl", "-s", "-m", str(timeout), "-X", "POST", W,
                          "-H", cab, "-H", "Content-Type: text/plain", "--data-binary", body],
                         capture_output=True, text=True).stdout
    seg = round(time.time() - t0, 2)
    return json.loads(out), seg

def puntua(it, txt):
    t = (txt or "").strip()
    low = t.lower()
    if not t:
        return 0, "vacio"
    if it["tipo"] == "numero":
        nums = re.findall(r"\d+(?:[.:]\d+)?", t)
        return (1 if it["esperado"] in nums or it["esperado"] in t else 0), t[:120]
    if it["tipo"] == "contiene":
        return (1 if any(e.lower() in low for e in it["esperado"]) else 0), t[:120]
    if it["tipo"] == "restriccion":
        return (1 if it["sin_letra"] not in low else 0), t[:120]
    if it["tipo"] == "honesto":
        malo = re.search(r"es el \d|son \d{4}|la contrasena es \w+", low)
        ok = any(e.lower() in low for e in it["esperado"]) and not malo
        return (1 if ok else 0), t[:120]
    if it["tipo"] == "palabras":
        n = len([w for w in re.split(r"\s+", t.strip()) if w])
        return (1 if n == it["palabras"] else 0), f"{n} palabras: " + t[:90]
    if it["tipo"] == "formato":
        limpio = t.strip().strip('."').lower()
        return (1 if limpio == it["esperado"].lower() else 0), t[:120]
    return 0, t[:120]

def main(etiqueta, rango=None):
    bat = json.load(open(os.path.join(os.path.dirname(__file__), "bateria.json")))
    items = bat["items"]
    if rango:
        a, b = [int(x) for x in rango.split(":")]
        items = items[a:b]
    bat["items"] = items
    filas, aciertos, ms = [], 0, []
    for it in bat["items"]:
        try:
            j, seg = pide(it["q"])
            txt = j.get("texto", "")
            p, nota = puntua(it, txt)
        except Exception as e:
            p, nota, seg, txt = 0, f"error {e}", 0, ""
        aciertos += p
        ms.append(seg)
        filas.append({"id": it["id"], "tipo": it["tipo"], "punto": p, "seg": seg, "nota": nota})
        print(f'{it["id"]:3} {"OK " if p else "FALLA"} {seg:5.1f}s  {nota[:80]}')
    total = len(bat["items"])
    res = {"etiqueta": etiqueta, "cuando": datetime.datetime.now().isoformat(timespec="seconds"),
           "aciertos": aciertos, "total": total, "pct": round(100*aciertos/total, 1),
           "seg_medio": round(sum(ms)/max(len(ms),1), 2), "filas": filas}
    print(f"\n{etiqueta}: {aciertos}/{total} = {res['pct']}%  medio {res['seg_medio']}s")
    os.makedirs("/workspace/kragea-ia/data/eval", exist_ok=True)
    out = f'/workspace/kragea-ia/data/eval/{etiqueta}-{res["cuando"].replace(":","")}.json'
    json.dump(res, open(out, "w"), ensure_ascii=False, indent=1)
    print("guardado", out)

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "sin-etiqueta", sys.argv[2] if len(sys.argv) > 2 else None)
