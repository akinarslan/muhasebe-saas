// @vitest-environment node
import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import { expect, it } from "vitest";

it("rejects the advisory's adversarial template input without blocking the worker", async () => {
  const require = createRequire(import.meta.url);
  const worker = new Worker(
    `const {parentPort,workerData}=require('node:worker_threads');
     const {Schema}=require(workerData);
     const schema=Schema.TemplateLiteral(Schema.String,':',Schema.String,':',Schema.String,'X');
     parentPort.postMessage({valid:Schema.is(schema)('a:b:cX'),invalid:Schema.is(schema)(':'.repeat(5000))});`,
    { eval: true, workerData: require.resolve("effect") },
  );
  try {
    const result = await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("EFFECT_TEMPLATE_REDoS_TIMEOUT")), 5000);
      worker.once("message", (value: unknown) => { clearTimeout(timer); resolve(value); });
      worker.once("error", (error) => { clearTimeout(timer); reject(error); });
      worker.once("exit", (code) => { if (code !== 0) { clearTimeout(timer); reject(new Error(`EFFECT_WORKER_EXIT_${code}`)); } });
    });
    expect(result).toEqual({ valid: true, invalid: false });
  } finally {
    await worker.terminate();
  }
}, 10000);
