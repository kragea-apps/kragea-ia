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
- Última medición: **48/48 = 100%** (24 casos en una pasada y 24 en otra), media ~3,1 s. Antes de los arreglos de hoy: 46/48.
- Antes de Groq: 12/12 en batería de 12, media 3,15 s. Con Groq: media **1,8 s**.

## Arreglos en el worker
- Cuenta de horas determinista (9:15 + 2h47 = 12:02).
- Restricción "sin la letra X": tres candidatas y elige la que cumple.
- "Devuelve exactamente esto y nada más": se devuelve tal cual.
- Si todas las patas fallan: último intento suelto y, si tampoco, mensaje claro en vez de respuesta vacía.
- Restricción de letra: cinco candidatas y, si fallan, se prueban con Groq. Arreglado r02 y r03.
- Número exacto de palabras o de frases (también con la cifra en palabras: "dos", "seis"): se cuenta la respuesta y se corrige con el dato delante.
- OpenRouter sin cuota → Ultra 6/7 contestan con Groq.

## Cloudflare
Token limitado `kragea-ia-deploy` en la bóveda; despliega sin clave global. **Falta rotar/retirar la clave global.**

## Pendiente
1. Reintentar fine-tuning en Colab (no corrió; el diálogo de reinicio quedó abierto).
2. Kilo AI Gateway y Fireworks si no piden tarjeta.
3. Rotar la clave global de Cloudflare: APARCADO por decisión de main. Bloqueado porque el diálogo de verificación de identidad deja el botón Verify deshabilitado al introducir el código de forma programática. No se le pide nada al usuario.

## Reglas del producto (no tocar)
Sin datos personales · nunca "gratis/gratuito" · nunca "112" · sin emojis en la interfaz · azul #0f62fe solo acento · tiene que leerse como IA, nunca mar · publicar sin pedir permiso · nunca gastar dinero · comprobar cada cambio en la app viva antes de publicar.
