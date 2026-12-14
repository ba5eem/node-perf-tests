import 'dotenv/config';
import { performance } from 'node:perf_hooks';
import {
  computeStats,
  formatMs,
  parseCliFlag,
  type StatsSummary,
} from '../lib/stats.js';
import { createKnexDriver } from './drivers/knex.js';
import { createPgDriver } from './drivers/pg.js';
import { createPrismaDriver } from './drivers/prisma.js';
import { createSequelizeDriver } from './drivers/sequelize.js';
import type { OrmDriver } from './types.js';

interface DriverBenchmarkResult {
  id: OrmDriver['id'];
  label: string;
  connectMs: number;
  insert: StatsSummary;
  select: StatsSummary;
  update: StatsSummary;
  delete: StatsSummary;
}

async function timeAsync<T>(fn: () => Promise<T>): Promise<{ result: T; ms: number }> {
  const start = performance.now();
  const result = await fn();
  return { result, ms: performance.now() - start };
}

async function benchmarkDriver(
  driver: OrmDriver,
  runs: number,
  warmupRuns: number,
): Promise<DriverBenchmarkResult> {
  const { ms: connectMs } = await timeAsync(() => driver.connect());

  try {
    // Warmup cycle (insert -> select -> update -> delete)
    for (let i = 0; i < warmupRuns; i++) {
      const created = await driver.insert(`${driver.id}-warmup-${i}`);
      await driver.selectById(created.id);
      await driver.update(created.id, `${driver.id}-warmup-updated-${i}`);
      await driver.delete(created.id);
    }

    const insertTimes: number[] = [];
    const selectTimes: number[] = [];
    const updateTimes: number[] = [];
    const deleteTimes: number[] = [];

    for (let i = 0; i < runs; i++) {
      const inserted = await timeAsync(() => driver.insert(`${driver.id}-user-${i}`));
      insertTimes.push(inserted.ms);

      const selected = await timeAsync(() => driver.selectById(inserted.result.id));
      selectTimes.push(selected.ms);

      const updated = await timeAsync(() =>
        driver.update(inserted.result.id, `${driver.id}-user-updated-${i}`),
      );
      updateTimes.push(updated.ms);

      const deleted = await timeAsync(() => driver.delete(inserted.result.id));
      deleteTimes.push(deleted.ms);
    }

    return {
      id: driver.id,
      label: driver.label,
      connectMs,
      insert: computeStats(insertTimes),
      select: computeStats(selectTimes),
      update: computeStats(updateTimes),
      delete: computeStats(deleteTimes),
    };
  } finally {
    await driver.disconnect();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const driverFilter = parseCliFlag(args, '--driver');
  const runsArg = parseCliFlag(args, '--runs');
  const jsonOutput = args.includes('--json');

  const runs = runsArg ? Number.parseInt(runsArg, 10) : 20;
  if (!Number.isFinite(runs) || runs < 1) {
    console.error('Error: --runs must be a positive integer.');
    process.exit(1);
  }

  const connectionString =
    process.env.DATABASE_URL ??
    'postgresql://postgres:password@localhost:5432/perf_bench';

  const allDrivers: OrmDriver[] = [
    createPgDriver(connectionString),
    createKnexDriver(connectionString),
    createSequelizeDriver(connectionString),
    createPrismaDriver(connectionString),
  ];

  const selected = driverFilter
    ? allDrivers.filter((d) => d.id === driverFilter)
    : allDrivers;

  if (selected.length === 0) {
    const valid = allDrivers.map((d) => d.id).join(', ');
    console.error(`Unknown --driver "${driverFilter}". Valid options: ${valid}`);
    process.exit(1);
  }

  if (!jsonOutput) {
    console.log(
      `Running PostgreSQL ORM benchmark (${runs} runs + 3 warmups per driver, Node ${process.version})...\n`,
    );
  }

  const results: DriverBenchmarkResult[] = [];
  for (const driver of selected) {
    results.push(await benchmarkDriver(driver, runs, 3));
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ node: process.version, runs, results }, null, 2));
    return;
  }

  console.table(
    results.map((r) => ({
      Driver: r.label,
      Connect: formatMs(r.connectMs),
      'Insert (med / p95)': `${formatMs(r.insert.medianMs)} / ${formatMs(r.insert.p95Ms)}`,
      'Select (med / p95)': `${formatMs(r.select.medianMs)} / ${formatMs(r.select.p95Ms)}`,
      'Update (med / p95)': `${formatMs(r.update.medianMs)} / ${formatMs(r.update.p95Ms)}`,
      'Delete (med / p95)': `${formatMs(r.delete.medianMs)} / ${formatMs(r.delete.p95Ms)}`,
    })),
  );
}

main().catch((err) => {
  console.error(
    'ORM benchmark failed. Ensure PostgreSQL is running (npm run db:up) and Prisma client is generated (npm run prisma:generate).\n',
    err,
  );
  process.exit(1);
});
