import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  AccessError,
  scoped,
  type Context,
} from "@/server/authorization/context";

// Metadata enumeration is not business authorization. Preserve the existing
// LegalEntity metadata policy and use one strict company scope for Activity.
export async function companyMetadata(c: Context, db: PrismaClient) {
  const grants = c.grants.filter((g) => g.effect === "ALLOW");
  const tenantScope = grants.some((g) => g.scope.kind === "TENANT");
  const ids = new Set(grants.map((g) => g.scope.legalEntityId).filter(Boolean));
  const rows = await scoped(
    c,
    (tx) =>
      tx.legalEntity.findMany({
        where: { tenantId: c.tenantId },
        select: { id: true, name: true },
      }),
    db,
  );
  return rows.filter((row) => tenantScope || ids.has(row.id));
}

export async function contextMetadata(
  c: Context,
  requested: string | null,
  db: PrismaClient,
) {
  const companies = await companyMetadata(c, db);
  const selectedCompany = requested ?? companies[0]?.id ?? null;
  if (requested !== null && !companies.some((row) => row.id === requested))
    throw new AccessError(403, "COMPANY_FORBIDDEN");
  const activities = selectedCompany
    ? await scoped(
        c,
        (tx) =>
          tx.activity.findMany({
            where: { tenantId: c.tenantId, legalEntityId: selectedCompany },
            select: { id: true, name: true, legalEntityId: true },
          }),
        db,
        selectedCompany,
      )
    : [];
  return {
    membershipId: c.membershipId,
    tenantId: c.tenantId,
    companies,
    selectedCompany,
    activities,
  };
}
