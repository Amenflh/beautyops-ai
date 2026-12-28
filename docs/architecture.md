# Architecture

```
Browser ──► Next.js (3010) ──/api──► FastAPI (8010) ──► PostgreSQL (5440)
                                        ├──► Ollama (11434), optional
                                        └──► Odoo, optional
```

The browser only talks to Next.js, which forwards `/api` to FastAPI. The session cookie therefore stays on one origin and JavaScript cannot read it.

## Backend layers

| Folder | Role |
|---|---|
| `api/routes` | HTTP only: parameters, permissions, status codes |
| `services` | Business rules: FEFO, status changes, risks, analytics |
| `repositories` | Database queries |
| `models` | SQLAlchemy tables, versioned with Alembic |
| `schemas` | Pydantic input and output |
| `agents` | Copilot: question routing and approved functions |
| `integrations` | Ollama and Odoo clients |

A route never writes a query, and a rule never knows about HTTP. That is why the copilot and the pages share the same calculations: both call the services.

## Main business rules

- **Usable stock** counts only released lots that have not expired. Rejected, quarantined and expected lots are shown apart.
- **FEFO** (first expired, first out): starting a batch consumes the released lots that expire first, and records which lot went into which batch. Traceability comes from that link.
- **Every stock change is a movement.** The quantity of a lot is never edited directly.
- **A formulation must total 100 %** before it can be saved, checked in the browser and again on the server.
- **A batch follows fixed status changes.** An impossible change is refused by the service with a clear message.
- **Risks are rules, not AI**: see `services/risks.py`. Each one has a cause, an impact, an action and links.

## Copilot

```
question ─► choose function ─► validate parameters ─► run in Python ─► write 2-3 sentences ─► check numbers ─► answer
```

1. Ollama picks a function from an approved list. A rule-based router replaces it when the choice is invalid.
2. Pydantic validates the parameters. The model never writes or sees SQL.
3. The function calls a service. The records go to the screen at once.
4. The model writes a short text from those facts, as structured JSON.
5. A text with a number that is not in the facts is rejected, and the deterministic text replaces it.

The list has 14 functions and all of them only read. The recall, the forecast and the agent proposals are chosen by the rules, never by the model. A request to modify something is refused. Each run is stored with its function, parameters and duration.

What this does **not** guarantee: the check covers numbers, not every relation between two facts. The tables under the text are the reference.

## Forecasts and agents

`services/forecast.py` projects each material day by day: planned batches first, then the usual pace, consuming the first lot to expire. For released units it back-tests three methods (average, exponential smoothing, linear trend) on the last five periods of 28 days and keeps the one with the smallest error.

`agents/workers.py` holds five rule-based agents. They only read, and return findings. `services/automation.py` stores each finding as a proposal, in both languages.

- `core/scheduler.py` wakes every 30 seconds and runs the agents that are due. A PostgreSQL advisory lock prevents two runs at once.
- On approval the agent looks at the situation again. If it changed, the API answers 409 and nothing is written.
- The action then goes through the same services as the screens, so the same rules and the same activity log apply.
- A decided proposal is not repeated for seven days. Only an administrator changes the schedule.

## Odoo

`OdooAdapter` is a Python `Protocol` with two implementations:

- `DemoOdooAdapter` simulates answers. Its log lines are marked `demo`.
- `OdooRpcAdapter` calls a real server: JSON-RPC up to version 18, JSON-2 from version 19.

The service does not know which one it uses. The API key is encrypted in the database and never sent back to the browser. The only allowed write is "send a product", and it needs a confirmation. Any other model is refused before the call.

## Security

- bcrypt passwords, signed JWT in an `HttpOnly`, `SameSite` cookie
- Two roles, checked on the server for each route
- One error format, without internal details
- CSV cells that a spreadsheet could run as a formula are neutralised

## Tests

172 Pytest tests run against a real PostgreSQL database, with a rollback after each one. They cover authentication, stock, products, batches, traceability, quality, dashboard, copilot, forecasts, agents, recall, Odoo and the public demo.
