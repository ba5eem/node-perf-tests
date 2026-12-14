import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import argon2 from 'argon2';
import bcrypt from 'bcrypt';
import {
  computeStats,
  formatKb,
  formatMs,
  parseCliFlag,
  type StatsSummary,
} from '../lib/stats.js';

const pbkdf2Async = promisify(crypto.pbkdf2);

function scryptAsync(
  password: crypto.BinaryLike,
  salt: crypto.BinaryLike,
  keylen: number,
  options: crypto.ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

const TEST_PASSWORD = 'correct-horse-battery-staple!';

interface HashingAlgorithm {
  id: 'pbkdf2' | 'bcrypt' | 'scrypt' | 'argon2id';
  label: string;
  configSummary: string;
  nativeMemorySpec: string;
  run: (password: string) => Promise<void>;
}

const ALGORITHMS: HashingAlgorithm[] = [
  {
    id: 'pbkdf2',
    label: 'PBKDF2-SHA512',
    configSummary: '210,000 iterations, 64B key (OWASP 2023)',
    nativeMemorySpec: '< 1 KiB (CPU-bound)',
    run: async (password) => {
      const salt = crypto.randomBytes(16);
      await pbkdf2Async(password, salt, 210_000, 64, 'sha512');
    },
  },
  {
    id: 'bcrypt',
    label: 'bcrypt',
    configSummary: 'cost factor 12 (OWASP baseline)',
    nativeMemorySpec: '4 KiB (Blowfish state)',
    run: async (password) => {
      await bcrypt.hash(password, 12);
    },
  },
  {
    id: 'scrypt',
    label: 'scrypt (node:crypto)',
    configSummary: 'N=16384, r=8, p=1',
    nativeMemorySpec: '16 MiB (128 * N * r)',
    run: async (password) => {
      const salt = crypto.randomBytes(16);
      await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    },
  },
  {
    id: 'argon2id',
    label: 'Argon2id',
    configSummary: '64 MiB memory, 3 iterations, parallelism 1 (OWASP)',
    nativeMemorySpec: '64 MiB (memory-hard)',
    run: async (password) => {
      await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65_536, // KiB (64 MiB)
        timeCost: 3,
        parallelism: 1,
      });
    },
  },
];

interface HashingBenchmarkResult {
  id: HashingAlgorithm['id'];
  label: string;
  configSummary: string;
  nativeMemorySpec: string;
  stats: StatsSummary;
  peakHeapDeltaBytes: number;
}

async function benchmarkAlgorithm(
  algo: HashingAlgorithm,
  runs: number,
  warmupRuns: number,
): Promise<HashingBenchmarkResult> {
  // Warmup to eliminate one-time module/JIT initialization skew
  for (let i = 0; i < warmupRuns; i++) {
    await algo.run(TEST_PASSWORD);
  }

  const durations: number[] = [];
  let peakHeapDeltaBytes = 0;

  for (let i = 0; i < runs; i++) {
    const beforeHeap = process.memoryUsage().heapUsed;
    const start = performance.now();

    await algo.run(TEST_PASSWORD);

    const elapsed = performance.now() - start;
    const afterHeap = process.memoryUsage().heapUsed;

    durations.push(elapsed);
    peakHeapDeltaBytes = Math.max(peakHeapDeltaBytes, afterHeap - beforeHeap);
  }

  return {
    id: algo.id,
    label: algo.label,
    configSummary: algo.configSummary,
    nativeMemorySpec: algo.nativeMemorySpec,
    stats: computeStats(durations),
    peakHeapDeltaBytes,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const algoFilter = parseCliFlag(args, '--algo');
  const runsArg = parseCliFlag(args, '--runs');
  const jsonOutput = args.includes('--json');

  const runs = runsArg ? Number.parseInt(runsArg, 10) : 10;
  if (!Number.isFinite(runs) || runs < 1) {
    console.error('Error: --runs must be a positive integer.');
    process.exit(1);
  }

  const selected = algoFilter
    ? ALGORITHMS.filter((a) => a.id === algoFilter)
    : ALGORITHMS;

  if (selected.length === 0) {
    const valid = ALGORITHMS.map((a) => a.id).join(', ');
    console.error(`Unknown --algo "${algoFilter}". Valid options: ${valid}`);
    process.exit(1);
  }

  if (!jsonOutput) {
    console.log(
      `Running password hashing benchmark (${runs} runs + 1 warmup per algorithm, Node ${process.version})...\n`,
    );
  }

  const results: HashingBenchmarkResult[] = [];
  for (const algo of selected) {
    const result = await benchmarkAlgorithm(algo, runs, 1);
    results.push(result);
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ node: process.version, runs, results }, null, 2));
    return;
  }

  console.table(
    results.map((r) => ({
      Algorithm: r.label,
      Config: r.configSummary,
      Mean: formatMs(r.stats.meanMs),
      Median: formatMs(r.stats.medianMs),
      P95: formatMs(r.stats.p95Ms),
      'Min / Max': `${formatMs(r.stats.minMs)} / ${formatMs(r.stats.maxMs)}`,
      'Native Memory': r.nativeMemorySpec,
      'V8 Heap Δ': formatKb(r.peakHeapDeltaBytes),
    })),
  );
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
