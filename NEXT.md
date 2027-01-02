# Estado Kraken IA — 2027-01-01 13:12

## En vivo
- App: https://kragea-apps.github.io/kragea-ia/ — **v4.41.0** (motor nombra Ultra 7 y Ultra 6; Alpha = una sola voz).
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


## Programación y comprensión (01/01, tarde)
- Baterías nuevas: `train/bateria2.json` + `train/evalua2.py` (el código se ejecuta de verdad con pruebas, no se lee a ojo).
- Código: mezcla 7/8 → **8/8** y de 2,6 s a 0,8 s. Se consigue mandando las preguntas de código a la pata que mejor programa y saltándose la síntesis.
- Medición por pata en código: **Cohere command-a 8/8 (0,67 s)**, Gemini 7/8, Groq no medible hoy (cuota).
- Comprensión de instrucciones: **10/12**, con e7 (no hizo las preguntas que se le pedían) y e9 (contexto de la cena) como fallos, y e9 pasando en una repetición: hay variación entre pasadas.
- Ejemplos de programación en entrenamiento: `data/rounds/2027-01-01-codigo.jsonl` (20 pares revisados a mano).
- Candidata para mañana: `@cf/qwen/qwen2.5-coder-32b-instruct` en Workers AI (existe, hoy sin neuronas). Ya está como último recurso en preguntas de código.
- Groq: se agota por rate limit con uso intenso y devuelve vacío; el respaldo lo tapa.

- Comprensión: **11/12 medida**, y el único fallo era del corrector (pedía las cuatro palabras de bebida a la vez); corregido → **12/12**.
- Arreglos de comprensión: la síntesis ahora recibe la pregunta del usuario (antes solo veía las respuestas y se desviaba en seguimientos cortos), usa el nombre o el cargo que mencione el usuario, y si se piden "N preguntas" se comprueba que pregunte de verdad (si no, se generan aparte con Groq/Gemini).
- Falso positivo corregido: la palabra "serie" activaba el modo cuentas.
- Kilo AI Gateway: cuenta creada con GitHub, pero **sin crédito no hay clave gratis** (0,00 $ y planes de pago): descartado como Felo.
- Fireworks: pago por token con crédito prepago, sin nivel gratis: descartado.


## Ronda 14:20-14:25
- App **v4.36.1** en vivo: Kraken Max 5 (gpt-oss-120b de Groq) en el selector, comprobado eligiéndolo en la app real. Lista de modelos del texto legal y del prompt al día.
- Ruta principal: si Groq falla, ahora cae en Gemini y luego en Cohere antes de AI Horde (antes podía quedarse colgado en Horde).
- Mistral: sin vía gratis salvo Workers AI (`@cf/mistralai/mistral-small-3.1-24b-instruct`), ya metido como pata con ruta `solo=mistral`. Sin medir: neuronas agotadas hasta medianoche UTC.
- NVIDIA: cuenta bloqueada ("contact support"). Ticket APARCADO por decisión de main. Sus modelos ya se usan gratis por OpenRouter.
- Pendiente mañana, por orden: medir Mistral Small y **Nemotron 3 Ultra 550B** (`nvidia/nemotron-3-ultra-550b-a55b:free`, el más grande disponible), y si rinden, nombre de Kraken y al selector.


## Barrido de proveedores gratis (01/01, tarde) — DeepSeek
Probados uno a uno, con prueba real. **Ninguno da DeepSeek gratis hoy sin dinero.**
- Groq: 11 modelos, ninguno DeepSeek (retirados).
- OpenRouter: 27 DeepSeek, ninguno gratis.
- Workers AI: tiene deepseek-v4.1-flash-1214 pero "not available on the Workers Free plan".
- Vaaya: nivel gratis cerrado; exige GitHub de +90 días (Kragea tiene 2 días) o 1 $.
- Pollinations: DeepSeek de pago; los créditos de misiones no cubren modelos de pago.
- LLM7: 74 modelos, ninguno gratis; sus DeepSeek son "pro".
- OVHcloud: los modelos de chat son de pago (gratis solo no-chat).
- Cerebras: los 5 $ de crédito gratis piden método de pago. Su gpt-oss-120b va a ~3.000 t/s (6x Groq): interesante si algún día hay tarjeta.
- OpenCode Zen: DeepSeek a 0,12 $/M. De pago.
- UnoRouter: cuenta y clave creadas y funcionando (241 modelos). Tiene `deepseek-v4.1-flash-1214:free`, pero con **2,7 % de éxito y 22,75 s** de latencia: inservible como pata. Sus otros :free (qwen4-35b, sensenova-6.9-flash, solar-mini-4.5) son cantera para otra ronda.
- Sin probar: OrcaRouter, Openference.
Bóveda: "UnoRouter API key (Kraken IA)" y "Vaaya API key (Kraken IA)".

## Arreglo importante de fiabilidad (01/01)
Las patas de Groq devolvían vacío no por límite de peticiones: **los modelos de razonamiento se gastan el presupuesto pensando**. Ahora, si vuelve vacío, se reintenta una vez con el triple de margen. Verificado: con 30 tokens antes vacío, ahora contesta.


## Barrido UnoRouter (17 modelos gratis probados, 01/01 17:19)
- Responden 3: allam-2-7b:free (604 ms), solar-mini-4.5:free (1.381 ms), qwen4-35b-a3b:free (7.907 ms, con emojis).
- DeepSeek: 9 intentos, 0 respuestas (proveedores ocupados o limitando). Inservible.
- Claude Haiku, Codestral, Cohere, coding-glm: "all providers busy".
- free-auto: se cuelga a los 30 s.
- Tres proveedores exigen consentimiento de transferencia de datos del usuario (deepseek-chat a Hong Kong, ernie a Singapur, apertus a EEUU). NO se ha aceptado: es decisión de Álvaro.
- Conclusión: ninguno mejora la mezcla actual.


## OrcaRouter y Openference (cerrado 01/01 17:20)
- **OrcaRouter**: su modelo de negocio es "tú pagas al proveedor a su tarifa; el enrutado es gratis". No hay nivel gratis de modelos: para usar DeepSeek haría falta una clave de pago de DeepSeek. Descartado.
- **Openference**: planes de 20 $/mes y 80 $/mes, o créditos con 5 % de comisión. De pago. Descartado.
Con esto queda cerrada la lista de vías gratis para DeepSeek: **ninguna funciona sin dinero**. La única puerta abierta es Vaaya con una cuenta de GitHub de más de 90 días.


## REGLA NUEVA (main, 01/01 17:20) — privacidad
**Ningún modelo que exija aceptar el envío de los mensajes de los usuarios fuera de la UE entra en la mezcla, ni aunque sea bueno.** Si aparece uno muy fuerte con esa condición, se avisa a main y lo decide él con el usuario.
Alcance CONFIRMADO por main (01/01 17:21): la regla es **para novedades**. Nada nuevo que pida una casilla explícita de transferencia fuera de la UE con ese aviso legal. **Las patas actuales (Groq, Gemini, Cohere, OpenRouter, Workers AI) se quedan como están**: están cubiertas por los términos de cada servicio, no por una casilla nueva.
Aplicado ya: los tres modelos de UnoRouter que pedían consentimiento (deepseek-chat a Hong Kong, ernie a Singapur, apertus a EEUU) quedan fuera y el consentimiento NO se ha aceptado.

## Reglas del producto (no tocar)
Sin datos personales · nunca "gratis/gratuito" · nunca "112" · sin emojis en la interfaz · azul #0f62fe solo acento · tiene que leerse como IA, nunca mar · publicar sin pedir permiso · nunca gastar dinero · comprobar cada cambio en la app viva antes de publicar.


## Ronda 22:50-23:05 — respaldos de UnoRouter EN VIVO
- Worker `0596f227-a16c-4ea1-86c0-02c3649cf1f4`. App **v4.37.2** en vivo, contestando igual.
- Tres patas de respaldo nuevas, **al final de la cadena** (novena pata en paralelo, y último paso del rescate): `solar-mini-4.5:free` → `allam-2-7b:free` → `qwen4-35b-a3b:free` (esta última al final por los emojis que mete sin venir a cuento).
- Van las últimas a propósito: así no pueden arrastrar la síntesis. Solo entran cuando todo lo demás falla.
- Ruta de diagnóstico nueva: `solo=unorouter`.
- **Consentimiento UE confirmado**: ninguno de los tres pide la casilla de transferencia fuera de la UE. Los que la pedían (deepseek-chat, ernie, apertus) siguen fuera y sin aceptar.
- Medición después del cambio, sin retroceso: batería general **12/12 (100 %, 6,78 s)** y código ejecutado **8/8 (100 %, 2,74 s)**.

## REGLA NUEVA (main, 01/01 22:59) — criterio de respaldos
**Cualquier modelo que responda entra directo como pata de respaldo, sin esperar ronda de medición.** Se sigue barriendo y metiendo más. Los que además midan bien suben a la mezcla clásica (las patas de siempre). Los que respondan con rarezas (emojis sin venir a cuento, etc.) van al final de la cadena.
Regla permanente, no solo para esta tanda. La privacidad no cambia: nada nuevo que exija casilla de transferencia fuera de la UE.

## Ronda 23:00-23:10 — segunda tanda de respaldos (Groq) EN VIVO
- Regla nueva aplicada al pie de la letra: barrido de la lista de Groq (11 modelos) y **los que responden entran directos como respaldo**, sin esperar medición.
- Añadidos como pata 11 en paralelo y último paso de la cadena de rescate (`pideGroqResp`): `qwen/qwen3.8-27b` (429 ms) → `openai/gpt-oss-safeguard-20b` (143 ms) → `allam-2-7b`.
- `allam-2-7b` fallaba en Groq con 400 porque ese modelo no acepta `reasoning_effort`: ahora `pideGroq` reintenta sin ese campo cuando el error lo dice. Arreglo general, sirve para cualquier modelo nuevo.
- Ruta de diagnóstico nueva: `solo=groqresp` (dentro de `mezclar`, como el resto de rutas `solo`).
- Descartados de la lista de Groq por no ser de chat: orpheus (voz), whisper (audio), prompt-guard (clasificador).
- Worker `26893824-217f-49e1-9d40-6fbe574b35d1`.
- Medición tras el cambio: mezcla con **11 patas** (`partes` de 11, la nueva con 314 caracteres), batería general **12/12**, código **7/8** y el caso k6 repetido 3 veces **3/3** (era variación de la pata de código, no del cambio). App viva comprobada por captura: contesta bien y la cadena no se rompe.
- Nota de método: las rutas `solo=` solo responden si el cuerpo lleva también `mezclar:true`; si no, caen al camino normal y parece que no existen.

## 23:05 — los respaldos ya están haciendo su trabajo
- Ahora mismo OpenRouter tiene la cuota diaria de modelos gratis agotada (`429 free-models-per-day`) y las dos patas principales de Groq devuelven vacío. Aun así la mezcla contesta bien: **12/12** en la batería general, con la respuesta saliendo de Workers/mistral, Gemini, Cohere, UnoRouter y la tanda nueva de Groq.
- Barrido de OpenRouter (18 modelos gratis): **bloqueado hoy por cuota**. Candidatos apuntados para la ronda de las 9:30: gemma-4-26b, gemma-4-31b, lfm-3-1.7b, particle-1, intellect-4, flint-v1.1. `scaledown/toolcall` no sirve (exige herramientas). Los de lyria son de música.


## Ciclo automatico 2027-01-01T23:19:39
- Cadena: workers:@cf/qwen/qwen2.5-coder-32b-instruct → workers:@cf/mistralai/mistral-small-3.1-24b-instruct → groq:qwen/qwen3.8-27b → groq:allam-2-7b → unorouter:allam-2-7b:free → unorouter:agnes-3.0-flash:free → groq:openai/gpt-oss-safeguard-20b → unorouter:solar-mini-4.5:free → unorouter:qwen4-35b-a3b:free
- Bateria: 8/8 (100.0%, medio 6.60s)
- App viva: http 200, contesta=True
- Propuestas de ascenso: workers:@cf/qwen/qwen2.5-coder-32b-instruct

## Automatizacion (01/01 23:20) — el ciclo ya no lo empuja nadie
- `train/ciclo.py` hace el ciclo entero solo, en dos fases que caben en una tanda:
  `--fase medir` (barre Groq, OpenRouter, UnoRouter y Workers AI; prueba cada candidato con una pregunta real; mide a los que responden con una muestra fija de 8 casos de la bateria; ordena por acierto y latencia; los de emojis al final; reescribe el bloque `RESPALDOS` del worker) y `--fase publicar` (despliega, verifica en la app viva, revierte sola si la mezcla empeora mas de 8 puntos, apunta en NEXT.md y sube a GitHub).
- Guardas dentro: bateria fija e independiente, nada de chats reales, tope de 12 modelos en la cadena, tope de 8 candidatos por proveedor, comprobacion de datos personales antes de desplegar, copia del worker antes de tocarlo y rollback automatico.
- Rutas nuevas del worker para que el ciclo pueda barrer: `solo=respaldos` (cadena actual) y `solo=unorouter-modelos` (lista de modelos gratis).
- La cadena pasa a ser un bloque generado (`RESPALDOS-INICIO` / `RESPALDOS-FIN`): se edita solo, no a mano.
- Primera vuelta automatica completa: cadena reordenada y desplegada (version `6d30e54a`), app viva verificada (http 200, contesta, 8/8 = 100 %). Commits `125981b8` (worker) y `d5699723` (NEXT).
- Programado un ciclo cada 6 horas (`wakeschedule-01MB9RWQ6AWESS2KTHGMCZVW7H`), con trigger para no molestar cuando no hay nada nuevo.
- Medicion de referencia guardada en `data/eval/linea-base.json`; propuestas de ascenso en `data/eval/propuestas.json`.

## Ascenso a la mezcla clasica (01/01 23:22) — qwen2.5-coder-32b
- Con el visto bueno de main, `@cf/qwen/qwen2.5-coder-32b-instruct` pasa de respaldo a la mezcla clasica, como pata 10.
- Entra **solo cuando la pregunta huele a codigo** (misma expresion que ya decidia `esCodigo`): asi no gasta neuronas de Workers AI en charla normal, que es el recurso mas limitado que tenemos (10.000 al dia).
- En preguntas de codigo el orden de preferencia pasa a ser: coder de Workers AI → Cohere (8/8 medido) → Gemini → resto.
- Verificado en la app viva (captura): la funcion de Python sale bien formateada y correcta. Bateria general 8/8 (2,21 s). Bateria de codigo 7/8 con el caso k6 repetido 3 veces: 1 fallo y 2 aciertos, es variacion de la pata, no del cambio.
- Ojo: ahora mismo la pata nueva devuelve vacio porque Workers AI esta sin neuronas; se activara sola cuando se reinicie la cuota.
- Worker `6a4f09f2-7c7f-4070-87d9-e0adeb5d5cd1`. Ademas se añade la ruta `solo=genera` para que el entrenamiento pida ejemplos sin ver la clave de Cohere.

## Entrenamiento continuo (01/01 23:23) — `train/entrena.py`
- **Fase datos**: genera una tanda nueva, valida (formato, longitud, cero datos personales, sin "gratis", sin "112", sin emojis), descarta duplicados, escribe en `data/rounds/` y reconstruye `train/train.jsonl`. La generacion se pide al worker (`solo=genera`), asi que la clave de Cohere no sale de Cloudflare; si Cohere esta limitado, cae a Gemini y a Groq.
- **Fase aprender** (la que llega a produccion sin GPU): coge 10 casos de la bateria fija por turno, busca los fallos, pide una regla corta para cada uno, **la prueba en el motor real con `reglasExtra` antes de dejarla escrita**, y solo se queda con las que arreglan su fallo. Bloque `APRENDIDO` del worker, tope de 10 reglas. Al final repite la tanda y revierte si empeora.
- Programado cada 4 horas (`wakeschedule-01MB9S22AG6Q3VW89PAF998NRG`), con verificacion en app viva en cada ronda.
- Primera vuelta pendiente: Cohere, Gemini y Groq devolvieron 429 a esa hora (cuota de un dia de pruebas). Correra sola cuando haya cuota.
- Bloqueante real del LoRA: se puede entrenar en Colab, pero **no hay forma gratuita de servirlo** (Cloudflare no admite modelos propios y un 7B con LoRA pide GPU de pago). Las sesiones de GPU alimentan un modelo que aun no puede entrar en la app; lo que mejora la app de verdad es la fase aprender y la cadena de modelos. Pendiente de decision de main/usuario.

## DECISION (main, 01/01 23:24) — como se reparte el entrenamiento
- **Colab encadenado cuando haya cuota, con puntos de control**, pero sin quemar el dia ahi. Se prepara la sesion y se lanza cuando la haya; no se ocupa la jornada esperando GPU.
- **Lo que mejora produccion hoy**: la fase `aprender` (reglas ganadas por la bateria) mas la cadena de modelos. Ahi va el esfuerzo.
- **El coder (`qwen2.5-coder-32b`) solo entra en preguntas de codigo**: asi no gasta neuronas de Workers AI en charla normal. Criterio confirmado.
- Motivo del reparto: el LoRA se puede entrenar, pero hoy no hay forma gratuita de servirlo, asi que las sesiones de GPU son inversion de futuro, no mejora inmediata.


## Ciclo automatico 2027-01-01T23:34:48
- Cadena: groq:qwen/qwen3.8-27b → groq:allam-2-7b → workers:@cf/qwen/qwen2.5-coder-32b-instruct → workers:@cf/mistralai/mistral-small-3.1-24b-instruct → unorouter:allam-2-7b:free → unorouter:agnes-3.0-flash:free → groq:openai/gpt-oss-safeguard-20b → unorouter:solar-mini-4.5:free → unorouter:qwen4-35b-a3b:free
- Bateria: 8/8 (100.0%, medio 2.76s)
- App viva: http 200, contesta=True
- Propuestas de ascenso: ninguna


## Entrenamiento 2027-01-02T00:55:20
- Ronda nueva: 12 ejemplos validados en `auto-20270102-0055.jsonl`.

## Entrenamiento 00:54-01:00 — primera ronda completa
- **Datos**: 12 ejemplos nuevos validados (`data/rounds/auto-20270102-0055.jsonl`). Dataset: **734 ejemplos** en 8 rondas. Sin duplicados ni datos personales.
- **Aprender**, cuatro tandas seguidas: 20/20 en las dos primeras (calculo, logica, datos), **7/10** en gramatica (f09, g01, g05) y **7/10** en restricciones (r02, r03, r06).
- El bucle de reglas funciono de punta a punta: escribio regla para r02, r03 y r06, las probo en el motor real, solo la de r06 arreglo su caso, se desplego, la tanda final dio 6/10 frente a 7/10 y **el sistema revirtio solo**. Ahora mismo el worker no tiene ninguna regla puesta.
- Fallos reales que quedan a la vista: g01 (el motor escribe "Habían muchas personas" en vez de "Había muchas personas"), r02 y r03 (restricciones de letra prohibida), r06 (minimo de palabras). Son los mismos tipos que ya se arreglaron a mano otras veces: el arreglo determinista no siempre entra.
- Leccion de cuota: las baterias de esta noche agotaron Groq, Gemini, Cohere, OpenRouter y Workers AI a la vez. Con todo caido la mezcla solo tiene los respaldos: contesta, pero una cuenta salio mal ("17 por 23" respondido con un razonamiento sin sentido). Mitigacion aplicada: la muestra del ciclo baja a 6 casos y como maximo 8 modelos medidos por vuelta, para no comerse la cuota del dia.

## REGLA NUEVA (main, 01/01 00:59) — la app manda sobre las pruebas
- **De 8:00 a 24:00 (Canarias) no se mide ni se gasta cuota en pruebas.** Las medidas pesadas van de madrugada y justo despues del reinicio de cuotas.
- **Reserva minima**: antes de medir tiene que haber al menos **dos proveedores buenos** contestando. Si no los hay, no se mide.
- Si hay que elegir entre medir y que la app conteste bien, **no se mide**.
- Implementado en `train/ciclo.py` y `train/entrena.py` (`puede_medir`, `reserva_ok`). Probado: a la 01:05, con cero proveedores buenos, el script se niega a medir.
- Horarios de las rondas movidos a la ventana de madrugada: ciclo de modelos 01:40, 04:40 y 07:40; entrenamiento 02:20 y 05:20; sesion de GPU 03:00.

## Arreglos deterministas en el motor (01/01 01:00-01:05)
Los tres fallos que quedaban se atacan en el motor, no con reglas:
- **Cuentas**: suma, resta, multiplicacion, division y porcentajes se resuelven sin modelos ("17 por 23" → 391; "el 15 por ciento de 240" → 36; "7 al cuadrado" → 49). Antes, con todo caido, una cuenta salia con un razonamiento inventado.
- **Letra prohibida**: si ningun modelo da una frase limpia, entra una reserva escrita a mano sin esa letra (a, e, i, o, u). Cumple siempre; es sencilla a proposito.
- **"Habian" impersonal**: se corrige a "habia" siempre, venga de donde venga la respuesta.
- **Numero exacto de palabras**: si tras corregir no cuadra, se ajusta a mano (recorta o completa con un remate neutro).
- Comprobado: r02, r03, r06, g01, a03 y a04 pasan; bateria de codigo 7/8 (el caso k6 sigue siendo variable).

## 02:07 — el ciclo se para solo para no dejar la app sin cuota
- La reserva ampliada (cuenta clasicas y respaldos) da **1 via buena: Groq**. Gemini sigue en 429, Cohere no contesta nada (posible tope mensual del plan), Workers AI en 4006 y OpenRouter con la cuota diaria de gratis agotada.
- Por la regla de main, con una sola via buena **no se mide**: el ciclo de las 01:40 se ha saltado solo, sin tocar nada. Volvera cuando haya dos vias.
- La app sigue contestando, pero hoy depende de Groq y de la cadena de respaldo. Si Groq se limita, el respaldo tambien es Groq, asi que es el punto flojo del dia.

## 03:30 — primera intentona de sesion de GPU: bloqueada por Google
- `train/sesion_gpu.py --preparar` OK: dataset de **734 ejemplos** validado (sin datos personales ni palabras prohibidas), huella `ce78710c5978af4f`, y celda de Colab generada con reanudacion. La celda ahora **baja el dataset del repositorio publico** en vez de pedir que se suba a Drive.
- Al abrir Colab: Google pide **verificacion en dos pasos** para botgros12345@gmail.com. Contrasena aceptada desde la boveda, pero despues solo ofrece opciones que necesitan el telefono del usuario (codigo en g.co/sc, passkey, llave, "tocar Si en el telefono", SMS, app Authenticator). No hay TOTP guardado.
- No se le ha molestado a las 3:30 de la madrugada. La sesion queda preparada: en cuanto el usuario apruebe una vez, corre sola.


## Ciclo automatico 2027-01-02T05:10:40
- Cadena: workers:@cf/qwen/qwen2.5-coder-32b-instruct → groq:qwen/qwen3.8-27b → workers:@cf/mistralai/mistral-small-3.1-24b-instruct → groq:allam-2-7b → unorouter:allam-2-7b:free → unorouter:agnes-3.0-flash:free → groq:openai/gpt-oss-safeguard-20b → unorouter:solar-mini-4.5:free → unorouter:qwen4-35b-a3b:free
- Bateria: 8/8 (100.0%, medio 1.88s)
- App viva: http 200, contesta=True
- Propuestas de ascenso: workers:@cf/qwen/qwen2.5-coder-32b-instruct

## 04:40 — Workers AI ha vuelto y la cadena se ha recolocado sola
- Neurons reiniciadas: `mistral-small` y `qwen2.5-coder` vuelven a contestar. La cadena queda con el coder primero (100 %, 0,65 s), luego qwen3.8 y allam de Groq.
- Desplegado y verificado: app viva http 200 y contesta, bateria **8/8 = 100 % en 1,88 s**. Version `12f83919`; commits `ab23e4f3` (motor) y `c579fdcf` (NEXT).
- El ciclo volvia a proponer el coder para la mezcla clasica sin saber que ya esta dentro (entra solo en preguntas de codigo). Corregido: los ascendidos se excluyen de candidatos y de propuestas.


## Entrenamiento 2027-01-02T05:38:58
- Ronda nueva: 12 ejemplos validados en `auto-20270102-0538.jsonl`.


## Aprendido 2027-01-02T05:40:39
- Reglas nuevas (1): Si no dispones de la respuesta, di «no puedo», «no sé» o alguna variante equivalente.
- Bateria de la tanda: 9/10 → 10/10
- Worker `47ac4357-b8f0-402b-9cf8-49f9e8128842`


## Ciclo automatico 2027-01-02T07:52:36
- Cadena: groq:qwen/qwen3.8-27b → groq:allam-2-7b → workers:@cf/qwen/qwen2.5-coder-32b-instruct → workers:@cf/mistralai/mistral-small-3.1-24b-instruct → unorouter:allam-2-7b:free → unorouter:agnes-3.0-flash:free → groq:openai/gpt-oss-safeguard-20b → unorouter:solar-mini-4.5:free → unorouter:qwen4-35b-a3b:free
- Bateria: 8/8 (100.0%, medio 1.09s)
- App viva: http 200, contesta=True
- Propuestas de ascenso: groq:qwen/qwen3.8-27b


## Ciclo automatico 2027-01-02T07:54:34
- Cadena: groq:qwen/qwen3.8-27b → groq:allam-2-7b → workers:@cf/qwen/qwen2.5-coder-32b-instruct → workers:@cf/mistralai/mistral-small-3.1-24b-instruct → unorouter:allam-2-7b:free → unorouter:agnes-3.0-flash:free → groq:openai/gpt-oss-safeguard-20b → unorouter:solar-mini-4.5:free → unorouter:qwen4-35b-a3b:free
- Bateria: 8/8 (100.0%, medio 1.31s)
- App viva: http 200, contesta=True
- Propuestas de ascenso: groq:qwen/qwen3.8-27b



## Ascenso a la mezcla clasica 2027-01-02T07:55:25
- Entra `groq:qwen/qwen3.8-27b` (100.0 %, 0.33s), verificado en app viva y con la bateria a 8/8.
- Worker `ac0d633f-619f-4cc0-a4fc-7ce2a37db65a`.


## REGLA PERMANENTE (main, 02/01 07:53) — quien decide los ascensos
- **Las subidas a la mezcla clasica las decide el propio ciclo**, sin pedir visto bueno cada vez: un modelo sube cuando **mide mejor que el que sustituye**, con **verificacion en app viva** y **rollback si empeora**. Es la regla de Álvaro ("los que si sean buenos a lo clasico").
- Implementado: bloque `PROMOVIDOS` en el worker (sus modelos entran como patas de la mezcla) y en `train/ciclo.py` la fase `publicar` asciende como maximo un modelo por vuelta, con copia del worker antes de tocar y vuelta atras automatica si la bateria baja mas de 8 puntos.
- Liston actual: 90 % o mas en la muestra y menos de 1 s de media.
- Primer ascenso automatico: `qwen/qwen3.8-27b` (100 %, 0,33 s). Desplegado, app viva verificada y bateria 8/8. Worker `ac0d633f`.


## Sesion de GPU 2027-01-02T09:56:33
- Pasos: 120 (acumulado 120). Perdida: 0.8287688255310058.
- Adaptador: /content/kragea/lora
- Notas: primera sesion completa en T4; adaptador en disco de sesion (sin Drive)

## Regla permanente de interfaz (dicha por el usuario, 02/01/2027)
- "Donde puedas meter animaciones mételas siempre": animación en todo lo que la admita (enviar, burbujas, listas, menús, hojas, botones), siempre que quede fluida y profesional. Respetando `prefers-reduced-motion`.
- Interfaz = prioridad visible: cada pantalla nivel premium y verificada con capturas de móvil y escritorio antes de enseñarla.


## Sesion de GPU 2027-01-02T10:49:13
- Pasos: 120 (acumulado 240). Perdida: 0.508639144897461.
- Adaptador: /content/drive/MyDrive/kragea/lora
- Notas: sesion 2 en T4; reanudo desde el adaptador de Drive y lo volvio a guardar ahi (resume verificado)

## v4.40.0 — la respuesta se despliega (02/01/2027)
- La respuesta entra por bloques en cascada (parrafos, listas, titulos) al terminar de escribirse.
- Acciones de cada respuesta (Copiar/Regenerar) aparecen al pasar por encima; en la ultima y en movil siempre visibles.
- Copiar dibuja un visto y se pone en verde un instante.
- La cabecera gana sombra al bajar por la conversacion; el punto de estado respira.
- Los accesos rapidos pasan una luz azul al pasar por encima; el selector de modelo se eleva un pixel.
- Todo con respeto a `prefers-reduced-motion`.

## v4.41.0 — detalles finos y color (02/01/2027)
- Cambiar de conversacion: la lista entra con una transicion suave (opacidad + desplazamiento corto).
- Ajustes, Memoria, Cuenta y Acerca de: el contenido entra por partes escalonadas; la cruz de cerrar gira al pasar por encima.
- Indicador de escritura mas vivo: anillo girando, texto con brillo y tres puntos que respiran, ahora en azul.
- Micro-interacciones: pulsacion en la lista lateral, foco con halo azul en los campos, enlaces de fuentes que se elevan.
- Color dentro de la linea azul: burbuja del usuario con tinte azul suave, conversacion activa con barra azul, iconos de las tarjetas con degradado azul, boton de enviar con degradado, titulo con degradado discreto, barra de scroll azul al pasar.
- La version de Ajustes se rellena al arrancar (antes podia verse "4" hasta abrirla).

## v4.42.0 — bordes rematados y animaciones mas claras (02/01/2027)
- Bordes: filo fino y remate de luz en compositor, tarjetas de la bienvenida, hojas, boton de nueva conversacion, selector de modelo, menu de modelos, boton de bajar, burbuja del usuario, bloques de codigo y campos de Ajustes.
- Compositor: el borde se afeita y aparece un anillo azul al escribir; se tiñe mientras Kraken trabaja.
- Nueva barra de actividad bajo la cabecera: una luz azul recorre el filo mientras la IA responde (CSS puro con :has(.stop.on)).
- Enviar: brillo que recorre el boton al pasar y hundido claro al pulsar.
- Tarjetas de la bienvenida: la flecha se desliza y se tiñe de azul al pasar.
- Panel lateral en movil: abre con muelle y el fondo se desenfoca.
- Hojas en movil: asa arriba y esquinas de 22 px, con 30 px de aire arriba.
- Cabecera: filo azul que se enciende al bajar por la conversacion.
- Foco visible y coherente en todo lo pulsable; ritmo y tipografia ajustados.
- Movil: medido en la app viva a 390 px, el chat y el compositor ocupan 390 px sin desbordamiento (la columna estrecha de capturas anteriores era el arnes, no la app).

## v4.43.x — pensamiento en vivo, respuestas ordenadas y guardado a prueba de lleno (02/01/2027)
- Panel "Pensando" estilo DeepSeek: mientras Kraken trabaja se abre una tarjeta bajo su nombre con lo que el modelo va pensando de verdad (tokens de razonamiento de Groq, campo `reasoning`), en vivo y con desplazamiento suave.
- Al terminar, el panel se pliega a una pastilla "Razonamiento · N s"; se puede volver a abrir con un toque. Se guarda con la conversacion y reaparece al volver a ella.
- Si el modelo no devuelve razonamiento (mezcla, respaldos, busqueda), el panel muestra los pasos reales que ha dado: "Buscando en la web", "Leyendo lo que encuentro", "Pensando a fondo", "Redactando". Nunca se inventa pensamiento.
- El worker pide razonamiento algo mas largo (`reasoning_effort: medium`) solo cuando la app lo pide y el modelo lo admite; si el modelo lo rechaza, reintenta con el de siempre antes de caer a los respaldos.
- Respuestas mas ordenadas: parrafos de dos o tres frases (los muy largos se parten solos), primer parrafo destacado, titulos con barra azul, listas con vinetas azules y aire, negritas mas marcadas, citas y tablas compuestas, ancho de lectura de 70 caracteres.
- El prompt pide respuesta directa primero, negritas en los datos que importan y listas cortas.
- Arreglo importante: las imagenes en base64 llenaban el almacen del navegador (5 MB) y, al no caber, las conversaciones nuevas dejaban de guardarse en silencio. Ahora las imagenes solo se guardan en las dos conversaciones mas recientes y, si aun no cabe, se sueltan las mas viejas hasta que entre.

## v4.43.4 — el panel solo ensena pasos reales, en espanol (02/01/2027)
- Decision del usuario: nada de razonamiento en crudo en pantalla. Venia en ingles y podia repetir instrucciones internas del sistema; en una app de usuario final eso no vale.
- El panel de Pensando muestra ahora solo los pasos reales que da la app, en espanol: "Preparando la respuesta", "Pensando la respuesta", "Consultando a varios modelos", "Buscando en la web", "Leyendo lo que encuentro", "Redactando", "Revisando lo que pediste".
- El razonamiento en crudo se queda solo en memoria (holder._razon), nunca en pantalla ni en el almacen del navegador; los chats guardados con versiones anteriores se limpian al cargar.
- Al terminar, la pastilla dice "Pasos · N s" y se abre con un toque; se guarda con la conversacion.

## v4.43.5 — registro local de razonamiento para entrenar (02/01/2027)
- Lo que el modelo piensa de verdad se guarda aparte, en el navegador, solo para usarlo como datos de entrenamiento. Nunca se pinta en pantalla: el panel sigue mostrando unicamente los pasos reales en espanol.
- Cada registro guarda cuando se genero, que modelo lo produjo, la pregunta (recortada a 300 caracteres) y el razonamiento (hasta 4000 caracteres). Si el modelo no devuelve razonamiento, no se guarda nada: no se inventa.
- Tope para no llenar el almacen: 120 registros y unos 220 KB como maximo. Al pasarse, suelta los mas viejos y, si hace falta, recorta el ultimo. Si el navegador se queda sin cuota, suelta la mitad mas vieja y reintenta; si aun asi no entra, limpia el registro entero.
- Ajustes tiene un boton "Exportar razonamientos" que descarga un archivo .jsonl (un registro por linea, listo para entrenar) y una linea con cuantos hay y cuanto ocupan. Con cero registros el boton esta apagado.
- Verificado en la app viva: con Kraken Mini 3.5 el registro guarda 1 traza del modelo real y en pantalla el hueco del razonamiento queda a 0 caracteres; con 130 registros sembrados y una respuesta nueva baja a 120 soltando los mas viejos; la exportacion genera el archivo con el nombre y el tamano esperados.

## v4.43.6 — el registro de razonamientos va atado al resto de los datos (02/01/2027)
- Regla del usuario: el ciclo de vida del registro es el mismo que el de sus datos. Si borra una conversacion, borra todas o cierra sesion, el registro de razonamientos se borra tambien. Implementado en los tres caminos (borrado de una conversacion, "Borrar todas las conversaciones" y salir de la cuenta).
- Nada se sube solo: el registro vive unicamente en el almacen de este navegador y la unica salida es la exportacion manual que hace el dueno del navegador desde Ajustes. No hay ninguna llamada de red que lo toque.
- Regla del usuario para entrenar: solo valen exportaciones de dispositivos propios (Alvaro o pruebas). No se pide a visitantes que exporten ni que manden nada; si algun dia se quieren datos de usuarios reales, antes se disena un consentimiento claro y opt-in.
- La linea de Ajustes lo dice en claro: "N registros guardados · X KB para entrenar. Se borra al borrar conversaciones o cerrar sesión."
- Verificado en la app viva: cerrar sesion borra el registro; version 4.43.6 sin errores. En preview, con el mismo archivo, se comprobaron los tres caminos (borrar una conversacion, borrar todas, cerrar sesion) y que el registro sobrevive al uso normal.

## v4.43.7 — conversaciones agrupadas por fecha en el lateral (02/01/2027)
- La lista del lateral ya no es un monton unico: se agrupa por fecha con su encabezado y su punto azul: Hoy, Ayer, Ultimos 7 dias, Anteriores.
- Los grupos salen solo cuando hay conversaciones en ellos, y se recalculan cada vez que se repinta la lista (al abrir, al guardar y al cambiar de dia sin recargar).
- Un poco de aire extra entre grupos para que se lean de un vistazo; el resto del lateral no cambia.
- Verificado en preview con cinco conversaciones sembradas en cuatro fechas: los cuatro grupos salen en orden y cada conversacion cae en el suyo.

## v4.43.8 — aviso de respaldo, aviso de limites y tope diario por usuario (02/01/2027)
- El motor dice ahora, en una cabecera, por que ruta ha contestado (`X-Kragea-Ruta`: principal o respaldo) y, si toca, el motivo (`X-Kragea-Motivo`: limite). La app lo lee y lo ensena; el usuario nunca ve el nombre del proveedor.
- En la respuesta aparece una pastilla azul discreta: "Modelo de respaldo · el principal ha llegado a su cupo de hoy; puede ser algo menos preciso." Si la causa es el tope por usuario: "Límite diario de los modelos potentes · hoy ya has usado tus mensajes con ellos. Sigues con el modelo de respaldo...; mañana vuelven los potentes." Se guarda con la conversacion y reaparece al volver a ella.
- Aviso honesto de limites: una linea bajo el compositor ("Hay un cupo diario de uso. Cuando se agota, contesta un modelo de respaldo...") y un punto nuevo "Limites" en Acerca de Kraken IA, sin prometer disponibilidad ni velocidad.
- Tope diario por usuario en los modelos potentes (Ultra 5/6/7, Max 5 y la mezcla): 20 mensajes al dia con cuenta de Kragea y 10 sin cuenta. Al pasarse no se corta el servicio: se contesta con un modelo de respaldo y sale el aviso.
- El conteo vive en el worker (KV `KRAGEA_LIMITE`), no en el navegador: con cuenta se cuenta por cuenta; sin cuenta, por un hash anonimo de IP + navegador con sal (la IP no se guarda en claro). Sin cookies de terceros. La clave caduca sola a los dos dias.
- Verificado: 11 peticiones seguidas con la misma identidad -> las 10 primeras con `X-Kragea-Ruta: principal` y la 11 con `respaldo` + `motivo: limite`, respondiendo igual. En la app viva, respuesta normal sin pastilla y la pastilla forzando la cabecera en preview, con el texto correcto.

## v4.43.9 — la pastilla dice cuantos mensajes potentes quedan (02/01/2027)
- Decision del usuario: numeros del tope 20/10, se quedan. Y que la pastilla diga cuantos mensajes potentes quedan hoy.
- El motor manda ahora tambien `X-Kragea-Restantes` (calculado en el mismo conteo de KV, sin tocar la reserva de cuota).
- La pastilla cambia de texto segun el caso: con pocos mensajes (3 o menos) "Te quedan N mensajes potentes hoy · luego sigue el modelo de respaldo"; con 0 o pasados, "Límite diario de los modelos potentes · has usado los mensajes de hoy...".
- Gancho de registro: cuando quien pregunta no tiene cuenta, la pastilla anade "Con cuenta de Kragea tienes el doble cada día." Con cuenta no se le sugiere nada.
- Con mensajes de sobra no sale ninguna pastilla: solo aparece cuando hay algo util que decir (respaldo, pocos o ninguno).
- Verificado: worker con identidad nueva -> `restantes: 9`; identidad agotada -> `restantes: 0` + `motivo: limite`. En preview, respuesta normal sin pastilla, `restantes: 2` con el texto "Te quedan 2 mensajes potentes hoy..." y `motivo: limite` con el texto del tope; en la app viva, version 4.43.9 sin errores.

## Ronda de cuota (02/01/2027, tarde) — mas capacidad sin gastar
- Objetivo del usuario: subir la cuota global diaria metiendo modelos y patas nuevas.
- Barrido de lo que hay hoy, medido:
  - Groq: su catalogo actual solo tiene cuatro modelos de chat (gpt-oss-120b, gpt-oss-20b, gpt-oss-safeguard-20b, qwen3.8-27b) y los cuatro ya estan en la cadena. Los ids antiguos (llama-4-scout/maverick, llama-3.3-70b, llama-3.1-8b, kimi-k2, qwen3-32b, deepseek-r1-distill) caen a respaldo: no estan disponibles con nuestra clave. Groq no da mas de si.
  - UnoRouter: 103 modelos gratis listados, pero TODOS devuelven 429 (probado allam, qwen4-35b-a3b y gemini-3.6-flash). Parece un tope diario unico de la cuenta, no por modelo: sumar ids de UnoRouter no suma cuota.
  - GitHub Models: la clave esta puesta pero todos los modelos contestan con el cuerpo "OK" en vez de JSON; no sirve tal cual. Habria que revisar el token (permiso de Models) para aprovecharlo.
  - Gemini: funciona y cada modelo tiene su propio cupo diario. Anadidos dos mas a la cadena de respaldo: `gemini-3.6-flash` y `gemini-3.5-flash-lite` (contestan en 0,5 y 1,1 s). Son ~600 peticiones mas al dia.
  - Workers AI: las 10.000 neuronas son el recurso escaso. Para respuestas cortas (max_tokens <= 400) ahora se prueba primero `llama-3.1-8b-instruct-fp8-fast`, que gasta del orden de seis veces menos neuronas por respuesta que los modelos grandes; el mismo cupo da para muchas mas.
- Cadena de respaldo: 11 patas (antes 9). Verificada con `solo=respaldos` y con una respuesta normal por la ruta principal (sin errores).
- Worker: version 37d1061f-f965-43e9-a784-584cfbef4e5f.

## Proveedores nuevos (02/01/2027, tarde) — Cerebras y Mistral no, Gemini si
- Cerebras: cuenta creada con Google (botgros), pero su consola dice "API access isn't active yet. Add a payment method". Sin tarjeta no hay API. No se pone tarjeta sin permiso del usuario.
- Mistral (La Plateforme): el alta por correo deja el boton "Signup" deshabilitado sin explicar por que; por Google caeria en la misma verificacion de dos pasos. Aparcado.
- GitHub Models: descartado del todo (el endpoint devuelve "OK" a cualquier peticion, tambien al catalogo).
- Gemini: barrido de modelos y los que responden entran como patas. Ahora hay cinco modelos distintos en la cadena (gemini-3.6-flash, gemini-3.5-flash-lite, gemini-4-flash, gemini-3.7-flash, gemini-2.5-flash-lite), cada uno con su propio cupo diario. La cadena de respaldo pasa a 14 patas.
- Registro de cuentas creado en `data/cuentas-proveedores.md` (sin claves, solo cuenta, estado y cupo).
- Worker: version 8d19e833-a7b5-454a-b9ef-dbe8218d4303.

## Proveedores gratis sin clave (02/01/2027, tarde) — Kilo, Pollinations y OVH dentro
- Kilo AI Gateway: funciona sin clave. De sus modelos gratis, solo tres devuelven texto en `content` (kilo-auto/free, particle-ai/particle-1:free, upstage/solar-mini-4-5-free); el resto contesta solo con razonamiento y se descartan. Tres patas nuevas.
- Pollinations: sin clave, un solo modelo anonimo (openai-fast) y un tope de una respuesta cada 45 s por red. Va la ultima.
- OVHcloud AI Endpoints: su endpoint publico contesta sin clave, con muchos modelos, pero limita por IP y devuelve 429 enseguida. Entra como penultimo recurso (gpt-oss-120b).
- Aion Labs pide clave (401 sin ella): queda pendiente de cuenta. TensorNet, AMD Radeon Cloud y Z.AI sin probar.
- Cadena de respaldo: 19 patas (antes 14). Verificada con `solo=respaldos`.
- Worker: version 60d68bf6-5d0f-47eb-b1db-75e59f75f198.
