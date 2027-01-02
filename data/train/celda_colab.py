# Celda generada por train/sesion_gpu.py — pegar en Colab con GPU y ejecutar.
# Dataset: 746 ejemplos (huella 94d1ec8dd956ad62). Pasos de esta sesion: 120.
# Reanuda desde el adaptador guardado en Drive si existe.
import os, subprocess, json
subprocess.run("pip -q install unsloth trl peft accelerate bitsandbytes 2>&1 | tail -2", shell=True)
CARPETA = "/content/drive/MyDrive/kragea"
try:
    from google.colab import drive
    drive.mount("/content/drive")
    os.makedirs(CARPETA, exist_ok=True)
    print("Drive montado")
except Exception as e:
    # Sin Drive (por ejemplo si el script corre fuera del kernel) se guarda en el disco de la sesion.
    CARPETA = "/content/kragea"
    os.makedirs(CARPETA, exist_ok=True)
    print("sin Drive, guardo en", CARPETA, "|", str(e)[:120])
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
    return {"text": "\n".join(partes) + "\n"}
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
        gradient_accumulation_steps=4, warmup_steps=5, max_steps=120, learning_rate=2e-4,
        logging_steps=5, optim="adamw_8bit", seed=3407, output_dir="/content/salida", report_to="none"))
trainer.train()
model.save_pretrained(ADAPTADOR)
tokenizer.save_pretrained(ADAPTADOR)
perdida = None
for fila in reversed(trainer.state.log_history):
    if "loss" in fila:
        perdida = fila["loss"]
        break
print(json.dumps({"pasos": 120, "perdida": perdida, "adaptador": ADAPTADOR}))
