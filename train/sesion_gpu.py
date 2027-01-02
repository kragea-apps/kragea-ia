#!/usr/bin/env python3
"""Sesiones de GPU para el LoRA de Kraken IA, con puntos de control.

Decision de main (01/01 23:24): Colab encadenado cuando haya cuota, con checkpoints,
pero sin quemar el dia ahi. Este script prepara y cierra cada sesion; la sesion en si
se lanza en Colab (cuaderno `train/train_lora.ipynb` o la celda que genera este script).

  --preparar    Comprueba el dataset (tamano, duplicados, cero datos personales), calcula su
                huella y escribe la celda de Colab con reanudacion desde el ultimo checkpoint.
  --cerrar      Apunta una sesion terminada: pasos, perdida, donde quedo el adaptador.
  --estado      Ensenia por donde va el entrenamiento.

El estado vive en data/train/sesion.json y se sube al repositorio en cada cierre.
"""
import base64
import datetime
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(BASE)
DATASET = os.path.join(BASE, "train.jsonl")
SESION = os.path.join(RAIZ, "data", "train", "sesion.json")
CELDA = os.path.join(RAIZ, "data", "train", "celda_colab.py")
NEXT = os.path.join(RAIZ, "NEXT.md")
PASOS_POR_SESION = 120
EPOCAS_OBJETIVO = 3
PERSONALES = re.compile(r"alvaro|bolivar|hernandez|678914230|botgros", re.I)


def ahora():
    return datetime.datetime.now().isoformat(timespec="seconds")


def leer_sesion():
    try:
        return json.load(open(SESION))
    except Exception:
        return {"sesiones": [], "pasos_hechos": 0, "perdida_ultima": None, "huella_dataset": ""}


def guardar_sesion(s):
    os.makedirs(os.path.dirname(SESION), exist_ok=True)
    json.dump(s, open(SESION, "w"), ensure_ascii=False, indent=1)


def huella():
    h = hashlib.sha1()
    with open(DATASET, "rb") as f:
        for bloque in iter(lambda: f.read(65536), b""):
            h.update(bloque)
    return h.hexdigest()[:16]


def revisar_dataset():
    lineas, problemas = 0, []
    with open(DATASET, encoding="utf-8") as f:
        for n, linea in enumerate(f, 1):
            linea = linea.strip()
            if not linea:
                continue
            lineas += 1
            try:
                it = json.loads(linea)
                msgs = it["messages"]
                if msgs[0].get("role") != "user" or msgs[1].get("role") != "assistant":
                    problemas.append("linea %d: papeles cambiados" % n)
                texto = msgs[0]["content"] + " " + msgs[1]["content"]
                if PERSONALES.search(texto):
                    problemas.append("linea %d: dato personal" % n)
                if re.search(r"gratis|gratuit|\b112\b", texto, re.I):
                    problemas.append("linea %d: palabra prohibida" % n)
            except Exception as e:
                problemas.append("linea %d: %s" % (n, str(e)[:40]))
    return lineas, problemas


def celda_colab(s, pasos):
    """Celda unica para Colab: instala, reanuda desde el checkpoint y entrena unos pasos."""
    return '''# Celda generada por train/sesion_gpu.py — pegar en Colab con GPU y ejecutar.
# Dataset: %(lineas)d ejemplos (huella %(huella)s). Pasos de esta sesion: %(pasos)d.
# Reanuda desde el adaptador guardado en Drive si existe.
import os, subprocess, json
subprocess.run("pip -q install unsloth trl peft accelerate bitsandbytes 2>&1 | tail -2", shell=True)
# Drive primero (lo monta la celda anterior del cuaderno); si no esta, disco de la sesion.
CARPETA = "/content/drive/MyDrive/kragea" if os.path.isdir("/content/drive/MyDrive") else "/content/kragea"
os.makedirs(CARPETA, exist_ok=True)
print("guardando en", CARPETA)
# El dataset se baja del repositorio publico: asi no hay que subir nada a mano a Drive.
DATASET = CARPETA + "/train.jsonl"
if not os.path.exists(DATASET) or os.path.getsize(DATASET) < 1000:
    import urllib.request
    urllib.request.urlretrieve("https://raw.githubusercontent.com/kragea-apps/kragea-ia/main/train/train.jsonl", DATASET)
print("dataset:", os.path.getsize(DATASET), "bytes")
ADAPTADOR = CARPETA + "/lora"

from datasets import load_dataset
ds = load_dataset("json", data_files=DATASET, split="train")
def to_text(row):
    partes = []
    for m in row["messages"]:
        rol = "Usuario" if m["role"] == "user" else "Kragea IA"
        partes.append(f"{rol}: {m['content']}")
    return {"text": "\\n".join(partes) + "\\n"}
ds = ds.map(to_text)
print(len(ds), "ejemplos")

from unsloth import FastLanguageModel
reanuda = os.path.isdir(ADAPTADOR) and len(os.listdir(ADAPTADOR)) > 0
if reanuda:
    model, tokenizer = FastLanguageModel.from_pretrained(model_name=ADAPTADOR, max_seq_length=2048, load_in_4bit=True, dtype=None)
    print("reanudando desde", ADAPTADOR)
else:
    model, tokenizer = FastLanguageModel.from_pretrained(model_name="unsloth/Qwen2.5-7B-Instruct-bnb-4bit", max_seq_length=2048, load_in_4bit=True, dtype=None)
model = FastLanguageModel.get_peft_model(model, r=16, lora_alpha=16, lora_dropout=0.05, bias="none",
    target_modules=["q_proj","k_proj","v_proj","o_proj","gate_proj","up_proj","down_proj"],
    use_gradient_checkpointing="unsloth", random_state=3407)

from trl import SFTTrainer, SFTConfig
trainer = SFTTrainer(model=model, tokenizer=tokenizer, train_dataset=ds,
    args=SFTConfig(dataset_text_field="text", max_seq_length=2048, per_device_train_batch_size=2,
        gradient_accumulation_steps=4, warmup_steps=5, max_steps=%(pasos)d, learning_rate=2e-4,
        logging_steps=5, optim="adamw_8bit", seed=3407, output_dir="/content/salida", report_to="none"))
trainer.train()
model.save_pretrained(ADAPTADOR)
tokenizer.save_pretrained(ADAPTADOR)
perdida = None
for fila in reversed(trainer.state.log_history):
    if "loss" in fila:
        perdida = fila["loss"]
        break
print(json.dumps({"pasos": %(pasos)d, "perdida": perdida, "adaptador": ADAPTADOR}))
''' % {"lineas": s.get("lineas", 0), "huella": s.get("huella_dataset", ""), "pasos": pasos}


CELDA_DRIVE = """from google.colab import drive
drive.mount('/content/drive')
import os
os.makedirs('/content/drive/MyDrive/kragea', exist_ok=True)
print('Drive listo')
"""


def escribe_cuaderno(pasos, s=None):
    """Cuaderno con dos celdas: montar Drive (en el kernel, que es donde funciona) y entrenar.
    Asi el adaptador queda en Drive y la siguiente sesion reanuda desde el."""
    import json as _json
    s = s or leer_sesion()
    entrenar = celda_colab(s, pasos)
    nb = {
        "nbformat": 4, "nbformat_minor": 0,
        "metadata": {"colab": {"provenance": [], "gpuType": "T4"},
                     "kernelspec": {"name": "python3", "display_name": "Python 3"},
                     "accelerator": "GPU"},
        "cells": [
            {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
             "source": [l + "\n" for l in CELDA_DRIVE.rstrip("\n").split("\n")[:-1]] + [CELDA_DRIVE.rstrip("\n").split("\n")[-1]]},
            {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
             "source": [l + "\n" for l in entrenar.rstrip("\n").split("\n")[:-1]] + [entrenar.rstrip("\n").split("\n")[-1]]},
        ],
    }
    ruta = os.path.join(RAIZ, "train", "sesion.ipynb")
    _json.dump(nb, open(ruta, "w"), ensure_ascii=False, indent=1)
    return ruta


def preparar():
    lineas, problemas = revisar_dataset()
    if problemas:
        print("DATASET CON PROBLEMAS, no se prepara la sesion:")
        for p in problemas[:10]:
            print("  -", p)
        return {"ok": False, "problemas": problemas[:10]}
    s = leer_sesion()
    s.update({"lineas": lineas, "huella_dataset": huella(), "actualizado": ahora()})
    pasos = PASOS_POR_SESION
    s["siguiente_sesion"] = {"pasos": pasos, "epocas_objetivo": EPOCAS_OBJETIVO}
    guardar_sesion(s)
    os.makedirs(os.path.dirname(CELDA), exist_ok=True)
    open(CELDA, "w", encoding="utf-8").write(celda_colab(s, pasos))
    ruta_nb = escribe_cuaderno(pasos, s)
    print("cuaderno con Drive + entrenamiento:", ruta_nb)
    print("dataset: %d ejemplos, huella %s, sin problemas" % (lineas, s["huella_dataset"]))
    print("celda de Colab lista en", CELDA)
    print("sesion anterior:", s.get("sesiones", [{}])[-1] if s.get("sesiones") else "ninguna")
    return {"ok": True, "lineas": lineas, "pasos": pasos}


def cerrar(pasos, perdida, adaptador, notas=""):
    s = leer_sesion()
    s.setdefault("sesiones", []).append({"cuando": ahora(), "pasos": pasos, "perdida": perdida,
                                         "adaptador": adaptador, "notas": notas,
                                         "huella_dataset": s.get("huella_dataset", "")})
    s["pasos_hechos"] = s.get("pasos_hechos", 0) + int(pasos)
    s["perdida_ultima"] = perdida
    guardar_sesion(s)
    with open(NEXT, "a", encoding="utf-8") as f:
        f.write("\n\n## Sesion de GPU %s\n- Pasos: %d (acumulado %d). Perdida: %s.\n- Adaptador: %s\n- Notas: %s\n" % (
            ahora(), int(pasos), s["pasos_hechos"], perdida, adaptador, notas or "sin notas"))
    print("sesion apuntada. Pasos acumulados:", s["pasos_hechos"])
    commit([SESION, NEXT], "entrenamiento: sesion de GPU de %s pasos" % pasos)
    return s


def commit(rutas, mensaje):
    tok = open("/workspace/.github-token").read().strip()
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
            print("  ", rel, "OK", j["commit"]["sha"][:8])
        except urllib.error.HTTPError as e:
            print("  ", rel, "HTTP", e.code, e.read().decode()[:80])


def estado():
    s = leer_sesion()
    print("sesiones:", len(s.get("sesiones", [])))
    print("pasos acumulados:", s.get("pasos_hechos", 0))
    print("perdida ultima:", s.get("perdida_ultima"))
    print("dataset:", s.get("lineas"), "huella", s.get("huella_dataset"))
    for x in s.get("sesiones", [])[-5:]:
        print("  -", x["cuando"], x["pasos"], "pasos, perdida", x["perdida"])


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "--preparar":
        preparar()
    elif cmd == "--cerrar":
        args = dict(a.split("=", 1) for a in sys.argv[2:] if "=" in a)
        cerrar(args.get("pasos", "0"), args.get("perdida"), args.get("adaptador", ""), args.get("notas", ""))
    elif cmd == "--estado":
        estado()
    else:
        print(__doc__)
