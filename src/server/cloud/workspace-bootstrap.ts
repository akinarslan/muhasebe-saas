import "server-only";
import { database } from "@/server/db/client";
import { identity } from "@/server/auth/core";
import { contextFor, scoped } from "@/server/authorization/context";
import { scopeSchema } from "@/lib/cloud/contracts";
import {
  capabilitiesRead,
  customerRead,
  validateScope,
} from "./business/catalog";
import { contextMetadata } from "./workspace-metadata";

export async function workspaceBootstrap(
  headers: Headers,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  // Each request authenticates independently. No session/permission memoization.
  const c = await contextFor(headers, db, source);
  const metadata = await contextMetadata(c, query.get("company"), db);
  const publicMetadata = {
    companies: metadata.companies,
    selectedCompany: metadata.selectedCompany,
    activities: metadata.activities,
  };
  if (!metadata.selectedCompany)
    return { version: 1, ...publicMetadata, actions: [], customers: [] };
  const scope = scopeSchema.parse({
    legalEntityId: metadata.selectedCompany,
    activityId: query.get("activity") || null,
  });
  const result = await scoped(
    c,
    async (tx) => {
      await validateScope(tx, c, scope);
      const { actions } = capabilitiesRead(c, scope);
      const customers = actions.includes("customers.view")
        ? await customerRead(tx, c, scope)
        : [];
      return { version: 1, actions, customers };
    },
    db,
    scope.legalEntityId,
  );
  return { ...result, ...publicMetadata };
}
