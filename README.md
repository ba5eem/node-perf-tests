# Node.js Performance Benchmarks

[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)

Reproducible Node.js micro-benchmarks exploring two common backend engineering trade-offs:

1. **Password Hashing Algorithms** — comparing `PBKDF2-SHA512`, `bcrypt`, `scrypt`, and `Argon2id` under OWASP-aligned parameters.
2. **PostgreSQL Data-Access Layers** — comparing raw `pg` (baseline) against `Knex.js`, `Sequelize`, and `Prisma` across Connect, Insert, Select, Update, and Delete operations.

> Accompanying write-up: [Read the LinkedIn article](https://lnkd.in/p/d9JphbX7)

---

## Key Engineering Takeaways

- **Password hashing is *supposed* to be slow** — the goal is not minimum latency, but maximizing attacker cost (CPU + RAM) while staying within your login SLA (typically 150–350 ms per hash).
- **`Argon2id` wins on security-per-millisecond**: at ~260 ms it enforces **64 MiB of memory hardness** against GPU/ASIC cracking, whereas `PBKDF2` (~172 ms) and `bcrypt` (~308 ms) remain largely CPU-bound (`< 1 KiB` and `4 KiB` respectively).
- **Watch out for `process.memoryUsage().heapUsed` with native bindings**: `argon2` and `bcrypt` allocate memory in C++ outside V8's heap and free it before the Promise resolves, so V8 heap deltas stay tiny (~10–25 KiB) even while Argon2id allocates 64 MiB natively.
- **ORM overhead vs. developer velocity**: raw `pg` and query builders (`Knex.js`) minimize per-query abstraction overhead on hot paths, while full ORMs (`Prisma`, `Sequelize`) trade a small per-operation cost for schema safety, migrations, and developer ergonomics.

---

## 1. Password Hashing Benchmark

Measures latency (`mean`, `median`, `p95`, `min/max`) using `perf_hooks.performance.now()` with a warmup pass to eliminate one-time module/JIT initialization skew.

![Password Hashing Benchmark Chart](assets/hashing-chart.svg)

### Sample Results (`Node v22.23.5`, 10 runs + 1 warmup)

| Algorithm | Configuration | Median | P95 | Min / Max | Native Memory | V8 Heap Δ |
| :--- | :--- | ---: | ---: | ---: | :--- | ---: |
| **scrypt** (`node:crypto`) | `N=16384, r=8, p=1` | `54.81 ms` | `67.20 ms` | `53.49 / 67.20 ms` | `16 MiB` (`128 * N * r`) | `11.1 KiB` |
| **PBKDF2-SHA512** | `210,000` iterations, 64B key (OWASP) | `171.50 ms` | `174.79 ms` | `169.33 / 174.79 ms` | `< 1 KiB` (CPU-bound) | `11.5 KiB` |
| **Argon2id** | `64 MiB`, `t=3`, `p=1` (OWASP) | `260.30 ms` | `279.36 ms` | `253.21 / 279.36 ms` | `64 MiB` (memory-hard) | `23.9 KiB` |
| **bcrypt** | cost factor `12` (OWASP baseline) | `308.09 ms` | `314.48 ms` | `306.66 / 314.48 ms` | `4 KiB` (Blowfish state) | `16.0 KiB` |

### Run It Yourself

```bash
npm run bench:hashing

# Optional flags:
npm run bench:hashing -- --runs 25
npm run bench:hashing -- --algo argon2id --runs 10
npm run bench:hashing -- --json
```

---

## 2. PostgreSQL ORM Benchmark

Compares four Node.js PostgreSQL clients against a shared [`OrmDriver`](orms/types.ts) interface so each library executes the exact same lifecycle:

1. **Connect** — cold connection establishment / pool handshake.
2. **Warmup** — 3 untimed CRUD cycles so connection pools and prepared plans settle.
3. **Timed CRUD Loop** — `N` isolated iterations (default `20`) of `INSERT` → `SELECT by id` → `UPDATE by id` → `DELETE by id`, reporting median and p95 latency per operation.

| Driver | Category | Implementation |
| :--- | :--- | :--- |
| **`pg`** | Raw SQL driver (baseline) | [`orms/drivers/pg.ts`](orms/drivers/pg.ts) |
| **`Knex.js`** | SQL query builder | [`orms/drivers/knex.ts`](orms/drivers/knex.ts) |
| **`Sequelize`** | Active-record ORM | [`orms/drivers/sequelize.ts`](orms/drivers/sequelize.ts) |
| **`Prisma`** | Schema-first typed ORM | [`orms/drivers/prisma.ts`](orms/drivers/prisma.ts) |

![PostgreSQL ORM Benchmark Chart](assets/orm-chart.svg)

### Sample Results (`Node v22.23.5`, PostgreSQL 16 in Docker, 50 runs + 3 warmups)

| Driver | Cold Connect | Insert (med / p95) | Select (med / p95) | Update (med / p95) | Delete (med / p95) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **`pg` (raw SQL)** | `67.00 ms` | `2.99 / 3.82 ms` | `0.79 / 1.72 ms` | `3.13 / 4.80 ms` | `3.03 / 5.77 ms` |
| **`Knex.js`** | `51.29 ms` | `3.23 / 5.69 ms` | `0.97 / 3.23 ms` | `3.37 / 5.55 ms` | `3.14 / 5.37 ms` |
| **`Prisma`** | `89.57 ms` | `3.59 / 4.39 ms` | `1.64 / 2.39 ms` | `4.08 / 4.78 ms` | `3.62 / 4.23 ms` |
| **`Sequelize`** | `144.23 ms` | `4.24 / 5.60 ms` | `1.48 / 2.96 ms` | `4.51 / 7.05 ms` | `3.85 / 5.70 ms` |

### Run It Yourself

```bash
# 1. Start PostgreSQL 16 via Docker (auto-creates the `users` table from orms/init.sql)
npm run db:up

# 2. Copy the local environment template and generate the Prisma client
cp .env.example .env
npm run prisma:generate

# 3. Run all drivers (or filter to one)
npm run bench:orms
npm run bench:orms -- --driver prisma --runs 50 --json

# 4. Tear down the database container when finished
npm run db:down
```

---

## Project Structure

```text
├── assets/
│   ├── hashing-chart.svg      # Password hashing latency chart
│   └── orm-chart.svg          # PostgreSQL CRUD latency chart
├── hashing/
│   └── benchmark.ts           # PBKDF2, bcrypt, scrypt, Argon2id benchmark CLI
├── lib/
│   └── stats.ts               # Shared mean/median/p95 stats & CLI helpers
├── orms/
│   ├── benchmark.ts           # Unified PostgreSQL CRUD benchmark runner
│   ├── init.sql               # Auto-loaded table DDL for Docker Postgres
│   ├── types.ts               # Shared OrmDriver contract
│   ├── drivers/               # Isolated pg, knex, sequelize, prisma drivers
│   └── prisma/
│       └── schema.prisma      # Prisma schema
├── docker-compose.yml         # Local PostgreSQL 16 setup
├── .env.example               # Connection string template
├── package.json
└── tsconfig.json
```

---

## Methodology & Caveats

- **Warmup & Percentiles**: Every benchmark runs untimed warmup iterations before recording samples, and reports `median` and `p95` alongside `mean` so single-run GC or OS scheduler spikes don't distort conclusions.
- **Micro-benchmarks vs. Production**: Single-row CRUD benchmarks isolate client/ORM serialization overhead. Real-world database performance is usually dominated by indexing, query plans, N+1 queries, connection pooling, and network latency.
- **Hardware Variance**: Absolute millisecond values depend on CPU architecture, OS, and background load; compare relative ratios on your target deployment hardware.

---

## Setup

```bash
git clone https://github.com/ba5eem/node-perf-tests.git
cd node-perf-tests
npm install
npm run typecheck
```
