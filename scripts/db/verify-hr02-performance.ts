import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import type { HrReportingFixture } from "./verify-hr-reporting";

// Test-process instrumentation only: count driver invocations, never SQL text or bind values.
export async function verifyHr02Performance(
  f: HrReportingFixture,
  employee: string,
) {
  const original = Client.prototype.query;
  let count = 0;
  Object.defineProperty(Client.prototype, "query", {
    configurable: true,
    writable: true,
    value: function (this: Client, ...args: unknown[]) {
      count++;
      return Reflect.apply(original, this, args);
    },
  });
  const summary = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      n: values.length,
      mean: values.reduce((a, b) => a + b, 0) / values.length,
      median: (sorted[4] + sorted[5]) / 2,
      min: sorted[0],
      max: sorted.at(-1),
      p95: sorted[9],
    };
  };
  const results: object[] = [];
  try {
    for (const report of ["periods", "statement", "annual"])
      for (const format of ["json", "pdf", "xlsx"]) {
        const rows: {
          durationMs: number;
          driverQueries: number;
          responseBytes: number;
          heapDeltaBytes: number;
          rssDeltaBytes: number;
        }[] = [];
        for (let i = 0; i < 10; i++) {
          const before = process.memoryUsage(),
            begin = performance.now(),
            queries = count;
          const response = await f.call(
            format === "json"
              ? `employee-finance/${report}`
              : "employee-finance/download",
            undefined,
            {
              report,
              format,
              employee,
              year: "2026",
              month: "11",
              from: "2026-11-01",
              through: "2026-11-30",
            },
          );
          assert.equal(
            response.status,
            200,
            `PERFORMANCE_${report}_${format}_${response.status}`,
          );
          const bytes = await response.arrayBuffer(),
            after = process.memoryUsage();
          assert.ok(count>queries,'DRIVER_QUERY_COUNTER_NOT_OBSERVING_REQUEST');
          rows.push({
            durationMs: performance.now() - begin,
            driverQueries: count - queries,
            responseBytes: bytes.byteLength,
            heapDeltaBytes: after.heapUsed - before.heapUsed,
            rssDeltaBytes: after.rss - before.rss,
          });
        }
        results.push({
          report,
          format,
          samples: rows,
          durationMs: summary(rows.map((row) => row.durationMs)),
          driverQueries: summary(rows.map((row) => row.driverQueries)),
          responseBytes: summary(rows.map((row) => row.responseBytes)),
        });
      }
    writeFileSync(
      join(f.target.directory, "hr02-performance.json"),
      JSON.stringify(
        {
          status: "PASS",
          results,
          environment: "loopback synthetic PostgreSQL; handler in process",
          httpHop: false,
          coldStart: "NOT_MEASURED",
          calculationOnly: "NOT_MEASURED",
          memory:
            "process heap/RSS deltas; GC not controlled; not peak allocation",
          queryCount:
            "pg Client.query invocations including session and transaction control; SQL inside stored functions not counted",
          production: false,
        },
        null,
        2,
      ),
    );
    return [
      "ten-local-handler-samples-per-report-and-format-with-driver-count-memory-and-bytes",
    ];
  } finally {
    Object.defineProperty(Client.prototype, "query", {
      configurable: true,
      writable: true,
      value: original,
    });
  }
}
