-- M019: local disposable acceptance candidate. Does not authorize live activation.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='120s';
DO $$ BEGIN
 IF current_setting('pusula.hr_ledger_review',true) IS DISTINCT FROM 'APPROVED_019_LOCAL_CANDIDATE'
 OR current_database()<>'pusula_r2_db02' OR current_setting('server_version_num')<>'180006'
 OR (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)<>18
 OR NOT EXISTS(SELECT 1 FROM _prisma_migrations WHERE migration_name='202611270018_people_expense_metadata' AND checksum='e2dbf4d51b31daba203ce0b24defd7c3c8ff18e515f51751847ee16351dd53ac' AND finished_at IS NOT NULL)
 THEN RAISE EXCEPTION 'HR019_LOCAL_REVIEW_REQUIRED'; END IF;
END $$;
CREATE ROLE pusula_hr_role_creator NOLOGIN NOSUPERUSER NOCREATEDB CREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT pusula_hr_role_creator TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE pusula_hr_role_creator;
CREATE ROLE pusula_hr_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT pusula_hr_executor TO SESSION_USER WITH INHERIT FALSE, SET TRUE;
RESET ROLE;



ALTER TABLE "FinanceAccount" DROP CONSTRAINT "FinanceAccount_kind_check";
ALTER TABLE "FinanceAccount" ADD CHECK(kind IN ('CUSTOMER','SUPPLIER','EQUITY','REVENUE','VAT','CASH','BANK','POS','PURCHASE','COMMISSION','EXPENSE','INPUT_VAT','HR_SALARY_DUE','HR_ADVANCE','HR_WORK','HR_REIMBURSE','HR_PAYROLL_EXPENSE','HR_EXPENSE'));
ALTER TABLE "FinanceIntent" DROP CONSTRAINT "FinanceIntent_kind_check";
ALTER TABLE "FinanceIntent" ADD CHECK(kind IN ('SALE','OPEN','DEBT','COLLECT','PAY','SETTLE','EXPENSE','HR'));
ALTER TABLE "FinanceOperation" DROP CONSTRAINT "FinanceOperation_kind_check";
ALTER TABLE "FinanceOperation" ADD CHECK(kind IN ('OPEN','DEBT','COLLECT','PAY','SETTLE','REVERSE','EXPENSE','HR'));

CREATE TABLE "EmployeeFinanceAccount"(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL, "activityId" uuid,
 "createdById" text NOT NULL, "employeeId" uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('HR_SALARY_DUE','HR_ADVANCE','HR_WORK','HR_REIMBURSE','HR_PAYROLL_EXPENSE','HR_EXPENSE')),
 "accountId" uuid NOT NULL UNIQUE,
 UNIQUE("tenantId","legalEntityId","employeeId",kind),
 FOREIGN KEY("tenantId","legalEntityId","employeeId") REFERENCES "Employee"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","accountId") REFERENCES "FinanceAccount"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id)
);
CREATE TABLE "EmployeeFinanceEvent"(
 id uuid PRIMARY KEY, "tenantId" uuid NOT NULL, "legalEntityId" uuid NOT NULL, "activityId" uuid, "createdById" text NOT NULL,
 "employeeId" uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('ACCRUE','BONUS','OVERTIME','EXTRA','ADJUST_DOWN','PAY','ADVANCE','OFFSET','ADVANCE_RETURN','WORK','SPEND','WORK_RETURN','REIMBURSE','REIMBURSE_PAY','REVERSE')),
 "operationId" uuid NOT NULL UNIQUE, "journalId" uuid NOT NULL UNIQUE,
 "rootId" uuid NOT NULL, "targetId" uuid, "secondaryId" uuid,
 "year" integer CHECK("year" BETWEEN 2000 AND 2200), "month" integer CHECK("month" BETWEEN 1 AND 12),
 "salaryHistoryId" uuid, "salarySnapshot" jsonb, "categoryId" uuid, "categorySnapshot" jsonb,
 "documentRef" varchar(200) NOT NULL DEFAULT '', purpose varchar(200) NOT NULL DEFAULT '', "expectedCloseOn" date,
 "saleId" uuid, quantity numeric(12,4), "unitRate" numeric(16,4),
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE("tenantId","legalEntityId",id), UNIQUE("tenantId","legalEntityId","employeeId",id),
 FOREIGN KEY("tenantId","legalEntityId","employeeId") REFERENCES "Employee"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","operationId") REFERENCES "FinanceOperation"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","journalId") REFERENCES "FinanceJournal"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","activityId") REFERENCES "Activity"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","employeeId","rootId") REFERENCES "EmployeeFinanceEvent"("tenantId","legalEntityId","employeeId",id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY("tenantId","legalEntityId","employeeId","targetId") REFERENCES "EmployeeFinanceEvent"("tenantId","legalEntityId","employeeId",id),
 FOREIGN KEY("tenantId","legalEntityId","employeeId","secondaryId") REFERENCES "EmployeeFinanceEvent"("tenantId","legalEntityId","employeeId",id),
 FOREIGN KEY("tenantId","legalEntityId","categoryId") REFERENCES "ExpenseCategory"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","salaryHistoryId") REFERENCES "EmployeeSalaryHistory"("tenantId","legalEntityId",id),
 FOREIGN KEY("tenantId","legalEntityId","saleId") REFERENCES "CloudSale"("tenantId","legalEntityId",id)
);
CREATE INDEX hr019_event_scope ON "EmployeeFinanceEvent"("tenantId","legalEntityId","activityId","employeeId","createdAt",id);
CREATE INDEX hr019_event_root ON "EmployeeFinanceEvent"("rootId");
CREATE INDEX hr019_event_target ON "EmployeeFinanceEvent"("targetId");
CREATE INDEX hr019_payroll_period ON "EmployeeFinanceEvent"("employeeId","year","month") WHERE kind='ACCRUE';

CREATE FUNCTION hr019_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION 'HR_IMMUTABLE'; END $$;
CREATE FUNCTION hr019_can_fund(fid uuid,k text,t uuid,e uuid,a uuid,owner_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$ SELECT k IN ('CASH','BANK','POS') AND public.pusula_can('finance.accounts',t,e,a,owner_id) AND public.pusula_can(CASE WHEN k='CASH' THEN 'finance.cash' ELSE 'finance.bank' END,t,e,a,owner_id) AND (public.pusula_can('finance.approve',t,e,a,owner_id) OR EXISTS(SELECT 1 FROM public."FinanceAccountAccess" x WHERE x."accountId"=fid AND x."userId"=current_setting('app.user_id',true))) $$;
CREATE FUNCTION hr019_view(k text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN k IN ('ADVANCE','ADVANCE_RETURN','HR_ADVANCE') THEN 'employeeAdvance.view' WHEN k IN ('WORK','SPEND','WORK_RETURN','HR_WORK','HR_EXPENSE') THEN 'employeeWorkFund.view' WHEN k IN ('REIMBURSE','REIMBURSE_PAY','HR_REIMBURSE') THEN 'employeeReimbursement.view' ELSE 'payroll.view' END
$$;
CREATE FUNCTION hr019_event_allowed(k text,t uuid,e uuid,a uuid,owner_id text) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 SELECT public.pusula_can(public.hr019_view(k),t,e,a,owner_id) OR (k='OFFSET' AND public.pusula_can('employeeAdvance.view',t,e,a,owner_id))
$$;
CREATE FUNCTION hr019_owner(employee_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$ SELECT "createdById" FROM public."Employee" WHERE id=employee_id $$;
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['EmployeeFinanceAccount','EmployeeFinanceEvent'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tbl);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tbl);
 EXECUTE format('CREATE POLICY hr019_scope ON %I USING ("tenantId"::text=current_setting(''app.tenant_id'',true) AND "legalEntityId"::text=current_setting(''app.legal_entity_id'',true) AND "activityId" IS NOT DISTINCT FROM nullif(current_setting(''app.activity_id'',true),'''')::uuid AND nullif(current_setting(''app.user_id'',true),'''') IS NOT NULL)',tbl);
 EXECUTE format('CREATE POLICY hr019_read ON %I AS RESTRICTIVE FOR SELECT USING (current_user=''pusula_hr_executor'' OR public.hr019_event_allowed(kind,"tenantId","legalEntityId","activityId","createdById"))',tbl);
 EXECUTE format('CREATE POLICY hr019_write ON %I AS RESTRICTIVE FOR INSERT WITH CHECK(current_user=''pusula_hr_executor'' AND "createdById"=current_setting(''app.user_id'',true) AND public.pusula_can(''finance.accounts'',"tenantId","legalEntityId","activityId","createdById") AND public.pusula_can(''finance.approve'',"tenantId","legalEntityId","activityId","createdById"))',tbl);
 EXECUTE format('CREATE TRIGGER hr019_immutable BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION public.hr019_immutable()',tbl);
 END LOOP;
END $$;

-- Add only the new NOLOGIN command authority; original finance requirements remain.
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['FinanceAccount','FinanceJournal','FinancePosting'] LOOP
 EXECUTE format('DROP POLICY finance_insert ON %I',tbl);
 EXECUTE format('CREATE POLICY finance_insert ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (current_user IN (''pusula_finance_executor'',''pusula_hr_executor'') AND "createdById"=current_setting(''app.user_id'',true) AND public.pusula_can(''finance.accounts'',"tenantId","legalEntityId","activityId","createdById") AND (public.pusula_can(''finance.approve'',"tenantId","legalEntityId","activityId","createdById") OR (current_user=''pusula_finance_executor'' AND (public.pusula_can(''finance.collect'',"tenantId","legalEntityId","activityId","createdById") OR public.pusula_can(''finance.pay'',"tenantId","legalEntityId","activityId","createdById")))))',tbl);
 END LOOP;
 FOREACH tbl IN ARRAY ARRAY['FinanceIntent','FinanceOperation','FinanceAllocation','FinanceFundMovement'] LOOP
 EXECUTE format('DROP POLICY k3_write ON %I',tbl);
 EXECUTE format('CREATE POLICY k3_write ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (current_user IN (''pusula_finance_executor'',''pusula_hr_executor'') AND "createdById"=current_setting(''app.user_id'',true) AND public.pusula_can(''finance.accounts'',"tenantId","legalEntityId","activityId","createdById"))',tbl);
 END LOOP;
END $$;
DROP POLICY k3_fund_guard ON "FinanceAccount";
CREATE POLICY k3_fund_guard ON "FinanceAccount" AS RESTRICTIVE FOR SELECT USING (kind NOT IN ('CASH','BANK','POS') OR current_user IN ('pusula_finance_executor','pusula_hr_executor') OR public.hr019_can_fund(id,kind,"tenantId","legalEntityId","activityId","createdById"));
DROP POLICY k3_movement_read ON "FinanceFundMovement";
CREATE POLICY k3_movement_read ON "FinanceFundMovement" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_finance_executor','pusula_hr_executor') OR EXISTS(SELECT 1 FROM public."FinanceAccount" a WHERE a.id="accountId" AND public.hr019_can_fund(a.id,a.kind,a."tenantId",a."legalEntityId",a."activityId",a."createdById")));
CREATE POLICY hr019_employee_read ON "Employee" FOR SELECT TO pusula_hr_executor USING(public.db02_scope("tenantId","legalEntityId","activityId") AND public.pusula_can('employees.view',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY hr019_salary_read ON "EmployeeSalaryHistory" FOR SELECT TO pusula_hr_executor USING(public.db02_scope("tenantId","legalEntityId","activityId") AND public.pusula_can('employees.salary.view',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY hr019_category_read ON "ExpenseCategory" FOR SELECT TO pusula_hr_executor USING(public.db02_scope("tenantId","legalEntityId","activityId") AND public.pusula_can('expenseCategories.view',"tenantId","legalEntityId","activityId","createdById") AND (NOT sensitive OR public.pusula_can('expenseCategories.sensitive.view',"tenantId","legalEntityId","activityId","createdById")));
GRANT USAGE ON SCHEMA public TO pusula_hr_executor;
GRANT SELECT ON "Employee","EmployeeSalaryHistory","ExpenseCategory","CloudSale","Membership","RoleAssignment","RolePermission","PermissionScope","UserPermissionOverride","FinanceAccountAccess" TO pusula_hr_executor;
GRANT SELECT,INSERT ON "EmployeeFinanceAccount","EmployeeFinanceEvent","FinanceAccount","FinanceIntent","FinanceOperation","FinanceJournal","FinancePosting","FinanceAllocation","FinanceFundMovement" TO pusula_hr_executor;
GRANT INSERT ON "AuditEvent" TO pusula_hr_executor;
GRANT SELECT ON "EmployeeFinanceAccount","EmployeeFinanceEvent" TO pusula_runtime;
GRANT SELECT ON "EmployeeFinanceAccount","EmployeeFinanceEvent" TO pusula_finance_executor;
GRANT SELECT,UPDATE(revision) ON "PeopleScopeCounter" TO pusula_hr_executor;
CREATE POLICY hr019_counter_lock ON "PeopleScopeCounter" TO pusula_hr_executor USING(public.db02_scope("tenantId","legalEntityId",NULL) AND public.pusula_can('finance.accounts',"tenantId","legalEntityId",nullif(current_setting('app.activity_id',true),'')::uuid,NULL)) WITH CHECK(false);
GRANT EXECUTE ON FUNCTION db02_scope(uuid,uuid,uuid) TO pusula_finance_executor;
GRANT EXECUTE ON FUNCTION db02_scope(uuid,uuid,uuid),pusula_can(text,uuid,uuid,uuid,text),hr019_immutable(),hr019_can_fund(uuid,text,uuid,uuid,uuid,text) TO pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_view(text),hr019_event_allowed(text,uuid,uuid,uuid,text) TO pusula_runtime,pusula_hr_executor,pusula_finance_executor;

CREATE FUNCTION hr019_journal_visible(jid uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE x public."EmployeeFinanceEvent"; orig public."EmployeeFinanceEvent"; BEGIN
 SELECT * INTO x FROM public."EmployeeFinanceEvent" WHERE "journalId"=jid;
 IF x.id IS NULL THEN RETURN true; END IF;
 -- Legacy command executors must never reverse an HR event through old generic commands.
 IF session_user='pusula_finance_executor' THEN RETURN false; END IF;
 IF x.kind='REVERSE' THEN SELECT * INTO orig FROM public."EmployeeFinanceEvent" WHERE id=x."targetId"; x:=orig; END IF;
 IF x."categoryId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public."ExpenseCategory" WHERE id=x."categoryId") THEN RETURN false; END IF;
 RETURN public.hr019_event_allowed(x.kind,x."tenantId",x."legalEntityId",x."activityId",public.hr019_owner(x."employeeId"));
END $$;
CREATE FUNCTION hr019_scope_complete() RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 BEGIN
 IF EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent") AND NOT (public.pusula_can('finance.accounts',nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL) AND public.pusula_can('finance.cash',nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL) AND public.pusula_can('finance.bank',nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL)) THEN RETURN false; END IF;
 RETURN NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x WHERE NOT public.hr019_event_visible(x.id)); END;
$$;
CREATE FUNCTION hr019_event_visible(event_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE x public."EmployeeFinanceEvent"; original_kind text; orig public."EmployeeFinanceEvent"; BEGIN
 SELECT * INTO x FROM public."EmployeeFinanceEvent" WHERE id=event_id;
 IF x.id IS NULL THEN RETURN false; END IF;
 IF x.kind='REVERSE' THEN SELECT * INTO orig FROM public."EmployeeFinanceEvent" WHERE id=x."targetId"; x:=orig; END IF;
 original_kind:=x.kind;
 IF x."categoryId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public."ExpenseCategory" WHERE id=x."categoryId") THEN RETURN false; END IF;
 RETURN public.hr019_event_allowed(original_kind,x."tenantId",x."legalEntityId",x."activityId",public.hr019_owner(x."employeeId"));
END $$;
DROP POLICY hr019_read ON "EmployeeFinanceEvent";
CREATE POLICY hr019_read ON "EmployeeFinanceEvent" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR public.hr019_event_visible(id));
DROP POLICY hr019_read ON "EmployeeFinanceAccount";
CREATE POLICY hr019_read ON "EmployeeFinanceAccount" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR public.hr019_event_allowed(kind,"tenantId","legalEntityId","activityId",public.hr019_owner("employeeId")) OR (kind='HR_EXPENSE' AND public.pusula_can('employeeReimbursement.view',"tenantId","legalEntityId","activityId",public.hr019_owner("employeeId"))));
CREATE FUNCTION hr019_employee_complete(employee_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$ SELECT NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x WHERE x."employeeId"=employee_id AND NOT public.hr019_event_visible(x.id)) $$;
-- These policies protect direct SQL, history, fund movement, totals and reversal history.
CREATE POLICY hr019_sensitive ON "FinanceJournal" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR (current_user<>'pusula_finance_executor' AND public.hr019_journal_visible(id)) OR (current_user='pusula_finance_executor' AND "sourceKey" NOT LIKE 'HR019:%'));
CREATE POLICY hr019_sensitive ON "FinancePosting" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR public.hr019_journal_visible("journalId"));
CREATE POLICY hr019_sensitive ON "FinanceOperation" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR (current_user<>'pusula_finance_executor' AND public.hr019_journal_visible("journalId")) OR (current_user='pusula_finance_executor' AND kind<>'HR' AND "economicKey" NOT LIKE 'HR019:%'));
CREATE POLICY hr019_sensitive ON "FinanceAllocation" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR public.hr019_journal_visible("sourceJournalId"));
CREATE POLICY hr019_sensitive ON "FinanceFundMovement" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR EXISTS(SELECT 1 FROM public."FinanceOperation" o WHERE o.id="operationId"));
CREATE POLICY hr019_sensitive ON "FinanceAccount" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_executor' OR kind NOT LIKE 'HR_%' OR EXISTS(SELECT 1 FROM public."EmployeeFinanceAccount" m WHERE m."accountId"="FinanceAccount".id));
CREATE POLICY hr019_sensitive ON "AuditEvent" AS RESTRICTIVE FOR SELECT USING(CASE WHEN action LIKE 'employeeFinance.%' THEN CASE WHEN "targetId" ~ '^[0-9a-f-]{36}$' THEN public.hr019_event_visible("targetId"::uuid) ELSE false END ELSE true END);

CREATE FUNCTION hr019_balance_impl(source_id uuid,account_kind text) RETURNS numeric LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 SELECT coalesce(sum(CASE WHEN account_kind IN ('HR_SALARY_DUE','HR_REIMBURSE') THEN p.credit-p.debit ELSE p.debit-p.credit END),0)
 FROM public."EmployeeFinanceEvent" x LEFT JOIN public."EmployeeFinanceEvent" orig ON x.kind='REVERSE' AND orig.id=x."targetId"
 JOIN public."FinancePosting" p ON p."journalId"=x."journalId" JOIN public."FinanceAccount" a ON a.id=p."accountId" AND a.kind=account_kind
 WHERE coalesce(orig.id,x.id)=source_id OR coalesce(orig."rootId",x."rootId")=source_id OR coalesce(orig."targetId",x."targetId")=source_id OR coalesce(orig."secondaryId",x."secondaryId")=source_id
$$;
CREATE FUNCTION hr019_source_complete(source_id uuid,account_kind text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x LEFT JOIN public."EmployeeFinanceEvent" orig ON x.kind='REVERSE' AND orig.id=x."targetId"
 JOIN public."FinancePosting" p ON p."journalId"=x."journalId" JOIN public."FinanceAccount" a ON a.id=p."accountId" AND a.kind=account_kind
 WHERE (coalesce(orig.id,x.id)=source_id OR coalesce(orig."rootId",x."rootId")=source_id OR coalesce(orig."targetId",x."targetId")=source_id OR coalesce(orig."secondaryId",x."secondaryId")=source_id) AND NOT public.hr019_event_visible(x.id))
$$;
CREATE FUNCTION hr019_balance(source_id uuid,account_kind text) RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE x public."EmployeeFinanceEvent"; needed text; BEGIN
 SELECT * INTO x FROM public."EmployeeFinanceEvent" WHERE id=source_id;
 needed:=CASE account_kind WHEN 'HR_SALARY_DUE' THEN 'payroll.view' WHEN 'HR_ADVANCE' THEN 'employeeAdvance.view' WHEN 'HR_WORK' THEN 'employeeWorkFund.view' WHEN 'HR_REIMBURSE' THEN 'employeeReimbursement.view' END;
 IF x.id IS NULL OR needed IS NULL OR NOT public.pusula_can('finance.accounts',x."tenantId",x."legalEntityId",x."activityId",NULL) OR NOT public.pusula_can(needed,x."tenantId",x."legalEntityId",x."activityId",public.hr019_owner(x."employeeId")) THEN RAISE EXCEPTION 'HR_BALANCE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF NOT ((x.kind='ACCRUE' AND account_kind='HR_SALARY_DUE') OR (x.kind='ADVANCE' AND account_kind='HR_ADVANCE') OR (x.kind='WORK' AND account_kind='HR_WORK') OR (x.kind IN ('SPEND','REIMBURSE') AND account_kind='HR_REIMBURSE')) THEN RAISE EXCEPTION 'HR_BALANCE_SOURCE_REJECTED'; END IF;
 IF NOT public.hr019_source_complete(source_id,account_kind) THEN RETURN NULL; END IF;
 RETURN public.hr019_balance_impl(source_id,account_kind);
END $$;
CREATE FUNCTION hr019_command(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE t uuid:=nullif(current_setting('app.tenant_id',true),'')::uuid; e uuid:=nullif(current_setting('app.legal_entity_id',true),'')::uuid; a uuid:=nullif(current_setting('app.activity_id',true),'')::uuid; u text:=nullif(current_setting('app.user_id',true),'');
 emp public."Employee"; salary public."EmployeeSalaryHistory"; cat public."ExpenseCategory"; target public."EmployeeFinanceEvent"; second public."EmployeeFinanceEvent"; old public."FinanceOperation"; fund public."FinanceAccount";
 k text:=p->>'action'; permission text; view_permission text; amt numeric; available numeric; excess numeric:=0; d date; due date; period_date date; y int; m int;
 request_id uuid; intent_key uuid; intent_id uuid; oid uuid:=gen_random_uuid(); jid uuid:=gen_random_uuid(); root_id uuid; target_id uuid; secondary_id uuid;
 h text; debit_id uuid; credit_id uuid; third_id uuid; acct uuid; account_kind text; payroll_id uuid; advance_id uuid; work_id uuid; reimburse_id uuid; expense_id uuid; payrollexp_id uuid; cnt int; origop public."FinanceOperation";
BEGIN
 IF u IS NULL OR t IS NULL OR e IS NULL OR p->>'legalEntityId' IS DISTINCT FROM e::text OR nullif(p->>'activityId','')::uuid IS DISTINCT FROM a OR p->>'currency' IS DISTINCT FROM 'TRY' OR p->>'confirmed' IS DISTINCT FROM 'true' OR p->>'nature' IS DISTINCT FROM 'OPERATING_EXPENSE' THEN RAISE EXCEPTION 'HR_INPUT_REJECTED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text,1701));
 PERFORM revision FROM public."PeopleScopeCounter" WHERE "tenantId"=t AND "legalEntityId"=e FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'HR_COUNTER_SCOPE_REQUIRED'; END IF;
 SELECT * INTO emp FROM public."Employee" WHERE id=(p->>'employeeId')::uuid AND "tenantId"=t AND "legalEntityId"=e AND "activityId" IS NOT DISTINCT FROM a;
 IF emp.id IS NULL OR NOT public.pusula_can('employees.view',t,e,a,emp."createdById") OR NOT public.pusula_can('finance.accounts',t,e,a,NULL) OR NOT public.pusula_can('finance.approve',t,e,a,u) THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 target_id:=(p->>'targetId')::uuid; secondary_id:=(p->>'secondaryId')::uuid;
 IF target_id IS NOT NULL THEN SELECT * INTO target FROM public."EmployeeFinanceEvent" WHERE id=target_id AND "employeeId"=emp.id AND "activityId" IS NOT DISTINCT FROM a; IF target.id IS NULL THEN RAISE EXCEPTION 'HR_SOURCE_REJECTED'; END IF; END IF;
 IF secondary_id IS NOT NULL THEN SELECT * INTO second FROM public."EmployeeFinanceEvent" WHERE id=secondary_id AND "employeeId"=emp.id AND "activityId" IS NOT DISTINCT FROM a; IF second.id IS NULL THEN RAISE EXCEPTION 'HR_SOURCE_REJECTED'; END IF; END IF;
 permission:=CASE k WHEN 'ACCRUE' THEN 'payroll.accrue' WHEN 'BONUS' THEN 'payroll.adjust' WHEN 'OVERTIME' THEN 'payroll.adjust' WHEN 'EXTRA' THEN 'payroll.adjust' WHEN 'ADJUST_DOWN' THEN 'payroll.adjust' WHEN 'PAY' THEN 'payroll.pay' WHEN 'ADVANCE' THEN 'employeeAdvance.issue' WHEN 'OFFSET' THEN 'employeeAdvance.offset' WHEN 'ADVANCE_RETURN' THEN 'employeeAdvance.return' WHEN 'WORK' THEN 'employeeWorkFund.issue' WHEN 'SPEND' THEN 'employeeWorkFund.expense' WHEN 'WORK_RETURN' THEN 'employeeWorkFund.return' WHEN 'REIMBURSE' THEN 'employeeReimbursement.create' WHEN 'REIMBURSE_PAY' THEN 'employeeReimbursement.pay' WHEN 'REVERSE' THEN CASE WHEN target.kind IN ('ADVANCE','OFFSET','ADVANCE_RETURN') THEN 'employeeAdvance.reverse' WHEN target.kind IN ('WORK','SPEND','WORK_RETURN') THEN 'employeeWorkFund.reverse' WHEN target.kind IN ('REIMBURSE','REIMBURSE_PAY') THEN 'employeeReimbursement.reverse' ELSE 'payroll.reverse' END END;
 IF permission IS NULL OR NOT public.pusula_can(permission,t,e,a,emp."createdById") OR NOT public.hr019_event_allowed(CASE WHEN k='REVERSE' THEN target.kind ELSE k END,t,e,a,emp."createdById") THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF k='OFFSET' AND (NOT public.pusula_can('payroll.view',t,e,a,emp."createdById") OR NOT public.pusula_can('employeeAdvance.view',t,e,a,emp."createdById")) THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 d:=(p->>'bookedOn')::date; due:=(p->>'dueOn')::date; request_id:=(p->>'idempotencyKey')::uuid; intent_key:=(p->>'intentKey')::uuid;
 IF request_id IS NULL OR intent_key IS NULL OR d IS NULL OR NOT isfinite(d) OR (due IS NOT NULL AND (NOT isfinite(due) OR due<d)) OR length(trim(p->>'reason')) NOT BETWEEN 3 AND 500 OR jsonb_typeof(p->'amount') IS DISTINCT FROM 'string' OR (p->>'amount') !~ '^(0|[1-9][0-9]{0,13})([.][0-9]{1,2})?$' THEN RAISE EXCEPTION 'HR_INPUT_REJECTED'; END IF;
 amt:=(p->>'amount')::numeric; IF amt<=0 THEN RAISE EXCEPTION 'HR_AMOUNT_REJECTED'; END IF;
 h:=encode(sha256(convert_to((p-'idempotencyKey')::text,'UTF8')),'hex');
 SELECT id INTO intent_id FROM public."FinanceIntent" WHERE "clientKey"=intent_key AND "createdById"=u;
 SELECT * INTO old FROM public."FinanceOperation" WHERE "requestKey"=request_id OR "intentId"=intent_id;
 IF old.id IS NOT NULL THEN IF NOT public.hr019_event_visible(old.id) THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF; IF old."createdById"=u AND old."payloadHash"=h AND (old."requestKey"=request_id OR old."intentId"=intent_id) AND EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" WHERE "operationId"=old.id AND "employeeId"=emp.id) THEN RETURN old.id; END IF; RAISE EXCEPTION 'HR_IDEMPOTENCY_CONFLICT'; END IF;
 IF NOT emp.active AND k IN ('ACCRUE','ADVANCE','WORK') THEN RAISE EXCEPTION 'HR_INACTIVE_EMPLOYEE'; END IF;
 IF target.id IS NOT NULL AND (d<(SELECT "bookedOn" FROM public."FinanceOperation" WHERE id=target."operationId") OR EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" WHERE kind='REVERSE' AND "targetId"=target.id)) THEN RAISE EXCEPTION 'HR_SOURCE_REVERSED_OR_DATE'; END IF;
 IF target.id IS NOT NULL AND NOT public.hr019_event_visible(target.id) THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF second.id IS NOT NULL AND (d<(SELECT "bookedOn" FROM public."FinanceOperation" WHERE id=second."operationId") OR EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" WHERE kind='REVERSE' AND "targetId"=second.id)) THEN RAISE EXCEPTION 'HR_SOURCE_REVERSED'; END IF;
 IF p->>'saleId' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public."CloudSale" WHERE id=(p->>'saleId')::uuid AND "activityId" IS NOT DISTINCT FROM a) THEN RAISE EXCEPTION 'HR_SALE_REJECTED'; END IF;
 root_id:=CASE WHEN target.id IS NOT NULL THEN target."rootId" ELSE oid END;
 y:=(p->>'year')::int; m:=(p->>'month')::int;
 IF k<>'ACCRUE' AND (y IS NOT NULL OR m IS NOT NULL) THEN RAISE EXCEPTION 'HR_UNEXPECTED_PERIOD'; END IF;
 IF (p->>'quantity' IS NULL)<>(p->>'unitRate' IS NULL) OR (p->>'quantity' IS NOT NULL AND (k NOT IN ('BONUS','OVERTIME','EXTRA') OR (p->>'quantity')::numeric<=0 OR (p->>'unitRate')::numeric<=0 OR round((p->>'quantity')::numeric*(p->>'unitRate')::numeric,2)<>amt)) THEN RAISE EXCEPTION 'HR_QUANTITY_RATE_REJECTED'; END IF;
 IF p->>'expectedCloseOn' IS NOT NULL AND (k<>'WORK' OR NOT isfinite((p->>'expectedCloseOn')::date) OR (p->>'expectedCloseOn')::date<d) THEN RAISE EXCEPTION 'HR_EXPECTED_CLOSE_REJECTED'; END IF;
 IF k='ACCRUE' THEN
  IF y NOT BETWEEN 2000 AND 2200 OR m NOT BETWEEN 1 AND 12 OR y IS NULL OR m IS NULL THEN RAISE EXCEPTION 'HR_PERIOD_REJECTED'; END IF;
  period_date:=make_date(y,m,1);
  IF d<period_date OR d>=(period_date+interval '1 month')::date THEN RAISE EXCEPTION 'HR_ACCRUAL_DATE_PERIOD_MISMATCH'; END IF;
  SELECT * INTO salary FROM public."EmployeeSalaryHistory" WHERE "employeeId"=emp.id AND "activityId" IS NOT DISTINCT FROM a AND "validFrom"<=period_date AND ("validTo" IS NULL OR "validTo">=period_date);
  IF salary.id IS NULL OR salary.currency<>'TRY' OR amt<>salary.amount OR NOT public.pusula_can('employees.salary.view',t,e,a,emp."createdById") THEN RAISE EXCEPTION 'HR_SALARY_SNAPSHOT_REJECTED'; END IF;
  IF EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x WHERE x."employeeId"=emp.id AND x.kind='ACCRUE' AND x.year=y AND x.month=m AND NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" r WHERE r.kind='REVERSE' AND r."targetId"=x.id)) THEN RAISE EXCEPTION 'HR_DUPLICATE_PERIOD'; END IF;
 END IF;
 IF k IN ('PAY','BONUS','OVERTIME','EXTRA','ADJUST_DOWN','OFFSET') AND (target.id IS NULL OR target.kind<>'ACCRUE') THEN RAISE EXCEPTION 'HR_PAYROLL_REQUIRED'; END IF;
 IF k IN ('ADVANCE_RETURN') AND (target.id IS NULL OR target.kind<>'ADVANCE') THEN RAISE EXCEPTION 'HR_ADVANCE_REQUIRED'; END IF;
 IF k IN ('SPEND','WORK_RETURN') AND (target.id IS NULL OR target.kind<>'WORK') THEN RAISE EXCEPTION 'HR_WORK_REQUIRED'; END IF;
 IF k='OFFSET' AND (second.id IS NULL OR second.kind<>'ADVANCE') THEN RAISE EXCEPTION 'HR_ADVANCE_REQUIRED'; END IF;
 IF k IN ('PAY','OFFSET','ADJUST_DOWN') AND NOT public.hr019_source_complete(target.id,'HR_SALARY_DUE') THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF k='OFFSET' AND NOT public.hr019_source_complete(second.id,'HR_ADVANCE') THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF k='ADVANCE_RETURN' AND NOT public.hr019_source_complete(target.id,'HR_ADVANCE') THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF k IN ('SPEND','WORK_RETURN') AND NOT public.hr019_source_complete(target.id,'HR_WORK') THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF k='REIMBURSE_PAY' AND NOT public.hr019_source_complete(target.id,'HR_REIMBURSE') THEN RAISE EXCEPTION 'HR_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF k='REIMBURSE_PAY' AND (target.id IS NULL OR target.kind NOT IN ('REIMBURSE','SPEND')) THEN RAISE EXCEPTION 'HR_REIMBURSE_REQUIRED'; END IF;
 IF k IN ('ACCRUE','ADVANCE','WORK','REIMBURSE') AND target.id IS NOT NULL THEN RAISE EXCEPTION 'HR_UNEXPECTED_SOURCE'; END IF;
 IF k<>'OFFSET' AND second.id IS NOT NULL THEN RAISE EXCEPTION 'HR_UNEXPECTED_SOURCE'; END IF;
 IF k IN ('SPEND','REIMBURSE','ACCRUE','BONUS','OVERTIME','EXTRA','ADJUST_DOWN') THEN
  SELECT * INTO cat FROM public."ExpenseCategory" WHERE "activityId" IS NOT DISTINCT FROM a AND active AND (id=(p->>'categoryId')::uuid OR (p->>'categoryId' IS NULL AND "systemKey"=CASE k WHEN 'ACCRUE' THEN 'child:3:0' WHEN 'BONUS' THEN 'child:3:8' WHEN 'OVERTIME' THEN 'child:3:3' WHEN 'EXTRA' THEN 'child:3:9' WHEN 'ADJUST_DOWN' THEN 'child:3:9' END));
  IF cat.id IS NULL OR NOT public.pusula_can('expenseCategories.view',t,e,a,cat."createdById") OR (cat.sensitive AND NOT public.pusula_can('expenseCategories.sensitive.view',t,e,a,cat."createdById")) THEN RAISE EXCEPTION 'HR_CATEGORY_REJECTED'; END IF;
  IF k IN ('ACCRUE','BONUS','OVERTIME','EXTRA','ADJUST_DOWN') AND NOT cat.sensitive THEN RAISE EXCEPTION 'HR_SALARY_SENSITIVE_CATEGORY_REQUIRED'; END IF;
 END IF;
 FOREACH account_kind IN ARRAY ARRAY['HR_SALARY_DUE','HR_ADVANCE','HR_WORK','HR_REIMBURSE','HR_PAYROLL_EXPENSE','HR_EXPENSE'] LOOP
  SELECT "accountId" INTO acct FROM public."EmployeeFinanceAccount" WHERE "employeeId"=emp.id AND kind=account_kind;
  IF acct IS NULL THEN
   acct:=gen_random_uuid();
   INSERT INTO public."FinanceAccount"(id,"tenantId","legalEntityId","activityId","createdById",kind,label,"employeeId") VALUES(acct,t,e,a,u,account_kind,'Personel finans hesabı',emp.id);
   INSERT INTO public."EmployeeFinanceAccount"("tenantId","legalEntityId","activityId","createdById","employeeId",kind,"accountId") VALUES(t,e,a,u,emp.id,account_kind,acct);
  END IF;
  CASE account_kind WHEN 'HR_SALARY_DUE' THEN payroll_id:=acct; WHEN 'HR_ADVANCE' THEN advance_id:=acct; WHEN 'HR_WORK' THEN work_id:=acct; WHEN 'HR_REIMBURSE' THEN reimburse_id:=acct; WHEN 'HR_PAYROLL_EXPENSE' THEN payrollexp_id:=acct; ELSE expense_id:=acct; END CASE;
 END LOOP;
 IF k IN ('PAY','ADVANCE','ADVANCE_RETURN','WORK','WORK_RETURN','REIMBURSE_PAY') THEN
  SELECT * INTO fund FROM public."FinanceAccount" WHERE id=(p->>'fundAccountId')::uuid AND kind IN ('CASH','BANK') AND currency='TRY';
  IF fund.id IS NULL OR NOT public.hr019_can_fund(fund.id,fund.kind,t,e,a,fund."createdById") THEN RAISE EXCEPTION 'HR_FUND_FORBIDDEN' USING ERRCODE='42501'; END IF;
 ELSIF k<>'REVERSE' AND p->>'fundAccountId' IS NOT NULL THEN RAISE EXCEPTION 'HR_UNEXPECTED_FUND'; END IF;
 IF k IN ('ACCRUE','BONUS','OVERTIME','EXTRA') THEN debit_id:=payrollexp_id; credit_id:=payroll_id;
 ELSIF k='ADJUST_DOWN' THEN IF amt>public.hr019_balance_impl(target.id,'HR_SALARY_DUE') THEN RAISE EXCEPTION 'HR_OVERADJUST'; END IF; debit_id:=payroll_id; credit_id:=payrollexp_id;
 ELSIF k='PAY' THEN IF amt>public.hr019_balance_impl(target.id,'HR_SALARY_DUE') THEN RAISE EXCEPTION 'HR_OVERPAY'; END IF; debit_id:=payroll_id; credit_id:=fund.id;
 ELSIF k='ADVANCE' THEN debit_id:=advance_id; credit_id:=fund.id;
 ELSIF k='OFFSET' THEN
  IF amt>public.hr019_balance_impl(target.id,'HR_SALARY_DUE') OR amt>public.hr019_balance_impl(second.id,'HR_ADVANCE') THEN RAISE EXCEPTION 'HR_OVERALLOCATION'; END IF;
  debit_id:=payroll_id; credit_id:=advance_id;
 ELSIF k='ADVANCE_RETURN' THEN IF amt>public.hr019_balance_impl(target.id,'HR_ADVANCE') THEN RAISE EXCEPTION 'HR_OVERRETURN'; END IF; debit_id:=fund.id; credit_id:=advance_id;
 ELSIF k='WORK' THEN debit_id:=work_id; credit_id:=fund.id;
 ELSIF k='SPEND' THEN
  available:=public.hr019_balance_impl(target.id,'HR_WORK'); excess:=greatest(amt-available,0);
  IF excess>0 AND (p->>'allowReimbursement' IS DISTINCT FROM 'true' OR NOT public.pusula_can('employeeReimbursement.create',t,e,a,emp."createdById") OR NOT public.pusula_can('employeeReimbursement.view',t,e,a,emp."createdById")) THEN RAISE EXCEPTION 'HR_EXPLICIT_REIMBURSEMENT_REQUIRED'; END IF;
  debit_id:=expense_id; credit_id:=CASE WHEN available>0 THEN work_id ELSE reimburse_id END; third_id:=CASE WHEN available>0 AND excess>0 THEN reimburse_id END;
 ELSIF k='WORK_RETURN' THEN IF amt>public.hr019_balance_impl(target.id,'HR_WORK') THEN RAISE EXCEPTION 'HR_OVERRETURN'; END IF; debit_id:=fund.id; credit_id:=work_id;
 ELSIF k='REIMBURSE' THEN debit_id:=expense_id; credit_id:=reimburse_id;
 ELSIF k='REIMBURSE_PAY' THEN IF amt>public.hr019_balance_impl(target.id,'HR_REIMBURSE') THEN RAISE EXCEPTION 'HR_OVERPAY'; END IF; debit_id:=reimburse_id; credit_id:=fund.id;
 ELSIF k='REVERSE' THEN
  IF target.id IS NULL OR target.kind='REVERSE' THEN RAISE EXCEPTION 'HR_REVERSAL_REJECTED'; END IF;
  IF EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x WHERE x.kind<>'REVERSE' AND (x."targetId"=target.id OR x."secondaryId"=target.id) AND NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" r WHERE r.kind='REVERSE' AND r."targetId"=x.id)) THEN RAISE EXCEPTION 'HR_REVERSE_DEPENDENTS_FIRST'; END IF;
  SELECT * INTO origop FROM public."FinanceOperation" WHERE id=target."operationId";
  IF amt<>origop.amount THEN RAISE EXCEPTION 'HR_REVERSAL_AMOUNT'; END IF;
  IF origop."fundAccountId" IS NOT NULL THEN SELECT * INTO fund FROM public."FinanceAccount" WHERE id=origop."fundAccountId"; IF fund.kind NOT IN ('CASH','BANK') OR NOT public.hr019_can_fund(fund.id,fund.kind,t,e,a,fund."createdById") THEN RAISE EXCEPTION 'HR_FUND_FORBIDDEN' USING ERRCODE='42501'; END IF; END IF;
  root_id:=target."rootId";
 ELSE RAISE EXCEPTION 'HR_ACTION_REJECTED'; END IF;
 IF intent_id IS NULL THEN INSERT INTO public."FinanceIntent"("tenantId","legalEntityId","activityId","createdById",kind,"clientKey") VALUES(t,e,a,u,'HR',intent_key) RETURNING id INTO intent_id;
 ELSIF NOT EXISTS(SELECT 1 FROM public."FinanceIntent" WHERE id=intent_id AND kind='HR' AND NOT closed) THEN RAISE EXCEPTION 'HR_INTENT_REJECTED'; END IF;
 INSERT INTO public."FinanceJournal"(id,"tenantId","legalEntityId","activityId","createdById","accountId","sourceKey","requestKey","payloadHash","bookedOn","dueOn",reason,"reversesId","postingCount")
 VALUES(jid,t,e,a,u,coalesce(debit_id,origop."accountId"),'HR019:'||oid,request_id,h,d,due,p->>'reason',CASE WHEN k='REVERSE' THEN target."journalId" END,CASE WHEN k='REVERSE' THEN (SELECT count(*) FROM public."FinancePosting" WHERE "journalId"=target."journalId") WHEN third_id IS NOT NULL THEN 3 ELSE 2 END);
 INSERT INTO public."FinanceOperation"(id,"tenantId","legalEntityId","activityId","createdById",kind,"intentId","requestKey","payloadHash","economicKey","journalId","accountId","fundAccountId","sourceJournalId",amount,fee,"externalRef",method,"terminalApproved","bookedOn","dueOn",reason,"reversesId")
 VALUES(oid,t,e,a,u,CASE WHEN k='REVERSE' THEN 'REVERSE' ELSE 'HR' END,intent_id,request_id,h,'HR019:'||oid,jid,coalesce(debit_id,origop."accountId"),fund.id,target."journalId",amt,0,coalesce(p->>'documentRef',''),fund.kind,false,d,due,p->>'reason',CASE WHEN k='REVERSE' THEN origop.id END);
 INSERT INTO public."EmployeeFinanceEvent"(id,"tenantId","legalEntityId","activityId","createdById","employeeId",kind,"operationId","journalId","rootId","targetId","secondaryId",year,month,"salaryHistoryId","salarySnapshot","categoryId","categorySnapshot","documentRef",purpose,"expectedCloseOn","saleId",quantity,"unitRate")
 VALUES(oid,t,e,a,u,emp.id,k,oid,jid,root_id,target_id,secondary_id,coalesce(y,target.year),coalesce(m,target.month),salary.id,CASE WHEN salary.id IS NOT NULL THEN jsonb_build_object('amount',salary.amount::text,'currency',salary.currency,'validFrom',salary."validFrom") END,cat.id,CASE WHEN cat.id IS NOT NULL THEN jsonb_build_object('name',cat.name,'version',cat.version,'sensitive',cat.sensitive) END,coalesce(p->>'documentRef',''),coalesce(p->>'purpose',''),(p->>'expectedCloseOn')::date,(p->>'saleId')::uuid,(p->>'quantity')::numeric,(p->>'unitRate')::numeric);
 IF k='REVERSE' THEN
  INSERT INTO public."FinancePosting"("tenantId","legalEntityId","activityId","createdById","journalId","accountId",debit,credit) SELECT t,e,a,u,jid,"accountId",credit,debit FROM public."FinancePosting" WHERE "journalId"=target."journalId";
  INSERT INTO public."FinanceFundMovement"("tenantId","legalEntityId","activityId","createdById","operationId","accountId",amount) SELECT t,e,a,u,oid,"accountId",-amount FROM public."FinanceFundMovement" WHERE "operationId"=target."operationId";
  INSERT INTO public."FinanceAllocation"("tenantId","legalEntityId","activityId","createdById","operationId","sourceJournalId",amount) SELECT t,e,a,u,oid,"sourceJournalId",-amount FROM public."FinanceAllocation" WHERE "operationId"=target."operationId";
 ELSE
  INSERT INTO public."FinancePosting"("tenantId","legalEntityId","activityId","createdById","journalId","accountId",debit,credit) VALUES(t,e,a,u,jid,debit_id,amt,0),(t,e,a,u,jid,credit_id,0,CASE WHEN third_id IS NOT NULL THEN amt-excess ELSE amt END);
  IF third_id IS NOT NULL THEN INSERT INTO public."FinancePosting"("tenantId","legalEntityId","activityId","createdById","journalId","accountId",debit,credit) VALUES(t,e,a,u,jid,third_id,0,excess); END IF;
  IF fund.id IS NOT NULL THEN INSERT INTO public."FinanceFundMovement"("tenantId","legalEntityId","activityId","createdById","operationId","accountId",amount) VALUES(t,e,a,u,oid,fund.id,CASE WHEN debit_id=fund.id THEN amt ELSE -amt END); END IF;
  IF k IN ('PAY','OFFSET','ADVANCE_RETURN','WORK_RETURN','REIMBURSE_PAY') THEN INSERT INTO public."FinanceAllocation"("tenantId","legalEntityId","activityId","createdById","operationId","sourceJournalId",amount) VALUES(t,e,a,u,oid,target."journalId",amt); END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM (SELECT sum(mv.amount) OVER(PARTITION BY mv."accountId" ORDER BY op."bookedOn",op."createdAt",op.id) running FROM public."FinanceFundMovement" mv JOIN public."FinanceOperation" op ON op.id=mv."operationId" WHERE mv."accountId"=fund.id) b WHERE running<0) THEN RAISE EXCEPTION 'HR_INSUFFICIENT_FUNDS'; END IF;
 IF EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x WHERE x."employeeId"=emp.id AND x.kind IN ('ACCRUE','ADVANCE','WORK','SPEND','REIMBURSE') AND public.hr019_balance_impl(x.id,CASE x.kind WHEN 'ACCRUE' THEN 'HR_SALARY_DUE' WHEN 'ADVANCE' THEN 'HR_ADVANCE' WHEN 'WORK' THEN 'HR_WORK' ELSE 'HR_REIMBURSE' END)<0) THEN RAISE EXCEPTION 'HR_NEGATIVE_BALANCE'; END IF;
 INSERT INTO public."AuditEvent"(id,"tenantId","legalEntityId","actorId",action,"targetId",summary) VALUES(gen_random_uuid(),t,e,u,'employeeFinance.'||lower(k),oid::text,'{"changed":true}');
 RETURN oid;
END $$;

CREATE FUNCTION hr019_integrity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."Employee" e WHERE e.id=NEW."employeeId" AND e."tenantId"=NEW."tenantId" AND e."legalEntityId"=NEW."legalEntityId" AND e."activityId" IS NOT DISTINCT FROM NEW."activityId") THEN RAISE EXCEPTION 'HR_EMPLOYEE_SCOPE_MISMATCH'; END IF;
 IF TG_TABLE_NAME='EmployeeFinanceAccount' THEN
  IF NOT EXISTS(SELECT 1 FROM public."FinanceAccount" a WHERE a.id=NEW."accountId" AND a."employeeId"=NEW."employeeId" AND a.kind=NEW.kind AND a."activityId" IS NOT DISTINCT FROM NEW."activityId") THEN RAISE EXCEPTION 'HR_ACCOUNT_MISMATCH'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public."FinanceOperation" o JOIN public."FinanceJournal" j ON j.id=o."journalId" WHERE o.id=NEW."operationId" AND j.id=NEW."journalId" AND o."tenantId"=NEW."tenantId" AND o."legalEntityId"=NEW."legalEntityId" AND o."activityId" IS NOT DISTINCT FROM NEW."activityId" AND j."activityId" IS NOT DISTINCT FROM NEW."activityId" AND ((NEW.kind='REVERSE' AND o.kind='REVERSE') OR (NEW.kind<>'REVERSE' AND o.kind='HR'))) THEN RAISE EXCEPTION 'HR_OPERATION_MISMATCH'; END IF;
  IF EXISTS(SELECT 1 FROM public."FinancePosting" p JOIN public."FinanceAccount" a ON a.id=p."accountId" WHERE p."journalId"=NEW."journalId" AND a.kind LIKE 'HR_%' AND a."employeeId" IS DISTINCT FROM NEW."employeeId") THEN RAISE EXCEPTION 'HR_POSTING_EMPLOYEE_MISMATCH'; END IF;
  IF NEW.kind='ACCRUE' AND (SELECT count(*) FROM public."EmployeeFinanceEvent" x WHERE x."employeeId"=NEW."employeeId" AND x.kind='ACCRUE' AND x.year=NEW.year AND x.month=NEW.month AND NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" r WHERE r.kind='REVERSE' AND r."targetId"=x.id))>1 THEN RAISE EXCEPTION 'HR_DUPLICATE_PERIOD'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER hr019_account_integrity AFTER INSERT ON "EmployeeFinanceAccount" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hr019_integrity();
CREATE CONSTRAINT TRIGGER hr019_event_integrity AFTER INSERT ON "EmployeeFinanceEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hr019_integrity();

-- Private helper ownership, no runtime helper access or executor membership.
REVOKE ALL ON FUNCTION hr019_view(text),hr019_event_allowed(text,uuid,uuid,uuid,text),hr019_journal_visible(uuid),hr019_scope_complete(),hr019_balance(uuid,text),hr019_command(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION hr019_balance_impl(uuid,text),hr019_event_visible(uuid),hr019_immutable(),hr019_can_fund(uuid,text,uuid,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION hr019_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION hr019_owner(uuid),hr019_employee_complete(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION hr019_source_complete(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hr019_source_complete(uuid,text) TO pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_owner(uuid) TO pusula_runtime,pusula_hr_executor,pusula_finance_executor;
GRANT EXECUTE ON FUNCTION hr019_employee_complete(uuid) TO pusula_runtime,pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_event_visible(uuid) TO pusula_runtime,pusula_hr_executor,pusula_finance_executor;
GRANT EXECUTE ON FUNCTION hr019_journal_visible(uuid),hr019_scope_complete() TO pusula_runtime,pusula_hr_executor,pusula_finance_executor;
GRANT EXECUTE ON FUNCTION hr019_balance(uuid,text) TO pusula_runtime,pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_balance_impl(uuid,text) TO pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_can_fund(uuid,text,uuid,uuid,uuid,text) TO pusula_runtime,pusula_finance_executor;
GRANT CREATE ON SCHEMA public TO pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_command(jsonb) TO pusula_runtime;
-- HR019_ACCOUNT_EXTENSION_BEGIN
ALTER TABLE "FinanceAccount" ADD "employeeId" uuid;
ALTER TABLE "FinanceAccount" ADD FOREIGN KEY("tenantId","legalEntityId","employeeId") REFERENCES "Employee"("tenantId","legalEntityId",id);
DO $$ DECLARE n text; BEGIN
 SELECT conname INTO n FROM pg_constraint WHERE conrelid='public."FinanceAccount"'::regclass AND contype='u' AND cardinality(conkey)=6;
 IF n IS NULL THEN RAISE EXCEPTION 'HR_ACCOUNT_CONSTRAINT_DRIFT'; END IF;
 EXECUTE format('ALTER TABLE "FinanceAccount" DROP CONSTRAINT %I',n);
END $$;
ALTER TABLE "FinanceAccount" ADD CONSTRAINT hr019_finance_account_scope UNIQUE NULLS NOT DISTINCT("tenantId","legalEntityId","activityId",kind,"customerId","supplierId","employeeId");
ALTER TABLE "FinanceAccount" ADD CHECK((kind LIKE 'HR_%')=("employeeId" IS NOT NULL));
-- HR019_ACCOUNT_EXTENSION_END
ALTER FUNCTION hr019_journal_visible(uuid) OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_scope_complete() OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_event_visible(uuid) OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_balance(uuid,text) OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_integrity() OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_owner(uuid) OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_source_complete(uuid,text) OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_employee_complete(uuid) OWNER TO pusula_hr_executor;
ALTER FUNCTION hr019_command(jsonb) OWNER TO pusula_hr_executor;
REVOKE CREATE ON SCHEMA public FROM pusula_hr_executor;

SET LOCAL ROLE pusula_hr_role_creator;
REVOKE pusula_hr_executor FROM SESSION_USER;
RESET ROLE;
DROP ROLE pusula_hr_role_creator;

INSERT INTO "Permission"(id,label,module) VALUES
('payroll.view','payroll.view','payroll'),
('payroll.accrue','payroll.accrue','payroll'),
('payroll.pay','payroll.pay','payroll'),
('payroll.adjust','payroll.adjust','payroll'),
('payroll.reverse','payroll.reverse','payroll'),
('employeeAdvance.view','employeeAdvance.view','employeeAdvance'),
('employeeAdvance.issue','employeeAdvance.issue','employeeAdvance'),
('employeeAdvance.offset','employeeAdvance.offset','employeeAdvance'),
('employeeAdvance.return','employeeAdvance.return','employeeAdvance'),
('employeeAdvance.reverse','employeeAdvance.reverse','employeeAdvance'),
('employeeWorkFund.view','employeeWorkFund.view','employeeWorkFund'),
('employeeWorkFund.issue','employeeWorkFund.issue','employeeWorkFund'),
('employeeWorkFund.expense','employeeWorkFund.expense','employeeWorkFund'),
('employeeWorkFund.return','employeeWorkFund.return','employeeWorkFund'),
('employeeWorkFund.reverse','employeeWorkFund.reverse','employeeWorkFund'),
('employeeReimbursement.view','employeeReimbursement.view','employeeReimbursement'),
('employeeReimbursement.create','employeeReimbursement.create','employeeReimbursement'),
('employeeReimbursement.pay','employeeReimbursement.pay','employeeReimbursement'),
('employeeReimbursement.reverse','employeeReimbursement.reverse','employeeReimbursement'),
('employeeFinance.history.view','employeeFinance.history.view','employeeFinance'),
('employeeFinance.reports.view','employeeFinance.reports.view','employeeFinance'),
('employeeFinance.reports.export','employeeFinance.reports.export','employeeFinance')
ON CONFLICT(id) DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionId") SELECT 'MASTER',id FROM "Permission" WHERE module IN ('payroll','employeeAdvance','employeeWorkFund','employeeReimbursement','employeeFinance') AND EXISTS(SELECT 1 FROM "Role" WHERE id='MASTER') ON CONFLICT DO NOTHING;
COMMIT;
