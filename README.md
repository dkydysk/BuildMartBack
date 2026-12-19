# BuildMart — серверная часть и REST API интернет-магазина

Интернет-магазин строительных материалов. Репозиторий содержит REST API (Node.js) и клиентское
приложение прошлого семестра, которое теперь получает данные из этого API.

| | |
|---|---|
| Рабочий деплой API | https://buildmart-api.onrender.com |
| Swagger / OpenAPI | https://buildmart-api.onrender.com/api/docs (JSON: `/api/docs.json`) |
| Витрина (фронтенд) | https://buildmart-storefront.onrender.com |
| Вход и регистрация | https://buildmart-storefront.onrender.com/login.html |
| Админ-панель | https://buildmart-storefront.onrender.com/admin.html |
| Health check | https://buildmart-api.onrender.com/api/health |

> Бесплатный инстанс Render засыпает после 15 минут простоя: первый запрос после паузы может идти до минуты.

## Стек

| Компонент | Технология |
|---|---|
| Runtime | Node.js 24 LTS, TypeScript, Express 5 |
| СУБД | PostgreSQL 17 (локально), Neon.tech Serverless Postgres (прод) |
| ORM | TypeORM (миграции, `synchronize` выключен) |
| Кэширование | Redis (локально), Render Key Value (прод) |
| Хранилище медиа | Cloudinary |
| Аутентификация | JWT (`Authorization: Bearer <token>`), bcrypt |
| Валидация | zod |
| Документация | OpenAPI 3 + Swagger UI |
| Тесты | Vitest + Supertest (интеграционные, на реальных PostgreSQL и Redis) |
| Инфраструктура | Docker (multi-stage), docker compose, Render (деплой из Dockerfile), GitHub Actions |

## Структура репозитория

```
.
├── backend/                  # REST API
│   ├── src/
│   │   ├── config/           # переменные окружения (zod), CORS
│   │   ├── database/         # data source, миграции, сид
│   │   ├── entities/         # User, Product, Cart, CartItem, PromoCode
│   │   ├── modules/          # auth, products, cart, promo-codes, media, health
│   │   ├── cache/            # Redis-клиент и кэш каталога
│   │   ├── media/            # интеграция с Cloudinary
│   │   ├── middleware/       # аутентификация/RBAC, валидация, обработка ошибок
│   │   └── docs/             # спецификация OpenAPI
│   ├── tests/                # интеграционные тесты
│   ├── assets/products/      # фото демо-каталога (загружаются в Cloudinary сидом)
│   └── Dockerfile
├── frontend/                 # витрина прошлого семестра (HTML + Tailwind)
│   ├── pages/                # страницы магазина + login.html и admin.html
│   ├── scripts/              # скрипты страниц, apiService.js (запросы к API), session.js (сессия)
│   └── styles/account.css    # стили новых страниц (сборка из account.input.css)
├── docker/nginx/             # конфигурация nginx для витрины в docker compose
├── docker-compose.yml
├── render.yaml               # Render Blueprint (API, витрина, Key Value)
└── .env.example
```

## Локальный запуск через Docker

Нужны Docker и Docker Compose v2.

1. Клонировать репозиторий и перейти в него:
   ```bash
   git clone <url-репозитория> buildmart && cd buildmart
   ```
2. Создать файл окружения из шаблона (значений по умолчанию достаточно для локального запуска):
   ```bash
   cp .env.example .env
   ```
3. Собрать и запустить все сервисы:
   ```bash
   docker compose up --build
   ```
   Поднимутся `app` (API), `postgres`, `redis` и `frontend` (nginx с витриной). При старте API
   само применит миграции и (при `SEED_ON_START=true`) создаст администратора, промокоды
   `SAVE10` / `WELCOME5` (неактивный) и демо-каталог.
4. Открыть:
   - API: http://localhost:3000
   - Swagger UI: http://localhost:3000/api/docs
   - Витрина: http://localhost:5500
   - Вход и регистрация: http://localhost:5500/login.html
   - Админ-панель: http://localhost:5500/admin.html
5. Войти администратором: `admin@buildmart.local` / `Admin12345!` (значения `ADMIN_EMAIL` / `ADMIN_PASSWORD`).
   После входа администратор попадает в админ-панель; покупатели регистрируются на той же странице.

Данные PostgreSQL хранятся в именованном томе `postgres-data` и переживают перезапуски.
Полная очистка вместе с данными: `docker compose down -v`.

## Локальная разработка без Docker

Нужны Node.js 24+, PostgreSQL 15+ и Redis (можно поднять только их: `docker compose up postgres redis`).

```bash
cp .env.example .env          # в корне репозитория; backend читает его автоматически
cd backend
npm ci
npm run dev                   # http://localhost:3000, перезапуск при изменениях
```

| Команда | Назначение |
|---|---|
| `npm run dev` | запуск в режиме разработки (tsx watch) |
| `npm run build` / `npm start` | сборка в `dist/` и запуск собранной версии |
| `npm run typecheck` | проверка типов |
| `npm test` | интеграционные тесты (нужны PostgreSQL и Redis, см. ниже) |
| `npm run migration:run` / `migration:revert` | применить / откатить миграции |
| `npm run migration:generate -- src/database/migrations/<Name>` | сгенерировать миграцию по изменениям сущностей (класс нужно добавить в массив `migrations` в `src/database/data-source.ts`; тест `migrations.test.ts` проверяет, что это сделано) |
| `npm run seed` | заполнить БД (идемпотентно); `npm run seed -- --reset-products` пересоздаёт каталог (удаляет все товары и содержимое корзин) |

Тесты используют отдельную базу и отдельный номер базы Redis:

```bash
docker compose exec postgres createdb -U buildmart buildmart_test   # один раз
TEST_DATABASE_URL=postgres://buildmart:buildmart@localhost:5432/buildmart_test \
TEST_REDIS_URL=redis://localhost:6379/1 npm test
```

## Переменные окружения

Все переменные перечислены в [`.env.example`](.env.example). Конфигурация валидируется при старте:
при ошибке приложение выводит список проблем и завершается.

| Переменная | По умолчанию | Описание |
|---|---|---|
| `NODE_ENV` | `development` | `development` / `production` / `test`. В `production` обязательны стойкий `JWT_SECRET` (≥ 32 символов) и сложный `ADMIN_PASSWORD` (≥ 12 символов, 3 из 4 классов: строчные, прописные, цифры, спецсимволы) |
| `PORT` | `3000` | порт HTTP-сервера (Render задаёт сам) |
| `APP_PORT` | `3000` | порт API на хосте в docker compose (витрина при локальном запуске обращается к порту 3000, поэтому меняйте его, только если не используете витрину) |
| `PUBLIC_URL` | `RENDER_EXTERNAL_URL` или `http://localhost:3000` | публичный адрес API (для локально раздаваемых картинок) |
| `CORS_ORIGINS` | `http://localhost:5500,http://127.0.0.1:5500` | origin'ы, которым разрешены запросы из браузера (через запятую, `*` — любые) |
| `FRONTEND_PORT` | `5500` | порт витрины на хосте в docker compose (при изменении добавьте новый origin в `CORS_ORIGINS`) |
| `DATABASE_URL` | — (обязательна) | строка подключения PostgreSQL (в проде — Neon) |
| `DB_SSL` | `false` | TLS к базе (`true` для Neon) |
| `DB_LOGGING` | `false` | логировать SQL-запросы |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `buildmart` | учётные данные контейнера PostgreSQL в docker compose |
| `POSTGRES_PORT` | `5432` | порт PostgreSQL на хосте в docker compose |
| `REDIS_URL` | `redis://localhost:6379` | строка подключения Redis (`rediss://` для TLS) |
| `REDIS_PORT` | `6379` | порт Redis на хосте в docker compose |
| `CACHE_TTL_SECONDS` | `90` | TTL закэшированных страниц каталога |
| `JWT_SECRET` | dev-значение | секрет подписи JWT (HS256) |
| `JWT_EXPIRES_IN` | `1d` | срок жизни токена (`15m`, `12h`, `7d`, …) |
| `BCRYPT_SALT_ROUNDS` | `10` | стоимость bcrypt |
| `AUTH_RATE_LIMIT_MAX` | `20` | попыток входа/регистрации с одного IP за 15 минут |
| `PROMO_RATE_LIMIT_MAX` | `10` | проверок промокода с одного IP в минуту (защита от перебора) |
| `API_RATE_LIMIT_MAX` | `300` | запросов к API с одного IP в минуту |
| `TRUST_PROXY` | `false` | число прокси перед API (`1` на Render); локально `false`, чтобы `X-Forwarded-For` нельзя было подделать |
| `SEED_ON_START` | `false` | выполнять идемпотентный сид при старте |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@buildmart.local` / `Admin12345!` | учётная запись администратора, создаваемая сидом |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | пусто | доступ к Cloudinary; без них картинки раздаются самим API из `/static` |
| `CLOUDINARY_FOLDER` | `buildmart/products` | папка для изображений товаров |

## API

Базовый путь — `/api`. Ошибки возвращаются в едином формате:

```json
{ "error": { "status": 400, "message": "Validation failed", "details": [{ "path": "limit", "message": "..." }] } }
```

| Метод | Путь | Доступ | Описание |
|---|---|---|---|
| POST | `/api/auth/register` | все | регистрация (роль всегда `customer`), возвращает JWT |
| POST | `/api/auth/login` | все | вход, возвращает JWT |
| GET | `/api/auth/me` | авторизованные | текущий пользователь |
| GET | `/api/products` | все | каталог: поиск, фильтры, сортировка, пагинация (кэшируется) |
| GET | `/api/products/categories` | все | категории с количеством товаров |
| GET | `/api/products/:id` | все | товар |
| POST | `/api/products` | admin | создать товар |
| PATCH | `/api/products/:id` | admin | изменить товар |
| DELETE | `/api/products/:id` | admin | удалить товар (soft delete) |
| POST | `/api/media/images` | admin | загрузить фото в Cloudinary (multipart, поле `images`) |
| GET | `/api/cart` | customer, admin | своя корзина с итогами |
| POST | `/api/cart/items` | customer, admin | добавить товар `{ product_id, quantity }` |
| PATCH | `/api/cart/items/:id` | customer, admin | изменить количество `{ quantity }` |
| DELETE | `/api/cart/items/:id` | customer, admin | удалить позицию |
| DELETE | `/api/cart` | customer, admin | очистить корзину |
| POST | `/api/cart/apply-promo` | customer, admin | применить промокод `{ code: "SAVE10" }` |
| DELETE | `/api/cart/promo` | customer, admin | снять промокод |
| GET | `/api/promo-codes/:code` | все | проверить, активен ли промокод |
| GET | `/api/health` | все | состояние API, БД и кэша |

Ролевая модель: каталог доступен всем (включая гостей), корзина и промокоды — авторизованным
пользователям, управление товарами — только `admin`. Администратор наследует права покупателя.

### Каталог: `GET /api/products`

Фильтрация, сортировка и пагинация выполняются средствами PostgreSQL (TypeORM QueryBuilder:
`ILIKE`, `WHERE`, `ORDER BY`, `LIMIT/OFFSET`, отдельный `COUNT`); в память загружается только
запрошенная страница. Для поиска по подстроке созданы GIN-индексы `pg_trgm`.

| Параметр | Описание |
|---|---|
| `page` | номер страницы, по умолчанию `1` |
| `limit` | товаров на странице, по умолчанию `12`, максимум `100` |
| `search` | подстрока в названии или описании без учёта регистра |
| `min_price`, `max_price` | диапазон цен |
| `min_rating` | минимальный рейтинг (0–5) |
| `sort_by` | `price`, `title`, `rating`, `created_at` (по умолчанию) |
| `order` | `asc` / `desc` (по умолчанию `desc` для `created_at`, иначе `asc`) |
| `category` | точное название категории (дополнительно) |
| `has_discount` | `true` — только товары со скидкой для страницы акций (дополнительно) |

```bash
curl "http://localhost:3000/api/products?search=premium&min_price=20&max_price=100&sort_by=price&order=desc&page=1&limit=12"
```

```json
{
  "items": [{ "id": 4, "title": "Premium Lumber Planks", "price": 89.99, "rating": 4.5, "images": ["...", "...", "..."], "stock_quantity": 200, "...": "..." }],
  "meta": { "total_items": 2, "total_pages": 1, "current_page": 1, "limit": 12 }
}
```

### Кэширование

- `GET /api/products`, `/api/products/:id` и `/api/products/categories` кэшируются в Redis на
  `CACHE_TTL_SECONDS` (90 секунд).
- Ключ строится из нормализованной query-строки: параметры после валидации сортируются, значения
  по умолчанию подставляются, например
  `catalog:pages:v3:products?limit=12&order=asc&page=1&sort_by=price`. Поэтому `?page=1&limit=12`
  и `?limit=12&page=1` попадают в одну запись.
- Заголовок ответа `X-Cache: HIT | MISS` показывает, откуда пришли данные.
- Инвалидация: создание, изменение и удаление товара увеличивают версию кэша и удаляют все
  страницы каталога (`SCAN` + `UNLINK`), поэтому клиент сразу видит актуальные данные, а запрос,
  начатый до изменения, не может записать в кэш устаревшую страницу.
- Если Redis недоступен, API продолжает работать напрямую с PostgreSQL (`/api/health` вернёт `degraded`).

### Удаление товаров

`DELETE /api/products/:id` выполняет soft delete (`deleted_at`): товар пропадает из каталога, но
строка остаётся для истории. В той же транзакции товар удаляется из всех корзин и из списков
связанных товаров, затем сбрасывается кэш каталога. Внешний ключ `cart_items.product_id` объявлен с
`ON DELETE CASCADE` на случай физического удаления.

### Корзина и промокод

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"Customer123!"}' | jq -r .token)

curl -X POST http://localhost:3000/api/cart/items -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"product_id":1,"quantity":2}'

curl -X POST http://localhost:3000/api/cart/apply-promo -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"code":"SAVE10"}'
```

Ответ содержит позиции и итог: `subtotal`, `discount_percentage`, `discount_amount`, `total`.
Суммы считаются в целых центах; количество проверяется по `stock_quantity` внутри транзакции.

## Модель данных

| Таблица | Поля |
|---|---|
| `users` | `id` (uuid), `email` (unique), `password_hash` (bcrypt), `role` (`customer` / `admin`), `created_at` |
| `products` | `id`, `title`, `description`, `price`, `rating`, `images` (text[], минимум 3 URL), `stock_quantity`, `category`, `discount`, `specifications` (jsonb), `related_product_ids`, `created_at`, `updated_at`, `deleted_at` |
| `carts` | `id`, `user_id` (unique, FK → users), `promo_code_id` (FK → promo_codes), `created_at`, `updated_at` |
| `cart_items` | `id`, `cart_id` (FK, cascade), `product_id` (FK, cascade), `quantity` (> 0), unique (`cart_id`, `product_id`) |
| `promo_codes` | `id`, `code` (unique, например `SAVE10`), `discount_percentage` (10), `is_active` |

Схема создаётся миграциями (`backend/src/database/migrations`), ограничения целостности (CHECK,
UNIQUE, FK) заданы на уровне БД.

## Навигация по коду

| Что | Где |
|---|---|
| Модели таблиц (TypeORM-сущности) | `backend/src/entities/user.entity.ts`, `product.entity.ts`, `cart.entity.ts`, `cart-item.entity.ts`, `promo-code.entity.ts` |
| Создание таблиц в БД (миграции) | `backend/src/database/migrations/` (подключены в `backend/src/database/data-source.ts`) |
| Хеширование паролей | `backend/src/modules/auth/password.ts`: `hashPassword()` — **bcrypt** (библиотека `bcryptjs`), случайная соль на каждый пароль, стоимость `BCRYPT_SALT_ROUNDS` = 10 (2¹⁰ раундов); `verifyPassword()` — проверка при входе |
| Где вызывается хеширование | `backend/src/modules/auth/auth.service.ts`: `register()` (хеш нового пароля), `login()` (сравнение); `backend/src/database/seed.ts` (пароль администратора) |
| JWT | `backend/src/modules/auth/auth.service.ts`: `signToken()` (HS256), `resolveUserFromToken()` |
| Роли и доступ (RBAC) | роли `customer` / `admin` — `backend/src/entities/user.entity.ts` (`USER_ROLES`); проверка — `backend/src/middleware/auth.ts`: `authenticate` (JWT из `Authorization: Bearer`), `authorize(...roles)`; применение — `products.routes.ts` (`adminOnly` на POST/PATCH/DELETE), `cart.routes.ts` (`authorize('customer', 'admin')`), `media.routes.ts` (`admin`) |
| Роли во фронтенде | `frontend/scripts/session.js` (`isAdmin`, меню аккаунта), `frontend/scripts/adminPage.js` (`initAdminPage` — доступ только для `admin`), `frontend/scripts/cart.js` (личная корзина пользователя) |
| Поиск, фильтры, сортировка, пагинация (в БД) | `backend/src/modules/products/products.service.ts`: `listProducts()` — QueryBuilder: `ILIKE`, `WHERE`, `ORDER BY`, `LIMIT/OFFSET` |
| Хранение кэша | В Redis (в памяти; сервис `redis` в `docker-compose.yml`, на Render — Key Value). Подключение — `backend/src/cache/redis.ts` (`getRedis()`); чтение и запись — `backend/src/cache/catalog-cache.ts`: `cached()` (`GET`, затем `SET … EX` с TTL `CACHE_TTL_SECONDS` = 90 с). Ключ: `catalog:pages:v<версия>:<ресурс>`, для списка товаров ресурс — нормализованная query-строка (`canonicalQueryString()`), например `catalog:pages:v3:products?limit=4&order=asc&page=1&sort_by=title` |
| Где кэш используется | `backend/src/modules/products/products.routes.ts` — `GET /api/products`, `/categories`, `/:id` (заголовок `X-Cache: HIT/MISS`) |
| Сброс кэша при изменении товара админом | `backend/src/modules/products/products.service.ts`: `createProduct()`, `updateProduct()`, `deleteProduct()` вызывают `invalidateCatalogCache()` после коммита; сама очистка — `backend/src/cache/catalog-cache.ts`: `invalidateCatalogCache()` (новая версия ключей + `SCAN` и `UNLINK` всех `catalog:pages:*`) |
| Корзина и промокод | `backend/src/modules/cart/cart.service.ts`, `cart.routes.ts` |

## Как проверить роли и сброс кэша

**Роли.**

1. Запустить проект (`docker compose up --build`) и открыть витрину http://localhost:5500.
2. **Администратор** (обычное окно): войти как `admin@buildmart.local` / `Admin12345!` →
   откроется админ-панель http://localhost:5500/admin.html (создание, изменение, удаление товаров).
3. **Пользователь** (окно инкогнито): зарегистрироваться на http://localhost:5500/login.html
   (вкладка «Create account»). Его корзина хранится в аккаунте на сервере, оформление заказа
   доступно; при открытии http://localhost:5500/admin.html он видит «Admin access required», а
   изменить товар через API не может (`403`).
4. **Гость** (без входа) может смотреть и искать товары и собирать корзину в браузере; при
   открытии админ-панели или оформлении заказа его отправляют на страницу входа.

**Сброс кэша.**

1. В окне пользователя открыть DevTools → Network и обновить каталог. В заголовках ответа на
   запрос `products?…` есть `X-Cache`: `MISS` — ответ собран из PostgreSQL и записан в Redis,
   `HIT` — ответ взят из Redis. `MISS` бывает на первом запросе после запуска, после сброса кэша
   или через 90 секунд (TTL); если страницу уже открывали (в том числе в другом окне — кэш общий
   для всех пользователей), сразу будет `HIT`.
2. Повторные обновления могут показывать статус `304 Not Modified`: из-за `Cache-Control: no-cache`
   браузер не использует свою копию без проверки и каждый раз спрашивает сервер; сервер берёт
   ответ из Redis (`X-Cache: HIT`) и сообщает, что данные не изменились.
3. В окне администратора изменить товар (например, цену) и сохранить. В логах API
   (`docker compose logs -f app`) появится строка
   `Catalog cache invalidated: … cached responses removed, generation v…`.
4. Обновить каталог у пользователя: новая цена видна сразу, в ответе `X-Cache: MISS`;
   следующее обновление — снова `HIT`. Так же работают создание и удаление товаров.

Проверка без браузера (запрос с теми же параметрами, что у каталога витрины):

```bash
curl -s -D - -o /dev/null "http://localhost:3000/api/products?page=1&limit=4&sort_by=title&order=asc" | grep -i x-cache
docker compose exec redis redis-cli --scan --pattern 'catalog:*'
```

## Интеграция с витриной

Витрина прошлого семестра (`frontend/`) сохранила прежний вид. Изменения в ней:

- `scripts/apiService.js` — слой данных: обращается к публичному API и приводит ответы к формату,
  который ожидают страницы; для входа, корзины и админ-панели — запросы с JWT.
- Поиск: поле «Search products…» в шапке каждой страницы (`scripts/utils.js`, `initHeaderSearch`)
  открывает каталог с `?search=`; в каталоге (`scripts/indexPage.js`, `runSearch`) результаты
  обновляются по мере ввода вместе с фильтрами, сортировкой и пагинацией. Сам поиск выполняет API
  (`ILIKE` по названию и описанию в PostgreSQL).
- Корзина (`scripts/cart.js`): у гостя — в браузере, как раньше; у вошедшего пользователя — личная
  корзина на сервере (`/api/cart`), локально хранится только её копия. После входа гостевая
  корзина переносится в аккаунт, промокод применяется на сервере, оформление заказа доступно
  только вошедшим пользователям.
- В шапку всех страниц добавлена иконка аккаунта рядом с корзиной (в том же стиле): гость попадает
  на страницу входа, вошедший пользователь видит меню с email, ссылкой на админ-панель (для
  администратора) и выходом. Остальная разметка и стили страниц не менялись.
- Новые страницы:
  - `pages/login.html` — вход и регистрация (`POST /api/auth/login`, `POST /api/auth/register`),
    проверка полей на клиенте и ошибки API у полей, возврат на запрошенную страницу (`?next=`).
  - `pages/admin.html` — админ-панель (только роль `admin`): статистика каталога, таблица
    товаров с поиском, фильтром по категории, сортировкой и пагинацией, создание и
    редактирование товара (загрузка фото в Cloudinary или ссылки на изображения, выбор главного
    фото, характеристики, связанные товары), удаление с подтверждением.
- `scripts/session.js` хранит JWT в `localStorage`, при загрузке страницы проверяет его через
  `GET /api/auth/me` и рисует меню аккаунта.

Исходный `style.css` витрины не пересобирался и остался байт-в-байт прежним. Стили новых страниц
собираются отдельно в `styles/account.css`; все их классы имеют префикс `tw:` (`tw:flex`,
`tw:md:hidden`), поэтому они не пересекаются с классами `style.css` и не меняют порядок его
правил. После правок разметки новых страниц:

```bash
cd frontend && npm ci && npm run build:account-css
```

Адрес API определяется автоматически: порт 3000 того же хоста при локальном запуске, иначе
`PRODUCTION_API_URL` в `scripts/apiService.js` (или `window.BUILDMART_API_URL`, если он задан).
Локальный адрес строится от хоста страницы, поэтому витрину из docker compose можно открыть и с
другого устройства в той же сети:

1. Добавьте `http://<IP-компьютера>:5500` в `CORS_ORIGINS` в `.env`; если Cloudinary не настроен,
   укажите также `PUBLIC_URL=http://<IP-компьютера>:3000`.
2. Пересоздайте контейнер API, чтобы он получил новые переменные: `docker compose up -d`
   (`docker compose restart` переменные не перечитывает).
3. Без Cloudinary пересоздайте каталог, чтобы ссылки на картинки вели не на `localhost`:
   `docker compose exec app npm run seed:prod -- --reset-products`. Внимание: команда удаляет
   все товары (в том числе добавленные администратором) и содержимое корзин.

CORS: разрешённые origin'ы задаются в `CORS_ORIGINS`; разрешены заголовки `Authorization` и
`Content-Type`, клиенту открыт заголовок `X-Cache`.

## Деплой

### 1. База данных — Neon

1. Создать проект на https://neon.tech (регион, например, AWS Europe Central, Frankfurt).
2. Скопировать строку подключения (Connection string, **без** `-pooler`: API держит собственный
   пул и применяет миграции при старте), например
   `postgresql://user:password@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`.

### 2. Медиа — Cloudinary

1. Зарегистрироваться на https://cloudinary.com.
2. В Dashboard взять `Cloud name`, `API Key`, `API Secret`.
3. При первом запуске с этими ключами сид загрузит фото демо-каталога в папку
   `buildmart/products` и сохранит у каждого товара 3 URL Cloudinary для слайдера. Новые фото
   администратор загружает через `POST /api/media/images`.

### 3. Бэкенд и витрина — Render

1. Загрузить репозиторий на GitHub со всеми ветками и тегами (`git push origin --all && git push origin --tags`).
   Render собирает ветку `main`, поэтому в ней должен быть актуальный релиз (по Git Flow
   `release/X.Y.Z` → `main`, см. ниже).
2. На https://render.com: **New → Blueprint**, выбрать репозиторий. Render прочитает
   [`render.yaml`](render.yaml) и создаст:
   - `buildmart-api` — web service из `backend/Dockerfile`;
   - `buildmart-storefront` — static site из `frontend/`;
   - `buildmart-cache` — Key Value (Redis) для кэша.
3. Заполнить запрошенные переменные: `DATABASE_URL` (Neon), `ADMIN_PASSWORD` (не короче 12 символов, с буквами разного регистра, цифрами и/или спецсимволами),
   `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. `JWT_SECRET`
   генерируется автоматически, `REDIS_URL` подставляется из Key Value.
4. После деплоя проверить `https://<api>.onrender.com/api/health` и Swagger `/api/docs`.
5. Если Render выдал сервисам другие адреса, обновить `CORS_ORIGINS` у API и
   `PRODUCTION_API_URL` в `frontend/scripts/apiService.js`, а также ссылки в начале README.

## Git Flow и коммиты

- `main` — стабильные релизы (теги `vX.Y.Z`), `develop` — интеграционная ветка.
- Разработка ведётся в ветках `feature/*` от `develop` (`feature/auth`, `feature/products`,
  `feature/products-cache`, `feature/cart`, …), которые вливаются обратно через merge `--no-ff`.
- Исправления — ветки `bugfix/*` от `develop`; релиз — ветка `release/X.Y.Z`, которая вливается в
  `main` (с тегом) и обратно в `develop`.
- Сообщения коммитов следуют [Conventional Commits](https://www.conventionalcommits.org/):
  `feat:`, `fix:`, `chore:`, `refactor:`, `docs:`, `test:`, `build:`, `ci:` с необязательной
  областью, например `feat(cart): apply promo codes with discount calculation`.

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) на каждый push в `main` /
`develop` и на pull request проверяет типы, гоняет тесты на PostgreSQL и Redis, собирает
приложение и Docker-образ.
