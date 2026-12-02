-- Buffalo species, and breeds become one catalog shared by every
-- organization (seeded here; users with edit rights can add to it).

BEGIN;

-- 1. New species: buffalo.
ALTER TABLE breeds  DROP CONSTRAINT breeds_species_check;
ALTER TABLE animals DROP CONSTRAINT animals_species_check;
ALTER TABLE breeds  ADD CONSTRAINT breeds_species_check
    CHECK (species IN ('cattle', 'buffalo', 'sheep', 'goat', 'pig', 'horse', 'other'));
ALTER TABLE animals ADD CONSTRAINT animals_species_check
    CHECK (species IN ('cattle', 'buffalo', 'sheep', 'goat', 'pig', 'horse', 'other'));

-- 2. Shared catalog: merge breeds that several organizations created with
--    the same name (keeping the oldest), then drop the organization scope.
UPDATE breeds SET name = btrim(name);
WITH ranked AS (
    SELECT id, first_value(id) OVER (
        PARTITION BY species, lower(name) ORDER BY created_at, id) AS keep
    FROM breeds)
UPDATE animals a SET breed_id = r.keep
FROM ranked r WHERE a.breed_id = r.id AND r.id <> r.keep;
WITH ranked AS (
    SELECT id, first_value(id) OVER (
        PARTITION BY species, lower(name) ORDER BY created_at, id) AS keep
    FROM breeds)
DELETE FROM breeds b USING ranked r WHERE b.id = r.id AND r.id <> r.keep;
ALTER TABLE breeds DROP COLUMN organization_id;
CREATE UNIQUE INDEX breeds_species_name_unique ON breeds (species, lower(name));

-- 3. Seed the catalog (existing names are kept as they are).
INSERT INTO breeds (species, name) VALUES
    ('cattle', 'Brahman'), ('cattle', 'Nelore'), ('cattle', 'Guzerat'),
    ('cattle', 'Gyr'), ('cattle', 'Senepol'), ('cattle', 'Romosinuano'),
    ('cattle', 'Criollo Limonero'), ('cattle', 'Holstein'),
    ('cattle', 'Pardo Suizo'), ('cattle', 'Jersey'), ('cattle', 'Carora'),
    ('cattle', 'Girolando'), ('cattle', 'Mestizo'),
    ('buffalo', 'Murrah'), ('buffalo', 'Mediterránea'),
    ('buffalo', 'Jafarabadi'), ('buffalo', 'Carabao'), ('buffalo', 'Mestizo'),
    ('sheep', 'West African'), ('sheep', 'Pelibuey'), ('sheep', 'Dorper'),
    ('sheep', 'Katahdin'), ('sheep', 'Mestizo'),
    ('goat', 'Nubia'), ('goat', 'Alpina'), ('goat', 'Saanen'), ('goat', 'Boer'),
    ('goat', 'Criolla'), ('goat', 'Mestizo'),
    ('pig', 'Yorkshire'), ('pig', 'Landrace'), ('pig', 'Duroc'),
    ('pig', 'Hampshire'), ('pig', 'Mestizo'),
    ('horse', 'Criollo'), ('horse', 'Cuarto de Milla'), ('horse', 'Paso Fino'),
    ('horse', 'Pura Sangre Inglés'), ('horse', 'Mestizo')
ON CONFLICT (species, lower(name)) DO NOTHING;

COMMIT;
