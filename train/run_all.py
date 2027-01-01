#!/usr/bin/env python3
"""Entrena el LoRA de Kraken IA de una sola pasada (sin cuaderno).

Uso:  python3 train/run_all.py
"""
import os
import subprocess


def sh(cmd):
    print("+", cmd, flush=True)
    subprocess.run(cmd, shell=True, check=False)


def main():
    sh("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader")
    sh("pip -q install unsloth trl peft accelerate bitsandbytes 2>&1 | tail -2")
    os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    sh("python3 train/prepare_dataset.py; wc -l train/train.jsonl")

    from datasets import load_dataset

    ds = load_dataset("json", data_files="train/train.jsonl", split="train")

    def to_text(row):
        parts = []
        for m in row["messages"]:
            rol = "Usuario" if m["role"] == "user" else "Kragea IA"
            parts.append(f"{rol}: {m['content']}")
        return {"text": "\n".join(parts) + "\n"}

    ds = ds.map(to_text)
    print(len(ds), "ejemplos", flush=True)

    from unsloth import FastLanguageModel

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name="unsloth/Qwen2.5-7B-Instruct-bnb-4bit",
        max_seq_length=2048,
        load_in_4bit=True,
        dtype=None,
    )
    model = FastLanguageModel.get_peft_model(
        model,
        r=16,
        lora_alpha=16,
        lora_dropout=0.05,
        bias="none",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        use_gradient_checkpointing="unsloth",
        random_state=3407,
    )

    from trl import SFTTrainer, SFTConfig

    trainer = SFTTrainer(
        model=model,
        tokenizer=tokenizer,
        train_dataset=ds,
        args=SFTConfig(
            dataset_text_field="text",
            max_seq_length=2048,
            per_device_train_batch_size=2,
            gradient_accumulation_steps=4,
            warmup_steps=5,
            num_train_epochs=3,
            learning_rate=2e-4,
            logging_steps=5,
            optim="adamw_8bit",
            seed=3407,
            output_dir="salida",
            report_to="none",
        ),
    )
    trainer.train()
    model.save_pretrained("/content/lora")
    tokenizer.save_pretrained("/content/lora")
    print("adaptador guardado en /content/lora", flush=True)
    sh("du -sh /content/lora")


if __name__ == "__main__":
    main()
