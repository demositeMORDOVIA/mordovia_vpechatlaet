const { getLiveEvents } = require("../lib/events");

// GET /api/events — актуальная афиша Саранска (KASSIR.RU).
// Формат ответа: { checkedAt, status: "ok" | "empty" | "unavailable", source, events: [...], diagnostics }
module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return res.status(405).json({
      error: "Используйте GET-запрос.",
      message: "Используйте GET-запрос."
    });
  }

  try {
    const data = await getLiveEvents();

    // Успешный ответ кэшируем на CDN Vercel: 5 минут свежим + 10 минут отдаём устаревший, пока он обновляется.
    // Пустой/недоступный ответ в CDN не кладём, чтобы временный сбой источника не «залип».
    res.setHeader(
      "Cache-Control",
      data.status === "ok" ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store, max-age=0"
    );
    return res.status(200).json(data);
  } catch (error) {
    console.error("EVENTS_ERROR", error && error.message ? error.message : String(error));
    res.setHeader("Cache-Control", "no-store, max-age=0");
    // events: [] и status — чтобы фронтенд мог показать заглушку, даже если не разберёт ошибку.
    return res.status(502).json({
      error: "Не удалось получить афишу.",
      message: "Не удалось получить афишу.",
      status: "unavailable",
      checkedAt: new Date().toISOString(),
      events: []
    });
  }
};
