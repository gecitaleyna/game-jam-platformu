-- Kişi veya etkinlik bütünüyle silinirken ayrılma kaydı yazılmaz; bağlanacağı satır artık yoktur.
CREATE OR REPLACE FUNCTION leave_team() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  SELECT t."number" INTO n FROM "TeamMember" m JOIN "Team" t ON t."id" = m."teamId" WHERE m."userId" = OLD."userId" AND m."eventId" = OLD."eventId";
  IF FOUND THEN
    DELETE FROM "TeamMember" WHERE "userId" = OLD."userId" AND "eventId" = OLD."eventId";
    INSERT INTO "TeamChange" ("id", "eventId", "userId", "fromNumber", "reason")
      SELECT gen_random_uuid(), e."id", u."id", n, 'Etkinlikten ayrıldı.' FROM "Event" e, "User" u WHERE e."id" = OLD."eventId" AND u."id" = OLD."userId";
  END IF;
  RETURN OLD;
END $$;
