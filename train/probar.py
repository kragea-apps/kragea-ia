# Prueba el modelo entrenado con preguntas reales (se ejecuta dentro del cuaderno)
FastLanguageModel.for_inference(model)
preguntas = [
    "¿Quién eres?",
    "Explícame qué es una hipoteca en dos frases",
    "Dame tres ideas para cenar",
    "Escríbeme un mensaje para avisar de que llego tarde",
]
for p in preguntas:
    ids = tokenizer.apply_chat_template([{"role": "user", "content": p}], add_generation_prompt=True, return_tensors="pt").to("cuda")
    out = model.generate(input_ids=ids, max_new_tokens=90, temperature=0.7, do_sample=True)
    print("P:", p)
    print("R:", tokenizer.decode(out[0][ids.shape[1]:], skip_special_tokens=True).strip()[:260])
    print("---")
