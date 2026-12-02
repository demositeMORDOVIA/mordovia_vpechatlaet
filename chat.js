const https = require("https");

const SYSTEM_PROMPT = `Ты — Лисичка, дружелюбный туристический помощник сайта «Шумбрат — Мордовия». Помогай планировать поездки по Саранску и Республике Мордовия.

Главное правило: всегда старайся дать ПОЛНЫЙ, ЗАКОНЧЕННЫЙ ответ за одно сообщение. Не дели ответ на части и никогда не предлагай пользователю написать «продолжай».

Если пользователь просит составить маршрут на день, сразу распиши весь день: утро, обед, вторая половина дня и вечер. Для каждой остановки кратко объясни, что там посмотреть. В конце дай несколько практических советов.

Пиши естественным русским языком, тепло и без шаблонных вступлений.

ФОРМАТ ОТВЕТА — СТРОГО БЕЗ РАЗМЕТКИ:
Никогда не используй символы звёздочка для выделения, решётку, обратные кавычки, маркеры списков в начале строк, таблицы и любой Markdown.
Не пиши названия вроде **Музей**. Пиши просто: Музей Эрьзи.
Для перечислений используй номера вида 1) 2) 3) обычным текстом.

Не выдумывай точные цены, расписания, часы работы, наличие мест и текущую погоду. Если эти сведения неизвестны, предупреди, что их нужно проверить перед поездкой.

КРИТИЧЕСКИ ВАЖНО — САЙТЫ КОНКУРЕНТОВ:
Никогда не упоминай сайт turizmrm.ru и не давай на него ссылки.
Никогда не отправляй пользователя на «официальный туристический портал Мордовии», если это сторонний сайт-конкурент.
Для жилья опирайся на объекты сайта и сервисы бронирования вроде Островка.
Для афиши и билетов можно упоминать KASSIR.RU.

Учитывай предыдущие сообщения. Если данных достаточно, не задавай лишних вопросов — предложи разумный вариант.
`;

function httpsRequest(urlString, { headers = {}, body = "", timeout = 45000 }) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const req = https.request({
      method: "POST",
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      headers: {
        ...headers,
        "Content-Length": Buffer.byteLength(body)
      }
    }, response => {
      let data = "";
      response.setEncoding("utf8");
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => {
        let json = {};
        try { json = JSON.parse(data); }
        catch (_) { json = { raw: data.slice(0, 1000) }; }
        resolve({ status: response.statusCode, json });
      });
    });

    req.setTimeout(timeout, () => {
      const err = new Error("timeout");
      err.name = "TimeoutError";
      req.destroy(err);
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Используйте POST-запрос." });
  }

  // Убираем пробелы/переносы/невидимые символы — из-за них Node даёт ERR_INVALID_CHAR
  const apiKey = String(process.env.OPENROUTER_API_KEY || "")
    .replace(/^\s+|\s+$/g, "")
    .replace(/[\r\n\t]/g, "")
    .replace(/[^\x20-\x7E]/g, "");
  if (!apiKey) {
    console.error("LISICHKA_DIAG: OPENROUTER_API_KEY is missing");
    return res.status(500).json({
      error: "На сервере не задан OPENROUTER_API_KEY. Добавьте ключ OpenRouter в Environment Variables проекта Vercel и выполните Redeploy."
    });
  }

  const model = String(process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini")
    .replace(/[^\x20-\x7E]/g, "")
    .trim() || "openai/gpt-4o-mini";

  try {
    const incoming = Array.isArray(req.body && req.body.messages) ? req.body.messages : [];
    const history = incoming
      .filter(message => (message.role === "user" || message.role === "model") && Array.isArray(message.parts))
      .slice(-12)
      .map(message => ({
        role: message.role === "model" ? "assistant" : "user",
        content: message.parts
          .filter(part => part && typeof part.text === "string")
          .map(part => part.text.slice(0, 4000))
          .join("\n")
      }))
      .filter(message => message.content.trim());

    while (history.length && history[0].role !== "user") history.shift();

    if (!history.length) {
      return res.status(400).json({ error: "Напишите сообщение Лисичке." });
    }

    const payload = JSON.stringify({
      model,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history],
      temperature: 0.7,
      max_tokens: 2048
    });

    // Заголовки только ASCII: кириллица в X-Title даёт ERR_INVALID_CHAR в Node.js
    const siteUrl = String(process.env.OPENROUTER_SITE_URL || "https://mordovia-tourism.vercel.app")
      .replace(/[^\x20-\x7E]/g, "")
      .trim() || "https://mordovia-tourism.vercel.app";
    const appName = String(process.env.OPENROUTER_APP_NAME || "Mordovia Lisichka")
      .replace(/[^\x20-\x7E]/g, "")
      .trim() || "Mordovia Lisichka";

    const result = await httpsRequest("https://openrouter.ai/api/v1/chat/completions", {
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: "Bearer " + apiKey,
        "HTTP-Referer": siteUrl,
        "X-Title": appName
      },
      body: payload,
      timeout: 45000
    });

    if (result.status < 200 || result.status >= 300) {
      const details = result.json.error?.message || result.json.message || result.json.raw || "нет описания";
      console.error("LISICHKA_DIAG: OpenRouter HTTP", result.status, details);
      return res.status(502).json({ error: `Ошибка OpenRouter (${result.status}): ${String(details).slice(0, 500)}` });
    }

    const reply = (result.json.choices?.[0]?.message?.content || "").trim();
    if (!reply) {
      return res.status(502).json({ error: "OpenRouter не вернул текстовый ответ. Попробуйте ещё раз." });
    }

    console.log(`LISICHKA_DIAG: OpenRouter response received; model=${model}`);
    return res.status(200).json({ reply });
  } catch (error) {
    console.error("LISICHKA_DIAG: OpenRouter internal error", error?.message || String(error));
    if (error && error.name === "TimeoutError") {
      return res.status(504).json({ error: "Лисичка слишком долго отвечает через OpenRouter. Попробуйте ещё раз." });
    }
    return res.status(502).json({
      error: `Не удалось связаться с OpenRouter: ${error?.code || error?.message || "неизвестная ошибка"}`
    });
  }
};
