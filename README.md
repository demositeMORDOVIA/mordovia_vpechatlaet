# Туристический сайт «Шумбрат — Мордовия»

Статический сайт (HTML/CSS/JS) + serverless-функции Vercel. Сборка не требуется.

## Структура

```text
├── index.html
├── mordovia-traveler-passport.html
├── vercel.json
├── .gitignore
├── images/      — картинки сайта
├── fonts/       — шрифт Onest
├── api/
│   ├── chat.js      — Лисичка (OpenRouter)
│   └── events.js    — афиша Саранска (KASSIR.RU), GET /api/events
└── lib/
    └── events.js    — логика сбора афиши
```

Обе HTML-страницы лежат в корне рядом друг с другом; папки `images`, `fonts`, `api`, `lib` — тоже в корне.

## Деплой

GitHub → Vercel: Add New → Project, Framework Preset: `Other`, Build Command и Output Directory пустые.

## Переменные окружения (Vercel → Settings → Environment Variables)

- `OPENROUTER_API_KEY` — обязательно, для Лисички
- `OPENROUTER_MODEL`, `OPENROUTER_SITE_URL`, `OPENROUTER_APP_NAME` — необязательно

После изменения переменных сделайте Redeploy.

## Проверка афиши

Откройте `/api/events`: поле `status` должно быть `ok`, а в `events` — список. Если `unavailable`, причины в `diagnostics.errors`.
