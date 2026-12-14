export interface StatsSummary {
  runs: number;
  meanMs: number;
  medianMs: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
}

export function computeStats(samples: number[]): StatsSummary {
  if (samples.length === 0) {
    throw new Error('Cannot compute stats for an empty sample set');
  }

  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  const meanMs = sum / sorted.length;

  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];

  const p95Index = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * 0.95) - 1,
  );

  return {
    runs: sorted.length,
    meanMs,
    medianMs,
    p95Ms: sorted[p95Index],
    minMs: sorted[0],
    maxMs: sorted[sorted.length - 1],
  };
}

export function formatMs(value: number): string {
  return `${value.toFixed(2)} ms`;
}

export function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

export function parseCliFlag(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1 || index + 1 >= args.length) {
    return undefined;
  }
  return args[index + 1];
}
