ALTER TABLE "User" ADD CONSTRAINT "User_rank_range" CHECK ("rankId" BETWEEN 1 AND 12);
ALTER TABLE "User" ADD CONSTRAINT "User_status_valid" CHECK (status IN ('AKTIV', 'INAKTIV'));
ALTER TABLE "Member" ADD CONSTRAINT "Member_rank_range" CHECK (rank BETWEEN 1 AND 12);
ALTER TABLE "WeeklyContribution" ADD CONSTRAINT "Contribution_amounts_valid" CHECK (expected >= 0 AND received >= 0 AND received <= expected);
ALTER TABLE "WeeklyContribution" ADD CONSTRAINT "Contribution_week_valid" CHECK (week BETWEEN 1 AND 53 AND year BETWEEN 2020 AND 2200);
ALTER TABLE "WeeklyContribution" ADD CONSTRAINT "Contribution_status_valid" CHECK (status IN ('OFFEN', 'TEILWEISE', 'ERHALTEN', 'BEFREIT'));
ALTER TABLE "Sanction" ADD CONSTRAINT "Sanction_amount_valid" CHECK (amount >= 0);
ALTER TABLE "Agreement" ADD CONSTRAINT "Agreement_dates_valid" CHECK ("endsAt" IS NULL OR "startsAt" IS NULL OR "endsAt" >= "startsAt");

CREATE FUNCTION reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit events are immutable';
END;
$$;
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
