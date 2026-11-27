// Test-only observer. Never records URL query strings, bodies, SQL, or identities.
export type RequestSample = {
  resource: string;
  method: string;
  status: number;
  durationMs: number;
  responseBytes: number;
};

export const resources = [
  "bootstrap",
  "capabilities",
  "customers",
  "catalog",
  "products",
  "expenses",
  "quotes",
  "sales",
];

export function resourceName(input: string): string {
  const path = input.split("?")[0];
  if (path === "/api/cloud/context") return "context";
  const name = path.split("/")[4];
  return resources.includes(name) ? name : "other";
}

export function observeRequests(
  transport: (input: string, init?: RequestInit) => Promise<Response>,
  samples: RequestSample[],
) {
  return async (input: string, init?: RequestInit) => {
    const start = performance.now();
    const response = await transport(input, init);
    const body = await response.clone().text();
    samples.push({
      resource: resourceName(input),
      method: init?.method ?? "GET",
      status: response.status,
      durationMs: performance.now() - start,
      responseBytes: new TextEncoder().encode(body).byteLength,
    });
    return response;
  };
}

export function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: values.length,
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    median:
      (sorted[Math.floor((sorted.length - 1) / 2)] +
        sorted[Math.floor(sorted.length / 2)]) /
      2,
    min: sorted[0],
    max: sorted.at(-1),
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}
