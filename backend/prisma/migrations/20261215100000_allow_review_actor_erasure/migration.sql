CREATE OR REPLACE FUNCTION reject_review_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'FoodReviewAudit' AND TG_OP = 'UPDATE' THEN
    -- The account FK can erase attribution while preserving the audit event.
    IF pg_trigger_depth() > 1
      AND OLD."actorId" IS NOT NULL
      AND NEW."actorId" IS NULL
      AND (to_jsonb(OLD) - 'actorId') = (to_jsonb(NEW) - 'actorId')
      AND NOT EXISTS (SELECT 1 FROM "User" WHERE id = OLD."actorId")
    THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Review revisions and audit events are append-only' USING ERRCODE = '23514';
END;
$$;
