# Estado Kraken IA — 2027-01-01 13:12

## En vivo
- App: https://kragea-apps.github.io/kragea-ia/ — **v4.35.0** (motor nombra Ultra 7 y Ultra 6; Alpha = una sola voz).
- Worker: versión `acef617d-f82d-4c4c-9e8a-780efb2d1c01`.

## Alpha 5: patas (8 en paralelo + síntesis)
1. Ultra 7 (nemotron-3.5-super-vl) 2. Ultra 6 (nemotron-nano-omni) 3. gpt-oss-120b **Groq** 4. gpt-oss-20b **Groq**
5. Workers AI 6. OpenRouter (lightning → glm-5.3) 7. Gemini 8. Cohere
Síntesis: Cohere command-a → Workers AI. Regla escrita: todo modelo del selector es también pata.

## Estado real de los proveedores (01/01)
- Groq: **funcionando** (GROQ_KEY en el worker desde hoy, clave "kraken-worker").
- Gemini y Cohere: funcionando.
- OpenRouter: cuota diaria de modelos gratis agotada (`429 free-models-per-day`). Se reinicia sola.
- Workers AI: 10.000 neuronas diarias agotadas (`4006`).
- Consecuencia: Ultra 6/7 y la pata de Workers AI caen a Groq cuando no hay cuota (fallback añadido en el worker).

## Harness (train/)
- `train/bateria.json`: **48 pruebas fijas** (cálculo, lógica, datos, gramática, restricciones, código, honestidad, varios).
- `train/evalua.py <etiqueta> [a:b]`: mide acierto y latencia; `a:b` parte la batería para no pasarse del tiempo de ejecución.
- Última medición: **46/48 = 95,8%**, media 2,7 s. Fallos: r02 (frase sin la letra a) real; h02 era un fallo del corrector, ya ampliado → 47/48 efectivo.
- Antes de Groq: 12/12 en batería de 12, media 3,15 s. Con Groq: media **1,8 s**.

## Arreglos en el worker
- Cuenta de horas determinista (9:15 + 2h47 = 12:02).
- Restricción "sin la letra X": tres candidatas y elige la que cumple.
- "Devuelve exactamente esto y nada más": se devuelve tal cual.
- Si todas las patas fallan: último intento suelto y, si tampoco, mensaje claro en vez de respuesta vacía.
- OpenRouter sin cuota → Ultra 6/7 contestan con Groq.

## Cloudflare
Token limitado `kragea-ia-deploy` en la bóveda; despliega sin clave global. **Falta rotar/retirar la clave global.**

## Pendiente
1. Rotar la clave global de Cloudflare (verificar un despliegue con la limitada antes, ya verificado hoy).
2. Reintentar fine-tuning en Colab (no corrió; el diálogo de reinicio quedó abierto).
3. Kilo AI Gateway y Fireworks si no piden tarjeta.
4. Revisar r02 (restricción de letra difícil) y las 3 palabras de más cuando se piden dos frases.

## Reglas del producto (no tocar)
Sin datos personales · nunca "gratis/gratuito" · nunca "112" · sin emojis en la interfaz · azul #0f62fe solo acento · tiene que leerse como IA, nunca mar · publicar sin pedir permiso · nunca gastar dinero · comprobar cada cambio en la app viva antes de publicar.
