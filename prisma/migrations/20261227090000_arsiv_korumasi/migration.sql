-- Arşivlenen etkinliğin sonuç kayıtları değişmez. Uygulama zaten reddeder; bu tetikleyici son savunmadır:
-- yeni bir etkinlik, zamanlanmış iş ya da hatalı bir betik geçmişi sessizce bozamaz.
-- Bilerek dışarıda bırakılanlar: belgeler (iptal edilebilmeli), paylaşımlar (kaldırma talebi) ve roller (erişim geri alınabilmeli).
CREATE FUNCTION archive_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  r jsonb;
  owner uuid;
BEGIN
  -- UPDATE hem eski hem yeni sahibine bakar: kayıt arşive taşınamaz, arşivden de çıkarılamaz.
  FOREACH r IN ARRAY ARRAY[CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END] LOOP
    CONTINUE WHEN r IS NULL;
    owner := CASE TG_ARGV[0]
      WHEN 'event' THEN (r->>'eventId')::uuid
      WHEN 'training' THEN (SELECT "eventId" FROM "Training" WHERE "id" = (r->>'trainingId')::uuid)
      WHEN 'game' THEN (SELECT "eventId" FROM "Game" WHERE "id" = (r->>'gameId')::uuid)
      WHEN 'review' THEN (SELECT g."eventId" FROM "JuryReview" j JOIN "Game" g ON g."id" = j."gameId" WHERE j."id" = (r->>'reviewId')::uuid)
    END;
    IF EXISTS (SELECT 1 FROM "Event" WHERE "id" = owner AND "status" = 'ARCHIVED') THEN
      RAISE EXCEPTION 'Arşivlenen etkinliğin kaydı değiştirilemez (%).', TG_TABLE_NAME USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN COALESCE(NEW, OLD);
END $$;

-- Başvuruda güncelleme açık kalır: saklama süresi dolunca kişisel alanlar silinebilmelidir (KVKK).
CREATE TRIGGER "archive_guard" BEFORE INSERT OR DELETE ON "Application" FOR EACH ROW EXECUTE FUNCTION archive_guard('event');

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Selection', 'Training', 'Team', 'TeamMember', 'JamTheme', 'Game', 'GameResult', 'Award', 'Vote', 'Sponsor', 'BudgetCategory', 'BudgetEntry', 'Meal'] LOOP
    EXECUTE format('CREATE TRIGGER "archive_guard" BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION archive_guard(%L)', t, 'event');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['Attendance', 'TrainingStaff'] LOOP
    EXECUTE format('CREATE TRIGGER "archive_guard" BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION archive_guard(%L)', t, 'training');
  END LOOP;
  FOREACH t IN ARRAY ARRAY['GameVersion', 'JuryReview', 'AwardWinner'] LOOP
    EXECUTE format('CREATE TRIGGER "archive_guard" BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION archive_guard(%L)', t, 'game');
  END LOOP;
  EXECUTE 'CREATE TRIGGER "archive_guard" BEFORE INSERT OR UPDATE OR DELETE ON "JuryScore" FOR EACH ROW EXECUTE FUNCTION archive_guard(''review'')';
END $$;
