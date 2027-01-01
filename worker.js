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
  finales = finales.slice(0, 6);
  const paginas = await Promise.all(finales.slice(0, 2).map(function (it) { return conLimite(leePagina(it.url), 2600, ""); }));
  for (let i = 0; i < paginas.length; i++) {
    if (paginas[i]) finales[i].texto = (finales[i].texto || "") + " — " + paginas[i];
  }
  return { ok: finales.length > 0, consulta: limpia, resultados: finales, fuentes: res.map(function (r) { return r.fuente + ":" + (r.resultados || []).length; }) };
}

function conLimite(promesa, ms, porDefecto) {
  return new Promise(function (res) {
    let hecho = false;
    const t = setTimeout(function () { if (!hecho) { hecho = true; res(porDefecto); } }, ms);
    promesa.then(function (v) { if (!hecho) { hecho = true; clearTimeout(t); res(v); } })
           .catch(function () { if (!hecho) { hecho = true; clearTimeout(t); res(porDefecto); } });
  });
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
  const nombres = ["gemini-2.5-flash-image", "@cf/black-forest-labs/flux-1-schnell", "@cf/stabilityai/stable-diffusion-xl-base-1.0"];
  const final = await promptImagen(prompt, env);
  const traza = { pedido: String(prompt).slice(0, 200), prompt: final, exp: (promptImagen.ultimo || []).slice(0, 3) };
  if (solo) {
    const i = nombres.indexOf(solo);
    if (i < 0) return { ok: false, error: "modelo desconocido", traza };
    const b = i === 0 ? await conLimite(gemini(), 14000, "") : await conLimite(uno(solo), 14000, "");
    return b ? { ok: true, modelo: solo, b64: b, traza } : { ok: false, error: "sin imagen", modelo: solo, traza };
  }
  const res = await Promise.all([
    conLimite(gemini(), 14000, ""),
    conLimite(uno("@cf/black-forest-labs/flux-1-schnell"), 14000, ""),
    conLimite(uno("@cf/stabilityai/stable-diffusion-xl-base-1.0"), 14000, ""),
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
      const pideGroq = async (modelo) => {
        try {
          const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": "Bearer " + env.GROQ_KEY || "", "Content-Type": "application/json" },
            body: JSON.stringify({ model: modelo, messages: msgs, max_tokens: tope, temperature: 0.6, reasoning_effort: "low" }),
          });
          if (!r.ok) return "";
          const j = await r.json();
          return String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();
        } catch (e) { return ""; }
      };
      const pideWorkers = async () => {
        if (!env.AI) return "";
        const cadena = ["@cf/meta/llama-4-scout-17b-16e-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/openai/gpt-oss-120b"];
        for (const m of cadena) {
          try {
            const r = await env.AI.run(m, { messages: msgs, max_tokens: tope });
            const t = String((r && (r.response || r.text || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content))) || "").trim();
            if (t) return t;
          } catch (e) {}
        }
        return "";
      };
      const pideOpenRouter = async () => {
        const clave = env.OPENROUTER_KEY || "";
        if (!clave) return "";
        const modelos = ["nvidia/nemotron-3.5-lightning:free", "z-ai/glm-5.3:free"];
        for (const m of modelos) {
          try {
            const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
              method: "POST",
              headers: { "Authorization": "Bearer " + clave, "Content-Type": "application/json" },
              body: JSON.stringify({ model: m, messages: msgs, max_tokens: tope }),
            });
            if (!r.ok) continue;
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
      const partes = await Promise.all([
        conLimite(pideGroq("openai/gpt-oss-120b"), 8000, ""),
        conLimite(pideGroq("openai/gpt-oss-20b"), 8000, ""),
        conLimite(pideWorkers(), 6000, ""),
        conLimite(pideOpenRouter(), 3500, ""),
        conLimite(pideGemini(), 3500, ""),
        conLimite(pideCohere(), 3500, ""),
      ]);
      const validas = partes.filter(function (t) { return t && t.length > 40; });
      let texto = validas[0] || "";
      if (validas.length > 1) {
        const pide = "Dos respuestas a la misma pregunta.\n\nA) " + validas[0] + "\n\nB) " + validas[1] +
          "\n\nEscribe UNA respuesta mejor que las dos: junta lo correcto, quita lo repetido, no menciones que había dos y no repitas la pregunta.";
        const j = await pideGroq("openai/gpt-oss-120b");
        if (j && j.length > 30) texto = j;
        else {
          try {
            const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
              method: "POST",
              headers: { "Authorization": "Bearer " + (env.GROQ_KEY || ""), "Content-Type": "application/json" },
              body: JSON.stringify({ model: "openai/gpt-oss-120b", messages: [{ role: "system", content: "Eres Kraken IA, por Kragea. Español de España, claro y breve." }, { role: "user", content: pide }], max_tokens: tope }),
            });
            const jj = await r.json();
            const t2 = String((jj.choices && jj.choices[0] && jj.choices[0].message && jj.choices[0].message.content) || "").trim();
            if (t2) texto = t2;
          } catch (e) {}
        }
      }
      return new Response(JSON.stringify({ ok: !!texto, texto: texto, partes: partes.map(function (t) { return t ? t.length : 0; }) }), {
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

    let upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.GROQ_KEY || "",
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
