import { vi } from "vitest";
import type { PrismaClient } from "../../src/generated/prisma/client";
import type { identity } from "../../src/server/auth/core";
import type { Grant, Resource } from "../../src/lib/auth/catalog";
import { decide } from "../../src/lib/auth/policy";

export const companyId = (n = 1) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export function serverFixture(count = 1, tenant = "tenant-a", user = "user-a") {
  const state = {
    session: true,
    member: true,
    mfa: true,
    customerFailure: false,
  };
  const companies = Array.from({ length: count }, (_, i) => ({
    id: companyId(i + 1),
    name: `Company ${i + 1}`,
    tenantId: tenant,
  }));
  const activities = companies.map((c, i) => ({
    id: companyId(i + 101),
    name: `Activity ${i + 1}`,
    legalEntityId: c.id,
    tenantId: tenant,
  }));
  const grants: Grant[] = [
    {
      permissionId: "customers.view",
      effect: "ALLOW",
      source: "ROLE",
      scope: {
        kind: "TENANT",
        tenantId: tenant,
        legalEntityId: null,
        activityId: null,
      },
    },
  ];
  const rows = companies.flatMap((c) =>
    [user, "other-user"].map((createdById, i) => ({
      id: `${c.id}-${i}`,
      tenantId: tenant,
      legalEntityId: c.id,
      activityId: null as string | null,
      createdById,
      name: `Customer ${i}`,
      email: "",
      segment: "Diğer",
      city: "",
      district: "",
      phone: "",
      taxOffice: "",
      taxId: "",
      contact: "",
      address: "",
      notes: "",
      term: 30,
      active: true,
      version: 1,
      secretCost: "must-not-leak",
    })),
  );
  const calls: string[] = [],
    activityScopes: string[] = [];
  const db = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const scope = { user: "", tenant: "", company: "" };
      const member = () => ({
        id: "member-a",
        tenantId: tenant,
        userId: user,
        isMaster: true,
        status: state.member ? "ACTIVE" : "SUSPENDED",
      });
      const tx = {
        $queryRaw: async (
          strings: TemplateStringsArray,
          ...values: string[]
        ) => {
          calls.push("set_config");
          scope.user = values[0];
          if (strings.join("").includes("app.tenant_id")) {
            scope.tenant = values[1];
            scope.company = values[2];
          }
          if (!strings.join("").includes("true"))
            throw Error("NON_LOCAL_SCOPE");
          return [];
        },
        membership: {
          findFirst: async ({
            where,
          }: {
            where: { userId: string; id?: string };
          }) => {
            calls.push("membership.lookup");
            return state.member &&
              scope.user === user &&
              where.userId === user &&
              (!where.id || where.id === "member-a")
              ? member()
              : null;
          },
          findUnique: async () => {
            calls.push("membership.grants");
            return {
              ...member(),
              roles: grants
                .filter((g) => g.source === "ROLE")
                .map((g) => ({
                  scope: g.scope,
                  role: { permissions: [{ permissionId: g.permissionId }] },
                })),
              overrides: grants
                .filter((g) => g.source === "OVERRIDE")
                .map((g) => ({
                  permissionId: g.permissionId,
                  effect: g.effect,
                  scope: g.scope,
                })),
            };
          },
        },
        legalEntity: {
          findMany: async ({ where }: { where: { tenantId: string } }) => {
            calls.push("companies");
            return companies
              .filter(
                (c) =>
                  state.member &&
                  c.tenantId === scope.tenant &&
                  c.tenantId === where.tenantId,
              )
              .map(({ id, name }) => ({ id, name }));
          },
          findFirst: async ({
            where,
          }: {
            where: { id: string; tenantId: string };
          }) => {
            calls.push("validate.company");
            return (
              companies.find(
                (c) =>
                  state.member &&
                  c.id === scope.company &&
                  c.id === where.id &&
                  c.tenantId === scope.tenant &&
                  c.tenantId === where.tenantId,
              ) ?? null
            );
          },
        },
        activity: {
          findMany: async ({
            where,
          }: {
            where: { tenantId: string; legalEntityId: string };
          }) => {
            calls.push("activities");
            activityScopes.push(scope.company);
            if (!scope.company || where.legalEntityId !== scope.company)
              throw Error("ACTIVITY_SCOPE_BYPASS");
            return activities
              .filter(
                (a) =>
                  state.member &&
                  a.tenantId === scope.tenant &&
                  a.tenantId === where.tenantId &&
                  a.legalEntityId === scope.company,
              )
              .map(({ id, name, legalEntityId }) => ({
                id,
                name,
                legalEntityId,
              }));
          },
          findFirst: async ({
            where,
          }: {
            where: { id: string; legalEntityId: string; tenantId: string };
          }) => {
            calls.push("validate.activity");
            return (
              activities.find(
                (a) =>
                  a.id === where.id &&
                  a.legalEntityId === scope.company &&
                  a.legalEntityId === where.legalEntityId &&
                  a.tenantId === scope.tenant &&
                  a.tenantId === where.tenantId,
              ) ?? null
            );
          },
        },
        customer: {
          findMany: async ({
            where,
          }: {
            where: {
              tenantId: string;
              legalEntityId: string;
              OR?: { activityId: string | null }[];
            };
          }) => {
            calls.push("customers");
            if (state.customerFailure) throw Error("SYNTHETIC_READ_FAILURE");
            return rows.filter(
              (r) =>
                state.member &&
                r.tenantId === scope.tenant &&
                r.tenantId === where.tenantId &&
                r.legalEntityId === scope.company &&
                r.legalEntityId === where.legalEntityId &&
                (!where.OR ||
                  where.OR.some((x) => x.activityId === r.activityId)) &&
                decide(user, "customers.view", r as Resource, grants),
            );
          },
        },
      };
      return fn(tx);
    },
  } as unknown as PrismaClient;
  const source = {
    auth: {
      api: {
        getSession: vi.fn(async () =>
          state.session
            ? {
                user: { id: user, twoFactorEnabled: true },
                session: { id: "session-a" },
              }
            : null,
        ),
      },
    },
    db: {
      authUser: {
        findUnique: vi.fn(async () => ({
          status: "ACTIVE",
          twoFactorEnabled: true,
        })),
      },
      authSession: {
        findUnique: vi.fn(async () => ({
          mfaVerifiedAt: state.mfa ? new Date() : null,
          stepUpAt: null,
        })),
      },
    },
  } as unknown as ReturnType<typeof identity>;
  return {
    db,
    source,
    state,
    grants,
    rows,
    companies,
    activities,
    calls,
    activityScopes,
    tenant,
    user,
  };
}
