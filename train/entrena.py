#!/usr/bin/env python3
"""Entrenamiento continuo de Kraken IA.

Dos vias que llegan a produccion sin gastar un euro, mas la sesion de GPU cuando la haya:

  --fase datos [n]     Genera una tanda nueva de ejemplos validados y la anade a data/rounds.
                       Reconstruye train/train.jsonl (sin duplicados). Es el combustible del LoRA.
  --fase aprender [n]  Coge los siguientes n casos de la bateria fija, busca los que fallan,
                       pide una regla corta para cada fallo, la prueba en el motor de verdad
                       (sin publicarla), y solo deja escrita la que arregla el fallo. Si al
                       final la bateria empeora, revierte.
  --fase estado        Ensenia por donde va.

Guardas: bateria fija e independiente, nada de chats reales en los datos, cero datos personales,
sin "gratis/gratuito", sin "112", sin emojis, tope de reglas y rollback si empeora.

Uso: python3 train/entrena.py --fase datos 12
     python3 train/entrena.py --fase aprender 10
"""
import base64
import datetime
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(BASE)
W = "https://kragea-ia.botgros12345.workers.dev"
PASE = "k7f3a91c2e5b6d84"
WORKER = os.path.join(RAIZ, "worker.js")
NEXT = os.path.join(RAIZ, "NEXT.md")
ROUNDS = os.path.join(RAIZ, "data", "rounds")
EVAL = os.path.join(RAIZ, "data", "eval")
ESTADO = os.path.join(RAIZ, "data", "train", "estado.json")
BATERIA = json.load(open(os.path.join(BASE, "bateria.json")))["items"]
TOPE_REGLAS = 10
EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF]")
PROHIBIDAS = re.compile(r"gratis|gratuit|\b112\b", re.I)
PERSONALES = re.compile(r"alvaro|bolivar|hernandez|678914230|botgros", re.I)

CATEGORIAS = [
    "matematicas con razonamiento paso a paso",
    "problemas de logica y deduccion",
    "porcentajes, fracciones y proporciones",
    "seguir restricciones al pie de la letra: texto sin una letra concreta, numero exacto de palabras o de frases",
    "escribir y redactar en espanol de Espana, claro y directo",
    "tecnologia e informatica explicada para cualquiera",
    "programacion: funciones pequenas en Python con su explicacion",
    "conocimiento general util y comprobable",
    "corregir y mejorar un texto sin cambiar lo que dice",
    "responder con honestidad cuando no se sabe algo o falta un dato",
]


def ahora():
    return datetime.datetime.now().isoformat(timespec="seconds")


def cab():
    return "X-Kragea: %s.%d" % (PASE, int(time.time() // 3600))


def post(body, timeout=60):
    out = subprocess.run(["curl", "-s", "-m", str(timeout), "-X", "POST", W, "-H", cab(),
                          "-H", "Content-Type: text/plain", "--data-binary", json.dumps(body)],
                         capture_output=True, text=True).stdout
    try:
        return json.loads(out)
    except Exception:
        return {"_error": out[:200]}


def cargar_evalua():
    import importlib.util
    spec = importlib.util.spec_from_file_location("evalua", os.path.join(BASE, "evalua.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


EV = cargar_evalua()


def estado_leer():
    try:
        return json.load(open(ESTADO))
    except Exception:
        return {"cursor_bateria": 0, "rondas": [], "reglas": [], "ultima_medida": {}}


def estado_guardar(e):
    os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
    json.dump(e, open(ESTADO, "w"), ensure_ascii=False, indent=1)


# ------------------------------------------------------------------ datos
def validar(item):
    try:
        msgs = item["messages"]
        q, a = msgs[0]["content"].strip(), msgs[1]["content"].strip()
    except Exception:
        return None
    if msgs[0].get("role") != "user" or msgs[1].get("role") != "assistant":
        return None
    if len(q) < 12 or not (50 <= len(a) <= 900):
        return None
    texto = q + " " + a
    if PROHIBIDAS.search(texto) or PERSONALES.search(texto) or EMOJI.search(texto):
        return None
    return {"messages": [{"role": "user", "content": q}, {"role": "assistant", "content": a}]}


def existentes():
    vistos = set()
    for f in os.listdir(ROUNDS):
        if not f.endswith(".jsonl"):
            continue
        for line in open(os.path.join(ROUNDS, f), encoding="utf-8"):
            line = line.strip()
            if not line:
                continue
            try:
                it = json.loads(line)
                vistos.add(it["messages"][0]["content"].strip().lower())
            except Exception:
                pass
    return vistos


def fase_datos(n=10):
    e = estado_leer()
    vistos = existentes()
    salida = os.path.join(ROUNDS, "auto-%s.jsonl" % time.strftime("%Y%m%d-%H%M"))
    nuevos, por_tema = 0, []
    for tema in CATEGORIAS:
        if nuevos >= n:
            break
        j = post({"mezclar": True, "solo": "genera", "tema": tema, "n": min(6, n - nuevos)}, 90)
        texto = j.get("texto") or ""
        if not texto:
            print("   sin respuesta para:", tema, j.get("intentos"))
            continue
        cogidos = 0
        for linea in texto.replace("```json", "").replace("```", "").split("\n"):
            linea = linea.strip().rstrip(",")
            i = linea.find("{")
            if i < 0:
                continue
            linea = linea[i:]
            fin = linea.rfind("}")
            if fin > 0:
                linea = linea[:fin + 1]
            try:
                item = json.loads(linea)
            except Exception:
                continue
            item = validar(item)
            if not item:
                continue
            q = item["messages"][0]["content"].strip().lower()
            if q in vistos:
                continue
            vistos.add(q)
            with open(salida, "a", encoding="utf-8") as f:
                f.write(json.dumps(item, ensure_ascii=False) + "\n")
            nuevos += 1
            cogidos += 1
            if nuevos >= n:
                break
        por_tema.append((tema, cogidos))
        print("   %-70s +%d" % (tema[:70], cogidos))
    if nuevos:
        r = subprocess.run(["python3", os.path.join(BASE, "prepare_dataset.py")], capture_output=True, text=True)
        print("   dataset:", (r.stdout or "").strip().splitlines()[-1] if r.stdout else r.stderr[:120])
        e.setdefault("rondas", []).append({"cuando": ahora(), "fichero": os.path.basename(salida), "ejemplos": nuevos})
        e["ultima_ronda"] = ahora()
        estado_guardar(e)
        with open(NEXT, "a", encoding="utf-8") as f:
            f.write("\n\n## Entrenamiento %s\n- Ronda nueva: %d ejemplos validados en `%s`.\n" % (
                ahora(), nuevos, os.path.basename(salida)))
        commit([os.path.join(ROUNDS, os.path.basename(salida)), os.path.join(BASE, "train.jsonl"), NEXT],
               "entrenamiento: ronda de %d ejemplos" % nuevos)
    else:
        print("   no ha entrado ningun ejemplo nuevo")
    return {"nuevos": nuevos, "fichero": os.path.basename(salida) if nuevos else ""}


# ------------------------------------------------------------------ aprender
def medir_casos(casos, reglas_extra=None, repeticiones=1):
    """Pasa los casos por el motor de verdad y devuelve aciertos y detalle."""
    filas = []
    for it in casos:
        ok_alguna = False
        for _ in range(repeticiones):
            body = {"mezclar": True, "messages": [{"role": "user", "content": it["q"]}], "max_tokens": 700}
            if reglas_extra:
                body["reglasExtra"] = reglas_extra
            j = post(body, 90)
            try:
                p, nota = EV.puntua(it, j.get("texto") or "")
            except Exception:
                p, nota = 0, "error"
            if p:
                ok_alguna = True
                break
        filas.append({"id": it["id"], "ok": ok_alguna, "nota": nota[:80]})
    return {"aciertos": sum(1 for f in filas if f["ok"]), "total": len(filas), "filas": filas}


def pide_regla(caso, respuesta_mala):
    instru = ("Un asistente de IA falla esta prueba.\nPregunta: " + caso["q"] + "\n" +
              "Respuesta dada (incorrecta): " + (respuesta_mala or "")[:300] + "\n" +
              ("Lo que se esperaba: " + str(caso.get("esperado")) + "\n" if caso.get("esperado") else "") +
              "Escribe UNA sola regla breve (maximo 140 caracteres), en espanol de Espana, general " +
              "(que valga para cualquier pregunta parecida, no solo para esta), que si el asistente la " +
              "cumpliera siempre, no volveria a fallar esto. Responde solo con la regla, sin comillas ni numeros.")
    # Varias vias, y al final la mezcla entera: cuando una cuota esta agotada, otra contesta.
    vias = [("groq", "openai/gpt-oss-120b"), ("groq", "openai/gpt-oss-20b"), ("gemini", ""),
            ("cohere", ""), ("", ""), ("respaldos", "")]
    for via, modelo in vias:
        body = {"mezclar": True, "messages": [{"role": "user", "content": instru}], "max_tokens": 200}
        if via:
            body["solo"] = via
        if modelo:
            body["modeloGH"] = modelo
        j = post(body, 60)
        t = (j.get("texto") or "").strip().strip('"').split("\n")[0]
        t = re.sub(r"^\s*[-*\d.]+\s*", "", t)
        if 10 <= len(t) <= 200:
            return t
    return ""


def leer_reglas():
    s = open(WORKER, encoding="utf-8").read()
    m = re.search(r"/\* APRENDIDO-INICIO.*?const REGLAS = \[(.*?)\];", s, re.S)
    if not m:
        return []
    return re.findall(r'"((?:[^"\\]|\\.)*)"', m.group(1))


def escribir_reglas(reglas):
    s = open(WORKER, encoding="utf-8").read()
    cuerpo = ",\n".join('        ' + json.dumps(r, ensure_ascii=False) for r in reglas)
    nuevo = ('/* APRENDIDO-INICIO (bloque generado por train/entrena.py: reglas que se ganan su sitio\n'
             '         arreglando fallos reales de la bateria; no editar a mano) */\n'
             '      const REGLAS = [\n' + cuerpo + '\n      ];\n      /* APRENDIDO-FIN */')
    s2 = re.sub(r"/\* APRENDIDO-INICIO.*?/\* APRENDIDO-FIN \*/", nuevo, s, flags=re.S)
    if s2 != s:
        open(WORKER, "w", encoding="utf-8").write(s2)
        return True
    return False


def desplegar():
    env = dict(os.environ)
    env.pop("CLOUDFLARE_API_KEY", None)
    env.pop("CLOUDFLARE_EMAIL", None)
    try:
        env["CLOUDFLARE_API_TOKEN"] = open("/workspace/.cf-token").read().strip()
    except Exception:
        return {"ok": False, "version": "", "salida": "sin token"}
    r = subprocess.run(["npx", "wrangler", "deploy"], cwd=RAIZ, capture_output=True, text=True, env=env, timeout=180)
    salida = (r.stdout or "") + (r.stderr or "")
    m = re.search(r"Current Version ID:\s*([0-9a-f-]+)", salida)
    return {"ok": r.returncode == 0, "version": m.group(1) if m else "", "salida": salida[-250:]}


def commit(rutas, mensaje):
    tok = open("/workspace/.github-token").read().strip()
    hechos = []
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
            hechos.append((rel, j["commit"]["sha"][:8]))
        except urllib.error.HTTPError as e:
            hechos.append((rel, "HTTP %s %s" % (e.code, e.read().decode()[:60])))
    return hechos


def fase_aprender(n=10, forzar=False):
    ok, motivo = puede_medir(forzar)
    if not ok:
        print("no se mide:", motivo)
        return {"saltado": motivo}
    e = estado_leer()
    i = e.get("cursor_bateria", 0) % len(BATERIA)
    casos = (BATERIA + BATERIA)[i:i + n]
    e["cursor_bateria"] = (i + n) % len(BATERIA)
    print("1) Casos %d..%d: %s" % (i, i + n - 1, ", ".join(c["id"] for c in casos)))
    antes = medir_casos(casos)
    print("   antes: %d/%d" % (antes["aciertos"], antes["total"]))
    fallos = [c for c, f in zip(casos, antes["filas"]) if not f["ok"]]
    if not fallos:
        print("   ningun fallo en esta tanda; nada que aprender")
        estado_guardar(e)
        return {"antes": antes, "fallos": 0}

    reglas = leer_reglas()
    nuevas = []
    for caso in fallos:
        nota = next((f["nota"] for f in antes["filas"] if f["id"] == caso["id"]), "")
        regla = pide_regla(caso, nota)
        if not regla:
            print("   %s: no he sabido escribir una regla" % caso["id"])
            continue
        if any(regla.lower() == r.lower() for r in reglas + nuevas):
            continue
        prueba = medir_casos([caso], reglas_extra=reglas + nuevas + [regla], repeticiones=2)
        print("   %s: regla probada %s → %s" % (caso["id"], "OK " if prueba["aciertos"] else "no ", regla[:100]))
        if prueba["aciertos"]:
            nuevas.append(regla)
    if not nuevas:
        print("   ninguna regla ha arreglado su fallo; no toco nada")
        estado_guardar(e)
        return {"antes": antes, "nuevas": 0}

    print("2) Reglas que se quedan (%d)" % len(nuevas))
    todas = (reglas + nuevas)[-TOPE_REGLAS:]
    escribir_reglas(todas)
    d = desplegar()
    print("   version:", d["version"], "ok" if d["ok"] else "FALLO")
    if not d["ok"]:
        escribir_reglas(reglas)
        return {"error": "despliegue fallido", "salida": d["salida"]}

    print("3) Comprobacion final")
    despues = medir_casos(casos)
    print("   despues: %d/%d (antes %d/%d)" % (despues["aciertos"], despues["total"], antes["aciertos"], antes["total"]))
    if despues["aciertos"] < antes["aciertos"]:
        print("   empeora: revierto las reglas")
        escribir_reglas(reglas)
        d2 = desplegar()
        e.setdefault("historial", []).append({"cuando": ahora(), "revertido": True, "antes": antes["aciertos"], "despues": despues["aciertos"]})
        estado_guardar(e)
        return {"revertido": True, "version": d2["version"]}

    e["reglas"] = todas
    e.setdefault("historial", []).append({"cuando": ahora(), "nuevas": nuevas, "antes": antes["aciertos"],
                                          "despues": despues["aciertos"], "version": d["version"]})
    e["ultima_medida"] = {"aciertos": despues["aciertos"], "total": despues["total"], "cuando": ahora()}
    estado_guardar(e)
    with open(NEXT, "a", encoding="utf-8") as f:
        f.write("\n\n## Aprendido %s\n- Reglas nuevas (%d): %s\n- Bateria de la tanda: %d/%d → %d/%d\n- Worker `%s`\n" % (
            ahora(), len(nuevas), " · ".join(nuevas), antes["aciertos"], antes["total"],
            despues["aciertos"], despues["total"], d["version"]))
    commit([WORKER, NEXT], "entrenamiento: %d reglas ganadas por la bateria" % len(nuevas))
    return {"nuevas": nuevas, "antes": antes["aciertos"], "despues": despues["aciertos"], "version": d["version"]}


def fase_estado():
    e = estado_leer()
    reglas = leer_reglas()
    print("rondas de datos:", len(e.get("rondas", [])))
    print("ejemplos en la ultima ronda:", e.get("rondas", [{}])[-1].get("ejemplos") if e.get("rondas") else 0)
    print("reglas aprendidas:", len(reglas))
    for r in reglas:
        print("  -", r)
    print("cursor de bateria:", e.get("cursor_bateria", 0), "de", len(BATERIA))
    print("ultima medida:", e.get("ultima_medida"))
    try:
        print("dataset:", sum(1 for _ in open(os.path.join(BASE, "train.jsonl"), encoding="utf-8")), "lineas")
    except Exception:
        pass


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
    fase = sys.argv[2] if len(sys.argv) > 2 else ""
    n = int(sys.argv[3]) if len(sys.argv) > 3 else None
    forzar = "--forzar" in sys.argv
    if fase == "datos":
        print(json.dumps(fase_datos(n or 10), ensure_ascii=False))
    elif fase == "aprender":
        print(json.dumps(fase_aprender(n or 10, forzar), ensure_ascii=False))
    elif fase == "estado":
        fase_estado()
    else:
        print(__doc__)
