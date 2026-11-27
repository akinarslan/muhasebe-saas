-- Local-only additive HR-LEDGER02 candidate. No financial backfill or second ledger.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='120s';
DO $$ BEGIN
 IF current_setting('pusula.hr_reporting_review',true) IS DISTINCT FROM 'APPROVED_020_LOCAL_CANDIDATE'
 OR current_database()<>'pusula_r2_db02' OR current_setting('server_version_num')<>'180006'
 OR (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)<>19
 OR NOT EXISTS(SELECT 1 FROM _prisma_migrations WHERE migration_name='202611270019_employee_finance' AND checksum='21dff7c1f6e550f368f807d20aaaeeda9145b051c46a890e9ba243a683e02117' AND finished_at IS NOT NULL)
 THEN RAISE EXCEPTION 'HR020_LOCAL_REVIEW_REQUIRED'; END IF;
END $$;
CREATE ROLE pusula_hr020_role_creator NOLOGIN NOSUPERUSER NOCREATEDB CREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT pusula_hr020_role_creator TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE pusula_hr020_role_creator;
CREATE ROLE pusula_hr_report_executor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT pusula_hr_report_executor TO SESSION_USER WITH INHERIT FALSE, SET TRUE;
RESET ROLE;
-- The fixture operator temporarily authorizes the existing NOLOGIN owner role.
-- Only its read helpers are delegated; command/balance implementation stays private.
SET LOCAL ROLE pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr019_owner(uuid),hr019_event_visible(uuid),hr019_journal_visible(uuid),hr019_employee_complete(uuid),hr019_scope_complete(),hr019_balance(uuid,text) TO pusula_hr_report_executor;
RESET ROLE;

ALTER TABLE "EmployeeFinanceEvent" ADD COLUMN "earningClass" text CHECK("earningClass" IN ('GRATUITY','OTHER','ADJUST_UP'));
ALTER TABLE "EmployeeFinanceEvent" ADD CHECK("earningClass" IS NULL OR kind='EXTRA');
CREATE FUNCTION hr020_earning_class() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE classification text:=nullif(current_setting('app.hr_earning_class',true),''); BEGIN
 IF NEW.kind='EXTRA' THEN IF classification IS NOT NULL AND classification NOT IN ('GRATUITY','OTHER','ADJUST_UP') THEN RAISE EXCEPTION 'HR_EARNING_CLASS_REJECTED'; END IF; NEW."earningClass":=classification; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hr020_earning_class BEFORE INSERT ON "EmployeeFinanceEvent" FOR EACH ROW EXECUTE FUNCTION hr020_earning_class();
CREATE FUNCTION hr020_command(p jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$ BEGIN
 IF p->>'earningClass' IS NOT NULL AND (p->>'action'<>'EXTRA' OR p->>'earningClass' NOT IN ('GRATUITY','OTHER','ADJUST_UP')) THEN RAISE EXCEPTION 'HR_EARNING_CLASS_REJECTED'; END IF;
 PERFORM set_config('app.hr_earning_class',coalesce(p->>'earningClass',''),true);
 RETURN public.hr019_command(p);
END $$;

GRANT USAGE ON SCHEMA public TO pusula_hr_report_executor;
GRANT SELECT ON "Employee","EmployeeSalaryHistory","EmployeeDepartment","ExpenseCategory","ExpenseInvoice","EmployeeFinanceEvent","EmployeeFinanceAccount","FinanceAccount","FinanceJournal","FinancePosting","FinanceOperation","FinanceAllocation","FinanceFundMovement","FinanceExpense","Membership","RoleAssignment","RolePermission","PermissionScope","UserPermissionOverride","FinanceAccountAccess" TO pusula_hr_report_executor;
GRANT EXECUTE ON FUNCTION pusula_can(text,uuid,uuid,uuid,text),db02_scope(uuid,uuid,uuid),hr019_event_allowed(text,uuid,uuid,uuid,text),hr019_view(text),hr019_can_fund(uuid,text,uuid,uuid,uuid,text) TO pusula_hr_report_executor;
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['Employee','EmployeeSalaryHistory','EmployeeDepartment','ExpenseCategory','ExpenseInvoice','FinanceExpense'] LOOP
 EXECUTE format('CREATE POLICY hr020_executor_read ON %I FOR SELECT TO pusula_hr_report_executor USING(public.db02_scope("tenantId","legalEntityId","activityId"))',tbl);
 END LOOP;
END $$;

CREATE FUNCTION hr020_event_visible(event_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE x public."EmployeeFinanceEvent"; emp public."Employee"; cat public."ExpenseCategory"; BEGIN
 SELECT * INTO x FROM public."EmployeeFinanceEvent" WHERE id=event_id;
 IF x.id IS NULL THEN RETURN false; END IF;
 IF x.kind='REVERSE' THEN SELECT * INTO x FROM public."EmployeeFinanceEvent" WHERE id=x."targetId"; END IF;
 SELECT * INTO emp FROM public."Employee" WHERE id=x."employeeId";
 IF emp.id IS NULL OR NOT public.pusula_can('employees.view',x."tenantId",x."legalEntityId",x."activityId",emp."createdById") THEN RETURN false; END IF;
 IF x."categoryId" IS NOT NULL THEN
 SELECT * INTO cat FROM public."ExpenseCategory" WHERE id=x."categoryId";
 IF cat.id IS NULL OR NOT public.pusula_can('expenseCategories.view',x."tenantId",x."legalEntityId",x."activityId",cat."createdById") OR (cat.sensitive AND NOT public.pusula_can('expenseCategories.sensitive.view',x."tenantId",x."legalEntityId",x."activityId",cat."createdById")) THEN RETURN false; END IF;
 END IF;
 RETURN public.hr019_event_allowed(x.kind,x."tenantId",x."legalEntityId",x."activityId",emp."createdById");
END $$;
CREATE FUNCTION hr020_journal_visible(journal_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x WHERE x."journalId"=journal_id AND NOT public.hr020_event_visible(x.id))
$$;
CREATE FUNCTION hr020_employee_complete(employee_id uuid,kinds text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public."Employee" e WHERE e.id=employee_id AND public.pusula_can('employees.view',e."tenantId",e."legalEntityId",e."activityId",e."createdById") AND public.pusula_can('finance.accounts',e."tenantId",e."legalEntityId",e."activityId",NULL))
 AND NOT EXISTS(SELECT 1 FROM public."EmployeeFinanceEvent" x JOIN public."FinancePosting" p ON p."journalId"=x."journalId" JOIN public."FinanceAccount" a ON a.id=p."accountId" WHERE x."employeeId"=employee_id AND a.kind=ANY(kinds) AND NOT public.hr020_event_visible(x.id))
$$;
CREATE FUNCTION hr020_legacy_can() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT public.pusula_can('payroll.view',nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL)
 AND public.pusula_can('employees.salary.view',nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL)
 AND public.pusula_can('expenseCategories.sensitive.view',nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL)
$$;
CREATE FUNCTION hr020_legacy_complete() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT public.hr020_legacy_can() OR NOT EXISTS(SELECT 1 FROM public."FinanceExpense" x WHERE x.category='STAFF')
$$;
CREATE FUNCTION hr020_legacy_visible(journal_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT public.hr020_legacy_can() OR NOT EXISTS(
 SELECT 1 FROM public."FinanceJournal" j LEFT JOIN public."FinanceOperation" o ON o."journalId"=j.id LEFT JOIN public."FinanceOperation" orig ON orig.id=o."reversesId" JOIN public."FinanceExpense" x ON x."journalId" IN (j.id,j."reversesId",o."sourceJournalId",orig."sourceJournalId") WHERE j.id=journal_id AND x.category='STAFF')
$$;
-- Integrity helpers must see the complete scoped ledger, never a redacted fund balance.
-- Only this NOLOGIN role gets this branch; runtime and existing command roles keep their checks.
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['FinanceAccount','FinanceJournal','FinancePosting'] LOOP
 EXECUTE format('DROP POLICY finance_read ON %I',tbl);
 EXECUTE format('CREATE POLICY finance_read ON %I AS RESTRICTIVE FOR SELECT USING(current_user=''pusula_hr_report_executor'' OR public.pusula_can(''finance.accounts'',"tenantId","legalEntityId","activityId","createdById"))',tbl);
 END LOOP;
END $$;
CREATE FUNCTION hr020_full_fund_scope() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT NOT EXISTS(SELECT 1 FROM unnest(ARRAY['employees.view','employees.salary.view','payroll.view','employeeAdvance.view','employeeWorkFund.view','employeeReimbursement.view','expenseCategories.view','expenseCategories.sensitive.view']) permission WHERE NOT public.pusula_can(permission,nullif(current_setting('app.tenant_id',true),'')::uuid,nullif(current_setting('app.legal_entity_id',true),'')::uuid,nullif(current_setting('app.activity_id',true),'')::uuid,NULL))
 AND NOT EXISTS(SELECT 1 FROM public."UserPermissionOverride" v JOIN public."Membership" m ON m.id=v."membershipId" WHERE m."userId"=current_setting('app.user_id',true) AND m."tenantId"::text=current_setting('app.tenant_id',true) AND v.effect='DENY' AND v."permissionId" IN ('employees.view','employees.salary.view','payroll.view','employeeAdvance.view','employeeWorkFund.view','employeeReimbursement.view','expenseCategories.view','expenseCategories.sensitive.view'))
$$;
CREATE FUNCTION hr020_fund_visible(fund_id uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 -- A complete global grant can avoid repeated per-movement checks. Any relevant
 -- DENY (including OWN DENY) disables this shortcut and uses the exact row checks.
 IF public.hr020_full_fund_scope() THEN RETURN true; END IF;
 -- Fund-access permissions remain in the existing k3/hr019 guards. This predicate
 -- checks completeness only, including a new empty fund's INSERT RETURNING snapshot.
 RETURN NOT EXISTS(SELECT 1 FROM public."FinanceFundMovement" m JOIN public."FinanceOperation" o ON o.id=m."operationId" WHERE m."accountId"=fund_id AND (NOT public.hr020_journal_visible(o."journalId") OR NOT public.hr020_legacy_visible(o."journalId")));
END
$$;
CREATE FUNCTION hr020_fund_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM public."FinanceAccount" WHERE id=NEW."accountId" AND kind IN ('CASH','BANK')) AND NOT public.hr020_fund_visible(NEW."accountId") THEN RAISE EXCEPTION 'PERSONNEL_FINANCE_SCOPE_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION hr020_fund_integrity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM public."FinanceAccount" WHERE id=NEW."accountId" AND kind IN ('CASH','BANK'))
 AND EXISTS(SELECT 1 FROM (SELECT sum(m.amount) OVER(ORDER BY o."bookedOn",o."createdAt",o.id) running FROM public."FinanceFundMovement" m JOIN public."FinanceOperation" o ON o.id=m."operationId" WHERE m."accountId"=NEW."accountId") balance WHERE running<0)
 THEN RAISE EXCEPTION 'CANONICAL_INSUFFICIENT_FUNDS'; END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER hr020_fund_guard BEFORE INSERT ON "FinanceFundMovement" FOR EACH ROW EXECUTE FUNCTION hr020_fund_guard();
CREATE CONSTRAINT TRIGGER hr020_fund_integrity AFTER INSERT ON "FinanceFundMovement" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION hr020_fund_integrity();
-- Commands must reject a private shared fund before amount-dependent balance branches.
CREATE POLICY hr020_command_fund_read ON "FinanceAccount" AS RESTRICTIVE FOR SELECT USING(current_user NOT IN ('pusula_finance_executor','pusula_hr_executor') OR kind NOT IN ('CASH','BANK') OR (SELECT public.hr020_full_fund_scope()) OR public.hr020_fund_visible(id));
-- Read executor is scope-bound, cannot login, has no writes or membership in command roles.
DROP POLICY hr019_read ON "EmployeeFinanceEvent";
CREATE POLICY hr019_read ON "EmployeeFinanceEvent" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR public.hr020_event_visible(id));
DROP POLICY hr019_read ON "EmployeeFinanceAccount";
CREATE POLICY hr019_read ON "EmployeeFinanceAccount" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR public.hr019_event_allowed(kind,"tenantId","legalEntityId","activityId",public.hr019_owner("employeeId")) OR (kind='HR_EXPENSE' AND public.pusula_can('employeeReimbursement.view',"tenantId","legalEntityId","activityId",public.hr019_owner("employeeId"))));
DROP POLICY hr019_sensitive ON "FinanceJournal";
CREATE POLICY hr019_sensitive ON "FinanceJournal" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR (current_user<>'pusula_finance_executor' AND public.hr020_journal_visible(id)) OR (current_user='pusula_finance_executor' AND "sourceKey" NOT LIKE 'HR019:%'));
DROP POLICY hr019_sensitive ON "FinancePosting";
CREATE POLICY hr019_sensitive ON "FinancePosting" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR public.hr020_journal_visible("journalId"));
DROP POLICY hr019_sensitive ON "FinanceOperation";
CREATE POLICY hr019_sensitive ON "FinanceOperation" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR (current_user<>'pusula_finance_executor' AND public.hr020_journal_visible("journalId")) OR (current_user='pusula_finance_executor' AND kind<>'HR' AND "economicKey" NOT LIKE 'HR019:%'));
DROP POLICY hr019_sensitive ON "FinanceAllocation";
CREATE POLICY hr019_sensitive ON "FinanceAllocation" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR public.hr020_journal_visible("sourceJournalId"));
DROP POLICY hr019_sensitive ON "FinanceFundMovement";
CREATE POLICY hr019_sensitive ON "FinanceFundMovement" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR EXISTS(SELECT 1 FROM public."FinanceOperation" o WHERE o.id="operationId"));
DROP POLICY hr019_sensitive ON "FinanceAccount";
CREATE POLICY hr019_sensitive ON "FinanceAccount" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_hr_executor','pusula_hr_report_executor') OR kind NOT LIKE 'HR_%' OR EXISTS(SELECT 1 FROM public."EmployeeFinanceAccount" m WHERE m."accountId"="FinanceAccount".id));
DROP POLICY k3_fund_guard ON "FinanceAccount";
CREATE POLICY k3_fund_guard ON "FinanceAccount" AS RESTRICTIVE FOR SELECT USING(kind NOT IN ('CASH','BANK','POS') OR current_user IN ('pusula_finance_executor','pusula_hr_executor','pusula_hr_report_executor') OR public.hr019_can_fund(id,kind,"tenantId","legalEntityId","activityId","createdById"));
DROP POLICY k3_movement_read ON "FinanceFundMovement";
CREATE POLICY k3_movement_read ON "FinanceFundMovement" AS RESTRICTIVE FOR SELECT USING(current_user IN ('pusula_finance_executor','pusula_hr_executor','pusula_hr_report_executor') OR EXISTS(SELECT 1 FROM public."FinanceAccount" a WHERE a.id="accountId" AND public.hr019_can_fund(a.id,a.kind,a."tenantId",a."legalEntityId",a."activityId",a."createdById")));
CREATE POLICY hr020_staff_read ON "FinanceExpense" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_report_executor' OR category<>'STAFF' OR public.hr020_legacy_can());
DROP POLICY k4_read ON "FinanceExpense";
CREATE POLICY k4_read ON "FinanceExpense" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_report_executor' OR (public.pusula_can('finance.accounts',"tenantId","legalEntityId","activityId","createdById") AND public.pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById")));
DROP POLICY k4_operation_guard ON "FinanceOperation";
CREATE POLICY k4_operation_guard ON "FinanceOperation" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_report_executor' OR kind<>'EXPENSE' OR public.pusula_can('finance.payables',"tenantId","legalEntityId","activityId","createdById"));
CREATE POLICY hr020_staff_write ON "FinanceExpense" AS RESTRICTIVE FOR INSERT WITH CHECK(category<>'STAFF' OR public.hr020_legacy_can());
DO $$ DECLARE tbl text; col text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['FinanceJournal','FinancePosting','FinanceOperation'] LOOP
 col:=CASE WHEN tbl='FinanceJournal' THEN 'id' ELSE 'journalId' END;
 EXECUTE format('CREATE POLICY hr020_staff_read ON %I AS RESTRICTIVE FOR SELECT USING(current_user=''pusula_hr_report_executor'' OR public.hr020_legacy_visible(%I))',tbl,col);
 END LOOP;
END $$;
CREATE POLICY hr020_staff_read ON "FinanceAllocation" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_report_executor' OR public.hr020_legacy_visible("sourceJournalId"));
CREATE POLICY hr020_staff_read ON "FinanceFundMovement" AS RESTRICTIVE FOR SELECT USING(current_user='pusula_hr_report_executor' OR EXISTS(SELECT 1 FROM "FinanceOperation" o WHERE o.id="operationId"));
CREATE POLICY hr020_staff_read ON "AuditEvent" AS RESTRICTIVE FOR SELECT USING(action NOT LIKE 'finance.%' OR public.hr020_legacy_can() OR (nullif(current_setting('app.legal_entity_id',true),'') IS NOT NULL AND public.hr020_legacy_complete()));

REVOKE ALL ON FUNCTION hr020_command(jsonb),hr020_earning_class(),hr020_event_visible(uuid),hr020_journal_visible(uuid),hr020_employee_complete(uuid,text[]),hr020_legacy_can(),hr020_legacy_complete(),hr020_legacy_visible(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION hr020_fund_visible(uuid),hr020_fund_guard(),hr020_fund_integrity() FROM PUBLIC;
REVOKE ALL ON FUNCTION hr020_full_fund_scope() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hr020_full_fund_scope() TO pusula_runtime,pusula_hr_executor,pusula_finance_executor,pusula_hr_report_executor;
GRANT EXECUTE ON FUNCTION hr020_fund_visible(uuid) TO pusula_runtime,pusula_hr_executor,pusula_finance_executor,pusula_hr_report_executor;
GRANT EXECUTE ON FUNCTION hr020_fund_guard(),hr020_fund_integrity() TO pusula_hr_executor,pusula_finance_executor;
GRANT EXECUTE ON FUNCTION hr020_command(jsonb) TO pusula_runtime;
GRANT EXECUTE ON FUNCTION hr020_earning_class() TO pusula_hr_executor;
GRANT EXECUTE ON FUNCTION hr020_event_visible(uuid),hr020_journal_visible(uuid),hr020_employee_complete(uuid,text[]),hr020_legacy_can(),hr020_legacy_complete(),hr020_legacy_visible(uuid) TO pusula_runtime,pusula_finance_executor,pusula_hr_executor,pusula_people_executor,pusula_hr_report_executor;
GRANT CREATE ON SCHEMA public TO pusula_hr_report_executor;
ALTER FUNCTION hr020_event_visible(uuid) OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_journal_visible(uuid) OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_employee_complete(uuid,text[]) OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_legacy_complete() OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_legacy_visible(uuid) OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_fund_visible(uuid) OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_full_fund_scope() OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_fund_guard() OWNER TO pusula_hr_report_executor;
ALTER FUNCTION hr020_fund_integrity() OWNER TO pusula_hr_report_executor;
REVOKE CREATE ON SCHEMA public FROM pusula_hr_report_executor;
SET LOCAL ROLE pusula_hr020_role_creator;
REVOKE pusula_hr_report_executor FROM SESSION_USER;
RESET ROLE;
DROP ROLE pusula_hr020_role_creator;
COMMIT;
