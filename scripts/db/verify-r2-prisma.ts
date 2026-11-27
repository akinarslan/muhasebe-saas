import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../../src/generated/prisma/client";
import { safeR2Target, type LocalR2Target } from "./local-r2-setup";

export async function verifyR2Prisma(
  target: LocalR2Target,
  fixture: {
    tenant: string;
    company: string;
    otherCompany: string;
    activity: string;
    customer: string;
    variant: string;
  },
) {
  safeR2Target(target);
  const client = new PrismaClient({
    adapter: new PrismaPg({
      host: "127.0.0.1",
      port: target.port,
      user: "pusula_test_runtime",
      database: target.database,
      max: 1,
    }),
  });
  const setScope = async (
    tx: Prisma.TransactionClient,
    company = fixture.company,
  ) => {
    await tx.$queryRaw`SELECT set_config('app.tenant_id',${fixture.tenant},true),set_config('app.legal_entity_id',${company},true),set_config('app.activity_id',${fixture.activity},true),set_config('app.user_id','r2-synthetic-user',true)`;
  };
  try {
    const identity = await client.$queryRaw<
      {
        actor: string;
        host: string;
        port: number;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }[]
    >`SELECT current_user actor,host(inet_server_addr()) host,inet_server_port() port,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`;
    assert.deepEqual(identity, [
      {
        actor: "pusula_test_runtime",
        host: "127.0.0.1",
        port: target.port,
        rolsuper: false,
        rolbypassrls: false,
      },
    ]);
    const pid = (
      await client.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() pid`
    )[0].pid;
    await client.$transaction(async (tx) => {
      await setScope(tx);
      assert.equal(
        await tx.customer.count({ where: { id: fixture.customer } }),
        1,
      );
      const variant = await tx.materialVariant.findUniqueOrThrow({
        where: { id: fixture.variant },
      });
      assert.equal(variant.usdCost?.toString(), "7.123456");
    });
    await client.$transaction(async (tx) => {
      await setScope(tx, fixture.otherCompany);
      assert.equal(
        await tx.customer.count({ where: { id: fixture.customer } }),
        0,
      );
    });
    const id = randomUUID();
    await assert.rejects(
      () =>
        client.$transaction(async (tx) => {
          await setScope(tx);
          await tx.customer.create({
            data: {
              id,
              tenantId: fixture.tenant,
              legalEntityId: fixture.company,
              activityId: fixture.activity,
              createdById: "r2-synthetic-user",
              sourceId: randomUUID(),
              name: "Synthetic Prisma rollback",
            },
          });
          throw Error("EXPECTED_PRISMA_ROLLBACK");
        }),
      /EXPECTED_PRISMA_ROLLBACK/,
    );
    await client.$transaction(async (tx) => {
      await setScope(tx);
      assert.equal(await tx.customer.count({ where: { id } }), 0);
    });
    await assert.rejects(() =>
      client.$transaction(async (tx) => {
        await setScope(tx);
        await tx.customer.create({
          data: {
            id: randomUUID(),
            tenantId: fixture.tenant,
            legalEntityId: fixture.otherCompany,
            createdById: "r2-synthetic-user",
            sourceId: randomUUID(),
            name: "Synthetic denied Prisma write",
          },
        });
      }),
    );
    assert.equal(await client.customer.count(), 0);
    assert.equal(
      (
        await client.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() pid`
      )[0].pid,
      pid,
    );
    return [
      "generated-prisma-real-runtime-identity",
      "prisma-authorized-and-denied-read",
      "prisma-authorized-write-rolled-back",
      "prisma-cross-scope-write-rejected",
      "prisma-decimal-exact",
      "prisma-pooled-connection-rollback-scope-clear",
    ];
  } finally {
    await client.$disconnect();
  }
}
