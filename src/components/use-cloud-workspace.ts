"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type ListKey =
  "customers" | "materials" | "products" | "expenses" | "quotes" | "sales";
type WorkspaceData = { actions: string[] } & Record<ListKey, unknown[]>;
export type WorkspaceMetadata = {
  companies: { id: string; name: string }[];
  selectedCompany: string | null;
  activities: { id: string; name: string; legalEntityId: string }[];
};
export type WorkspaceSeed<T extends WorkspaceData> = {
  scope: string;
  actions: string[];
  customers: T["customers"];
  metadata: WorkspaceMetadata;
};
const permission: Record<ListKey, string> = {
  customers: "customers.view",
  materials: "materials.view",
  products: "products.view",
  expenses: "expenses.view",
  quotes: "quotes.view",
  sales: "sales.view",
};
type Reader = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<unknown>;

// Component-local data only: no auth cache, shared cache, or cross-scope reuse.
export function useCloudWorkspace<T extends WorkspaceData>(
  scope: string,
  query: string,
  company: string,
  requested: ListKey[],
  revision: number,
  empty: T,
  read: Reader,
  seed?: WorkspaceSeed<T>,
) {
  const demand = requested.join(",");
  const key = `${scope}:${revision}`;
  const cache = useRef<{
    key: string;
    data: T;
    loaded: Set<ListKey>;
    capabilities: boolean;
    metadata: WorkspaceMetadata | null;
  }>({
    key: "",
    data: empty,
    loaded: new Set(),
    capabilities: false,
    metadata: null,
  });
  const seedUsed = useRef(false);
  const [snapshot, setSnapshot] = useState({
    key: "",
    data: empty,
    loaded: [] as ListKey[],
    capabilities: false,
    error: null as unknown,
    metadata: null as WorkspaceMetadata | null,
  });
  const [refresh, setRefresh] = useState(0);
  const flight = useRef<AbortController | null>(null);
  const clear = useCallback(() => {
    const current = cache.current;
    if (current.key !== key) return;
    flight.current?.abort();
    current.data = empty;
    current.loaded.clear();
    current.capabilities = false;
    current.metadata = null;
    setSnapshot({
      key,
      data: empty,
      loaded: [],
      capabilities: false,
      error: null,
      metadata: null,
    });
  }, [key, empty]);
  const invalidate = useCallback(
    (resources: ListKey[]) => {
      const current = cache.current;
      if (current.key !== key) return; // A late mutation must not refresh another scope.
      flight.current?.abort();
      for (const resource of resources) {
        current.loaded.delete(resource);
        current.data = { ...current.data, [resource]: [] };
      }
      setSnapshot({
        key,
        data: current.data,
        loaded: [...current.loaded],
        capabilities: current.capabilities,
        error: null,
        metadata: current.metadata,
      });
      setRefresh((value) => value + 1);
    },
    [key],
  );
  useEffect(() => {
    if (!company) return;
    let active = true;
    const controller = new AbortController();
    flight.current = controller;
    if (cache.current.key !== key)
      cache.current = {
        key,
        data: empty,
        loaded: new Set(),
        capabilities: false,
        metadata: null,
      };
    const current = cache.current;
    if (!seedUsed.current && seed?.scope === scope && revision === 0) {
      current.data = {
        ...current.data,
        actions: seed.actions,
        customers: seed.customers,
      };
      current.loaded.add("customers");
      current.capabilities = true;
      current.metadata = seed.metadata;
      seedUsed.current = true;
    }
    const publish = (error: unknown = null) => {
      if (active && !controller.signal.aborted)
        setSnapshot({
          key,
          data: current.data,
          loaded: [...current.loaded],
          capabilities: current.capabilities,
          error,
          metadata: current.metadata,
        });
    };
    void (async () => {
      try {
        if (!current.capabilities) {
          const cap = (await read(
            `workspace/bootstrap?${query}`,
            "GET",
            undefined,
            controller.signal,
          )) as {
            actions: string[];
            customers: T["customers"];
          } & WorkspaceMetadata;
          if (!active || controller.signal.aborted) return;
          current.data = {
            ...current.data,
            actions: cap.actions,
            customers: cap.customers,
          };
          current.loaded.add("customers");
          current.metadata = {
            companies: cap.companies,
            selectedCompany: cap.selectedCompany,
            activities: cap.activities,
          };
          current.capabilities = true;
        }
        publish();
        await Promise.all(
          (demand ? (demand.split(",") as ListKey[]) : []).map(
            async (resource) => {
              if (current.loaded.has(resource)) return;
              const rows = current.data.actions.includes(permission[resource])
                ? await read(
                    `workspace/${resource === "materials" ? "catalog" : resource}?${query}`,
                    "GET",
                    undefined,
                    controller.signal,
                  )
                : [];
              if (!active || controller.signal.aborted) return;
              current.data = { ...current.data, [resource]: rows };
              current.loaded.add(resource);
              publish();
            },
          ),
        );
      } catch (error) {
        if (active && !controller.signal.aborted) {
          // A revoked session/permission cannot leave old sensitive rows visible.
          const status = (error as { status?: number })?.status;
          if (status === 401 || status === 403) {
            current.data = empty;
            current.loaded.clear();
            current.capabilities = false;
            current.metadata = null;
          }
          publish(error);
          controller.abort(); // Stop siblings; late results cannot publish.
          active = false;
        }
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    key,
    scope,
    revision,
    query,
    company,
    demand,
    empty,
    read,
    refresh,
    seed,
  ]);
  const valid = snapshot.key === key;
  const loaded = valid ? snapshot.loaded : [];
  return {
    data: valid ? snapshot.data : empty,
    loaded,
    ready:
      valid &&
      snapshot.capabilities &&
      requested.every((resource) => loaded.includes(resource)),
    error: valid ? snapshot.error : null,
    invalidate,
    clear,
    metadata: valid ? snapshot.metadata : null,
  };
}
