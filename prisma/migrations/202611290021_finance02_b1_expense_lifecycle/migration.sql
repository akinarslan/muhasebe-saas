-- Local-only additive FINANCE02-B1 candidate. Production activation is not approved.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='120s';
DO $$ BEGIN
  IF current_setting('pusula.finance02_b1_review',true) IS DISTINCT FROM 'APPROVED_021_LOCAL_CANDIDATE'
    OR current_database()<>'pusula_r2_db02'
    OR current_setting('server_version_num')<>'180006'
    OR (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)<>20
    OR NOT EXISTS(
      SELECT 1 FROM _prisma_migrations
      WHERE migration_name='202611270020_personnel_reporting_security'
        AND checksum='ee45caf82ccea77ef15b94b66e9f1e8a7268bea4368586ed2c003c2354d4bfab'
        AND finished_at IS NOT NULL AND rolled_back_at IS NULL
    )
  THEN RAISE EXCEPTION 'FINANCE02_B1_LOCAL_REVIEW_REQUIRED'; END IF;
END $$;

ALTER TABLE "ExpenseInvoice"
  ADD COLUMN "categoryRevisionId" uuid,
  ADD COLUMN "categoryParentName" varchar(200),
  ADD COLUMN status varchar(12) NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN version integer NOT NULL DEFAULT 1,
  ADD COLUMN "approvalHash" varchar(64),
  ADD COLUMN "approvedAt" timestamptz(3),
  ADD COLUMN "approvedById" text,
  ADD COLUMN "lastEditKey" uuid,
  ADD COLUMN "lastEditHash" varchar(64);

ALTER TABLE "ExpenseInvoice" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseInvoice" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseCategoryRevision" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseCategoryRevision" DISABLE ROW LEVEL SECURITY;
DROP TRIGGER invoice_metadata_immutable ON "ExpenseInvoice";
UPDATE "ExpenseInvoice" i
SET "categoryRevisionId"=r.id,
    "categoryParentName"=(
      SELECT p.name
      FROM "ExpenseCategoryRevision" p
      WHERE p."tenantId"=r."tenantId"
        AND p."legalEntityId"=r."legalEntityId"
        AND p."activityId" IS NOT DISTINCT FROM r."activityId"
        AND p."categoryId"=r."parentId"
        AND p."createdAt"<=r."createdAt"
      ORDER BY p."createdAt" DESC,p.version DESC
      LIMIT 1
    ),
    status=CASE WHEN i."sourceExpenseId" IS NULL THEN 'DRAFT' ELSE 'LINKED' END
FROM "ExpenseCategoryRevision" r
WHERE r."tenantId"=i."tenantId"
  AND r."legalEntityId"=i."legalEntityId"
  AND r."activityId" IS NOT DISTINCT FROM i."activityId"
  AND r."categoryId"=i."categoryId"
  AND r.version=i."categoryVersion";
ALTER TABLE "ExpenseInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseInvoice" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseCategoryRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseCategoryRevision" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM "ExpenseInvoice" WHERE "categoryRevisionId" IS NULL) THEN
    RAISE EXCEPTION 'INVOICE_CATEGORY_REVISION_BACKFILL_FAILED';
  END IF;
END $$;

ALTER TABLE "ExpenseInvoice"
  ALTER COLUMN "categoryRevisionId" SET NOT NULL,
  ADD CONSTRAINT invoice_category_revision_fk
    FOREIGN KEY("tenantId","legalEntityId","categoryRevisionId")
    REFERENCES "ExpenseCategoryRevision"("tenantId","legalEntityId",id),
  ADD CONSTRAINT invoice_version_check CHECK(version>0),
  ADD CONSTRAINT invoice_status_check CHECK(status IN ('DRAFT','APPROVED','LINKED')),
  ADD CONSTRAINT invoice_approval_state_check CHECK(
    (status='DRAFT' AND "sourceExpenseId" IS NULL AND "approvalHash" IS NULL
      AND "approvedAt" IS NULL AND "approvedById" IS NULL)
    OR (status='APPROVED' AND "sourceExpenseId" IS NOT NULL AND "approvalHash" IS NOT NULL
      AND "approvedAt" IS NOT NULL AND "approvedById" IS NOT NULL)
    OR (status='LINKED' AND "sourceExpenseId" IS NOT NULL)
  ),
  ADD CONSTRAINT invoice_approval_hash_check CHECK(
    "approvalHash" IS NULL OR "approvalHash" ~ '^[0-9a-f]{64}$'
  ),
  ADD CONSTRAINT invoice_last_edit_hash_check CHECK(
    ("lastEditKey" IS NULL AND "lastEditHash" IS NULL)
    OR ("lastEditKey" IS NOT NULL AND "lastEditHash" ~ '^[0-9a-f]{64}$')
  );
CREATE INDEX invoice_approval_status ON "ExpenseInvoice"("tenantId","legalEntityId",status,"dueOn");

CREATE TABLE "FinanceExpenseCategorySnapshot"(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL,
  "legalEntityId" uuid NOT NULL,
  "activityId" uuid,
  "createdById" text NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
  "expenseId" uuid NOT NULL,
  "categoryId" uuid NOT NULL,
  "categoryRevisionId" uuid NOT NULL,
  "categoryName" varchar(200) NOT NULL,
  "categoryParentName" varchar(200),
  sensitive boolean NOT NULL DEFAULT false,
  UNIQUE("tenantId","legalEntityId",id),
  UNIQUE("tenantId","legalEntityId","expenseId"),
  FOREIGN KEY("tenantId","legalEntityId","expenseId")
    REFERENCES "FinanceExpense"("tenantId","legalEntityId",id),
  FOREIGN KEY("tenantId","legalEntityId","categoryRevisionId")
    REFERENCES "ExpenseCategoryRevision"("tenantId","legalEntityId",id)
);
CREATE INDEX finance_expense_category_snapshot_scope
  ON "FinanceExpenseCategorySnapshot"("tenantId","legalEntityId","activityId");
ALTER TABLE "FinanceExpenseCategorySnapshot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FinanceExpenseCategorySnapshot" FORCE ROW LEVEL SECURITY;
CREATE POLICY snapshot_read ON "FinanceExpenseCategorySnapshot"
  FOR SELECT TO pusula_runtime,pusula_test_runtime
  USING(
    db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById")
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.view',"tenantId","legalEntityId","activityId","createdById"))
  );
CREATE POLICY snapshot_executor ON "FinanceExpenseCategorySnapshot"
  TO pusula_finance_executor
  USING(current_user='pusula_finance_executor'
    AND db02_scope("tenantId","legalEntityId","activityId"))
  WITH CHECK(current_user='pusula_finance_executor'
    AND db02_scope("tenantId","legalEntityId","activityId")
    AND "createdById"=current_setting('app.user_id',true)
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById"));
GRANT SELECT ON "FinanceExpenseCategorySnapshot" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT ON "FinanceExpenseCategorySnapshot" TO pusula_finance_executor;
CREATE FUNCTION b1_snapshot_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'FINANCE_IMMUTABLE' USING ERRCODE='23514';
END $$;
CREATE TRIGGER finance_expense_category_snapshot_immutable
  BEFORE UPDATE OR DELETE ON "FinanceExpenseCategorySnapshot"
  FOR EACH ROW EXECUTE FUNCTION b1_snapshot_immutable();
REVOKE ALL ON FUNCTION b1_snapshot_immutable() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b1_snapshot_immutable() TO pusula_finance_executor;

GRANT EXECUTE ON FUNCTION db02_scope(uuid,uuid,uuid)
  TO pusula_finance_executor,pusula_people_executor;
GRANT SELECT ON "ExpenseCategory","ExpenseCategoryRevision","ExpenseInvoice"
  TO pusula_finance_executor;
GRANT UPDATE ("id") ON "ExpenseCategory" TO pusula_finance_executor;
GRANT UPDATE ("status","sourceExpenseId","approvalHash","approvedAt","approvedById","version","updatedAt")
  ON "ExpenseInvoice" TO pusula_finance_executor;
CREATE POLICY finance_category_read ON "ExpenseCategory"
  FOR SELECT TO pusula_finance_executor
  USING(db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId",current_setting('app.user_id',true))
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.manage',"tenantId","legalEntityId","activityId",current_setting('app.user_id',true))));
CREATE POLICY finance_category_lock ON "ExpenseCategory"
  FOR UPDATE TO pusula_finance_executor
  USING(db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId",current_setting('app.user_id',true))
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.manage',"tenantId","legalEntityId","activityId",current_setting('app.user_id',true))))
  WITH CHECK(false);
CREATE POLICY finance_category_revision_read ON "ExpenseCategoryRevision"
  FOR SELECT TO pusula_finance_executor
  USING(db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId",current_setting('app.user_id',true))
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.manage',"tenantId","legalEntityId","activityId",current_setting('app.user_id',true))));
CREATE POLICY finance_invoice_read ON "ExpenseInvoice"
  FOR SELECT TO pusula_finance_executor
  USING(db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('expenseInvoices.manage',"tenantId","legalEntityId","activityId","createdById")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById")
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.manage',"tenantId","legalEntityId","activityId","createdById")));
CREATE POLICY finance_invoice_update ON "ExpenseInvoice"
  FOR UPDATE TO pusula_finance_executor
  USING(db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('expenseInvoices.manage',"tenantId","legalEntityId","activityId","createdById")
    AND pusula_can('finance.approve',"tenantId","legalEntityId","activityId","createdById")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById")
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.manage',"tenantId","legalEntityId","activityId","createdById")))
  WITH CHECK(db02_scope("tenantId","legalEntityId","activityId")
    AND pusula_can('expenseInvoices.manage',"tenantId","legalEntityId","activityId","createdById")
    AND pusula_can('finance.approve',"tenantId","legalEntityId","activityId","createdById")
    AND pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById")
    AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.manage',"tenantId","legalEntityId","activityId","createdById")));
GRANT UPDATE ON "ExpenseInvoice" TO pusula_finance_executor;

CREATE FUNCTION b1_invoice_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
  t uuid:=NULLIF(current_setting('app.tenant_id',true),'')::uuid;
  e uuid:=NULLIF(current_setting('app.legal_entity_id',true),'')::uuid;
  a uuid:=NULLIF(current_setting('app.activity_id',true),'')::uuid;
  actor text:=NULLIF(current_setting('app.user_id',true),'');
  cat "ExpenseCategory";
  rev "ExpenseCategoryRevision";
  parent_name text;
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'INVOICE_METADATA_IMMUTABLE' USING ERRCODE='23514';
  END IF;

  IF TG_OP='INSERT' THEN
    IF current_user<>'pusula_people_executor'
      OR NOT db02_scope(t,e,a)
      OR NEW.status<>'DRAFT'
      OR NEW."sourceExpenseId" IS NOT NULL
      OR NEW."approvalHash" IS NOT NULL
      OR NEW."approvedAt" IS NOT NULL
      OR NEW."approvedById" IS NOT NULL
    THEN RAISE EXCEPTION 'INVOICE_CREATE_REJECTED' USING ERRCODE='42501'; END IF;
    SELECT * INTO STRICT cat FROM "ExpenseCategory"
      WHERE id=NEW."categoryId" AND "tenantId"=t AND "legalEntityId"=e
        AND "activityId" IS NOT DISTINCT FROM a AND active
      FOR SHARE;
    SELECT * INTO STRICT rev FROM "ExpenseCategoryRevision"
      WHERE "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a
        AND "categoryId"=cat.id AND version=cat.version;
    NEW."categoryName":=rev.name;
    NEW."categoryVersion":=rev.version;
    NEW."categoryRevisionId":=rev.id;
    NEW.sensitive:=rev.sensitive;
    IF rev."parentId" IS NOT NULL THEN
      SELECT p.name INTO parent_name FROM "ExpenseCategoryRevision" p
        WHERE p."tenantId"=t AND p."legalEntityId"=e
          AND p."activityId" IS NOT DISTINCT FROM a
          AND p."categoryId"=rev."parentId" AND p."createdAt"<=rev."createdAt"
        ORDER BY p."createdAt" DESC,p.version DESC LIMIT 1;
    END IF;
    NEW."categoryParentName":=parent_name;
    RETURN NEW;
  END IF;

  IF current_user='pusula_people_executor'
    AND OLD.status='DRAFT' AND NEW.status='DRAFT'
    AND NEW.version=OLD.version+1
    AND NEW."lastEditKey" IS NOT NULL AND NEW."lastEditHash" IS NOT NULL
    AND NEW."sourceExpenseId" IS NULL
    AND (to_jsonb(NEW)-ARRAY[
      'categoryId','categoryName','categoryParentName','categoryVersion','categoryRevisionId','sensitive',
      'provider','providerKey','subscriberNo','installationNo','invoiceNumber',
      'serviceYear','serviceMonth','issuedOn','bookedOn','dueOn','net','vat','gross','currency',
      'documentRef','description','version','lastEditKey','lastEditHash','updatedAt'
    ])=(to_jsonb(OLD)-ARRAY[
      'categoryId','categoryName','categoryParentName','categoryVersion','categoryRevisionId','sensitive',
      'provider','providerKey','subscriberNo','installationNo','invoiceNumber',
      'serviceYear','serviceMonth','issuedOn','bookedOn','dueOn','net','vat','gross','currency',
      'documentRef','description','version','lastEditKey','lastEditHash','updatedAt'
    ])
  THEN
    IF OLD.sensitive AND NOT NEW.sensitive THEN
      RAISE EXCEPTION 'INVOICE_SENSITIVITY_DOWNGRADE_REJECTED' USING ERRCODE='42501';
    END IF;
    IF NEW."categoryId" IS DISTINCT FROM OLD."categoryId" THEN
      SELECT * INTO STRICT cat FROM "ExpenseCategory"
        WHERE id=NEW."categoryId" AND "tenantId"=t AND "legalEntityId"=e
          AND "activityId" IS NOT DISTINCT FROM a AND active
        FOR SHARE;
      SELECT * INTO STRICT rev FROM "ExpenseCategoryRevision"
        WHERE "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a
          AND "categoryId"=cat.id AND version=cat.version;
      NEW."categoryName":=rev.name;
      NEW."categoryVersion":=rev.version;
      NEW."categoryRevisionId":=rev.id;
      NEW.sensitive:=OLD.sensitive OR rev.sensitive;
      parent_name:=NULL;
      IF rev."parentId" IS NOT NULL THEN
        SELECT p.name INTO parent_name FROM "ExpenseCategoryRevision" p
          WHERE p."tenantId"=t AND p."legalEntityId"=e
            AND p."activityId" IS NOT DISTINCT FROM a
            AND p."categoryId"=rev."parentId" AND p."createdAt"<=rev."createdAt"
          ORDER BY p."createdAt" DESC,p.version DESC LIMIT 1;
      END IF;
      NEW."categoryParentName":=parent_name;
    ELSE
      NEW."categoryName":=OLD."categoryName";
      NEW."categoryVersion":=OLD."categoryVersion";
      NEW."categoryRevisionId":=OLD."categoryRevisionId";
      NEW."categoryParentName":=OLD."categoryParentName";
      NEW.sensitive:=OLD.sensitive;
    END IF;
    RETURN NEW;
  END IF;

  IF current_user='pusula_finance_executor'
    AND OLD.status='DRAFT' AND NEW.status='APPROVED'
    AND NEW.version=OLD.version+1
    AND NEW."sourceExpenseId" IS NOT NULL
    AND NEW."approvalHash" IS NOT NULL
    AND NEW."approvedAt" IS NOT NULL
    AND NEW."approvedById"=actor
    AND (to_jsonb(NEW)-ARRAY[
      'status','version','sourceExpenseId','approvalHash','approvedAt','approvedById','updatedAt'
    ])=(to_jsonb(OLD)-ARRAY[
      'status','version','sourceExpenseId','approvalHash','approvedAt','approvedById','updatedAt'
    ])
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'INVOICE_LIFECYCLE_REJECTED' USING ERRCODE='23514';
END $$;
CREATE TRIGGER invoice_lifecycle_guard
  BEFORE INSERT OR UPDATE OR DELETE ON "ExpenseInvoice"
  FOR EACH ROW EXECUTE FUNCTION b1_invoice_guard();
REVOKE ALL ON FUNCTION b1_invoice_guard() FROM PUBLIC;

CREATE FUNCTION db02_invoice_update(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  t uuid:=NULLIF(current_setting('app.tenant_id',true),'')::uuid;
  e uuid:=(p->>'legalEntityId')::uuid;
  a uuid:=(p->>'activityId')::uuid;
  actor text:=NULLIF(current_setting('app.user_id',true),'');
  target uuid:=(p->>'id')::uuid;
  rk uuid:=(p->>'requestKey')::uuid;
  h text:=encode(sha256(convert_to((p-'version')::text,'UTF8')),'hex');
  inv "ExpenseInvoice";
BEGIN
  IF NOT db02_scope(t,e,a) OR actor IS NULL OR rk IS NULL
    OR octet_length(p::text)>65536
    OR NOT pusula_can('expenseInvoices.manage',t,e,a,actor)
  THEN RAISE EXCEPTION 'INVOICE_SCOPE_OR_PERMISSION_REJECTED' USING ERRCODE='42501'; END IF;

  INSERT INTO "PeopleScopeCounter"("tenantId","legalEntityId","createdById")
    VALUES(t,e,actor)
    ON CONFLICT("tenantId","legalEntityId")
    DO UPDATE SET revision="PeopleScopeCounter".revision+1;

  SELECT * INTO STRICT inv FROM "ExpenseInvoice"
    WHERE id=target AND "tenantId"=t AND "legalEntityId"=e
      AND "activityId" IS NOT DISTINCT FROM a
      AND pusula_can('expenseInvoices.manage',t,e,a,"createdById")
    FOR UPDATE;
  IF inv."lastEditKey"=rk THEN
    IF inv."lastEditHash"=h THEN RETURN inv.id; END IF;
    RAISE EXCEPTION 'INVOICE_EDIT_IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
  END IF;
  IF inv.status<>'DRAFT' THEN RAISE EXCEPTION 'INVOICE_NOT_DRAFT' USING ERRCODE='23514'; END IF;
  IF inv.version IS DISTINCT FROM (p->>'version')::integer THEN
    RAISE EXCEPTION 'INVOICE_VERSION_CONFLICT' USING ERRCODE='40001';
  END IF;
  IF inv.sensitive AND NOT pusula_can('expenseCategories.sensitive.manage',t,e,a,actor) THEN
    RAISE EXCEPTION 'SENSITIVE_INVOICE_REJECTED' USING ERRCODE='42501';
  END IF;

  UPDATE "ExpenseInvoice" SET
    "categoryId"=(p->>'categoryId')::uuid,
    provider=trim(p->>'provider'),
    "providerKey"=db02_key(p->>'provider'),
    "subscriberNo"=coalesce(p->>'subscriberNo',''),
    "installationNo"=coalesce(p->>'installationNo',''),
    "invoiceNumber"=NULLIF(trim(p->>'invoiceNumber'),''),
    "serviceYear"=(p->>'serviceYear')::integer,
    "serviceMonth"=(p->>'serviceMonth')::integer,
    "issuedOn"=(p->>'issuedOn')::date,
    "bookedOn"=(p->>'bookedOn')::date,
    "dueOn"=(p->>'dueOn')::date,
    net=(p->>'net')::numeric,
    vat=(p->>'vat')::numeric,
    gross=(p->>'gross')::numeric,
    currency=p->>'currency',
    "documentRef"=coalesce(p->>'documentRef',''),
    description=coalesce(p->>'description',''),
    version=version+1,
    "lastEditKey"=rk,
    "lastEditHash"=h,
    "updatedAt"=now()
  WHERE id=target;

  INSERT INTO "AuditEvent"(id,"tenantId","legalEntityId","actorId","targetId",action,summary)
    VALUES(gen_random_uuid(),t,e,actor,target::text,'invoice.draft.edit','{"changed":true}'::jsonb);
  RETURN target;
END $$;
GRANT CREATE ON SCHEMA public TO pusula_people_executor;
ALTER FUNCTION db02_invoice_update(jsonb) OWNER TO pusula_people_executor;
REVOKE CREATE ON SCHEMA public FROM pusula_people_executor;
REVOKE ALL ON FUNCTION db02_invoice_update(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION db02_invoice_update(jsonb) TO pusula_runtime,pusula_test_runtime;

CREATE FUNCTION k4_expense_category(p jsonb,category_id uuid,revision_id uuid,invoice_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  t uuid:=NULLIF(current_setting('app.tenant_id',true),'')::uuid;
  e uuid:=NULLIF(current_setting('app.legal_entity_id',true),'')::uuid;
  a uuid:=NULLIF(current_setting('app.activity_id',true),'')::uuid;
  actor text:=NULLIF(current_setting('app.user_id',true),'');
  cat "ExpenseCategory";
  rev "ExpenseCategoryRevision";
  inv "ExpenseInvoice";
  exp "FinanceExpense";
  operation_id uuid;
  parent_name text;
  legacy_key text;
BEGIN
  IF actor IS NULL OR t IS NULL OR e IS NULL
    OR NOT db02_scope(t,e,a)
    OR NOT pusula_can('finance.accounts',t,e,a,actor)
    OR NOT pusula_can('finance.approve',t,e,a,actor)
    OR NOT pusula_can('finance.payables',t,e,a,actor)
  THEN RAISE EXCEPTION 'EXPENSE_CATEGORY_PERMISSION_REJECTED' USING ERRCODE='42501'; END IF;

  SELECT * INTO STRICT cat FROM "ExpenseCategory"
    WHERE id=category_id AND "tenantId"=t AND "legalEntityId"=e
      AND "activityId" IS NOT DISTINCT FROM a
    FOR SHARE;
  SELECT * INTO STRICT rev FROM "ExpenseCategoryRevision"
    WHERE id=revision_id AND "tenantId"=t AND "legalEntityId"=e
      AND "activityId" IS NOT DISTINCT FROM a AND "categoryId"=cat.id;

  IF invoice_id IS NULL THEN
    IF NOT cat.active OR cat.version<>rev.version THEN
      RAISE EXCEPTION 'EXPENSE_CATEGORY_INACTIVE_OR_STALE' USING ERRCODE='23514';
    END IF;
  ELSE
    SELECT * INTO STRICT inv FROM "ExpenseInvoice"
      WHERE id=invoice_id AND "tenantId"=t AND "legalEntityId"=e
        AND "activityId" IS NOT DISTINCT FROM a
      FOR UPDATE;
    IF inv.status<>'DRAFT' OR inv."categoryId"<>cat.id
      OR inv."categoryRevisionId"<>rev.id OR inv.sensitive<>rev.sensitive
    THEN RAISE EXCEPTION 'INVOICE_CATEGORY_SNAPSHOT_REJECTED' USING ERRCODE='23514'; END IF;
    parent_name:=inv."categoryParentName";
  END IF;
  IF cat.sensitive OR rev.sensitive THEN
    IF NOT pusula_can('expenseCategories.sensitive.manage',t,e,a,actor) THEN
      RAISE EXCEPTION 'SENSITIVE_CATEGORY_REJECTED' USING ERRCODE='42501';
    END IF;
  END IF;

  IF invoice_id IS NULL AND rev."parentId" IS NOT NULL THEN
    SELECT r.name INTO parent_name FROM "ExpenseCategoryRevision" r
      WHERE r."tenantId"=t AND r."legalEntityId"=e
        AND r."activityId" IS NOT DISTINCT FROM a
        AND r."categoryId"=rev."parentId" AND r."createdAt"<=rev."createdAt"
      ORDER BY r."createdAt" DESC,r.version DESC LIMIT 1;
  END IF;
  legacy_key:=CASE
    WHEN cat.sensitive OR rev.sensitive THEN 'STAFF'
    ELSE CASE cat."systemKey"
    WHEN 'child:4:0' THEN 'RENT'
    WHEN 'child:0:0' THEN 'ELECTRICITY'
    WHEN 'root:5' THEN 'TRANSPORT'
    WHEN 'child:1:3' THEN 'MAINTENANCE'
    WHEN 'child:1:4' THEN 'CONSUMABLES'
    WHEN 'legacy:INSTALLATION' THEN 'INSTALLATION'
    ELSE 'OTHER'
    END
  END;
  p:=p||jsonb_build_object(
    'category',legacy_key,
    'categoryId',cat.id,
    'categoryRevisionId',rev.id,
    'invoiceId',invoice_id
  );
  operation_id:=public.k4_expense(p);
  SELECT * INTO STRICT exp FROM "FinanceExpense" WHERE "operationId"=operation_id;
  INSERT INTO "FinanceExpenseCategorySnapshot"(
    "tenantId","legalEntityId","activityId","createdById",
    "expenseId","categoryId","categoryRevisionId","categoryName","categoryParentName",sensitive
  ) VALUES(
    t,e,a,actor,exp.id,cat.id,rev.id,rev.name,parent_name,rev.sensitive
  ) ON CONFLICT("tenantId","legalEntityId","expenseId") DO NOTHING;
  IF NOT EXISTS(
    SELECT 1 FROM "FinanceExpenseCategorySnapshot" s
    WHERE s."tenantId"=t AND s."legalEntityId"=e AND s."expenseId"=exp.id
      AND s."categoryId"=cat.id AND s."categoryRevisionId"=rev.id
      AND s."categoryName"=rev.name
      AND s."categoryParentName" IS NOT DISTINCT FROM parent_name
      AND s.sensitive=rev.sensitive
  ) THEN RAISE EXCEPTION 'EXPENSE_CATEGORY_IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
  RETURN operation_id;
END $$;
GRANT CREATE ON SCHEMA public TO pusula_finance_executor;
ALTER FUNCTION k4_expense_category(jsonb,uuid,uuid,uuid) OWNER TO pusula_finance_executor;
REVOKE CREATE ON SCHEMA public FROM pusula_finance_executor;
REVOKE ALL ON FUNCTION k4_expense_category(jsonb,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION k4_expense_category(jsonb,uuid,uuid,uuid)
  TO pusula_runtime,pusula_test_runtime;

CREATE FUNCTION b1_invoice_approve(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  t uuid:=NULLIF(current_setting('app.tenant_id',true),'')::uuid;
  e uuid:=NULLIF(current_setting('app.legal_entity_id',true),'')::uuid;
  a uuid:=NULLIF(current_setting('app.activity_id',true),'')::uuid;
  actor text:=NULLIF(current_setting('app.user_id',true),'');
  inv "ExpenseInvoice";
  intent "FinanceIntent";
  supplier_id uuid:=(p->>'supplierId')::uuid;
  fund_id uuid:=(p->>'fundAccountId')::uuid;
  payment_mode text:=p->>'payment';
  approval_hash text;
  operation_id uuid;
  expense_id uuid;
  doc_ref text;
  reason text;
  expense_payload jsonb;
BEGIN
  IF actor IS NULL OR t IS NULL OR e IS NULL OR NOT db02_scope(t,e,a)
    OR octet_length(p::text)>65536
    OR NOT pusula_can('finance.accounts',t,e,a,actor)
    OR NOT pusula_can('finance.approve',t,e,a,actor)
    OR NOT pusula_can('finance.payables',t,e,a,actor)
  THEN RAISE EXCEPTION 'INVOICE_APPROVAL_PERMISSION_REJECTED' USING ERRCODE='42501'; END IF;
  approval_hash:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
  SELECT * INTO STRICT inv FROM "ExpenseInvoice"
    WHERE id=(p->>'id')::uuid AND "tenantId"=t AND "legalEntityId"=e
      AND "activityId" IS NOT DISTINCT FROM a
    FOR UPDATE;
  IF NOT pusula_can('expenseInvoices.manage',t,e,a,inv."createdById") THEN
    RAISE EXCEPTION 'INVOICE_OWNER_REJECTED' USING ERRCODE='42501';
  END IF;
  IF inv.sensitive AND NOT pusula_can('expenseCategories.sensitive.manage',t,e,a,actor) THEN
    RAISE EXCEPTION 'SENSITIVE_INVOICE_REJECTED' USING ERRCODE='42501';
  END IF;
  IF inv.status='APPROVED' THEN
    IF inv."approvalHash"=approval_hash THEN RETURN inv.id; END IF;
    RAISE EXCEPTION 'INVOICE_APPROVAL_IDEMPOTENCY_CONFLICT' USING ERRCODE='23505';
  END IF;
  IF inv.status<>'DRAFT' OR inv."sourceExpenseId" IS NOT NULL THEN
    RAISE EXCEPTION 'INVOICE_NOT_APPROVABLE' USING ERRCODE='23514';
  END IF;
  IF inv.version IS DISTINCT FROM (p->>'version')::integer THEN
    RAISE EXCEPTION 'INVOICE_VERSION_CONFLICT' USING ERRCODE='40001';
  END IF;
  IF inv.currency<>'TRY' THEN
    RAISE EXCEPTION 'INVOICE_CURRENCY_NOT_SUPPORTED_FOR_POSTING' USING ERRCODE='23514';
  END IF;
  IF payment_mode NOT IN ('CASH','BANK','CREDIT')
    OR (payment_mode='CREDIT' AND (supplier_id IS NULL OR fund_id IS NOT NULL))
    OR (payment_mode IN ('CASH','BANK') AND fund_id IS NULL)
  THEN RAISE EXCEPTION 'INVOICE_PAYMENT_INPUT_REJECTED' USING ERRCODE='23514'; END IF;
  IF payment_mode IN ('CASH','BANK')
    AND NOT pusula_can('finance.pay',t,e,a,actor)
  THEN RAISE EXCEPTION 'INVOICE_FUND_PERMISSION_REJECTED' USING ERRCODE='42501'; END IF;

  INSERT INTO "FinanceIntent"("tenantId","legalEntityId","activityId","createdById",kind,"clientKey")
    VALUES(t,e,a,actor,'EXPENSE',inv.id)
    ON CONFLICT("tenantId","legalEntityId","createdById","clientKey") DO NOTHING;
  SELECT * INTO STRICT intent FROM "FinanceIntent"
    WHERE "tenantId"=t AND "legalEntityId"=e AND "createdById"=actor
      AND "clientKey"=inv.id
    FOR UPDATE;
  IF intent.kind<>'EXPENSE' OR intent."activityId" IS DISTINCT FROM a OR intent.closed THEN
    RAISE EXCEPTION 'INVOICE_FINANCE_INTENT_REJECTED' USING ERRCODE='23514';
  END IF;
  doc_ref:=coalesce(NULLIF(trim(inv."documentRef"),''),'INVOICE:'||inv.id::text);
  reason:=coalesce(NULLIF(trim(inv.description),''),trim(inv.provider)||' '||inv."serviceYear"||'-'||inv."serviceMonth");
  expense_payload:=jsonb_build_object(
    'legalEntityId',e,'activityId',a,'intentId',intent.id,
    'idempotencyKey',inv.id,'currency','TRY','payment',payment_mode,
    'fundAccountId',fund_id,'supplierId',supplier_id,
    'bookedOn',inv."bookedOn"::text,'dueOn',inv."dueOn"::text,
    'net',inv.net::text,'vat',inv.vat::text,
    'description',reason,'documentRef',doc_ref
  );
  operation_id:=public.k4_expense_category(
    expense_payload,inv."categoryId",inv."categoryRevisionId",inv.id
  );
  SELECT id INTO STRICT expense_id FROM "FinanceExpense" WHERE "operationId"=operation_id;
  UPDATE "ExpenseInvoice" SET
    status='APPROVED',"sourceExpenseId"=expense_id,"approvalHash"=approval_hash,
    "approvedAt"=now(),"approvedById"=actor,version=version+1,"updatedAt"=now()
  WHERE id=inv.id;
  UPDATE "FinanceIntent" SET closed=true WHERE id=intent.id AND "createdById"=actor;
  INSERT INTO "AuditEvent"(id,"tenantId","legalEntityId","actorId","targetId",action,summary)
    VALUES(
      gen_random_uuid(),t,e,actor,inv.id::text,'invoice.approve',
      jsonb_build_object('operationId',operation_id,'payment',payment_mode)
    );
  RETURN inv.id;
END $$;
GRANT CREATE ON SCHEMA public TO pusula_finance_executor;
ALTER FUNCTION b1_invoice_approve(jsonb) OWNER TO pusula_finance_executor;
REVOKE CREATE ON SCHEMA public FROM pusula_finance_executor;
REVOKE ALL ON FUNCTION b1_invoice_approve(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b1_invoice_approve(jsonb) TO pusula_runtime,pusula_test_runtime;
COMMIT;
