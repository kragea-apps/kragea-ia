# Registro de cuentas de proveedores

Una línea por cuenta. Nunca se apuntan claves aquí: las claves viven solo en los secretos del worker.

| Fecha | Proveedor | Cuenta | Estado | Cupo gratuito | Notas |
|---|---|---|---|---|---|
| 01/01/2027 | Groq | botgros12345@gmail.com | En uso | 100 pet./día y 200.000 tokens/día por modelo | 4 modelos de chat, todos en la cadena |
| 01/01/2027 | Google AI Studio (Gemini) | botgros12345@gmail.com | En uso | 300 pet./día por modelo | Cupo por modelo: cada modelo nuevo suma |
| 01/01/2027 | Cohere | botgros12345@gmail.com | En uso | Clave de prueba: 1.000 llamadas/mes | Síntesis y Kraken Pro 4 |
| 01/01/2027 | OpenRouter | botgros12345@gmail.com | En uso | 50 pet./día de modelos gratis | Con 10 créditos comprados subiría a 1.000, pero eso es dinero: no se toca |
| 01/01/2027 | Cloudflare Workers AI | cuenta de Cloudflare del proyecto | En uso | 10.000 neuronas/día | Compartidas por todos los modelos |
| 01/01/2027 | UnoRouter | botgros12345@gmail.com | En uso | Tope diario de la cuenta (no por modelo) | 103 modelos gratis listados; hoy devuelve 429 |
| 02/01/2027 | GitHub Models | kragea-apps | Roto | - | El endpoint devuelve "OK" a todo, incluso al catálogo. Fuera de la cadena |
| 02/01/2027 | Cerebras | botgros12345@gmail.com | Alta hecha, API inactiva | - | Pide método de pago para activar la API: no se pone tarjeta sin permiso |
| 02/01/2027 | Mistral (La Plateforme) | - | Sin alta | - | El registro por correo deja el botón deshabilitado; por Google caería en la misma verificación |
| 02/01/2027 | NVIDIA build.nvidia.com | - | Sin alta | Inferencia gratis con cuenta | El modal de acceso no avanza (boton Next sin efecto); pendiente de reintentar |
| 02/01/2027 | Kilo AI Gateway | sin cuenta (anonimo) | En uso | Tope por IP, sin clave | 3 modelos gratis con texto: kilo-auto/free, particle-ai/particle-1:free, upstage/solar-mini-4-5-free. Otros contestan solo razonamiento y no sirven |
| 02/01/2027 | Pollinations | sin cuenta (anonimo) | En uso | 1 respuesta cada 45 s por red | Un solo modelo anonimo (openai-fast). Va el ultimo de la cadena |
| 02/01/2027 | OVHcloud AI Endpoints | sin clave (endpoint publico) | En uso | Limite por IP, devuelve 429 enseguida | Muchos modelos (gpt-oss-120b, DeepSeek, Qwen...). Penultimo recurso |
| 02/01/2027 | Aion Labs | - | Sin alta | 20.000 tokens/dia con registro | Su API responde 401 sin clave: haria falta cuenta |
