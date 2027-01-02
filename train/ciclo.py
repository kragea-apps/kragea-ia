#!/usr/bin/env python3
"""Ciclo automatico de modelos de Kraken IA.

Hace solo, sin que nadie lo empuje:
  1. Barre los modelos gratis de cada proveedor (Groq, OpenRouter, UnoRouter, Workers AI).
  2. Prueba cada candidato con una pregunta real: el que responde, entra.
  3. Mide a los que responden con una bateria fija e independiente (acierto + latencia + rarezas).
  4. Ordena la cadena de respaldo por medida (mejor primero, los de emojis al final).
  5. Escribe el bloque RESPALDOS del worker, despliega y verifica en la app viva.
  6. Si la mezcla empeora respecto a la linea base, revierte sola.
  7. Propone subir a la mezcla clasica los que superan a las patas de siempre.

Se ejecuta en dos fases para que cada una quepa en una tanda corta de trabajo:
  python3 train/ciclo.py --fase medir      # barre, prueba, mide, ordena y reescribe el bloque
  python3 train/ciclo.py --fase publicar   # despliega, verifica, revierte si empeora, apunta y sube
  python3 train/ciclo.py                   # las dos fases seguidas

Guardas: bateria fija e independiente, nada de chats reales en los datos, rollback automatico,
comprobacion de datos personales antes de desplegar y tope de modelos en la cadena.
"""
import base64
import concurrent.futures
import datetime
import importlib.util
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(BASE)
W = "https://kragea-ia.botgros12345.workers.dev"
PASE = "k7f3a91c2e5b6d84"
APP = "https://kragea-apps.github.io/kragea-ia/"
WORKER = os.path.join(RAIZ, "worker.js")
NEXT = os.path.join(RAIZ, "NEXT.md")
EVAL = os.path.join(RAIZ, "data", "eval")
ESTADO = os.path.join(EVAL, "ciclo-estado.json")
INFORME = os.path.join(EVAL, "ciclo-ultimo.json")
LINEA_BASE = os.path.join(EVAL, "linea-base.json")
PROPUESTAS = os.path.join(EVAL, "propuestas.json")

CLASICAS = [
    "nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "openai/gpt-oss-120b", "openai/gpt-oss-20b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "nvidia/nemotron-3.5-lightning:free", "z-ai/glm-5.3:free", "command-a-03-2025",
    # ascendidos a la mezcla clasica: ya no son candidatos ni se proponen otra vez
    "@cf/qwen/qwen2.5-coder-32b-instruct", "@cf/mistralai/mistral-small-3.1-24b-instruct",
]
NO_CHAT = re.compile(r"whisper|orpheus|guard|lyria|embed|tts|moderation|toolcall|albedo|pony|sdxl|stable-diffusion|flux|dall|midjourney|anything-v|absolute|beam|upscal|image|video|suno|music", re.I)
EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF]")
PERSONALES = ["Alvaro", "Bolivar", "Hernandez", "678914230"]
TOPE_POR_PROVEEDOR = 8
TOPE_CADENA = 12
TOPE_MEDIR = 8
TOPE_SONDEO = 20
MUESTRA_IDS = ["a01", "a05", "l01", "f01", "r01", "c01"]   # 6 casos: medir no debe comerse la cuota del dia


def ahora():
    return datetime.datetime.now().isoformat(timespec="seconds")


def cab():
    return "X-Kragea: %s.%d" % (PASE, int(time.time() // 3600))


def post(body, timeout=45):
    out = subprocess.run(["curl", "-s", "-m", str(timeout), "-X", "POST", W, "-H", cab(),
                          "-H", "Content-Type: text/plain", "--data-binary", json.dumps(body)],
                         capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except Exception:
        return {"_error": out[:200]}


def get_json(url, timeout=30):
    out = subprocess.run(["curl", "-s", "-m", str(timeout), url], capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except Exception:
        return {}


def cargar_evalua():
    spec = importlib.util.spec_from_file_location("evalua", os.path.join(BASE, "evalua.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


EV = cargar_evalua()
BATERIA = json.load(open(os.path.join(BASE, "bateria.json")))["items"]
MUESTRA = [it for it in BATERIA if it["id"] in MUESTRA_IDS]


# ---------------------------------------------------------------- descubrir
def cand_groq():
    j = post({"mezclar": True, "solo": "groq-modelos"}, 30)
    return [m for m in j.get("ids", []) if not NO_CHAT.search(m)]


def cand_openrouter():
    j = get_json("https://openrouter.ai/api/v1/models")
    out = []
    for m in j.get("data", []):
        p = m.get("pricing", {})
        try:
            if float(p.get("prompt", 1)) == 0 and float(p.get("completion", 1)) == 0 and not NO_CHAT.search(m["id"]):
                out.append(m["id"])
        except Exception:
            pass
    return out


def cand_unorouter():
    j = post({"mezclar": True, "solo": "unorouter-modelos"}, 30)
    return [m for m in j.get("ids", []) if ":free" in m and not NO_CHAT.search(m)]


def cand_workers():
    return ["@cf/mistralai/mistral-small-3.1-24b-instruct", "@cf/qwen/qwen2.5-coder-32b-instruct"]


def descubrir():
    cands = []
    for via, fn in (("groq", cand_groq), ("openrouter", cand_openrouter),
                    ("unorouter", cand_unorouter), ("workers", cand_workers)):
        try:
            for m in fn():
                if m not in CLASICAS:
                    cands.append({"via": via, "modelo": m})
        except Exception as e:
            print("  aviso: no se pudo listar %s (%s)" % (via, e))
    por_via = {}
    for c in cands:
        por_via.setdefault(c["via"], []).append(c)
    cands = []
    for via, lista in por_via.items():
        cands.extend(lista[:TOPE_POR_PROVEEDOR])
    vistos, limpio = set(), []
    for c in cands:
        k = (c["via"], c["modelo"])
        if k not in vistos:
            vistos.add(k)
            limpio.append(c)
    return limpio


# ---------------------------------------------------------------- probar y medir
def pedir(via, modelo, pregunta, timeout=45):
    return post({"mezclar": True, "solo": via, "modeloGH": modelo,
                 "messages": [{"role": "user", "content": pregunta}], "max_tokens": 300}, timeout)


def probar(c):
    t0 = time.time()
    j = pedir(c["via"], c["modelo"], "¿Qué es la fotosíntesis? Dos frases.", TOPE_SONDEO)
    ms = j.get("ms") or int((time.time() - t0) * 1000)
    txt = (j.get("texto") or "").strip()
    return {"responde": bool(txt), "ms": ms, "largo": len(txt),
            "emojis": bool(EMOJI.search(txt)), "muestra": txt[:120]}


def medir(c):
    puntos, segs = 0, []
    for it in MUESTRA:
        t0 = time.time()
        j = pedir(c["via"], c["modelo"], it["q"])
        seg = time.time() - t0
        try:
            p, _ = EV.puntua(it, j.get("texto") or "")
        except Exception:
            p = 0
        puntos += p
        segs.append(seg)
    total = len(MUESTRA)
    return {"pct": round(100.0 * puntos / total, 1), "aciertos": puntos, "total": total,
            "seg_medio": round(sum(segs) / max(len(segs), 1), 2)}


# ---------------------------------------------------------------- cadena
def leer_cadena():
    s = open(WORKER, encoding="utf-8").read()
    m = re.search(r"/\* RESPALDOS-INICIO.*?\*/\s*const RESPALDOS = \[(.*?)\];", s, re.S)
    if not m:
        raise SystemExit("no encuentro el bloque RESPALDOS en worker.js")
    return [{"via": a, "modelo": b} for a, b in
            re.findall(r'\{\s*via:\s*"([^"]+)",\s*modelo:\s*"([^"]+)"\s*\}', m.group(1))]


def escribir_cadena(cadena):
    s = open(WORKER, encoding="utf-8").read()
    lineas = ",\n".join('        { via: "%s", modelo: "%s" }' % (c["via"], c["modelo"]) for c in cadena)
    nuevo = ('/* RESPALDOS-INICIO (bloque generado por train/ciclo.py: no editar a mano) */\n'
             '      const RESPALDOS = [\n' + lineas + '\n      ];\n      /* RESPALDOS-FIN */')
    s2 = re.sub(r"/\* RESPALDOS-INICIO.*?/\* RESPALDOS-FIN \*/", nuevo, s, flags=re.S)
    if s2 != s:
        open(WORKER, "w", encoding="utf-8").write(s2)
        return True
    return False


def leer_promovidos():
    s = open(WORKER, encoding="utf-8").read()
    m = re.search(r"/\* PROMOVIDOS-INICIO.*?const PROMOVIDOS = \[(.*?)\];", s, re.S)
    if not m:
        return []
    return [{"via": a, "modelo": b} for a, b in
            re.findall(r'\{\s*via:\s*"([^"]+)",\s*modelo:\s*"([^"]+)"\s*\}', m.group(1))]


def escribir_promovidos(lista):
    s = open(WORKER, encoding="utf-8").read()
    lineas = ",\n".join('        { via: "%s", modelo: "%s" }' % (c["via"], c["modelo"]) for c in lista)
    nuevo = ('/* PROMOVIDOS-INICIO (bloque generado por train/ciclo.py: modelos que se han ganado\n'
             '         entrar en la mezcla clasica midiendo mejor que los que ya estaban; no editar a mano) */\n'
             '      const PROMOVIDOS = [\n' + lineas + '\n      ];\n      /* PROMOVIDOS-FIN */')
    s2 = re.sub(r"/\* PROMOVIDOS-INICIO.*?/\* PROMOVIDOS-FIN \*/", nuevo, s, flags=re.S)
    if s2 != s:
        open(WORKER, "w", encoding="utf-8").write(s2)
        return True
    return False


def ordenar(cadena, medidas):
    def clave(c):
        m = medidas.get((c["via"], c["modelo"]), {})
        medido = 1 if m.get("pct") is not None and "pct" in m else 0
        return (1 if m.get("emojis") else 0, -medido, -m.get("pct", 0), m.get("seg_medio", 999), c["modelo"])
    return sorted(cadena, key=clave)


# ---------------------------------------------------------------- produccion
def desplegar():
    env = dict(os.environ)
    env.pop("CLOUDFLARE_API_KEY", None)
    env.pop("CLOUDFLARE_EMAIL", None)
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    if not token:
        try:
            token = open("/workspace/.cf-token").read().strip()
        except Exception:
            token = ""
    if not token:
        return {"ok": False, "version": "", "salida": "sin token de Cloudflare"}
    env["CLOUDFLARE_API_TOKEN"] = token
    r = subprocess.run(["npx", "wrangler", "deploy"], cwd=RAIZ, capture_output=True, text=True, env=env, timeout=180)
    salida = (r.stdout or "") + (r.stderr or "")
    m = re.search(r"Current Version ID:\s*([0-9a-f-]+)", salida)
    return {"ok": r.returncode == 0, "version": m.group(1) if m else "", "salida": salida[-300:]}


def comprobar_privacidad():
    s = open(WORKER, encoding="utf-8").read()
    return [p for p in PERSONALES if p in s]


def bateria_general(n=8):
    aciertos, segs = 0, []
    for it in BATERIA[:n]:
        t0 = time.time()
        j = post({"mezclar": True, "messages": [{"role": "user", "content": it["q"]}], "max_tokens": 700}, 90)
        seg = time.time() - t0
        try:
            p, _ = EV.puntua(it, j.get("texto") or "")
        except Exception:
            p = 0
        aciertos += p
        segs.append(seg)
    return {"aciertos": aciertos, "total": n, "pct": round(100.0 * aciertos / n, 1),
            "seg_medio": round(sum(segs) / max(len(segs), 1), 2)}


def app_viva():
    pagina = subprocess.run(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "25", APP],
                            capture_output=True, text=True).stdout.strip()
    j = post({"mezclar": True, "messages": [{"role": "user", "content": "¿Qué es la fotosíntesis? Dos frases."}],
              "max_tokens": 300}, 90)
    txt = (j.get("texto") or "").strip()
    return {"http": pagina, "contesta": bool(txt), "muestra": txt[:160], "partes": j.get("partes")}


def linea_base_leer():
    try:
        return json.load(open(LINEA_BASE))
    except Exception:
        return {"pct": 0, "version": ""}


def commit_github(rutas, mensaje):
    tok = open("/workspace/.github-token").read().strip()
    hecho = []
    for f in rutas:
        rel = os.path.relpath(f, RAIZ)
        url = "https://api.github.com/repos/kragea-apps/kragea-ia/contents/" + rel
        try:
            cur = urllib.request.urlopen(urllib.request.Request(
                url, headers={"Authorization": "Bearer " + tok, "Accept": "application/vnd.github+json"}), timeout=30)
            sha = json.load(cur).get("sha", "")
        except Exception:
            sha = ""
        body = {"message": mensaje, "content": base64.b64encode(open(f, "rb").read()).decode()}
        if sha:
            body["sha"] = sha
        req = urllib.request.Request(url, data=json.dumps(body).encode(), method="PUT",
                                     headers={"Authorization": "Bearer " + tok,
                                              "Accept": "application/vnd.github+json",
                                              "Content-Type": "application/json"})
        try:
            j = json.load(urllib.request.urlopen(req, timeout=40))
            hecho.append((rel, j["commit"]["sha"][:8]))
        except Exception as e:
            hecho.append((rel, "FALLO " + str(e)[:80]))
    return hecho


def anotar_next(texto):
    with open(NEXT, "a", encoding="utf-8") as f:
        f.write("\n\n" + texto + "\n")


# ---------------------------------------------------------------- fases
def fase_medir(forzar=False):
    ok, motivo = puede_medir(forzar)
    if not ok:
        print("no se mide:", motivo)
        return {"saltado": motivo}
    os.makedirs(EVAL, exist_ok=True)
    cadena = leer_cadena()
    actuales = {(c["via"], c["modelo"]) for c in cadena}
    print("1) Cadena actual: %d · descubriendo candidatos" % len(cadena))
    cands = descubrir()
    print("   candidatos gratis a probar: %d" % len(cands))

    print("2) Prueba: quien responde, entra")
    medidas, nuevos = {}, []

    def sondea(c):
        try:
            return c, probar(c)
        except Exception:
            return c, {"responde": False, "ms": 0, "emojis": False, "muestra": ""}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for c, p in ex.map(sondea, cands):
            clave = (c["via"], c["modelo"])
            if p["responde"]:
                medidas[clave] = p
                if clave not in actuales:
                    nuevos.append(c)
            print("   %-9s %-48s %s %6d ms %s" % (c["via"], c["modelo"], "OK " if p["responde"] else "-- ",
                                                  p["ms"], "emojis" if p["emojis"] else ""))

    print("3) Medida de los que responden (%d casos)" % len(MUESTRA))
    prioridad = [("%s:%s" % (c["via"], c["modelo"]), (c["via"], c["modelo"])) for c in nuevos]
    prioridad += [("%s:%s" % (c["via"], c["modelo"]), (c["via"], c["modelo"]))
                  for c in cadena if (c["via"], c["modelo"]) in medidas]
    a_medir, vistos_m = [], set()
    for _, clave in prioridad:
        if clave in medidas and clave not in vistos_m:
            vistos_m.add(clave)
            a_medir.append(clave)
    a_medir = a_medir[:TOPE_MEDIR]

    def mide(clave):
        try:
            return clave, medir({"via": clave[0], "modelo": clave[1]})
        except Exception:
            return clave, {"pct": 0, "aciertos": 0, "total": len(MUESTRA), "seg_medio": 99}

    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
        for clave, m in ex.map(mide, a_medir):
            medidas[clave].update(m)
            print("   %-9s %-48s %5.1f%% %5.2fs" % (clave[0], clave[1], m["pct"], m["seg_medio"]))

    print("4) Orden de la cadena")
    final = [c for c in cadena if medidas.get((c["via"], c["modelo"]), {}).get("responde")]
    final += nuevos
    caidos = [c for c in cadena if not medidas.get((c["via"], c["modelo"]), {}).get("responde")]
    final = ordenar(final, medidas) + caidos
    final = final[:TOPE_CADENA]
    antes = ["%s:%s" % (c["via"], c["modelo"]) for c in cadena]
    despues = ["%s:%s" % (c["via"], c["modelo"]) for c in final]
    print("   antes:   " + ", ".join(antes))
    print("   despues: " + ", ".join(despues))

    cambiado = final != cadena
    if cambiado:
        escribir_cadena(final)
        print("   bloque RESPALDOS reescrito")

    propuestas = [{"via": k[0], "modelo": k[1], "pct": m["pct"], "seg_medio": m["seg_medio"]}
                  for k, m in medidas.items() if m.get("pct", 0) >= 90 and m.get("seg_medio", 99) <= 4.0]
    json.dump({"cuando": ahora(), "propuestas": propuestas}, open(PROPUESTAS, "w"), ensure_ascii=False, indent=1)
    for p in propuestas:
        print("   propone subir a la mezcla: %s:%s (%.1f%%, %.2fs)" % (p["via"], p["modelo"], p["pct"], p["seg_medio"]))

    estado = {"cuando": ahora(), "antes": antes, "despues": despues, "cambiado": cambiado,
              "medidas": {"%s:%s" % k: v for k, v in medidas.items()}, "propuestas": propuestas}
    json.dump(estado, open(ESTADO, "w"), ensure_ascii=False, indent=1)
    return estado


def fase_publicar(forzar=False):
    try:
        estado = json.load(open(ESTADO))
    except Exception:
        print("no hay estado de la fase medir; no hay nada que publicar")
        return {}
    informe = {"cuando": ahora(), "estado": estado}
    personales = comprobar_privacidad()
    if personales:
        informe["abortado"] = "datos personales en el codigo: " + ", ".join(personales)
        json.dump(informe, open(INFORME, "w"), ensure_ascii=False, indent=1)
        print("ABORTADO:", informe["abortado"])
        return informe

    respaldo = ""
    if estado.get("cambiado"):
        print("5) Despliegue")
        respaldo = os.path.join(EVAL, "worker-antes-%s.js" % datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
        subprocess.run(["cp", WORKER, respaldo])
        d = desplegar()
        informe["despliegue"] = d
        print("   version:", d["version"], "ok" if d["ok"] else "FALLO")
        if not d["ok"]:
            subprocess.run(["cp", respaldo, WORKER])
            informe["abortado"] = "el despliegue fallo; worker restaurado"
            json.dump(informe, open(INFORME, "w"), ensure_ascii=False, indent=1)
            return informe
    else:
        print("5) Sin cambios en la cadena: no se despliega")

    print("6) Verificacion en la app viva")
    av = app_viva()
    bat = bateria_general(8)
    base = linea_base_leer()
    informe.update({"app": av, "bateria": bat, "linea_base": base})
    print("   app http=%s contesta=%s partes=%s" % (av["http"], av["contesta"], av["partes"]))
    print("   bateria %d/%d = %.1f%% medio %.2fs (linea base %.1f%%)" %
          (bat["aciertos"], bat["total"], bat["pct"], bat["seg_medio"], base.get("pct", 0)))

    revertir = (av["http"] != "200") or (not av["contesta"]) or (base.get("pct") and bat["pct"] < base["pct"] - 8)
    if revertir and estado.get("cambiado") and respaldo:
        print("   empeora: revierto")
        subprocess.run(["cp", respaldo, WORKER])
        informe["reversion"] = desplegar()
        print("   version restaurada:", informe["reversion"]["version"])
    elif bat["pct"] >= base.get("pct", 0):
        json.dump({"pct": bat["pct"], "version": informe.get("despliegue", {}).get("version", ""), "cuando": ahora()},
                  open(LINEA_BASE, "w"), ensure_ascii=False, indent=1)

    if estado.get("cambiado"):
        anotar_next("## Ciclo automatico %s\n- Cadena: %s\n- Bateria: %d/%d (%.1f%%, medio %.2fs)\n- App viva: http %s, contesta=%s\n- Propuestas de ascenso: %s" % (
            informe["cuando"], " → ".join(estado["despues"]), bat["aciertos"], bat["total"], bat["pct"],
            bat["seg_medio"], av["http"], av["contesta"],
            ", ".join("%s:%s" % (p["via"], p["modelo"]) for p in estado.get("propuestas", [])) or "ninguna"))
        informe["commits"] = commit_github([WORKER, NEXT], "ciclo automatico: cadena de respaldos al dia")
        print("   commits:", informe["commits"])

    # 8) Ascensos a la mezcla clasica: regla permanente de main (02/01 07:53).
    # Un modelo sube solo si mide mejor que lo que ya hay, con verificacion en app viva y
    # rollback si la mezcla empeora. Maximo un ascenso por vuelta.
    informe["ascensos"] = []
    ok_medir, motivo_medir = puede_medir(forzar)
    candidatos = [p for p in estado.get("propuestas", [])
                  if p.get("pct", 0) >= 90 and p.get("seg_medio", 99) <= 1.0]
    ya = {(x["via"], x["modelo"]) for x in leer_promovidos()}
    candidatos = [p for p in candidatos if (p["via"], p["modelo"]) not in ya][:1]
    if not candidatos:
        print("8) sin ascensos: ninguna propuesta supera el liston (90 % y menos de 1 s)")
    elif not ok_medir:
        print("8) ascenso aplazado:", motivo_medir)
    else:
        for cand in candidatos:
            print("8) ascendiendo %s:%s (%.1f %%, %.2fs)" % (cand["via"], cand["modelo"], cand["pct"], cand["seg_medio"]))
            antes_prom = leer_promovidos()
            escribir_promovidos(antes_prom + [{"via": cand["via"], "modelo": cand["modelo"]}])
            copia = os.path.join(EVAL, "worker-antes-ascenso-%s.js" % datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
            subprocess.run(["cp", WORKER, copia])
            d = desplegar()
            av2 = app_viva()
            bat2 = bateria_general(8)
            base2 = linea_base_leer()
            print("   version %s | app contesta=%s | bateria %d/%d (base %.1f)" %
                  (d.get("version"), av2["contesta"], bat2["aciertos"], bat2["total"], base2.get("pct", 0)))
            if (not av2["contesta"]) or (base2.get("pct") and bat2["pct"] < base2["pct"] - 8):
                print("   empeora: se retira el ascenso")
                subprocess.run(["cp", copia, WORKER])
                d2 = desplegar()
                informe["ascensos"].append({"modelo": cand, "revertido": True, "version": d2.get("version")})
            else:
                informe["ascensos"].append({"modelo": cand, "version": d.get("version"), "bateria": bat2})
                anotar_next("\n## Ascenso a la mezcla clasica %s\n- Entra `%s:%s` (%.1f %%, %.2fs), verificado en app viva y con la bateria a %d/%d.\n- Worker `%s`.\n" % (
                    ahora(), cand["via"], cand["modelo"], cand["pct"], cand["seg_medio"],
                    bat2["aciertos"], bat2["total"], d.get("version")))
                commit_github([WORKER, NEXT], "ascenso a la mezcla: %s" % cand["modelo"])

    json.dump(informe, open(INFORME, "w"), ensure_ascii=False, indent=1)
    return informe


def hora_local():
    """Hora en Canarias, sin depender de la zona del servidor."""
    import datetime as _dt
    try:
        from zoneinfo import ZoneInfo
        return _dt.datetime.now(ZoneInfo("Atlantic/Canary")).hour
    except Exception:
        return (_dt.datetime.utcnow().hour + 0) % 24


def horario_de_uso():
    """De 8:00 a 24:00 la app manda: no se mide ni se gasta cuota en pruebas."""
    return 8 <= hora_local() < 24


def reserva_ok():
    """Al menos dos vias buenas tienen que contestar antes de gastar cuota midiendo.
    Se cuentan las clasicas y tambien los respaldos: si la app puede contestar por ellos, hay reserva."""
    buenos, detalle = 0, []
    for via in ("groq", "gemini", "cohere", "workers", "openrouter", "unorouter"):
        j = post({"mezclar": True, "solo": via, "messages": [{"role": "user", "content": "Di solo: ok"}], "max_tokens": 60}, 25)
        if (j.get("texto") or "").strip():
            buenos += 1
            detalle.append(via)
    return buenos, buenos >= 2, detalle


def puede_medir(forzar=False):
    if forzar:
        return True, "forzado"
    if horario_de_uso():
        return False, "horario de uso (8:00-24:00): no se mide para no dejar la app sin cuota"
    buenos, ok, detalle = reserva_ok()
    if not ok:
        return False, "solo %d vias buenas (%s): no se mide" % (buenos, ",".join(detalle) or "ninguna")
    return True, "ventana de madrugada con %d vias buenas (%s)" % (buenos, ",".join(detalle))


if __name__ == "__main__":
    arg = sys.argv[2] if len(sys.argv) > 2 else (sys.argv[1] if len(sys.argv) > 1 else "")
    forzar = "--forzar" in sys.argv
    if arg == "medir":
        fase_medir(forzar)
    elif arg == "publicar":
        fase_publicar(forzar)
    else:
        fase_medir(forzar)
        fase_publicar(forzar)
