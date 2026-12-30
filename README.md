# Kragea IA

Asistente de inteligencia artificial generalista, en español, gratis y sin cuentas.

- App: https://kragea-apps.github.io/kragea-ia/
- Versión: 1.0.1
- Motor: modelo abierto servido por una API pública gratuita (sin clave).

## Qué hay aquí

| Ruta | Para qué |
|---|---|
| `index.html` | La app entera (chat, personalidad, conocimiento, memoria local). |
| `train/prepare_dataset.py` | Junta las rondas de `data/rounds/*.jsonl` en `train/train.jsonl`, sin duplicados. |
| `train/train_lora.ipynb` | Cuaderno de Colab: entrena un LoRA sobre un modelo abierto con el dataset. |
| `data/rounds/` | Material de entrenamiento por rondas. Una ronda = un archivo `.jsonl`. |

## Cómo se "entrena" hoy (lo que ya funciona)

1. **Conocimiento**: las fichas dentro de `index.html` (constante `KB`). Se amplía añadiendo fichas; cada pregunta usa solo las 2 que más encajan.
2. **Memoria**: lo que se le enseña en la pestaña Memoria se guarda en el navegador y entra en todas las conversaciones.

## Rondas de reentrenamiento (repetible)

1. Añadir material: un archivo nuevo en `data/rounds/`, p. ej. `data/rounds/2027-01-15.jsonl`, con una línea JSON por ejemplo:
   `{"messages":[{"role":"user","content":"Explícame qué es la inflación"},{"role":"assistant","content":"Es la subida general de precios: con el mismo dinero compras menos que antes."}]}`
2. Abrir `train/train_lora.ipynb` en Colab (GPU gratis) y darle a "Ejecutar todo". El cuaderno:
   - clona este repositorio,
   - junta todas las rondas con `prepare_dataset.py`,
   - entrena un LoRA sobre el modelo base,
   - guarda el resultado en el Hub de Hugging Face (gratis) con el nombre `kragea-ia-rN`.
3. Anotar la ronda en este README (fecha, ejemplos, modelo resultante).

Nota honesta: el ajuste fino (LoRA) es fácil y gratis de entrenar, pero servir un modelo propio en abierto y gratis es la parte difícil (los servicios gratuitos de inferencia no alojan modelos propios). Por eso la app usa el modelo abierto grande + conocimiento + memoria, que es lo que da calidad hoy. El cuaderno deja preparado el día que haya un sitio gratis donde servirlo.

## Reglas de la casa

- Todo gratis: sin tarjeta, sin servicios de pago.
- Nada de datos personales en el repositorio: ni nombres, ni familia, ni datos del dueño. Su nombre solo aparece en el aviso legal de la app.
- Si algo no se sabe, se dice; no se inventan datos ni enlaces.


## Motor y proxy (v2)

- La app llama a un proxy propio (Cloudflare Worker) que guarda la clave del modelo y reenvía la petición. La clave nunca viaja al navegador.
- Proxy principal: Cloudflare Worker `kragea-ia.botgros12345.workers.dev` (código en `worker.js`, despliegue con `npx wrangler deploy`). Soporta streaming y añade ~50 ms. La clave va dentro del Worker (código privado), no en la página.
- Respaldo: proxy de Apps Script y, si falla, el servicio público anterior.
- Enrutador de modelos: corto → GPT-OSS 20B; razonar/código/largo → GPT-OSS 120B; otro idioma → Qwen3 27B; árabe → ALLaM.
- Medido: primer token 468 ms (20B) y 568 ms (120B); respuesta corta completa ~1,2 s.

- Modelo: `openai/gpt-oss-120b` vía Groq (nivel gratuito). Respuesta típica medida: ~2,5 s de extremo a extremo.
- Si el proxy falla o se agota, la app cae al servicio anterior (streaming) y sigue respondiendo.
- Código del proxy: `proxy.gs` (no se publica con la clave dentro; la copia desplegada vive en el proyecto de Apps Script del titular).

## Backlog (por orden)

1. Cerebro mejor y más rápido: endpoint con cuenta gratuita (Groq o Gemini) detrás de un proxy, con el servicio actual como respaldo.
2. Imágenes y archivos: modelo con visión y lectura de documentos.
3. Búsqueda web gratuita.
4. Varios modelos en equipo (uno rápido para lo simple, uno grande para lo difícil).
5. Aprendizaje entre personas, con privacidad por delante:
   - Lo que cada persona enseña en Memoria se queda en su navegador y NO se envía a nadie.
   - Nada de conversaciones enteras: solo lo que la persona marque expresamente como "compartir con Kragea" (un botón por mensaje o por nota), y sin datos personales.
   - Ese material marcado entra en la siguiente ronda de entrenamiento como ejemplo, revisado antes de publicarlo en el repositorio.
   - Si algún día hay cuentas, el aviso tiene que decir claro qué se comparte y qué no, y poder borrarlo.
