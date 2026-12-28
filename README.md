# BeautyOps AI

**Intelligent Operations. Smarter Beauty Manufacturing.**

A web application for a cosmetics manufacturer: raw materials, formulations, production batches, quality control and full batch traceability, with a read-only AI copilot and an Odoo connector.

> Every company, person, batch and figure in this project is **fictional**. The data comes from a seed script and describes no real business.

## What it does

| Area | What works |
|---|---|
| Project tour | `/presentation`, open without an account: a scroll-driven tour with real photos. Arrow keys move from scene to scene |
| Languages | French by default, English with the FR / EN button. Screens, messages and API errors are translated |
| Dashboard | Photo overview of the seven stages of a cosmetics batch with the real batches of the moment, KPIs with their 12-week history. Live view of every open batch by manufacturing stage, risks with their cause and recommended action. Click a bar to zoom in, click a legend to filter. "Simulate a shift" writes real events to the database |
| Inventory | Materials, lots, movements, FEFO consumption, alerts for low stock, expiry and late deliveries, days-of-cover forecast |
| Products | Catalogue with photos that move with the scroll, and formulation versions. A composition must total 100 %. Versions are compared with each other |
| Production | Batch planning, steps, status rules, documents, delay causes |
| Traceability | Supplier lot → batch, batch → supplier lot, timeline of every event |
| Lot recall | From one supplier lot to every batch, product and client concerned, with the units released, the units still on site and a printable file. A simulation: nothing is changed |
| Batch label | Printable label with a QR code that opens the page of the batch |
| Quality | Inspections, non-conformities, corrective actions. A person enters the acceptance limits; the software never proposes one |
| AI Copilot | Questions in English or French, answered from 14 approved functions with links to the records |
| Forecasts | Stock per material day by day, released units for the next 12 weeks with the measured error, expected end of open batches. Sliders test another demand or a delivery delay |
| Automation | Five rule-based agents (purchasing, planning, quality, supplier reminders, expiry dates) run on a schedule and prepare proposals. A person approves or refuses each one |
| Themes | Light and dark, remembered in a cookie. Dashboard cards can be moved, by drag or arrow keys, and widened |
| Analytics | Date filters, CSV export, printable report, written executive summary |
| Odoo | Demo mode by default (simulated and labelled), real mode over JSON-RPC (up to Odoo 18) or JSON-2 (from 19) |

## Online demo

**https://beautyops-ai.vercel.app** opens the dashboard directly, without an account.

- The records are restored every night at midnight UTC (Vercel Cron), with dates around the new day. A first visit does the same if that run was missed.
- Everybody enters as the production manager. Password changes and file uploads are disabled.
- The copilot answers in rule-based mode, without a language model, and Odoo is simulated. Both are labelled on screen.

Two Vercel projects and a Neon PostgreSQL database, all on free plans. To publish a change:

```bash
cd backend && npx vercel deploy --prod     # API, runs the migrations
cd frontend && npx vercel deploy --prod    # interface
```

The mode is switched on by `PUBLIC_DEMO=true` and `CRON_SECRET` on the API, and `NEXT_PUBLIC_DEMO=1` on the interface.

## Start with Docker

You need Docker Desktop. [Ollama](https://ollama.com) is optional.

```bash
cp .env.example .env
docker compose --profile full up -d --build
```

| | |
|---|---|
| Application | http://localhost:3010 |
| Project tour | http://localhost:3010/presentation |
| API documentation (Swagger) | http://localhost:8010/api/docs |

The first start creates the tables and fills the database.

### Demo accounts

| Role | Email |
|---|---|
| Admin | `admin@beautyops.demo` |
| Manager | `manager@beautyops.demo` |

Both use the `DEMO_PASSWORD` of your `.env` file. Change `APP_SECRET` and every password before any use outside your own computer.

### AI model (optional)

```bash
ollama pull qwen2.5:3b
```

`AI_PROVIDER=auto` uses Ollama when it answers. Otherwise the **demo provider** takes over: it is not a language model, it writes its sentences from the same function results. The screen always shows which one answered.

## Start for development

Needs Python 3.12+, Node 22+ and Docker for PostgreSQL. Stop the full stack first, because the ports are the same: `docker compose --profile full stop api web`.

```bash
cp .env.example .env
docker compose up -d db

cd backend
python -m venv .venv
.venv/Scripts/activate            # Windows. Linux and macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python -m app.seed
uvicorn app.main:app --port 8010
```

In a second terminal:

```bash
cd frontend
npm install
npx next dev -p 3010
```

## Useful commands

| Task | Command |
|---|---|
| Run the tests (from `backend/`) | `python -m pytest` |
| Restore the demo data | Settings page, or `python -m app.seed --reset` |
| Same, inside Docker | `docker compose exec api python -m app.seed --reset` |
| Check the frontend (from `frontend/`) | `npx tsc --noEmit` and `npm run lint` |
| Start a local Odoo 18 | `docker compose -f docker-compose.odoo.yml up -d` |

The tests need the database container. They use their own database, so the demo data is not touched.

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Radix primitives, Recharts, TanStack Query, React Hook Form and Zod. FastAPI, Pydantic, SQLAlchemy 2, PostgreSQL 17, Alembic, Pandas and Pytest. Ollama for the local model.

The photos are free stock photos from Unsplash. They illustrate fictional products and show no real product of a client. Authors are listed in `frontend/lib/photos.ts` and at the end of the project tour.

## Known limitations

- The small local model (`qwen2.5:3b`) needs about 10 to 30 seconds per answer on a 4 GB GPU. The records appear first, after a few seconds.
- It can also link two true facts wrongly in a sentence. The application rejects numbers that are not in the records, but it cannot check every relation. The figures and tables under the text come straight from the database: they are the reference.
- The connector was tested with a real local Odoo 18. The Odoo 19 protocol was only tested against a simulated server.
- When the application runs in Docker, a local Odoo is reached at `http://host.docker.internal:8069`, not `localhost`.
- The Odoo synchronisation reads suppliers and products. Stock, orders and batches are counted, not copied. A product is created only when its Odoo category contains `skincare`, `haircare` or another product family of the application. A new supplier is created only when it has a reference in Odoo. A product already known is linked by its reference and keeps its local name.
- The QR code holds the address in `PUBLIC_URL`. With the default `localhost` it opens on this computer only: a phone needs an address on the network and a server that listens on it.
- Forecasts are estimates from the fictional records: averages, smoothing or a linear trend, with no seasonality.
- Approving an order records the expected delivery. No order or email is sent to a supplier; reminders are texts to copy or open in a mailbox.
- The agent schedule runs inside the API process. A database lock stops two processes from running it together.
- There is no login rate limit, password reset by email or scheduled synchronisation.
- "Demo tools" (simulator and data reset) must stay off in production: `DEMO_TOOLS=false`.

More: [architecture](docs/architecture.md), [guide of every screen, in French](docs/Guide_BeautyOps_AI.pdf) and [slides](docs/Presentation_BeautyOps_AI.pptx).
