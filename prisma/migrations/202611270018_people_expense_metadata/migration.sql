-- M018: additive candidate. Local disposable validation only; not live approved.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='120s';
DO $$ BEGIN
 IF current_setting('pusula.people_review',true) IS DISTINCT FROM 'APPROVED_018_LOCAL_CANDIDATE' THEN RAISE EXCEPTION 'PEOPLE_OPERATOR_REVIEW_REQUIRED'; END IF;
 IF current_setting('server_version_num')<>'180006' OR (SELECT count(*) FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)<>17 THEN RAISE EXCEPTION 'PEOPLE_ACCEPTED_017_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public._prisma_migrations WHERE migration_name='202610230017_finance' AND checksum='9024e8fda804f7cddf74ae7fc2fd03a670604fd2a90995704738f80b1fb3587c' AND finished_at IS NOT NULL AND rolled_back_at IS NULL) THEN RAISE EXCEPTION 'PEOPLE_017_CHECKSUM_REJECTED'; END IF;
END $$;
CREATE ROLE pusula_people_role_creator NOLOGIN NOSUPERUSER NOCREATEDB CREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT pusula_people_role_creator TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE pusula_people_role_creator;
CREATE ROLE pusula_people_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT pusula_people_executor TO SESSION_USER WITH INHERIT FALSE, SET TRUE;
RESET ROLE;
CREATE TABLE "EmployeeDepartment"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"name" varchar(200) NOT NULL,
"normalizedKey" varchar(200) NOT NULL,
"active" boolean NOT NULL DEFAULT true,
"position" integer NOT NULL DEFAULT 0,
"requestKey" uuid NOT NULL,
"payloadHash" varchar(64) NOT NULL,
"version" integer NOT NULL DEFAULT 1,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "EmployeeDepartment"("tenantId","legalEntityId","activityId");
ALTER TABLE "EmployeeDepartment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeeDepartment" FORCE ROW LEVEL SECURITY;
CREATE TABLE "Employee"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"number" integer NOT NULL,
"name" varchar(200) NOT NULL,
"phone" varchar(40) NOT NULL DEFAULT '',
"email" varchar(320) NOT NULL DEFAULT '',
"departmentId" uuid,
"jobTitle" varchar(160) NOT NULL DEFAULT '',
"startedOn" date NOT NULL,
"endedOn" date,
"active" boolean NOT NULL DEFAULT true,
"requestKey" uuid NOT NULL,
"payloadHash" varchar(64) NOT NULL,
"version" integer NOT NULL DEFAULT 1,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "Employee"("tenantId","legalEntityId","activityId");
ALTER TABLE "Employee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Employee" FORCE ROW LEVEL SECURITY;
CREATE TABLE "EmployeePrivate"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"employeeId" uuid NOT NULL,
"iban" varchar(34) NOT NULL DEFAULT '',
"notes" varchar(2000) NOT NULL DEFAULT '',
"version" integer NOT NULL DEFAULT 1,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "EmployeePrivate"("tenantId","legalEntityId","activityId");
ALTER TABLE "EmployeePrivate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeePrivate" FORCE ROW LEVEL SECURITY;
CREATE TABLE "EmployeeSalaryHistory"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"employeeId" uuid NOT NULL,
"amount" numeric(18,2) NOT NULL,
"currency" varchar(3) NOT NULL DEFAULT 'TRY',
"validFrom" date NOT NULL,
"validTo" date,
"paymentDay" integer NOT NULL,
"reason" varchar(500) NOT NULL,
"requestKey" uuid NOT NULL,
"payloadHash" varchar(64) NOT NULL,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "EmployeeSalaryHistory"("tenantId","legalEntityId","activityId");
ALTER TABLE "EmployeeSalaryHistory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeeSalaryHistory" FORCE ROW LEVEL SECURITY;
CREATE TABLE "ExpenseCategory"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"name" varchar(200) NOT NULL,
"normalizedKey" varchar(200) NOT NULL,
"parentId" uuid,
"active" boolean NOT NULL DEFAULT true,
"sensitive" boolean NOT NULL DEFAULT false,
"position" integer NOT NULL DEFAULT 0,
"systemKey" varchar(100),
"requestKey" uuid NOT NULL,
"payloadHash" varchar(64) NOT NULL,
"version" integer NOT NULL DEFAULT 1,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "ExpenseCategory"("tenantId","legalEntityId","activityId");
ALTER TABLE "ExpenseCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseCategory" FORCE ROW LEVEL SECURITY;
CREATE TABLE "ExpenseCategoryRevision"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"categoryId" uuid NOT NULL,
"name" varchar(200) NOT NULL,
"parentId" uuid,
"sensitive" boolean NOT NULL,
"active" boolean NOT NULL,
"position" integer NOT NULL,
"version" integer NOT NULL,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "ExpenseCategoryRevision"("tenantId","legalEntityId","activityId");
ALTER TABLE "ExpenseCategoryRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseCategoryRevision" FORCE ROW LEVEL SECURITY;
CREATE TABLE "ExpenseInvoice"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"categoryId" uuid NOT NULL,
"categoryName" varchar(200) NOT NULL,
"categoryVersion" integer NOT NULL,
"sensitive" boolean NOT NULL,
"provider" varchar(200) NOT NULL,
"providerKey" varchar(200) NOT NULL,
"subscriberNo" varchar(100) NOT NULL DEFAULT '',
"installationNo" varchar(100) NOT NULL DEFAULT '',
"invoiceNumber" varchar(100),
"serviceYear" integer NOT NULL,
"serviceMonth" integer NOT NULL,
"issuedOn" date NOT NULL,
"bookedOn" date NOT NULL,
"dueOn" date NOT NULL,
"net" numeric(18,2) NOT NULL,
"vat" numeric(18,2) NOT NULL,
"gross" numeric(18,2) NOT NULL,
"currency" varchar(3) NOT NULL DEFAULT 'TRY',
"documentRef" varchar(200) NOT NULL DEFAULT '',
"description" varchar(500) NOT NULL DEFAULT '',
"sourceExpenseId" uuid,
"requestKey" uuid NOT NULL,
"payloadHash" varchar(64) NOT NULL,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "ExpenseInvoice"("tenantId","legalEntityId","activityId");
ALTER TABLE "ExpenseInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ExpenseInvoice" FORCE ROW LEVEL SECURITY;
CREATE TABLE "PeopleScopeCounter"(
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL,
"activityId" uuid, "createdById" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now(), "updatedAt" timestamptz(3) NOT NULL DEFAULT now(),
"nextNumber" integer NOT NULL DEFAULT 0,
"revision" integer NOT NULL DEFAULT 0,
UNIQUE("tenantId","legalEntityId",id),
FOREIGN KEY("tenantId","legalEntityId") REFERENCES "LegalEntity"("tenantId",id),
FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE INDEX ON "PeopleScopeCounter"("tenantId","legalEntityId","activityId");
ALTER TABLE "PeopleScopeCounter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PeopleScopeCounter" FORCE ROW LEVEL SECURITY;

ALTER TABLE "PeopleScopeCounter" ADD UNIQUE("tenantId","legalEntityId"), ADD CHECK("activityId" IS NULL);
ALTER TABLE "PeopleScopeCounter" ADD CHECK("nextNumber">=0 AND revision>=0);
ALTER TABLE "EmployeeDepartment" ADD CONSTRAINT department_name_unique UNIQUE("tenantId","legalEntityId","normalizedKey"), ADD UNIQUE("tenantId","legalEntityId","requestKey");
ALTER TABLE "EmployeeDepartment" ADD CHECK(length(trim(name))>0 AND position BETWEEN 0 AND 10000 AND version>0);
ALTER TABLE "Employee" ADD UNIQUE("tenantId","legalEntityId","number"), ADD UNIQUE("tenantId","legalEntityId","requestKey"),
ADD CHECK(number>0), ADD CHECK(length(trim(name))>0), ADD CHECK("endedOn" IS NULL OR "endedOn">="startedOn"),
ADD FOREIGN KEY("tenantId","legalEntityId","departmentId") REFERENCES "EmployeeDepartment"("tenantId","legalEntityId",id);
CREATE INDEX ON "Employee"("tenantId","legalEntityId",active,"departmentId",number);
CREATE INDEX ON "Employee"("tenantId","legalEntityId",lower(name));
ALTER TABLE "Employee" ADD CHECK(isfinite("startedOn") AND ("endedOn" IS NULL OR isfinite("endedOn")));
ALTER TABLE "EmployeePrivate" ADD UNIQUE("tenantId","legalEntityId","employeeId"),
ADD FOREIGN KEY("tenantId","legalEntityId","employeeId") REFERENCES "Employee"("tenantId","legalEntityId",id);
ALTER TABLE "EmployeeSalaryHistory" ADD UNIQUE("tenantId","legalEntityId","requestKey"),
ADD FOREIGN KEY("tenantId","legalEntityId","employeeId") REFERENCES "Employee"("tenantId","legalEntityId",id),
ADD CHECK(amount>0), ADD CHECK(currency IN ('TRY','USD','EUR')), ADD CHECK("paymentDay" BETWEEN 1 AND 31),
ADD CHECK("validTo" IS NULL OR "validTo">="validFrom");
CREATE INDEX ON "EmployeeSalaryHistory"("tenantId","legalEntityId","employeeId","validFrom");
ALTER TABLE "EmployeeSalaryHistory" ADD CHECK(isfinite("validFrom") AND ("validTo" IS NULL OR isfinite("validTo")) AND amount<100000000000000);
ALTER TABLE "ExpenseCategory" ADD CONSTRAINT category_name_unique UNIQUE NULLS NOT DISTINCT("tenantId","legalEntityId","activityId","parentId","normalizedKey"),
ADD UNIQUE("tenantId","legalEntityId","requestKey"),
ADD FOREIGN KEY("tenantId","legalEntityId","parentId") REFERENCES "ExpenseCategory"("tenantId","legalEntityId",id), ADD CHECK(length(trim(name))>0);
CREATE UNIQUE INDEX category_system_key ON "ExpenseCategory"("tenantId","legalEntityId","activityId","systemKey") NULLS NOT DISTINCT WHERE "systemKey" IS NOT NULL;
ALTER TABLE "ExpenseCategoryRevision" ADD UNIQUE("tenantId","legalEntityId","categoryId",version),
ADD FOREIGN KEY("tenantId","legalEntityId","categoryId") REFERENCES "ExpenseCategory"("tenantId","legalEntityId",id);
ALTER TABLE "FinanceExpense" ADD UNIQUE("tenantId","legalEntityId",id);
ALTER TABLE "ExpenseInvoice" ADD UNIQUE("tenantId","legalEntityId","requestKey"),
ADD UNIQUE("tenantId","legalEntityId","providerKey","invoiceNumber"),
ADD FOREIGN KEY("tenantId","legalEntityId","categoryId") REFERENCES "ExpenseCategory"("tenantId","legalEntityId",id),
ADD FOREIGN KEY("tenantId","legalEntityId","sourceExpenseId") REFERENCES "FinanceExpense"("tenantId","legalEntityId",id),
ADD CHECK("serviceYear" BETWEEN 2000 AND 2200), ADD CHECK("serviceMonth" BETWEEN 1 AND 12),
ADD CHECK(net>=0 AND vat>=0 AND gross=net+vat AND gross>0), ADD CHECK(currency IN ('TRY','USD','EUR'));
CREATE UNIQUE INDEX invoice_source_once ON "ExpenseInvoice"("tenantId","legalEntityId","sourceExpenseId") WHERE "sourceExpenseId" IS NOT NULL;
CREATE INDEX ON "ExpenseInvoice"("tenantId","legalEntityId","serviceYear","serviceMonth","dueOn");
ALTER TABLE "ExpenseInvoice" ADD CHECK(length(trim(provider))>0);
ALTER TABLE "ExpenseInvoice" ADD CHECK(isfinite("issuedOn") AND isfinite("bookedOn") AND isfinite("dueOn") AND gross<100000000000000);
CREATE FUNCTION db02_scope(t uuid,e uuid,a uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
SELECT t::text=current_setting('app.tenant_id',true) AND e::text=current_setting('app.legal_entity_id',true)
AND (a IS NULL OR a::text=NULLIF(current_setting('app.activity_id',true),''))
AND NULLIF(current_setting('app.user_id',true),'') IS NOT NULL
$$;
CREATE FUNCTION db02_key(v text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT lower(translate(btrim(regexp_replace(normalize(v,NFKC),'[[:space:]]+',' ','g')),'IİıÇĞÖŞÜ','iiiçğöşü'))
$$;
REVOKE ALL ON FUNCTION db02_key(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION db02_key(text) TO pusula_people_executor;
REVOKE ALL ON FUNCTION db02_scope(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION db02_scope(uuid,uuid,uuid),pusula_can(text,uuid,uuid,uuid,text) TO pusula_people_executor,pusula_runtime,pusula_test_runtime;
-- Departments are company configuration. Read through the selected authorized activity.
CREATE POLICY read_permission ON "EmployeeDepartment" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('employees.view',"tenantId","legalEntityId",NULLIF(current_setting('app.activity_id',true),'')::uuid,"createdById"));
CREATE POLICY command_scope ON "EmployeeDepartment" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "EmployeeDepartment" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "EmployeeDepartment" TO pusula_people_executor;
CREATE POLICY read_permission ON "Employee" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('employees.view',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY command_scope ON "Employee" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "Employee" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "Employee" TO pusula_people_executor;
CREATE POLICY read_permission ON "EmployeePrivate" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('employees.sensitive.view',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY command_scope ON "EmployeePrivate" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "EmployeePrivate" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "EmployeePrivate" TO pusula_people_executor;
CREATE POLICY read_permission ON "EmployeeSalaryHistory" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('employees.salary.view',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY command_scope ON "EmployeeSalaryHistory" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "EmployeeSalaryHistory" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "EmployeeSalaryHistory" TO pusula_people_executor;
CREATE POLICY read_permission ON "ExpenseCategory" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('expenseCategories.view',"tenantId","legalEntityId","activityId","createdById") AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.view',"tenantId","legalEntityId","activityId","createdById")));
CREATE POLICY command_scope ON "ExpenseCategory" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "ExpenseCategory" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "ExpenseCategory" TO pusula_people_executor;
CREATE POLICY read_permission ON "ExpenseCategoryRevision" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('expenseCategories.view',"tenantId","legalEntityId","activityId","createdById") AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.view',"tenantId","legalEntityId","activityId","createdById")));
CREATE POLICY command_scope ON "ExpenseCategoryRevision" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "ExpenseCategoryRevision" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "ExpenseCategoryRevision" TO pusula_people_executor;
CREATE POLICY read_permission ON "ExpenseInvoice" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('expenseInvoices.view',"tenantId","legalEntityId","activityId","createdById") AND (NOT sensitive OR pusula_can('expenseCategories.sensitive.view',"tenantId","legalEntityId","activityId","createdById")));
CREATE POLICY command_scope ON "ExpenseInvoice" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "ExpenseInvoice" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "ExpenseInvoice" TO pusula_people_executor;
CREATE POLICY read_permission ON "PeopleScopeCounter" FOR SELECT TO pusula_runtime,pusula_test_runtime USING (db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('employees.create',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY command_scope ON "PeopleScopeCounter" TO pusula_people_executor USING (db02_scope("tenantId","legalEntityId","activityId")) WITH CHECK (db02_scope("tenantId","legalEntityId","activityId"));
GRANT SELECT ON "PeopleScopeCounter" TO pusula_runtime,pusula_test_runtime;
GRANT SELECT,INSERT,UPDATE ON "PeopleScopeCounter" TO pusula_people_executor;
GRANT USAGE ON SCHEMA public TO pusula_people_executor;
GRANT SELECT ON "Membership","RoleAssignment","RolePermission","PermissionScope","UserPermissionOverride","Employee","FinanceExpense" TO pusula_people_executor;
GRANT INSERT ON "AuditEvent" TO pusula_people_executor;
-- Executor reads only an already authorized expense when linking metadata.
CREATE POLICY people_link_read ON "FinanceExpense" FOR SELECT TO pusula_people_executor USING(db02_scope("tenantId","legalEntityId","activityId") AND pusula_can('finance.accounts',"tenantId","legalEntityId","activityId","createdById"));
-- A later sensitive reclassification also protects historical invoice/revision reads.
CREATE POLICY current_classification ON "ExpenseInvoice" AS RESTRICTIVE FOR SELECT TO pusula_runtime,pusula_test_runtime USING(EXISTS(SELECT 1 FROM "ExpenseCategory" c WHERE c.id="categoryId"));
CREATE POLICY current_classification ON "ExpenseCategoryRevision" AS RESTRICTIVE FOR SELECT TO pusula_runtime,pusula_test_runtime USING(EXISTS(SELECT 1 FROM "ExpenseCategory" c WHERE c.id="categoryId"));
CREATE FUNCTION db02_history_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_TABLE_NAME='EmployeeSalaryHistory' AND TG_OP='UPDATE' THEN
   IF current_user='pusula_people_executor' AND (to_jsonb(NEW)-'validTo'-'updatedAt')=(to_jsonb(OLD)-'validTo'-'updatedAt')
   AND OLD."validTo" IS NULL AND NEW."validTo" IS NOT NULL AND NEW."validTo">=OLD."validFrom" THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'PEOPLE_HISTORY_IMMUTABLE' USING ERRCODE='23514';
END $$;
REVOKE ALL ON FUNCTION db02_history_guard() FROM PUBLIC;
CREATE TRIGGER salary_history_immutable BEFORE UPDATE OR DELETE ON "EmployeeSalaryHistory" FOR EACH ROW EXECUTE FUNCTION db02_history_guard();
CREATE TRIGGER category_revision_immutable BEFORE UPDATE OR DELETE ON "ExpenseCategoryRevision" FOR EACH ROW EXECUTE FUNCTION db02_history_guard();
CREATE TRIGGER invoice_metadata_immutable BEFORE UPDATE OR DELETE ON "ExpenseInvoice" FOR EACH ROW EXECUTE FUNCTION db02_history_guard();

CREATE FUNCTION db02_command(op text,p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t uuid:=NULLIF(current_setting('app.tenant_id',true),'')::uuid;
 e uuid:=(p->>'legalEntityId')::uuid; a uuid:=(p->>'activityId')::uuid;
 actor text:=NULLIF(current_setting('app.user_id',true),''); target uuid:=(p->>'id')::uuid;
 rk uuid:=(p->>'requestKey')::uuid; h text:=encode(sha256(convert_to(p::text,'UTF8')),'hex'); old_owner text;
 required text; tbl text; old_hash text; old_id uuid; n integer; old_e "Employee";
 old_c "ExpenseCategory"; parent_c "ExpenseCategory"; cat "ExpenseCategory"; exp "FinanceExpense";
 sens boolean; employee "Employee"; v_from date; v_to date; old_salary "EmployeeSalaryHistory";
BEGIN
 IF NOT db02_scope(t,e,a) OR actor IS NULL OR octet_length(p::text)>65536 THEN RAISE EXCEPTION 'PEOPLE_SCOPE_REJECTED' USING ERRCODE='42501'; END IF;
 required:=CASE op WHEN 'employee.create' THEN 'employees.create' WHEN 'employee.edit' THEN 'employees.edit'
 WHEN 'employee.status' THEN 'employees.deactivate' WHEN 'department.save' THEN 'employees.departments.manage'
 WHEN 'private.save' THEN 'employees.sensitive.manage' WHEN 'salary.create' THEN 'employees.salary.manage'
 WHEN 'category.save' THEN 'expenseCategories.manage' WHEN 'invoice.create' THEN 'expenseInvoices.manage' END;
 IF required IS NULL OR NOT pusula_can(required,t,e,a,actor) THEN RAISE EXCEPTION 'PEOPLE_PERMISSION_REJECTED' USING ERRCODE='42501'; END IF;
 -- A real row write serializes same-company mutations, including REPEATABLE READ
 -- (which fails with 40001 instead of accepting a stale concurrent snapshot).
 INSERT INTO "PeopleScopeCounter"("tenantId","legalEntityId","createdById") VALUES(t,e,actor)
 ON CONFLICT("tenantId","legalEntityId") DO UPDATE SET revision="PeopleScopeCounter".revision+1;
 IF op IN ('employee.create','salary.create','invoice.create') OR (op IN ('department.save','category.save') AND target IS NULL) THEN
   IF rk IS NULL THEN RAISE EXCEPTION 'REQUEST_KEY_REQUIRED' USING ERRCODE='23514'; END IF;
   tbl:=CASE op WHEN 'employee.create' THEN 'Employee' WHEN 'salary.create' THEN 'EmployeeSalaryHistory' WHEN 'invoice.create' THEN 'ExpenseInvoice' WHEN 'department.save' THEN 'EmployeeDepartment' ELSE 'ExpenseCategory' END;
   EXECUTE format('SELECT id,"payloadHash","createdById" FROM %I WHERE "tenantId"=$1 AND "legalEntityId"=$2 AND "requestKey"=$3 AND "activityId" IS NOT DISTINCT FROM $4',tbl) INTO old_id,old_hash,old_owner USING t,e,rk,a;
   IF old_id IS NOT NULL THEN
     IF NOT pusula_can(required,t,e,a,old_owner) THEN RAISE EXCEPTION 'OWNER_REJECTED' USING ERRCODE='42501'; END IF;
     IF old_hash IS DISTINCT FROM h THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='23505'; END IF;
     RETURN old_id;
   END IF;
 END IF;
 IF op LIKE 'employee.%' THEN
   IF op='employee.create' THEN
     IF (p->>'departmentId') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "EmployeeDepartment" WHERE id=(p->>'departmentId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND active) THEN RAISE EXCEPTION 'DEPARTMENT_REJECTED' USING ERRCODE='23514'; END IF;
     UPDATE "PeopleScopeCounter" SET "nextNumber"="nextNumber"+1 WHERE "tenantId"=t AND "legalEntityId"=e RETURNING "nextNumber" INTO n;
     INSERT INTO "Employee"("tenantId","legalEntityId","activityId","createdById",number,name,phone,email,"departmentId","jobTitle","startedOn","endedOn",active,"requestKey","payloadHash")
     VALUES(t,e,a,actor,n,trim(p->>'name'),coalesce(p->>'phone',''),coalesce(p->>'email',''),(p->>'departmentId')::uuid,coalesce(p->>'jobTitle',''),(p->>'startedOn')::date,(p->>'endedOn')::date,coalesce((p->>'active')::boolean,true),rk,h) RETURNING id INTO target;
   ELSE
     SELECT * INTO STRICT old_e FROM "Employee" WHERE id=target AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a;
     IF NOT pusula_can(required,t,e,a,old_e."createdById") THEN RAISE EXCEPTION 'OWNER_REJECTED' USING ERRCODE='42501'; END IF;
     IF old_e.version IS DISTINCT FROM (p->>'version')::int THEN RAISE EXCEPTION 'VERSION_CONFLICT' USING ERRCODE='40001'; END IF;
     IF op='employee.edit' THEN
       IF (p->>'departmentId')::uuid IS DISTINCT FROM old_e."departmentId" AND (p->>'departmentId') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "EmployeeDepartment" WHERE id=(p->>'departmentId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND active) THEN RAISE EXCEPTION 'DEPARTMENT_REJECTED' USING ERRCODE='23514'; END IF;
       IF (p->>'active')::boolean IS DISTINCT FROM old_e.active AND NOT pusula_can('employees.deactivate',t,e,a,old_e."createdById") THEN RAISE EXCEPTION 'STATUS_PERMISSION_REQUIRED' USING ERRCODE='42501'; END IF;
       UPDATE "Employee" SET name=trim(p->>'name'),phone=p->>'phone',email=p->>'email',"departmentId"=(p->>'departmentId')::uuid,"jobTitle"=p->>'jobTitle',"startedOn"=(p->>'startedOn')::date,"endedOn"=(p->>'endedOn')::date,active=(p->>'active')::boolean,version=version+1,"updatedAt"=now() WHERE id=target;
     ELSE
       UPDATE "Employee" SET active=(p->>'active')::boolean,version=version+1,"updatedAt"=now() WHERE id=target;
     END IF;
   END IF;
 ELSIF op='department.save' THEN
   IF a IS NOT NULL THEN RAISE EXCEPTION 'DEPARTMENT_COMPANY_SCOPE_REQUIRED' USING ERRCODE='23514'; END IF;
   IF target IS NULL THEN
     INSERT INTO "EmployeeDepartment"("tenantId","legalEntityId","createdById",name,"normalizedKey",active,position,"requestKey","payloadHash") VALUES(t,e,actor,trim(p->>'name'),db02_key(p->>'name'),coalesce((p->>'active')::boolean,true),coalesce((p->>'position')::int,0),rk,h) RETURNING id INTO target;
   ELSE
     IF NOT EXISTS(SELECT 1 FROM "EmployeeDepartment" WHERE id=target AND "tenantId"=t AND "legalEntityId"=e AND pusula_can(required,t,e,NULL,"createdById")) THEN RAISE EXCEPTION 'OWNER_REJECTED' USING ERRCODE='42501'; END IF;
     UPDATE "EmployeeDepartment" SET name=trim(p->>'name'),"normalizedKey"=db02_key(p->>'name'),active=(p->>'active')::boolean,position=(p->>'position')::int,version=version+1,"updatedAt"=now() WHERE id=target AND "tenantId"=t AND "legalEntityId"=e AND version=(p->>'version')::int;
     IF NOT FOUND THEN RAISE EXCEPTION 'VERSION_CONFLICT' USING ERRCODE='40001'; END IF;
   END IF;
 ELSIF op IN ('private.save','salary.create') THEN
   SELECT * INTO STRICT employee FROM "Employee" WHERE id=(p->>'employeeId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a;
   IF NOT employee.active THEN RAISE EXCEPTION 'EMPLOYEE_INACTIVE' USING ERRCODE='23514'; END IF;
   IF NOT pusula_can(required,t,e,a,employee."createdById") THEN RAISE EXCEPTION 'OWNER_REJECTED' USING ERRCODE='42501'; END IF;
   IF op='private.save' THEN
     SELECT id INTO target FROM "EmployeePrivate" WHERE "employeeId"=employee.id AND iban=coalesce(p->>'iban','') AND notes=coalesce(p->>'notes','');
     IF target IS NOT NULL THEN RETURN target; END IF;
     IF length(coalesce(p->>'iban',''))>0 AND (p->>'iban') !~ '^[A-Z]{2}[0-9A-Z]{13,32}$' THEN RAISE EXCEPTION 'INVALID_IBAN' USING ERRCODE='23514'; END IF;
     INSERT INTO "EmployeePrivate"("tenantId","legalEntityId","activityId","createdById","employeeId",iban,notes) VALUES(t,e,a,actor,employee.id,coalesce(p->>'iban',''),coalesce(p->>'notes',''))
     ON CONFLICT("tenantId","legalEntityId","employeeId") DO UPDATE SET iban=excluded.iban,notes=excluded.notes,version="EmployeePrivate".version+1,"updatedAt"=now() RETURNING id INTO target;
   ELSE
     v_from:=(p->>'validFrom')::date; v_to:=(p->>'validTo')::date;
     IF jsonb_typeof(p->'amount') IS DISTINCT FROM 'string' OR (p->>'amount') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' OR length(trim(p->>'reason')) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'SALARY_INPUT_REJECTED' USING ERRCODE='23514'; END IF;
     SELECT * INTO old_salary FROM "EmployeeSalaryHistory" WHERE "employeeId"=employee.id AND "validTo" IS NULL;
     IF old_salary.id IS NOT NULL AND old_salary."validFrom"<v_from THEN
       UPDATE "EmployeeSalaryHistory" SET "validTo"=v_from-1,"updatedAt"=now() WHERE id=old_salary.id;
     END IF;
     IF EXISTS(SELECT 1 FROM "EmployeeSalaryHistory" WHERE "employeeId"=employee.id AND daterange("validFrom","validTo",'[]') && daterange(v_from,v_to,'[]')) THEN RAISE EXCEPTION 'SALARY_PERIOD_OVERLAP' USING ERRCODE='23514'; END IF;
     INSERT INTO "EmployeeSalaryHistory"("tenantId","legalEntityId","activityId","createdById","employeeId",amount,currency,"validFrom","validTo","paymentDay",reason,"requestKey","payloadHash") VALUES(t,e,a,actor,employee.id,(p->>'amount')::numeric,p->>'currency',v_from,v_to,(p->>'paymentDay')::int,p->>'reason',rk,h) RETURNING id INTO target;
   END IF;
 ELSIF op='category.save' THEN
   IF target IS NOT NULL THEN
     SELECT * INTO STRICT old_c FROM "ExpenseCategory" WHERE id=target AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a;
     IF NOT pusula_can(required,t,e,a,old_c."createdById") THEN RAISE EXCEPTION 'OWNER_REJECTED' USING ERRCODE='42501'; END IF;
     IF old_c.version IS DISTINCT FROM (p->>'version')::int THEN RAISE EXCEPTION 'VERSION_CONFLICT' USING ERRCODE='40001'; END IF;
   END IF;
   IF (p->>'parentId') IS NOT NULL THEN
     SELECT * INTO STRICT parent_c FROM "ExpenseCategory" WHERE id=(p->>'parentId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a AND active;
     IF EXISTS(WITH RECURSIVE ancestors AS (SELECT id,"parentId" FROM "ExpenseCategory" WHERE id=parent_c.id UNION ALL SELECT c.id,c."parentId" FROM "ExpenseCategory" c JOIN ancestors x ON x."parentId"=c.id) SELECT 1 FROM ancestors WHERE id=target) THEN RAISE EXCEPTION 'CATEGORY_CYCLE' USING ERRCODE='23514'; END IF;
   END IF;
   sens:=coalesce(old_c.sensitive,false) OR coalesce(parent_c.sensitive,false) OR coalesce((p->>'sensitive')::boolean,false) OR coalesce(p->>'systemKey'='root:3' OR p->>'systemKey' LIKE 'child:3:%',false);
   IF sens AND NOT pusula_can('expenseCategories.sensitive.manage',t,e,a,actor) THEN RAISE EXCEPTION 'SENSITIVE_CATEGORY_REJECTED' USING ERRCODE='42501'; END IF;
   IF sens AND NOT coalesce(old_c.sensitive,false) AND EXISTS(SELECT 1 FROM "ExpenseCategory" WHERE "parentId"=target AND NOT sensitive) THEN RAISE EXCEPTION 'CLASSIFY_CHILDREN_FIRST' USING ERRCODE='23514'; END IF;
   IF target IS NULL THEN
     INSERT INTO "ExpenseCategory"("tenantId","legalEntityId","activityId","createdById",name,"normalizedKey","parentId",active,sensitive,position,"systemKey","requestKey","payloadHash") VALUES(t,e,a,actor,trim(p->>'name'),db02_key(p->>'name'),(p->>'parentId')::uuid,coalesce((p->>'active')::boolean,true),sens,coalesce((p->>'position')::int,0),p->>'systemKey',rk,h) RETURNING id INTO target;
   ELSE
     UPDATE "ExpenseCategory" SET name=trim(p->>'name'),"normalizedKey"=db02_key(p->>'name'),"parentId"=(p->>'parentId')::uuid,active=(p->>'active')::boolean,sensitive=sens,position=(p->>'position')::int,version=version+1,"updatedAt"=now() WHERE id=target;
   END IF;
   INSERT INTO "ExpenseCategoryRevision"("tenantId","legalEntityId","activityId","createdById","categoryId",name,"parentId",sensitive,active,position,version)
   SELECT t,e,a,actor,id,name,"parentId",sensitive,active,position,version FROM "ExpenseCategory" WHERE id=target;
 ELSIF op='invoice.create' THEN
   IF jsonb_typeof(p->'net') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'vat') IS DISTINCT FROM 'string' OR jsonb_typeof(p->'gross') IS DISTINCT FROM 'string' OR (p->>'net') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' OR (p->>'vat') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' OR (p->>'gross') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' THEN RAISE EXCEPTION 'INVOICE_AMOUNT_REJECTED' USING ERRCODE='23514'; END IF;
   SELECT * INTO STRICT cat FROM "ExpenseCategory" WHERE id=(p->>'categoryId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a AND active;
   IF cat.sensitive AND NOT pusula_can('expenseCategories.sensitive.manage',t,e,a,actor) THEN RAISE EXCEPTION 'SENSITIVE_CATEGORY_REJECTED' USING ERRCODE='42501'; END IF;
   IF (p->>'sourceExpenseId') IS NOT NULL THEN
     IF NOT pusula_can('finance.accounts',t,e,a,actor) THEN RAISE EXCEPTION 'FINANCE_LINK_REJECTED' USING ERRCODE='42501'; END IF;
     SELECT * INTO STRICT exp FROM "FinanceExpense" WHERE id=(p->>'sourceExpenseId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a;
     IF (p->>'currency')<>'TRY' OR exp.net<>(p->>'net')::numeric OR exp.vat<>(p->>'vat')::numeric OR exp."bookedOn"<>(p->>'bookedOn')::date OR (exp."dueOn" IS NOT NULL AND exp."dueOn"<>(p->>'dueOn')::date) THEN RAISE EXCEPTION 'FINANCE_LINK_MISMATCH' USING ERRCODE='23514'; END IF;
     IF exp.category='STAFF' THEN
       IF NOT pusula_can('expenseCategories.sensitive.manage',t,e,a,actor) THEN RAISE EXCEPTION 'STAFF_LINK_REJECTED' USING ERRCODE='42501'; END IF;
       cat.sensitive:=true;
     END IF;
   END IF;
   INSERT INTO "ExpenseInvoice"("tenantId","legalEntityId","activityId","createdById","categoryId","categoryName","categoryVersion",sensitive,provider,"providerKey","subscriberNo","installationNo","invoiceNumber","serviceYear","serviceMonth","issuedOn","bookedOn","dueOn",net,vat,gross,currency,"documentRef",description,"sourceExpenseId","requestKey","payloadHash")
   VALUES(t,e,a,actor,cat.id,cat.name,cat.version,cat.sensitive,trim(p->>'provider'),db02_key(p->>'provider'),coalesce(p->>'subscriberNo',''),coalesce(p->>'installationNo',''),NULLIF(trim(p->>'invoiceNumber'),''),(p->>'serviceYear')::int,(p->>'serviceMonth')::int,(p->>'issuedOn')::date,(p->>'bookedOn')::date,(p->>'dueOn')::date,(p->>'net')::numeric,(p->>'vat')::numeric,(p->>'gross')::numeric,p->>'currency',coalesce(p->>'documentRef',''),coalesce(p->>'description',''),(p->>'sourceExpenseId')::uuid,rk,h) RETURNING id INTO target;
 END IF;
 INSERT INTO "AuditEvent"(id,"tenantId","legalEntityId","actorId","targetId",action,summary) VALUES(gen_random_uuid(),t,e,actor,target::text,op,'{"changed":true}'::jsonb);
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION db02_command(text,jsonb) FROM PUBLIC;
GRANT CREATE ON SCHEMA public TO pusula_people_executor;
ALTER FUNCTION db02_command(text,jsonb) OWNER TO pusula_people_executor;
SET LOCAL ROLE pusula_people_executor;
REVOKE ALL ON FUNCTION db02_command(text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION db02_command(text,jsonb) TO pusula_runtime,pusula_test_runtime;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM pusula_people_executor;
SET LOCAL ROLE pusula_people_role_creator;
REVOKE pusula_people_executor FROM SESSION_USER;
RESET ROLE;
DROP ROLE pusula_people_role_creator;
INSERT INTO "Permission"(id,label,module) VALUES
('employees.view','employees.view','employees'),
('employees.create','employees.create','employees'),
('employees.edit','employees.edit','employees'),
('employees.deactivate','employees.deactivate','employees'),
('employees.sensitive.view','employees.sensitive.view','employees'),
('employees.sensitive.manage','employees.sensitive.manage','employees'),
('employees.departments.manage','employees.departments.manage','employees'),
('employees.salary.view','employees.salary.view','employees'),
('employees.salary.manage','employees.salary.manage','employees'),
('employees.reports.view','employees.reports.view','employees'),
('employees.export','employees.export','employees'),
('expenseCategories.view','expenseCategories.view','expenseCategories'),
('expenseCategories.manage','expenseCategories.manage','expenseCategories'),
('expenseCategories.sensitive.view','expenseCategories.sensitive.view','expenseCategories'),
('expenseCategories.sensitive.manage','expenseCategories.sensitive.manage','expenseCategories'),
('expenseInvoices.view','expenseInvoices.view','expenseInvoices'),
('expenseInvoices.manage','expenseInvoices.manage','expenseInvoices')
ON CONFLICT(id) DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionId")
SELECT 'MASTER',id FROM "Permission" WHERE module IN ('employees','expenseCategories','expenseInvoices') AND EXISTS(SELECT 1 FROM "Role" WHERE id='MASTER')
ON CONFLICT DO NOTHING;
DO $$ DECLARE tbl text; BEGIN
 IF pg_has_role('pusula_runtime','pusula_people_executor','MEMBER') OR EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid='pusula_people_executor'::regrole OR member='pusula_people_executor'::regrole) OR has_schema_privilege('pusula_people_executor','public','CREATE') THEN RAISE EXCEPTION 'PEOPLE_EXECUTOR_AUTHORITY_REMAINS'; END IF;
 FOREACH tbl IN ARRAY ARRAY['EmployeeDepartment','Employee','EmployeePrivate','EmployeeSalaryHistory','ExpenseCategory','ExpenseCategoryRevision','ExpenseInvoice','PeopleScopeCounter'] LOOP
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public."'||tbl||'"') AND relrowsecurity AND relforcerowsecurity) OR has_table_privilege('pusula_runtime',to_regclass('public."'||tbl||'"'),'INSERT,UPDATE,DELETE,TRUNCATE') THEN RAISE EXCEPTION 'PEOPLE_TABLE_ACL_REJECTED'; END IF;
 END LOOP;
END $$;
COMMIT;

