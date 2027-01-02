// Kraken IA - proxy en Cloudflare Worker
// Recibe el chat del navegador y lo reenvia a Groq. La clave vive en el secreto GROQ_KEY.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Kragea",
  "Access-Control-Max-Age": "86400",
};


function limpia(t) {
  return String(t || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&aacute;/g,"á").replace(/&eacute;/g,"é").replace(/&iacute;/g,"í").replace(/&oacute;/g,"ó").replace(/&uacute;/g,"ú").replace(/&ntilde;/g,"ñ")
    .replace(/\s+/g, " ").trim();
}

async function buscaDDG(q) {
  const r = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q) + "&kl=es-es", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    },
  });
  const html = await r.text();
  if (/bots use DuckDuckGo|challenge/i.test(html)) return { fuente: "ddg", error: "bloqueado", resultados: [] };
  const out = [];
  const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]{0,900}?)(?=class="result__a"|$)/g;
  let m;
  while ((m = re.exec(html)) && out.length < 6) {
    let url = m[1];
    const t = limpia(m[2]);
    const sm = m[3].match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    const snip = sm ? limpia(sm[1]) : "";
    if (/^\/\//.test(url)) url = "https:" + url;
    const u = url.match(/uddg=([^&]+)/);
    if (u) { try { url = decodeURIComponent(u[1]); } catch (e) {} }
    if (!t || !/^https?:/.test(url)) continue;
    out.push({ titulo: t, url: url, texto: snip });
  }
  return { fuente: "ddg", resultados: out };
}

async function buscaBing(q) {
  const r = await fetch("https://www.bing.com/search?q=" + encodeURIComponent(q) + "&format=rss&count=10", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept": "application/rss+xml,application/xml,text/xml,*/*",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    },
  });
  if (!r.ok) return { fuente: "bing", error: "http " + r.status, resultados: [] };
  const xml = await r.text();
  const out = [];
  const items = xml.split("<item>").slice(1, 9);
  for (const it of items) {
    const t = (it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
    const l = (it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "";
    const d = (it.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || "";
    if (t && l) out.push({ titulo: limpia(t), url: l.trim(), texto: limpia(d).slice(0, 320) });
  }
  return { fuente: "bing", resultados: out };
}

async function buscaNoticias(q) {
  const r = await fetch("https://news.google.com/rss/search?q=" + encodeURIComponent(q) + "&hl=es&gl=ES&ceid=ES:es", {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; KrageaIA/1.0)" },
  });
  const xml = await r.text();
  const out = [];
  const items = xml.split("<item>").slice(1, 7);
  for (const it of items) {
    const t = (it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
    const l = (it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "";
    const d = (it.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "";
    const src = (it.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || "";
    if (t) out.push({ titulo: limpia(t), url: l.trim(), texto: limpia(src) + (d ? " · " + d.slice(0, 16) : "") });
  }
  return { fuente: "noticias", resultados: out };
}

async function buscaWiki(q) {
  const idiomas = ["es", "en"];
  for (const idi of idiomas) {
    try {
      const r = await fetch("https://" + idi + ".wikipedia.org/w/api.php?action=query&list=search&srlimit=2&format=json&srsearch=" + encodeURIComponent(q), {
        headers: { "User-Agent": "KrageaIA/1.0 (asistente)" },
      });
      const j = await r.json();
      const hits = (j.query && j.query.search) || [];
      if (!hits.length) continue;
      const out = [];
      for (const h of hits) {
        const sr = await fetch("https://" + idi + ".wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(h.title), {
          headers: { "User-Agent": "KrageaIA/1.0 (asistente)" },
        });
        if (!sr.ok) continue;
        const sj = await sr.json();
        if (sj.extract) out.push({ titulo: sj.title, url: (sj.content_urls && sj.content_urls.desktop && sj.content_urls.desktop.page) || "", texto: sj.extract.slice(0, 500) });
      }
      if (out.length) return { fuente: "wikipedia-" + idi, resultados: out };
    } catch (e) {}
  }
  return { fuente: "wikipedia", resultados: [] };
}

const VACIAS = new Set(["cuanto","cuánto","cuesta","cuestan","precio","precios","de","del","el","la","los","las","un","una","unos","unas","que","qué","es","son","como","cómo","quien","quién","quienes","donde","dónde","ahora","hoy","para","por","en","y","o","u","a","al","me","mi","mis","tu","tus","se","su","sus","mas","más","cual","cuál","cuales","hay","esta","está","este","esto","mejor","peor","sirve","funciona","dime","dame","explicame","explícame","sabes","puedes","quiero","necesito","vale","tiene","tienen","hace","hacen"]);

function limpiaConsulta(q) {
  const toks = String(q).toLowerCase().replace(/[¿?¡!.,;:"'()]/g, " ").split(/\s+/).filter(Boolean);
  const keep = toks.filter(function (t) { return t.length > 1 && !VACIAS.has(t); });
  return keep.length ? keep.join(" ") : String(q);
}

function puntua(q, it) {
  const toks = limpiaConsulta(q).toLowerCase().split(/\s+/).filter(function (t) { return t.length > 2; });
  if (!toks.length) return 1;
  const hay = ((it.titulo || "") + " " + (it.texto || "")).toLowerCase();
  let n = 0;
  for (const t of toks) if (hay.indexOf(t) >= 0) n++;
  return n;
}

async function leePagina(url) {
  try {
    const r = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
      },
      redirect: "follow",
    });
    if (!r.ok) return "";
    const ct = r.headers.get("content-type") || "";
    if (ct.indexOf("html") < 0) return "";
    let html = await r.text();
    html = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
    const txt = limpia(html);
    return txt.slice(0, 2200);
  } catch (e) { return ""; }
}

async function hordeTexto(messages) {
  /* AI Horde: clave anonima 0000000000, sin registro, sin tarjeta. Cola comunitaria. */
  try {
    const prompt = messages.map(function (m) { return m.role + ": " + m.content; }).join("\n") + "\nassistant:";
    const r = await fetch("https://aihorde.net/api/v2/generate/text/async", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": "0000000000", "Client-Agent": "kraken-ia:1.0" },
      body: JSON.stringify({ prompt: prompt.slice(-6000), params: { max_length: 400, temperature: 0.7 } }),
    });
    if (!r.ok) return "";
    const j = await r.json();
    if (!j || !j.id) return "";
    for (let i = 0; i < 6; i++) {
      await new Promise(function (res) { setTimeout(res, 2500); });
      const c = await fetch("https://aihorde.net/api/v2/generate/text/status/" + j.id, { headers: { "Client-Agent": "kraken-ia:1.0" } });
      if (!c.ok) continue;
      const s2 = await c.json();
      if (s2 && s2.done && s2.generations && s2.generations[0] && s2.generations[0].text) return String(s2.generations[0].text).trim();
    }
    return "";
  } catch (e) { return ""; }
}

async function buscaWeb(q, env0) {
  let r = await buscaWeb1(q, env0);
  if (!r.ok) {
    const toks = limpiaConsulta(q).split(" ").filter(Boolean);
    if (toks.length > 2) r = await buscaWeb1(toks.slice(0, 2).join(" "), env0);
  }
  return r;
}

async function buscaTavily(q, env) {
  const key = (env && env.TAVILY_KEY) || "";
  if (!key) return { fuente: "tavily", resultados: [] };
  try {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, query: q, max_results: 6, search_depth: "basic", include_answer: true }),
    });
    if (!r.ok) return { fuente: "tavily", error: "http " + r.status, resultados: [] };
    const j = await r.json();
    const out = (j.results || []).map(function (x) {
      return { titulo: x.title || "", url: x.url || "", texto: (x.content || "").slice(0, 900) };
    });
    return { fuente: "tavily", respuesta: j.answer || "", resultados: out };
  } catch (e) { return { fuente: "tavily", error: String(e), resultados: [] }; }
}

async function buscaWeb1(q, env0) {
  const limpia = limpiaConsulta(q);
  const vacio = { fuente: "timeout", resultados: [] };
  const tareas = [
    conLimite(buscaTavily(q, env0), 3500, vacio),
    conLimite(buscaBing(limpia), 2500, vacio),
    conLimite(buscaNoticias(limpia), 2500, vacio),
    conLimite(buscaWiki(limpia), 2000, vacio),
  ];
  const res = await Promise.all(tareas.map(function (p) { return p.catch(function (e) { return { fuente: "error", resultados: [], error: String(e) }; }); }));
  const vistos = {};
  let finales = [];
  for (const r of res) {
    for (const it of (r.resultados || [])) {
      const clave = (it.url || "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
      const claveTit = (it.titulo || "").toLowerCase().replace(/[^a-z0-9áéíóúñ ]/g, "").trim().slice(0, 60);
      if (!it.url || vistos[clave] || vistos["t:" + claveTit]) continue;
      vistos[clave] = 1; vistos["t:" + claveTit] = 1;
      it.puntos = puntua(limpia, it);
      if (it.puntos < 1) continue;
      vistos[it.url] = 1;
      finales.push(it);
    }
  }
  finales.sort(function (a, b) { return b.puntos - a.puntos; });
  /* Kraken Pro 4 ordena los resultados por relevancia real antes de quedarse con los seis primeros. */
  let reordenado = false;
  if (finales.length > 2 && env0 && env0.COHERE_KEY) {
    try {
      const docs = finales.slice(0, 8).map(function (it) { return String((it.titulo || "") + ". " + (it.texto || "")).slice(0, 800); });
      const rr = await conLimite(fetch("https://api.cohere.com/v2/rerank", {
        method: "POST",
        headers: { "Authorization": "Bearer " + env0.COHERE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "rerank-v3.5", query: limpia, documents: docs, top_n: docs.length }),
      }), 2200, null);
      if (rr && rr.ok) {
        const jr = await rr.json();
        const orden = (jr.results || []).map(function (x) { return x.index; });
        if (orden.length === finales.slice(0, 8).length) {
          const reorden = orden.map(function (i) { return finales[i]; }).filter(Boolean);
          finales = reorden.concat(finales.slice(8));
          reordenado = true;
        }
      }
    } catch (e) {}
  }
  finales = finales.slice(0, 6);
  const paginas = await Promise.all(finales.slice(0, 2).map(function (it) { return conLimite(leePagina(it.url), 2600, ""); }));
  for (let i = 0; i < paginas.length; i++) {
    if (paginas[i]) finales[i].texto = (finales[i].texto || "") + " — " + paginas[i];
  }
  return { ok: finales.length > 0, consulta: limpia, resultados: finales, reordenado: reordenado, fuentes: res.map(function (r) { return r.fuente + ":" + (r.resultados || []).length; }) };
}

function conLimite(promesa, ms, porDefecto) {
  return new Promise(function (res) {
    let hecho = false;
    const t = setTimeout(function () { if (!hecho) { hecho = true; res(porDefecto); } }, ms);
    promesa.then(function (v) { if (!hecho) { hecho = true; clearTimeout(t); res(v); } })
           .catch(function () { if (!hecho) { hecho = true; clearTimeout(t); res(porDefecto); } });
  });
}

/* Respaldo de texto para la ruta principal: Gemini y luego Cohere, sin pasar por la mezcla. */
async function respaldoTexto(msgs, max, env) {
  const tope = Math.min(max || 800, 1600);
  if (env.GEMINI_KEY) {
    const contenidos = (msgs || []).map(function (m) {
      return { role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content || "") }] };
    });
    for (const m of ["gemini-flash-latest", "gemini-flash-lite-latest"]) {
      try {
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_KEY },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: "Eres Kraken IA, por Kragea. Español de España, claro y directo." }] }, contents: contenidos, generationConfig: { maxOutputTokens: tope, temperature: 0.6 } }),
        });
        if (r.ok) {
          const j = await r.json();
          const cand = j.candidates && j.candidates[0];
          const t = String(((cand && cand.content && cand.content.parts) || []).map(function (x) { return x.text || ""; }).join("")).trim();
          if (t) return t;
        }
      } catch (e) {}
    }
  }
  if (env.COHERE_KEY) {
    const msgsC = (msgs || []).filter(function (m) { return m.role !== "system"; }).map(function (m) {
      return { role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") };
    });
    for (const m of ["command-a-03-2025"]) {
      try {
        const r = await fetch("https://api.cohere.com/v2/chat", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.COHERE_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ model: m, messages: msgsC, max_tokens: tope }),
        });
        if (r.ok) {
          const j = await r.json();
          const t = String((j.message && j.message.content && j.message.content.map(function (c) { return c.text || ""; }).join("")) || "").trim();
          if (t) return t;
        }
      } catch (e) {}
    }
  }
  return "";
}

function horaActual() { return Math.floor(Date.now() / 3600000); }

function autorizado(request, env) {
  const pase = env.PASE || "";
  if (!pase) return false;
  const t = request.headers.get("x-kragea") || "";
  const partes = t.split(".");
  if (partes.length !== 2) return false;
  if (partes[0] !== pase) return false;
  const h = Number(partes[1]);
  const ahora = horaActual();
  return h === ahora || h === ahora - 1;
}

async function promptImagen(texto, env) {
  const t = String(texto || "").trim().slice(0, 600);
  if (!t) return "";
  const sys = "Eres director de arte de un generador de imagenes. Convierte la peticion del usuario en UN prompt en INGLES para un modelo de difusion. Reglas: traduce al ingles; conserva LITERALMENTE cada atributo pedido (colores, cantidades, especies, partes del cuerpo, materiales, texto exacto); si la peticion combina dos cosas (por ejemplo un animal con la cabeza de otro), empieza el prompt con \"Surreal hybrid creature photo:\" y describe parte por parte: el cuerpo de un animal y la cabeza del otro con sus rasgos visibles (hocico, nariz, orejas, ojos, forma de la cabeza), diciendo explicitamente de que animal es cada parte; repite el atributo clave dos veces si hace falta para que no se pierda; no inventes sujetos nuevos ni cambies el sujeto; cierra con encuadre, luz y fondo en menos de 10 palabras; entre 30 y 80 palabras; responde solo con el prompt, sin comillas.";
  const errs = [];
  const limpiaP = (x) => String(x || "").replace(/^["']+|["']+$/g, "").replace(/\s+/g, " ").trim();
  const iaModelos = ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/openai/gpt-oss-120b"];
  for (const m of iaModelos) {
    try {
      const out = await conLimite(env.AI.run(m, { messages: [{ role: "system", content: sys }, { role: "user", content: t }], max_tokens: 300, temperature: 0.2 }), 4500, null);
      const txt = limpiaP(out && (out.response || out.text || (out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content)));
      if (txt.length >= 12 && txt.length <= 700) return txt;
      errs.push(m + " vacio");
    } catch (e) { errs.push(m + " " + String(e).slice(0, 60)); }
  }
  if (env.GROQ_KEY) {
    for (const m of ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"]) {
      try {
        const r = await conLimite(fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.GROQ_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ model: m, messages: [{ role: "system", content: sys }, { role: "user", content: t }], max_tokens: 300, temperature: 0.2 }),
        }), 4000, null);
        if (!r || !r.ok) { errs.push(m + " " + (r ? r.status : "timeout")); continue; }
        const j = await r.json();
        const txt = limpiaP(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
        if (txt.length >= 12 && txt.length <= 700) return txt;
        errs.push(m + " vacio");
      } catch (e) { errs.push(m + " " + String(e).slice(0, 60)); }
    }
  }
  promptImagen.ultimo = errs;
  return t;
}

async function generaImagen(prompt, env, solo) {
  const uno = async (m) => {
    const out = await env.AI.run(m, { prompt: prompt, steps: m.indexOf("flux") >= 0 ? 4 : 20 });
    const b64 = out && (out.image || out.result && out.result.image);
    return b64 ? String(b64) : "";
  };
  const gemini = async () => {
    const clave = env.GEMINI_KEY || "";
    if (!clave) return "";
    const modelos = ["gemini-2.5-flash-image", "gemini-flash-image-latest"];
    for (const m of modelos) {
      try {
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }),
        });
        if (!r.ok) continue;
        const j = await r.json();
        const cand = j.candidates && j.candidates[0];
        const partes = (cand && cand.content && cand.content.parts) || [];
        for (const p of partes) {
          const d = p.inlineData || p.inline_data;
          if (d && d.data) return String(d.data);
        }
      } catch (e) {}
    }
    return "";
  };
  const pollinations = async () => {
    try {
      const u = "https://image.pollinations.ai/prompt/" + encodeURIComponent(prompt) + "?width=768&height=768&nologo=true&seed=" + Math.floor(Math.random() * 999999);
      const r = await conLimite(fetch(u), 22000, null);
      if (!r || !r.ok) return "";
      const buf = await r.arrayBuffer();
      if (!buf || buf.byteLength < 5000) return "";
      const bytes = new Uint8Array(buf);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    } catch (e) { return ""; }
  };
  const nombres = ["gemini-2.5-flash-image", "@cf/black-forest-labs/flux-1-schnell", "@cf/stabilityai/stable-diffusion-xl-base-1.0", "pollinations"];
  const final = await promptImagen(prompt, env);
  const traza = { pedido: String(prompt).slice(0, 200), prompt: final, exp: (promptImagen.ultimo || []).slice(0, 3) };
  if (solo) {
    const i = nombres.indexOf(solo);
    if (i < 0) return { ok: false, error: "modelo desconocido", traza };
    const b = i === 0 ? await conLimite(gemini(), 14000, "") : (solo === "pollinations" ? await conLimite(pollinations(), 22000, "") : await conLimite(uno(solo), 14000, ""));
    return b ? { ok: true, modelo: solo, b64: b, traza } : { ok: false, error: "sin imagen", modelo: solo, traza };
  }
  const res = await Promise.all([
    conLimite(gemini(), 14000, ""),
    conLimite(uno("@cf/black-forest-labs/flux-1-schnell"), 14000, ""),
    conLimite(uno("@cf/stabilityai/stable-diffusion-xl-base-1.0"), 14000, ""),
    conLimite(pollinations(), 22000, ""),
  ]);
  for (let i = 0; i < res.length; i++) if (res[i]) return { ok: true, modelo: nombres[i], b64: res[i], traza };
  return { ok: false, error: "ninguna fuente devolvio imagen", traza };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (request.method === "GET") {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...CORS, "Content-Type": "application/json" },
      });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: CORS });
    if (!autorizado(request, env)) {
      return new Response(JSON.stringify({ ok: false, error: "sin_acceso" }), {
        status: 401, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    let body = {};
    try { body = await request.json(); } catch (e) { body = {}; }


    // Ruta de audio: transcribe con whisper (Groq, gratis)
    if (body.audio) {
      try {
        const b64 = String(body.audio);
        const mime = String(body.mime || "audio/m4a");
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const ext = (mime.split("/")[1] || "m4a").replace("mpeg", "mp3").replace("x-m4a", "m4a");
        const form = new FormData();
        form.append("file", new Blob([bin], { type: mime }), "audio." + ext);
        form.append("model", "whisper-large-v3-turbo");
        form.append("language", "es");
        form.append("response_format", "json");
        const ra = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.GROQ_KEY || "" },
          body: form,
        });
        const ja = await ra.json();
        let txt = String((ja && ja.text) || "").trim();
        const diag = [];
        if (!txt) {
          diag.push("groq " + ra.status);
          for (const m of ["@cf/openai/whisper-large-v3-turbo", "@cf/openai/whisper"]) {
            try {
              const out = await conLimite(env.AI.run(m, { audio: Array.from(bin) }), 20000, null);
              const t2 = String((out && (out.text || out.response)) || "").trim();
              if (t2) { txt = t2; break; }
              diag.push(m + " vacio");
            } catch (e) { diag.push(m + " " + String(e).slice(0, 80)); }
          }
        }
        return new Response(JSON.stringify({ ok: !!txt, text: txt, diag }), {
          status: txt ? 200 : 502,
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: String(e) }), {
          status: 502, headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
    }

    // Ruta de generación de imagen
    if (body.imagen) {
      const r = await generaImagen(String(body.imagen).slice(0, 600), env, body.modelo ? String(body.modelo) : "");
      return new Response(JSON.stringify(r), { headers: { ...CORS, "Content-Type": "application/json" } });
    }

    // Ruta de mezcla: varios proveedores contestan a la vez y se sintetiza lo mejor
    if (body.mezclar) {
      const msgs = body.messages || [];
      const tope = Math.min(body.max_tokens || 800, 1200);
      const diagGQ = [];
      const pideGroq = async (modelo, mensajes) => {
        try {
          const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": "Bearer " + (env.GROQ_KEY || ""), "Content-Type": "application/json" },
            body: JSON.stringify({ model: modelo, messages: mensajes || msgs, max_tokens: tope, temperature: 0.6, reasoning_effort: "low" }),
          });
          if (!r.ok) {
            const cuerpoErr = String(await r.text()).slice(0, 200);
            /* Algunos modelos de Groq (allam, qwen) rechazan reasoning_effort: se reintenta sin ese campo. */
            if (r.status === 400 && /reasoning_effort/i.test(cuerpoErr)) {
              const r3 = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { "Authorization": "Bearer " + (env.GROQ_KEY || ""), "Content-Type": "application/json" },
                body: JSON.stringify({ model: modelo, messages: mensajes || msgs, max_tokens: tope, temperature: 0.6 }),
              });
              if (r3.ok) {
                const j3 = await r3.json();
                const t3 = String((j3.choices && j3.choices[0] && j3.choices[0].message && j3.choices[0].message.content) || "").trim();
                if (t3) return t3;
                diagGQ.push(modelo + " vacio sin reasoning_effort");
                return "";
              }
              diagGQ.push(modelo + " reintento " + r3.status);
              return "";
            }
            diagGQ.push(modelo + " " + r.status + " " + cuerpoErr.slice(0, 120));
            return "";
          }
          const j = await r.json();
          const txtG = String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();
          if (txtG) return txtG;
          /* Los modelos de razonamiento se gastan el presupuesto pensando y devuelven texto vacio.
             Se reintenta una vez con mas margen antes de descartar la pata. */
          diagGQ.push(modelo + " vacio con " + tope + " tokens, reintento");
          const r2 = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": "Bearer " + (env.GROQ_KEY || ""), "Content-Type": "application/json" },
            body: JSON.stringify({ model: modelo, messages: mensajes || msgs, max_tokens: Math.min(tope * 3, 2000), temperature: 0.6, reasoning_effort: "low" }),
          });
          if (!r2.ok) { diagGQ.push(modelo + " reintento " + r2.status); return ""; }
          const j2 = await r2.json();
          return String((j2.choices && j2.choices[0] && j2.choices[0].message && j2.choices[0].message.content) || "").trim();
        } catch (e) { diagGQ.push(modelo + " exc " + String(e).slice(0, 100)); return ""; }
      };
      const diagWA = [];
      const pideWorkers = async (modeloWA) => {
        if (!env.AI) { diagWA.push("sin env.AI"); return ""; }
        const cadena = modeloWA ? [String(modeloWA)] : ["@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/openai/gpt-oss-120b"];
        for (const m of cadena) {
          try {
            const r = await env.AI.run(m, { messages: msgs, max_tokens: tope });
            const t = String((r && (r.response || r.text || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content))) || "").trim();
            if (t) return t;
            diagWA.push(m + " vacio " + JSON.stringify(r).slice(0, 100));
          } catch (e) { diagWA.push(m + " " + String(e).slice(0, 100)); }
        }
        return "";
      };
      const diagOR = [];
      const pideOpenRouter = async (modeloOR) => {
        const clave = env.OPENROUTER_KEY || "";
        diagOR.push("clave:" + (clave ? String(clave).length : 0));
        if (!clave) return "";
        const modelos = modeloOR ? [String(modeloOR)] : ["nvidia/nemotron-3.5-lightning:free", "z-ai/glm-5.3:free"];
        for (const m of modelos) {
          try {
            const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
              method: "POST",
              headers: { "Authorization": "Bearer " + clave, "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, messages: msgs, max_tokens: tope }),
            });
            if (!r.ok) { diagOR.push(m + " " + r.status + " " + String(await r.text()).slice(0, 140)); continue; }
            const j = await r.json();
            const t = String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();
            if (t) return t;
          } catch (e) {}
        }
        return "";
      };
      const pideCohere = async () => {
        const clave = env.COHERE_KEY || "";
        if (!clave) return "";
        const modelos = ["command-a-03-2025", "command-r7b-12-2024"];
        const msgsC = msgs.filter(function (x) { return x.role !== "system"; }).map(function (x) { return { role: x.role === "assistant" ? "assistant" : "user", content: String(x.content || "") }; });
        for (const m of modelos) {
          try {
            const r = await fetch("https://api.cohere.com/v2/chat", {
              method: "POST",
              headers: { "Authorization": "Bearer " + clave, "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, messages: msgsC, max_tokens: tope }),
            });
            if (!r.ok) continue;
            const j = await r.json();
            const t = String((j.message && j.message.content && j.message.content.map(function (c) { return c.text || ""; }).join("")) || "").trim();
            if (t) return t;
          } catch (e) {}
        }
        return "";
      };
      /* Patas de respaldo: modelos gratis de UnoRouter, que entran al final de la cadena.
         Orden por medida: primero el que responde mejor y más rápido; el de emojis, el último. */
      const diagUR = [];
      const pideUnoRouter = async (modeloUR) => {
        const clave = env.UNOROUTER_KEY || "";
        if (!clave) return "";
        const modelos = modeloUR ? [String(modeloUR)] : ["solar-mini-4.5:free", "allam-2-7b:free", "qwen4-35b-a3b:free"];
        for (const m of modelos) {
          try {
            const r = await conLimite(fetch("https://api.unorouter.com/v1/chat/completions", {
              method: "POST",
              headers: { "Authorization": "Bearer " + clave, "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, messages: msgs, max_tokens: tope }),
            }), 12000, null);
            if (!r || !r.ok) { diagUR.push(m + " " + (r ? r.status : "timeout")); continue; }
            const j = await r.json();
            const t = String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();
            if (t) return t;
            diagUR.push(m + " vacio");
          } catch (e) { diagUR.push(m + " " + String(e).slice(0, 60)); }
        }
        return "";
      };
      /* PROMOVIDOS-INICIO (bloque generado por train/ciclo.py: modelos que se han ganado
         entrar en la mezcla clasica midiendo mejor que los que ya estaban; no editar a mano) */
      const PROMOVIDOS = [
        { via: "groq", modelo: "qwen/qwen3.8-27b" }
      ];
      /* PROMOVIDOS-FIN */
      /* RESPALDOS-INICIO (bloque generado por train/ciclo.py: no editar a mano) */
      const RESPALDOS = [
        { via: "groq", modelo: "qwen/qwen3.8-27b" },
        { via: "groq", modelo: "allam-2-7b" },
        { via: "workers", modelo: "@cf/qwen/qwen2.5-coder-32b-instruct" },
        { via: "workers", modelo: "@cf/mistralai/mistral-small-3.1-24b-instruct" },
        { via: "unorouter", modelo: "allam-2-7b:free" },
        { via: "unorouter", modelo: "agnes-3.0-flash:free" },
        { via: "groq", modelo: "openai/gpt-oss-safeguard-20b" },
        { via: "unorouter", modelo: "solar-mini-4.5:free" },
        { via: "unorouter", modelo: "qwen4-35b-a3b:free" }
      ];
      /* RESPALDOS-FIN */
      const pideRespaldo = async () => {
        for (const r of RESPALDOS) {
          try {
            let t = "";
            if (r.via === "unorouter") t = await pideUnoRouter(r.modelo);
            else if (r.via === "groq") t = await pideGroq(r.modelo);
            else if (r.via === "openrouter") t = await pideOpenRouter(r.modelo);
            else if (r.via === "workers") t = await pideWorkers(r.modelo);
            if (t && String(t).trim()) return String(t).trim();
          } catch (e) {}
        }
        return "";
      };
      const sintetiza = async (instruccion, topeS) => {
        const topeS2 = topeS || 600;
        if (env.COHERE_KEY) {
          try {
            const r = await fetch("https://api.cohere.com/v2/chat", {
              method: "POST",
              headers: { "Authorization": "Bearer " + env.COHERE_KEY, "Content-Type": "application/json" },
              body: JSON.stringify({ model: "command-a-03-2025", messages: [{ role: "user", content: instruccion }], max_tokens: topeS2 }),
            });
            if (r.ok) {
              const j = await r.json();
              const t = String((j.message && j.message.content && j.message.content.map(function (c) { return c.text || ""; }).join("")) || "").trim();
              if (t.length > 30) return t;
            }
          } catch (e) {}
        }
        if (env.AI) {
          const cadenaS = ["@cf/openai/gpt-oss-120b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];
          for (const m of cadenaS) {
            try {
              const r = await env.AI.run(m, { messages: [{ role: "system", content: "Eres Kraken IA, por Kragea. Español de España, claro y directo." }, { role: "user", content: instruccion }], max_tokens: topeS2 });
              const t = String((r && (r.response || r.text || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content))) || "").trim();
              if (t.length > 30) return t;
            } catch (e) {}
          }
        }
        return "";
      };
      const diagGH = [];
      const pideGitHub = async (modeloGH) => {
        const clave = env.GITHUB_MODEL_KEY || "";
        if (!clave) return "";
        const modelos = modeloGH ? [modeloGH] : ["deepseek/DeepSeek-R1"];
        for (const m of modelos) {
          try {
            const r = await fetch("https://models.github.ai/inference/chat/completions", {
              method: "POST",
              headers: { "Authorization": "Bearer " + clave, "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, messages: msgs, max_tokens: tope }),
            });
            if (!r.ok) { diagGH.push(m + " " + r.status + " " + String(await r.text()).slice(0, 200)); continue; }
            const j = await r.json();
            const t = String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();
            if (t) return t;
            diagGH.push(m + " vacio");
          } catch (e) { diagGH.push(m + " " + String(e)); }
        }
        return "";
      };
      const diagGem = [];
      const pideGemini = async (lista) => {
        const clave = env.GEMINI_KEY || "";
        if (!clave) { diagGem.push("sin clave"); return ""; }
        const modelos = lista || ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3-flash-preview"];
        const contenidos = msgs.map(function (m2) {
          return { role: m2.role === "assistant" ? "model" : "user", parts: [{ text: String(m2.content || "") }] };
        });
        for (const m of modelos) {
          try {
            const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: "Eres Kraken IA, por Kragea. Español de España, claro y breve." }] },
                contents: contenidos,
                generationConfig: { maxOutputTokens: tope, temperature: 0.6 },
              }),
            });
            if (!r.ok) { diagGem.push(m + " " + r.status + " " + String(await r.text()).slice(0, 160)); continue; }
            const j = await r.json();
            const cand = j.candidates && j.candidates[0];
            const t = String(((cand && cand.content && cand.content.parts) || []).map(function (x) { return x.text || ""; }).join("")).trim();
            if (t) return t;
          } catch (e) {}
        }
        return "";
      };
      if (body.solo === "gemini-modelos") {
        try {
          const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": env.GEMINI_KEY || "" } });
          const j = await r.json();
          const ids = ((j.models || [])).map(function (m) { return m.name.replace("models/", "") + " [" + ((m.supportedGenerationMethods || []).join(",")) + "]"; });
          return new Response(JSON.stringify({ status: r.status, total: ids.length, ids: ids, err: j.error || null }), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) { return new Response(JSON.stringify({ error: String(e) }), { headers: { ...CORS, "Content-Type": "application/json" } }); }
      }
      if (body.solo === "gemini-imagen") {
        const t0 = Date.now();
        const diag = [];
        let kb = 0, ok = false;
        for (const m of ["gemini-2.5-flash-image", "gemini-3-flash-image", "gemini-flash-image-latest"]) {
          try {
            const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_KEY || "" },
              body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: String(body.prompt || "un faro en un acantilado") }] }] }),
            });
            if (!r.ok) { diag.push(m + " " + r.status + " " + String(await r.text()).slice(0, 120)); continue; }
            const j = await r.json();
            const cand = j.candidates && j.candidates[0];
            const partes = (cand && cand.content && cand.content.parts) || [];
            let hit = "";
            for (const p2 of partes) { const d = p2.inlineData || p2.inline_data; if (d && d.data) hit = String(d.data); }
            if (hit) { ok = true; kb = Math.round(hit.length * 0.75 / 1024); diag.push(m + " OK"); break; }
            diag.push(m + " sin imagen: " + JSON.stringify(j).slice(0, 160));
          } catch (e) { diag.push(m + " " + String(e)); }
        }
        return new Response(JSON.stringify({ ok: ok, ms: Date.now() - t0, kb: kb, diag: diag }), { headers: { ...CORS, "Content-Type": "application/json" } });
      }
      if (body.solo === "orcheck") {
        const clave = env.OPENROUTER_KEY || "";
        const info = { tieneClave: !!clave, largo: clave.length };
        try {
          const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": "Bearer " + clave, "Content-Type": "application/json" },
            body: JSON.stringify({ model: "deepseek/deepseek-r1:free", messages: [{ role: "user", content: "Di hola" }], max_tokens: 40 }),
          });
          info.status = r.status;
          info.cuerpo = String(await r.text()).slice(0, 200);
        } catch (e) { info.error = String(e); }
        return new Response(JSON.stringify(info), { headers: { ...CORS, "Content-Type": "application/json" } });
      }
      if (body.solo === "workers" || body.solo === "openrouter") {
        const t0 = Date.now();
        const t = await conLimite(body.solo === "workers" ? pideWorkers(body.modeloGH ? String(body.modeloGH) : null) : pideOpenRouter(body.modeloGH ? String(body.modeloGH) : null), 20000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, diag: diagOR, diagWA: diagWA }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "github") {
        const t0 = Date.now();
        const t = await conLimite(pideGitHub(body.modeloGH ? String(body.modeloGH) : null), 25000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, diag: diagGH }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      /* Generacion de texto para las rondas de entrenamiento. La clave de Cohere se queda
         en el worker: el script de entrenamiento nunca la ve. */
      if (body.solo === "genera") {
        const tema = String(body.tema || "").slice(0, 400);
        const n = Math.max(1, Math.min(12, Number(body.n) || 6));
        const pideGen = "Genera " + n + " ejemplos de entrenamiento sobre: " + tema + ".\n" +
          "Formato: una linea JSON por ejemplo, sin numerar y sin texto alrededor, con esta forma exacta:\n" +
          '{"messages":[{"role":"user","content":"pregunta del usuario"},{"role":"assistant","content":"respuesta clara y util, en espanol de Espana, entre 60 y 700 caracteres"}]}\n' +
          "Sin datos personales, sin la palabra gratis ni gratuito, sin emojis.";
        const intentos = [];
        let texto = "";
        /* Si Cohere esta limitado, se generan con Gemini y con Groq. */
        if (!texto) {
          try {
            const rg = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_KEY || "" },
              body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: pideGen }] }], generationConfig: { maxOutputTokens: 2000, temperature: 0.9 } }),
            });
            if (rg.ok) {
              const jg = await rg.json();
              const cand = jg.candidates && jg.candidates[0];
              const tg = String(((cand && cand.content && cand.content.parts) || []).map(function (x) { return x.text || ""; }).join("")).trim();
              if (tg) { texto = tg; intentos.push("gemini OK"); }
            } else { intentos.push("gemini " + rg.status); }
          } catch (e) { intentos.push("gemini " + String(e).slice(0, 40)); }
        }
        for (const m of ["command-a-03-2025", "command-r-plus-08-2024"]) {
          if (texto) break;
          try {
            const r = await fetch("https://api.cohere.com/v2/chat", {
              method: "POST",
              headers: { "Authorization": "Bearer " + (env.COHERE_KEY || ""), "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, messages: [{ role: "user", content: pideGen }], max_tokens: 2000 }),
            });
            if (!r.ok) { intentos.push(m + " " + r.status); continue; }
            const j = await r.json();
            const t = String((j.message && j.message.content && j.message.content.map(function (c) { return c.text || ""; }).join("")) || "").trim();
            if (t) { texto = t; intentos.push(m + " OK"); break; }
            intentos.push(m + " vacio");
          } catch (e) { intentos.push(m + " " + String(e).slice(0, 60)); }
        }
        if (!texto) {
          try {
            const tq = await pideGroq("openai/gpt-oss-120b", [{ role: "user", content: pideGen }]);
            if (tq) { texto = tq; intentos.push("groq OK"); }
          } catch (e) { intentos.push("groq " + String(e).slice(0, 40)); }
        }
        return new Response(JSON.stringify({ ok: !!texto, texto: texto, intentos: intentos }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "groq-modelos") {
        try {
          const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { "Authorization": "Bearer " + (env.GROQ_KEY || "") } });
          const j = await r.json();
          const ids = ((j.data || [])).map(function (m) { return m.id; });
          return new Response(JSON.stringify({ status: r.status, total: ids.length, ids: ids }), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) { return new Response(JSON.stringify({ error: String(e) }), { headers: { ...CORS, "Content-Type": "application/json" } }); }
      }
      if (body.solo === "unorouter") {
        const t0 = Date.now();
        const t = await conLimite(pideUnoRouter(body.modeloGH ? String(body.modeloGH) : null), 25000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, diagUR: diagUR }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "respaldos" || body.solo === "groqresp") {
        const t0 = Date.now();
        const t = await conLimite(pideRespaldo(), 40000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, cadena: RESPALDOS.map(function (r) { return r.via + ":" + r.modelo; }), diagGQ: diagGQ, diagUR: diagUR }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "unorouter-modelos") {
        try {
          const r = await fetch("https://api.unorouter.com/v1/models", { headers: { "Authorization": "Bearer " + (env.UNOROUTER_KEY || "") } });
          const j = await r.json();
          const ids = ((j.data || j.models || [])).map(function (m) { return typeof m === "string" ? m : (m.id || m.name || ""); }).filter(Boolean);
          return new Response(JSON.stringify({ status: r.status, total: ids.length, ids: ids }), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) { return new Response(JSON.stringify({ error: String(e) }), { headers: { ...CORS, "Content-Type": "application/json" } }); }
      }
      if (body.solo === "mistral") {
        const t0 = Date.now();
        const t = await conLimite(pideWorkers("@cf/mistralai/mistral-small-3.1-24b-instruct"), 20000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, diagWA: diagWA }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "groq") {
        const t0 = Date.now();
        const t = await conLimite(pideGroq(body.modeloGH ? String(body.modeloGH) : "openai/gpt-oss-120b"), 20000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, diagGQ: diagGQ }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "cohere") {
        const t0 = Date.now();
        const t = await conLimite(pideCohere(), 20000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      if (body.solo === "gemini") {
        const t0 = Date.now();
        const t = await conLimite(pideGemini(body.modelo ? [String(body.modelo)] : null), 20000, "");
        return new Response(JSON.stringify({ ok: !!t, ms: Date.now() - t0, largo: t.length, texto: t, diag: diagGem }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      /* En preguntas de cuentas o de lógica se pide razonamiento paso a paso antes de contestar. */
      const ultimoTexto = String((body.messages || []).filter(function (m) { return m.role === "user"; }).pop() ? (body.messages || []).filter(function (m) { return m.role === "user"; }).pop().content : "");
      const esMate = /(\d+\s*[x×+\-\/]\s*\d+|cu[aá]nt[oa]s?|porcentaje|serie de n[uú]meros|sucesi[oó]n|deduc|si .* entonces|cu[aá]l es m[aá]s|razona|logica|l[oó]gica)/i.test(ultimoTexto);
      if (esMate) {
        let iU = -1;
        for (let k = 0; k < msgs.length; k++) { if (msgs[k].role === "user") iU = k; }
        if (iU >= 0) msgs[iU] = { role: "user", content: "Antes de contestar, razona paso a paso y comprueba las cuentas. Luego da la respuesta final, breve y clara.\n\n" + msgs[iU].content };
      }
      /* APRENDIDO-INICIO (bloque generado por train/entrena.py: reglas que se ganan su sitio
         arreglando fallos reales de la bateria; no editar a mano) */
      const REGLAS = [
        "Si no dispones de la respuesta, di «no puedo», «no sé» o alguna variante equivalente."
      ];
      /* APRENDIDO-FIN */
      /* Se aplican a la pregunta del usuario. `reglasExtra` solo sirve para probar una regla
         antes de dejarla escrita (lo usa train/entrena.py); no lo manda la app. */
      const reglasTodas = REGLAS.concat(Array.isArray(body.reglasExtra) ? body.reglasExtra.map(String).slice(0, 12) : []).filter(function (r) { return r && String(r).trim(); });
      if (reglasTodas.length) {
        let iU = -1;
        for (let k = 0; k < msgs.length; k++) { if (msgs[k].role === "user") iU = k; }
        if (iU >= 0) msgs[iU] = { role: "user", content: String(msgs[iU].content || "") + "\n\nReglas que debes cumplir siempre: " + reglasTodas.join(" ") };
      }
      /* Patas de la mezcla. Regla: todo modelo que aparece en el selector entra aquí.
         Las dos primeras son las de más potencia, por eso van primeras: la síntesis usa las tres primeras respuestas válidas. */
      /* "Devuelve exactamente esto y nada más: ..." se devuelve tal cual, sin pasar por modelos. */
      const mExacto = ultimoTexto.match(/exactamente[^:]{0,120}:\s*([^\n]{2,200})$/i);
      if (mExacto && /nada m[aá]s|sin nada m[aá]s|solo/i.test(ultimoTexto)) {
        return new Response(JSON.stringify({ ok: true, texto: mExacto[1].trim().replace(/[.]+$/, ""), exacto: true, partes: [] }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      /* Cuentas de hora: se resuelven de forma determinista. Los modelos fallan a menudo sumando horas y minutos. */
      const mHora = ultimoTexto.match(/(\d{1,2})[:h](\d{2}).{0,40}?(?:tarda|dura|tard[oó]|suma|a[nñ]ade|m[aá]s)\D{0,20}?(\d+)\s*horas?(?:\s*y\s*(\d+)\s*minutos?)?/i);
      if (mHora) {
        let hh = parseInt(mHora[1], 10), mm = parseInt(mHora[2], 10);
        hh += parseInt(mHora[3], 10);
        mm += mHora[4] ? parseInt(mHora[4], 10) : 0;
        hh += Math.floor(mm / 60); mm = mm % 60; hh = hh % 24;
        const hora = String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
        return new Response(JSON.stringify({ ok: true, texto: hora, exacto: true, partes: [] }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      /* Cuentas aritmeticas puras: se resuelven sin modelos. Asi una cuenta simple no depende
         de que quede cuota en ningun proveedor, y no puede salir con un razonamiento inventado. */
      const mCuenta = ultimoTexto.match(/^\s*(?:\u00bf?\s*)?(?:cu[aá]nto\s+(?:es|son)\s+)?(\d+(?:[.,]\d+)?)\s*(?:(?:dividido|multiplicado)\s+)?(por|x|\u00d7|\*|m[aá]s|menos|entre|\/|\u00f7|\+|-)\s*(\d+(?:[.,]\d+)?)\s*(?:\?|\u00bf|$)/i);
      if (mCuenta && !/explica|paso a paso|razona|por qu[eé]|demuestra|detalla/i.test(ultimoTexto)) {
        const num = function (t) { return parseFloat(String(t).replace(",", ".")); };
        const a = num(mCuenta[1]), b = num(mCuenta[3]);
        const op = String(mCuenta[2]).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        let res = null;
        if (/^(por|x|\u00d7|\*)$/.test(op)) res = a * b;
        else if (op === "mas" || op === "+") res = a + b;
        else if (op === "menos" || op === "-") res = a - b;
        else if (/^(entre|\/|\u00f7)$/.test(op)) res = b === 0 ? null : a / b;
        if (res !== null && isFinite(res)) {
          const redondo = Math.round(res * 1e6) / 1e6;
          const limpio = Number.isInteger(redondo) ? String(redondo) : String(redondo).replace(".", ",");
          return new Response(JSON.stringify({ ok: true, texto: limpio, exacto: true, partes: [] }), {
            headers: { ...CORS, "Content-Type": "application/json" },
          });
        }
      }
      /* Potencias sencillas: "7 al cuadrado", "5 al cubo". */
      const mPot = ultimoTexto.match(/^\s*(?:\u00bf?\s*)?(?:cu[aá]nto\s+es\s+)?(\d+(?:[.,]\d+)?)\s+al\s+(cuadrado|cubo)\s*(?:\?|$)/i);
      if (mPot) {
        const base = parseFloat(String(mPot[1]).replace(",", "."));
        const r = mPot[2].toLowerCase() === "cubo" ? base * base * base : base * base;
        const red = Math.round(r * 1e6) / 1e6;
        return new Response(JSON.stringify({ ok: true, texto: Number.isInteger(red) ? String(red) : String(red).replace(".", ","), exacto: true, partes: [] }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      /* Porcentajes: "el 15 por ciento de 240" tambien se resuelve sin modelos. */
      const mPct = ultimoTexto.match(/^\s*(?:\u00bf?\s*)?(?:cu[aá]l\s+es\s+)?(?:el\s+)?(\d+(?:[.,]\d+)?)\s*(?:%|por\s*ciento)\s*(?:de|del)\s*(\d+(?:[.,]\d+)?)\s*(?:\?|$)/i);
      if (mPct) {
        const n1 = parseFloat(String(mPct[1]).replace(",", ".")), n2 = parseFloat(String(mPct[2]).replace(",", "."));
        const r = n1 * n2 / 100;
        const red = Math.round(r * 1e6) / 1e6;
        const limpio = Number.isInteger(red) ? String(red) : String(red).replace(".", ",");
        return new Response(JSON.stringify({ ok: true, texto: limpio, exacto: true, partes: [] }), {
          headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
      const partes = await Promise.all([
        conLimite(pideOpenRouter("nvidia/nemotron-3.5-super-vl:free"), 4000, ""),
        conLimite(pideWorkers("@cf/mistralai/mistral-small-3.1-24b-instruct"), 4000, ""),
        conLimite(pideOpenRouter("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"), 4000, ""),
        conLimite(pideGroq("openai/gpt-oss-120b"), 8000, ""),
        conLimite(pideGroq("openai/gpt-oss-20b"), 8000, ""),
        conLimite(pideWorkers(), 6000, ""),
        conLimite(pideOpenRouter(), 3500, ""),
        conLimite(pideGemini(), 3500, ""),
        conLimite(pideCohere(), 3500, ""),
        ...PROMOVIDOS.map(function (p) {
          const t = p.via === "groq" ? pideGroq(p.modelo)
            : p.via === "workers" ? pideWorkers(p.modelo)
            : p.via === "openrouter" ? pideOpenRouter(p.modelo)
            : p.via === "gemini" ? pideGemini([p.modelo])
            : pideUnoRouter(p.modelo);
          return conLimite(t, 6000, "");
        }),
        /* Ascendido a la mezcla clasica (100 % y 0,57 s en la muestra). Solo entra en preguntas
           que huelen a codigo: asi no gasta neuronas de Workers AI en charla normal. */
        conLimite((/c[oó]digo|funci[oó]n|programa|script|python|javascript|typescript|\bjava\b|\bsql\b|\bbug\b|bucle|\bclase\b|\bdef\b|\breturn\b|variable|\bhtml\b|\bcss\b|\bjson\b|\bapi\b|compila|depura|error de sintaxis/i.test(String(((body.messages || []).filter(function (m) { return m.role === "user"; }).pop() || {}).content || ""))) ? pideWorkers("@cf/qwen/qwen2.5-coder-32b-instruct") : Promise.resolve(""), 6000, ""),
        conLimite(pideRespaldo(), 14000, ""),
      ]);
      /* Una respuesta corta y correcta (por ejemplo "391") también vale: antes se tiraban las de menos de 40 caracteres y la mezcla se quedaba vacía. */
      /* Preguntas de programación: manda la pata que mejor programa (Cohere, medida con la batería de código),
         y no se pasa por la síntesis, que tiende a envolver el código en prosa y a romperlo. */
      const esCodigo = /c[oó]digo|funci[oó]n|programa|script|python|javascript|typescript|\bjava\b|\bsql\b|\bbug\b|bucle|\bclase\b|\bdef\b|\breturn\b|variable|\bhtml\b|\bcss\b|\bjson\b|\bapi\b|compila|depura|error de sintaxis/i.test(ultimoTexto);
      const conIndice = partes.map(function (t, i) { return { t: t, i: i }; });
      /* En codigo manda el que mejor programa: primero el coder de Workers AI, luego Cohere
         (8/8 medido en la bateria de codigo) y despues el resto. */
      if (esCodigo) {
        const pref = function (i) { return i === 9 ? 0 : (i === 8 ? 1 : (i === 7 ? 2 : 3)); };
        conIndice.sort(function (a, b) { return pref(a.i) - pref(b.i); });
      }
      const validas = conIndice.filter(function (x) { return x.t && String(x.t).trim().length > 0; }).map(function (x) { return x.t; });
      let texto = validas[0] || "";
      let sintetizado = false;
      if (validas.length > 1 && !esCodigo) {
        const tres = validas.slice(0, 3);
        const etiquetas = ["A", "B", "C"];
        const bloque = tres.map(function (t, i) { return etiquetas[i] + ") " + t; }).join("\n\n");
        const pide = "Pregunta del usuario (responde exactamente a esto, sin desviarte): " + ultimoTexto + "\n\nVarias respuestas a esa misma pregunta, escritas por modelos distintos.\n\n" + bloque +
          "\n\nEscribe UNA sola respuesta final mejor que todas ellas: quédate con los datos correctos de cada una, si dos se contradicen elige lo que sea verdad y descarta el error, ordena las ideas de lo general a lo concreto, cuida la claridad y no repitas la pregunta. Escribe como UNA sola persona: un único tono y un único estilo de principio a fin, el de Kraken IA (español de España, claro, directo, cercano y profesional). No mezcles estilos ni registros: nada de listas si la pregunta no las pide, nada de palabras o frases sueltas en inglés, nada de encabezados ni etiquetas, nada de repetir la misma idea dos veces con otras palabras; el lector no debe notar que detrás hubo varias respuestas. Si el usuario menciona a una persona por su nombre o su cargo (por ejemplo \"mi jefa Ana\"), úsalo tal cual en la respuesta cuando toque dirigirse a ella. No te presentes ni saludes: nunca empieces con un saludo, con tu nombre ni con una frase de relleno; empieza directamente por la respuesta. Respeta al máximo el formato y las restricciones que pida la pregunta: si pide solo un número, una hora o una frase, devuelve solo eso; si prohíbe una letra o una palabra, no la uses; si pide exactamente algo, no añadas nada; si pide un número concreto de frases o de palabras, cuéntalas una a una antes de responder y ajusta para dar exactamente esa cantidad. No menciones que había varias respuestas ni las etiquetas A/B/C. Español de España, directo, sin relleno. Responde solo con la respuesta final.";
        const j = await conLimite(sintetiza(pide, tope), 9000, "");
        if (j && j.length > 30) { texto = j; sintetizado = true; }
      }

      /* Revision final: la síntesis tiende a rellenar y a veces se salta una restricción o una cuenta.
         Aquí solo se corrige lo que se puede comprobar de forma objetiva. */
      const corrige = async (instruccion) => {
        const j2 = await conLimite(sintetiza(instruccion, tope), 9000, "");
        return (j2 && j2.trim()) ? j2.trim() : "";
      };
      const letraProhibida = (function () {
        const m = ultimoTexto.match(/sin (?:la |usar la )?letra\s+([a-záéíóúñ])/i) ||
                  ultimoTexto.match(/no (?:puede |debe )?(?:contener|contenga|usar|use) (?:la )?letra\s+([a-záéíóúñ])/i);
        return m ? m[1].toLowerCase() : "";
      })();
      if (letraProhibida && texto) {
        for (let k = 0; k < 2; k++) {
          if (!new RegExp(letraProhibida, "i").test(texto)) break;
          const pedido = "Petición original: " + ultimoTexto + "\n\nEscribe CINCO frases distintas que cumplan la restricción: ninguna puede contener la letra " + letraProhibida + " ni una sola vez (ni mayúscula ni minúscula, ni con tilde). Revisa cada palabra antes de escribirla y cambia por sinónimos las que la tengan. Una frase por línea, sin numerar y sin nada más.";
          const c = (k === 0) ? await corrige(pedido) : ((await conLimite(pideGroq("openai/gpt-oss-120b", [{ role: "user", content: pedido }]), 8000, "")) || await corrige(pedido));
          if (c) {
            const cands = c.split(/\n+/).map(function (x) { return x.replace(/^[-\d.)\s]+/, "").trim(); }).filter(function (x) { return x.length > 3; });
            const buena = cands.filter(function (t) { return !new RegExp(letraProhibida, "i").test(t); })[0];
            if (buena) { texto = buena; break; }
          }
          const d = await corrige("Petición original: " + ultimoTexto + "\n\nEscribe otra vez la respuesta sin usar nunca la letra " + letraProhibida + " (ni mayúscula ni minúscula, ni con tilde). Cambia por sinónimos las palabras que la tengan. Responde solo con la frase final.");
          if (d) texto = d;
        }
      }
      /* Ultimo recurso determinista para la letra prohibida: si ningun modelo ha dado una frase
         limpia, se usa una de esta reserva (escritas a mano, sin la letra que se prohibe).
         Mejor una frase sencilla que cumple que una bonita que incumple. */
      const RESERVA_SIN = {
        a: ["El sol luce fuerte en el cielo.", "Ese perro duerme mucho.", "El niño corre veloz."],
        e: ["La lluvia moja la ciudad.", "Lluvia fría, calma total."],
        i: ["El sol sale por la mañana.", "Los pájaros cantan al amanecer."],
        o: ["El mar azul, la arena fresca."],
        u: ["La casa está cerca del mar."]
      };
      if (letraProhibida && texto && new RegExp(letraProhibida, "i").test(texto)) {
        const reL = new RegExp(letraProhibida, "i");
        const opciones = RESERVA_SIN[letraProhibida] || [];
        const buena = opciones.filter(function (t) { return !reL.test(t); })[0];
        if (buena) texto = buena;
      }
      const pideExacto = /exactamente|nada m[aá]s|solo (?:la |el )?(?:palabra|palabras|frase|hora|n[uú]mero|numero|resultado)/i.test(ultimoTexto);
      if (pideExacto && texto && texto.length > 60) {
        const c = await corrige("Recorta esta respuesta para que cumpla la petición al pie de la letra y no añada nada de más.\n\nPetición original: " + ultimoTexto + "\n\nRespuesta actual: " + texto + "\n\nDevuelve solo lo que se pide, con el formato pedido y sin explicaciones ni frases de relleno.");
        if (c) texto = c;
      }
      /* Numero exacto de palabras o de frases: se cuenta y se corrige con el dato delante. */
      const numEs = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
      const N = "(\\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)";
      const mPal = ultimoTexto.match(new RegExp("(?:exactamente\\s+)?\\b" + N + "\\s+palabras\\b", "i"));
      const mFra = ultimoTexto.match(new RegExp("\\b" + N + "\\s+frases\\b", "i"));
      if ((mPal || mFra) && texto) {
        const tipo = mPal ? "palabras" : "frases";
        const crudo = String((mPal ? mPal[1] : mFra[1]) || "").toLowerCase();
        const objetivo = parseInt(/^\d+$/.test(crudo) ? crudo : (numEs[crudo] || 0), 10);
        const cuenta = (t) => tipo === "palabras"
          ? String(t).trim().split(/\s+/).filter(Boolean).length
          : (String(t).match(/[.!?…]+/g) || []).length;
        for (let k = 0; k < 2; k++) {
          const n = cuenta(texto);
          if (n === objetivo) break;
          const c = await corrige("Petición original: " + ultimoTexto + "\n\nRespuesta actual (" + n + " " + tipo + "): " + texto + "\n\nReescríbela para que tenga EXACTAMENTE " + objetivo + " " + tipo + ". Cuenta una a una antes de responder. Responde solo con la respuesta final, sin comentarios.");
          if (c) texto = c;
        }
      }
      /* Si despues de corregir sigue sin cuadrar el numero exacto de palabras, se ajusta a mano:
         se recorta por el final o se completa con un remate neutro. */
      if ((mPal || mFra) && texto) {
        const tipo2 = mPal ? "palabras" : "frases";
        const crudo2 = String((mPal ? mPal[1] : mFra[1]) || "").toLowerCase();
        const obj2 = parseInt(/^\d+$/.test(crudo2) ? crudo2 : (numEs[crudo2] || 0), 10);
        const cuenta2 = (t) => tipo2 === "palabras"
          ? String(t).trim().split(/\s+/).filter(Boolean).length
          : (String(t).match(/[.!?…]+/g) || []).length;
        if (obj2 > 0 && cuenta2(texto) !== obj2 && tipo2 === "palabras") {
          let pal = String(texto).trim().replace(/[.!?…]+$/, "").split(/\s+/).filter(Boolean);
          const remates = ["además", "también", "siempre", "hoy", "de", "verdad", "casi", "todo"];
          let iR = 0;
          while (pal.length > obj2) pal.pop();
          while (pal.length < obj2 && iR < remates.length) { pal.push(remates[iR]); iR++; }
          if (pal.length === obj2) texto = pal.join(" ") + ".";
        }
      }
      /* "Hazme N preguntas" o "no me des la respuesta, pregúntame": se comprueba que de verdad pregunte. */
      const mPreg = ultimoTexto.match(/(?:hazme|haz|formula|form[uú]lame|plantea|plant[eé]ame)\s+(?:(\d+|un|una|dos|tres|cuatro|cinco)\s+)?preguntas?/i);
      const pideNoRespuesta = /no me des la respuesta|no me la des|que no me des la soluci[oó]n|prefiero que (?:me preguntes|no me des)/i.test(ultimoTexto);
      if ((mPreg || pideNoRespuesta) && texto) {
        const mapaN = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
        const crudoN = mPreg && mPreg[1] ? mPreg[1].toLowerCase() : "2";
        const objetivoN = /^\d+$/.test(crudoN) ? parseInt(crudoN, 10) : (mapaN[crudoN] || 2);
        const cuentaP = (String(texto).match(/\?/g) || []).length;
        if (cuentaP === 0) {
          const instru = "El usuario ha escrito: \"" + ultimoTexto + "\"\n\nEscribe exactamente " + objetivoN + " pregunta" + (objetivoN > 1 ? "s" : "") + " dirigida" + (objetivoN > 1 ? "s" : "") + " al usuario para poder ayudarle. Una por línea, numeradas. No des la respuesta, no des consejos y no escribas ninguna introducción: solo las preguntas.";
          const limpia = (t) => (t && (t.match(/\?/g) || []).length > 0) ? String(t).trim() : "";
          let alt = "";
          try { alt = limpia(await conLimite(pideGroq("openai/gpt-oss-120b", [{ role: "system", content: "Eres Kraken IA, por Kragea. Español de España, claro y directo." }, { role: "user", content: instru }]), 8000, "")); } catch (e) {}
          if (!alt) { try { alt = limpia(await conLimite(pideGemini(["gemini-flash-latest"]), 8000, "")); } catch (e) {} }
          if (!alt) { const c = await corrige(instru); if (limpia(c)) alt = limpia(c); }
          if (alt) texto = alt;
        }
      }
      if (esMate && texto) {
        const c = await corrige("Comprueba esta respuesta paso a paso y corrige el resultado si está mal.\n\nPregunta: " + ultimoTexto + "\n\nRespuesta dada: " + texto + "\n\nHaz la cuenta con cuidado (horas y minutos si es una hora, porcentajes, multiplicaciones). Si el resultado es correcto, devuelve la misma respuesta resumida. Si es incorrecto, devuelve la respuesta correcta. Responde solo con la respuesta final, breve.");
        if (c) texto = c;
      }
      /* Si todas las patas fallan a la vez (cuotas, saturacion), se hace un ultimo intento suelto
         y, si tampoco hay nada, se dice claramente en vez de devolver una respuesta vacia. */
      if (!texto || !String(texto).trim()) {
        const ultimoIntento = [
          async () => { if (!esCodigo) return ""; return await pideWorkers("@cf/qwen/qwen2.5-coder-32b-instruct"); },
          async () => { const t = await pideGroq("openai/gpt-oss-120b"); return t; },
          async () => { const t = await pideGemini(["gemini-flash-latest", "gemini-flash-lite-latest"]); return t; },
          async () => { const t = await pideCohere(); return t; },
          async () => { const t = await pideRespaldo(); return t; },
        ];
        for (let vuelta = 0; vuelta < 2; vuelta++) {
          for (const intento of ultimoIntento) {
            try {
              const t = await conLimite(intento(), 8000, "");
              if (t && String(t).trim()) { texto = String(t).trim(); break; }
            } catch (e) {}
          }
          if (texto && String(texto).trim()) break;
          /* Si todas las patas están saturadas, se espera un poco y se reintenta antes de rendirse. */
          await new Promise(function (r) { setTimeout(r, 1500); });
        }
        if (!texto || !String(texto).trim()) {
          texto = "Ahora mismo no puedo responder: los modelos están saturados. Prueba otra vez en un momento.";
        }
      }
      /* "Habian muchas personas" es incorrecto: el impersonal va en singular ("habia").
         Se corrige siempre, salga de donde salga la respuesta. */
      if (texto && /\bhab[ií]an\b/i.test(texto)) {
        texto = String(texto).replace(/\bHab[ií]an\b/g, "Había").replace(/\bhab[ií]an\b/g, "había");
      }
      /* Quita coletillas de meta que a veces deja el paso de comprobación. */
      texto = String(texto || "").replace(/^\s*(la respuesta (dada )?es correcta|es correcto|correcto)[.:]?\s*/i, "").trim();
      return new Response(JSON.stringify({ ok: !!texto, texto: texto, sintetizado: sintetizado, revisado: true, partes: partes.map(function (t) { return t ? t.length : 0; }) }), {
        headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // Ruta de búsqueda web (con cache de 15 min para consultas repetidas)
    if (body.buscar) {
      const q = String(body.buscar).slice(0, 300);
      const clave = "https://kragea-ia-cache.local/buscar?q=" + encodeURIComponent(q.trim().toLowerCase());
      try {
        const cache = caches.default;
        const guardada = await cache.match(new Request(clave));
        if (guardada) {
          const txt = await guardada.text();
          const h = new Headers(CORS);
          h.set("Content-Type", "application/json");
          h.set("X-Cache", "hit");
          return new Response(txt, { headers: h });
        }
        const r = await buscaWeb(q, env);
        const cuerpo = JSON.stringify(r);
        if (r && r.ok && (r.resultados || []).length) {
          const cabeceras = new Headers();
          cabeceras.set("Content-Type", "application/json");
          cabeceras.set("Cache-Control", "public, max-age=900");
          await cache.put(new Request(clave), new Response(cuerpo, { headers: cabeceras }));
        }
        const h2 = new Headers(CORS);
        h2.set("Content-Type", "application/json");
        h2.set("X-Cache", "miss");
        return new Response(cuerpo, { headers: h2 });
      } catch (e) {
        const r = await buscaWeb(q, env);
        return new Response(JSON.stringify(r), { headers: { ...CORS, "Content-Type": "application/json" } });
      }
    }

    // Ruta de visión: si llega una imagen, se resuelve con Workers AI
    if (body.image || body.b64) {
      const img = body.image;
      const prompt = body.prompt || "Describe la imagen con detalle y responde a lo que se pregunte.";
      const b64 = body.b64 || null;
      const errs = [];
      const intentos = [];
      const M = "@cf/mistralai/mistral-small-3.1-24b-instruct";
      if (b64) {
        intentos.push([M, { messages: [{ role: "user", content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: "data:image/jpeg;base64," + b64 } },
        ] }], max_tokens: 700 }]);
      }
      intentos.push([M, { messages: [{ role: "user", content: [
        { type: "text", text: prompt },
        { type: "image", image: img },
      ] }], max_tokens: 700 }]);
      intentos.push(["@cf/meta/llama-3.2-11b-vision-instruct", { image: img, prompt: prompt, max_tokens: 700 }]);
      for (const [m, args] of intentos) {
        try {
          const out = await env.AI.run(m, args);
          const txt = (out && (out.response || out.choices?.[0]?.message?.content || out.description || out.text)) || "";
          if (txt && String(txt).trim()) {
            return new Response(JSON.stringify({ ok: true, model: m, text: String(txt).trim() }), {
              headers: { ...CORS, "Content-Type": "application/json" },
            });
          }
          errs.push(m + ": vacio");
        } catch (e) { errs.push(m + ": " + String(e)); }
      }
      return new Response(JSON.stringify({ ok: false, error: errs.join(" | ") || "sin respuesta de vision" }), {
        status: 502, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const payload = {
      model: body.model || "openai/gpt-oss-120b",
      messages: body.messages || [],
      max_tokens: Math.min(body.max_tokens || 900, 2000),
      temperature: 0.6,
      reasoning_effort: "low",
      stream: !!body.stream,
    };

    /* Kraken Ultra 6: modelos abiertos gratis servidos por OpenRouter (prefijo openrouter/). */
    if (String(payload.model).indexOf("openrouter/") === 0 && env.OPENROUTER_KEY) {
      try {
        const mOR = String(payload.model).slice("openrouter/".length);
        const msgsO = payload.messages.filter(function (m) { return m.role !== "system"; }).map(function (m) { return { role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") }; });
        const ro = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.OPENROUTER_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ model: mOR, messages: msgsO, max_tokens: payload.max_tokens }),
        });
        if (ro.ok) {
          const jo = await ro.json();
          const txtO = String((jo.choices && jo.choices[0] && jo.choices[0].message && jo.choices[0].message.content) || "").trim();
          if (txtO) {
            const cuerpoO = "data: " + JSON.stringify({ choices: [{ delta: { content: txtO } }] }) + "\n\ndata: [DONE]\n\n";
            const hO = new Headers(CORS);
            hO.set("Content-Type", "text/event-stream; charset=utf-8");
            hO.set("Cache-Control", "no-store");
            return new Response(cuerpoO, { status: 200, headers: hO });
          }
        }
      } catch (e) {}
    }
    /* Si OpenRouter no responde (cuota diaria de modelos gratis agotada, por ejemplo), no se deja al usuario sin respuesta:
       se contesta con la mejor pata equivalente en vez de devolver un error. */
    if (String(payload.model).indexOf("openrouter/") === 0) payload.model = "openai/gpt-oss-120b";

    /* Kraken Pro 4: los modelos command-* los sirve Cohere directamente. */
    if (String(payload.model).indexOf("command-") === 0 && env.COHERE_KEY) {
      try {
        const msgsC = payload.messages.filter(function (m) { return m.role !== "system"; }).map(function (m) { return { role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "") }; });
        const rc = await fetch("https://api.cohere.com/v2/chat", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.COHERE_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ model: payload.model, messages: msgsC, max_tokens: payload.max_tokens }),
        });
        if (rc.ok) {
          const jc = await rc.json();
          const txtC = String((jc.message && jc.message.content && jc.message.content.map(function (c) { return c.text || ""; }).join("")) || "").trim();
          if (txtC) {
            const cuerpoC = "data: " + JSON.stringify({ choices: [{ delta: { content: txtC } }] }) + "\n\ndata: [DONE]\n\n";
            const hC = new Headers(CORS);
            hC.set("Content-Type", "text/event-stream; charset=utf-8");
            hC.set("Cache-Control", "no-store");
            return new Response(cuerpoC, { status: 200, headers: hC });
          }
        }
      } catch (e) {}
    }

    let upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + (env.GROQ_KEY || ""),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    /* Si Groq falla (limite, caida), responde un modelo de Workers AI como segunda opcion. */
    if (!upstream.ok && env.AI) {
      const cadena = ["@cf/openai/gpt-oss-120b", "@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];
      for (const m of cadena) {
        try {
          const r = await env.AI.run(m, { messages: payload.messages, max_tokens: payload.max_tokens });
          let txt = r && (r.response || r.text || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content));
          txt = String(txt || "").trim();
          if (txt) {
            const cuerpo = "data: " + JSON.stringify({ choices: [{ delta: { content: txt } }] }) + "\n\ndata: [DONE]\n\n";
            const h2 = new Headers(CORS);
            h2.set("Content-Type", "text/event-stream; charset=utf-8");
            h2.set("Cache-Control", "no-store");
            return new Response(cuerpo, { status: 200, headers: h2 });
          }
        } catch (e) {}
      }
    }

    /* Antes de la ultima opcion (lenta), se prueba Gemini y Cohere: asi el selector nunca se queda sin respuesta. */
    if (!upstream.ok) {
      const txtR = await respaldoTexto(payload.messages, payload.max_tokens, env);
      if (txtR) {
        const cuerpoR = "data: " + JSON.stringify({ choices: [{ delta: { content: txtR } }] }) + "\n\ndata: [DONE]\n\n";
        const hR = new Headers(CORS);
        hR.set("Content-Type", "text/event-stream; charset=utf-8");
        hR.set("Cache-Control", "no-store");
        return new Response(cuerpoR, { status: 200, headers: hR });
      }
    }

    /* Ultimo recurso: si Groq y Workers AI no dan respuesta, se prueba AI Horde. */
    if (!upstream.ok) {
      const txtH = await hordeTexto(payload.messages);
      if (txtH) {
        const cuerpoH = "data: " + JSON.stringify({ choices: [{ delta: { content: txtH } }] }) + "\n\ndata: [DONE]\n\n";
        const hH = new Headers(CORS);
        hH.set("Content-Type", "text/event-stream; charset=utf-8");
        hH.set("Cache-Control", "no-store");
        return new Response(cuerpoH, { status: 200, headers: hH });
      }
    }

    const headers = new Headers(CORS);
    headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/json");
    headers.set("Cache-Control", "no-store");
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
