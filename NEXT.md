# Estado Kraken IA — 2027-01-01 12:44

## En vivo
- App: https://kragea-apps.github.io/kragea-ia/ — **v4.35.0** (motor nombra Ultra 7 y Ultra 6; Alpha = una sola voz).
- Worker: versión `ba3a8c43-2003-45da-8a2c-609e231896bb` (última de esta tanda).

## Alpha 5: patas (8 en paralelo + síntesis)
1. Ultra 7 (nemotron-3.5-super-vl:free) 2. Ultra 6 (nemotron-nano-omni-30b:free)
3. gpt-oss-120b (Groq) 4. gpt-oss-20b (Groq) 5. Workers AI (scout → 70b → gpt-oss)
6. OpenRouter (lightning → glm-5.3) 7. Gemini (flash-lite → flash → 3-flash) 8. Cohere (command-a → r7b)
Síntesis: Cohere command-a → Workers AI gpt-oss-120b. Regla escrita en el código: todo modelo del selector es también pata.

## Harness (train/)
- `train/bateria.json`: 12 pruebas fijas, nadie las toca desde dentro.
- `train/evalua.py <etiqueta>`: mide acierto y latencia contra el worker y guarda en `data/eval/`.
- Histórico: base 75% (4,34 s) → patas 75% (3,08 s) → revisa 83,3% → **12/12, 3,15 s**.
- Pendiente: ampliar a 40-60 casos antes de promocionar modelos.

## Arreglos de esta tanda (en worker)
- Cuenta de horas determinista (9:15 + 2h47 = 12:02).
- Restricción "sin la letra X": pide 3 candidatas y elige la que cumple.
- "Devuelve exactamente esto y nada más": se devuelve tal cual.
- Síntesis con voz única: sin saludos, sin presentarse, sin listas si no se piden, sin inglés suelto.

## Cloudflare
- Token limitado `kragea-ia-deploy` en la bóveda; despliega sin clave global. **Falta rotar/retirar la clave global.**

## Pendiente siguiente ronda
1. Cuenta de Groq → encender las dos patas ya escritas (GROQ_KEY no existe).
2. Kilo AI Gateway y Fireworks si no piden tarjeta.
3. Batería a 40-60 casos.
4. Rotar la clave global de Cloudflare.
5. Fine-tuning: Colab se desconectó, no corrió; reintentar sin drama.

## Reglas del producto (no tocar)
Sin datos personales · nunca "gratis/gratuito" · nunca "112" · sin emojis en la interfaz · azul #0f62fe solo acento · tiene que leerse como IA, nunca mar · publicar sin pedir permiso · nunca gastar dinero · comprobar cada cambio en la app viva antes de publicar.
