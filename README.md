# StP MultiFRAME — страница для дизайнеров

Статический лендинг партнёрских условий. Контент — слайды 2–4 презентации, без отдельного бэкенда.

Открыть локально: файл `index.html` или

```bash
python3 -m http.server 8080
```

## Стенд

GitHub Pages, источник — GitHub Actions (`.github/workflows/pages.yml`).

- Деплой на push в `main`.
- Ручной запуск `workflow_dispatch` с полем `ref` (ветка, тег или SHA) — чтобы показать превью ветки. Сам workflow должен уже лежать в `main`, иначе GitHub не покажет ручной запуск.
- Ожидаемый адрес: https://paulos99.github.io/multiframe-partners-landing/
- Поиск закрыт: `noindex,nofollow` и `robots.txt` с `Disallow: /`. Sitemap нет.

В репозитории нет секретов. Заявки не уходят на сервер: `submitLead()` в `js/main.js` пишет payload в консоль и показывает «Заявка принята». Это единственная точка подключения обработчика.

## Откуда картинки

- Логотип и визуализация в шапке страницы — [multiframe.boldex.ru](https://multiframe.boldex.ru/).
- Галерея — фотогалерея [stp-multiframe.ru](https://stp-multiframe.ru/) (`/f/f-40.jpg`, `f-41.jpg`, `f-42.jpg`, `f-08.jpg`, `f-16.jpg`, `f-04.jpg`). Заглушек нет.

## Ресурсы

- Технические материалы: https://paulos99.github.io/stp-materials/
- Калькулятор звукоизоляции: https://paulos99.github.io/MF_StP/
- Проблемомер: https://paulos99.github.io/multiframe-problemomer/
- «3D-модели» и «Получить материалы» открывают форму запроса.
