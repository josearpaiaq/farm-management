// Seeds a demo organization with fake but plausible data (farms, a Brahman
// beef herd, dairy cows and buffaloes with parents, weights, health events
// and notes) to try the app without touching real data. Organizations are
// isolated, so it is safe to run against production.
//
// Run with: DEMO_PASSWORD=... pnpm seed:demo [--reset]
// Idempotent: does nothing if the demo owner exists, unless --reset is given,
// which deletes the demo organization and seeds it again.
import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { expand } from 'dotenv-expand';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';

expand(config());

const DAY = 24 * 60 * 60 * 1000;

// Small deterministic PRNG so every run produces the same herd.
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(20261127);
const between = (min: number, max: number) => min + random() * (max - min);
const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];

const daysAgo = (days: number) => {
  const date = new Date(Date.now() - days * DAY);
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
};

interface Group {
  prefix: string;
  species: 'cattle' | 'buffalo';
  breeds: string[];
  farm: number;
  cows: number;
  calves: number;
  cowKg: number;
  bullKg: number;
  dairy: boolean;
}

const GROUPS: Group[] = [
  {
    prefix: 'BR',
    species: 'cattle',
    breeds: ['Brahman'],
    farm: 0,
    cows: 10,
    calves: 6,
    cowKg: 470,
    bullKg: 850,
    dairy: false,
  },
  {
    prefix: 'LE',
    species: 'cattle',
    breeds: ['Holstein', 'Carora', 'Girolando', 'Mestizo'],
    farm: 1,
    cows: 8,
    calves: 4,
    cowKg: 520,
    bullKg: 800,
    dairy: true,
  },
  {
    prefix: 'BU',
    species: 'buffalo',
    breeds: ['Murrah', 'Mestizo'],
    farm: 1,
    cows: 7,
    calves: 4,
    cowKg: 550,
    bullKg: 750,
    dairy: true,
  },
];

const NOTES = [
  'Buena madre, cría bien a sus becerros.',
  'Revisar casco trasero izquierdo en el próximo trabajo de corral.',
  'Comprada en la feria de Guanare.',
  'Temperamento nervioso; manejar con calma en la manga.',
  'Parto sin complicaciones.',
];

interface AnimalRow {
  id: string;
  organization_id: string;
  farm_id: string;
  species: string;
  sex: string;
  breed_id: string;
  birth_date: Date;
  status: string;
  sire_id?: string;
  dam_id?: string;
}

async function main(): Promise<void> {
  const email = (process.env.DEMO_EMAIL ?? 'demo@corozo.online').toLowerCase();
  const password = process.env.DEMO_PASSWORD;
  const reset = process.argv.includes('--reset');
  if (!password || password.length < 8) {
    throw new Error('DEMO_PASSWORD (8+ characters) is required');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });

  try {
    const existing = await prisma.users.findFirst({ where: { email } });
    if (existing && !reset) {
      console.log(`Demo ${email} already exists; use --reset to recreate it.`);
      return;
    }
    if (existing) await deleteOrganization(prisma, existing.organization_id);

    const breeds = await prisma.breeds.findMany({
      where: { deleted_at: null },
    });
    const breedId = (species: string, name: string) => {
      const breed = breeds.find(
        (b) => b.species === species && b.name === name,
      );
      if (!breed)
        throw new Error(`Breed ${species}/${name} missing from catalog`);
      return breed.id;
    };

    const organization = await prisma.organizations.create({
      data: { name: 'Finca Demo' },
    });
    const orgId = organization.id;
    await prisma.users.create({
      data: {
        organization_id: orgId,
        role_id: 1, // owner
        email,
        password_hash: await argon2.hash(password, { type: argon2.argon2id }),
        first_name: 'Usuario',
        last_name: 'Demo',
        email_verified_at: new Date(),
      },
    });

    const farmIds: string[] = [];
    for (const [name, location] of [
      ['Hato La Demo', 'Guanare, Portuguesa'],
      ['Finca El Samán', 'Turén, Portuguesa'],
    ]) {
      const farm = await prisma.farms.create({
        data: { organization_id: orgId, name, location },
      });
      farmIds.push(farm.id);
    }

    const adults: AnimalRow[] = [];
    const calves: AnimalRow[] = [];
    const tags = new Map<string, string>();
    const groupOf = new Map<string, Group>();

    for (const group of GROUPS) {
      const base = {
        organization_id: orgId,
        farm_id: farmIds[group.farm],
        species: group.species,
        status: 'active',
      };
      const bull: AnimalRow = {
        ...base,
        id: randomUUID(),
        sex: 'male',
        breed_id: breedId(group.species, group.breeds[0]),
        birth_date: daysAgo(between(5, 7) * 365),
      };
      adults.push(bull);
      tags.set(bull.id, `${group.prefix}-T01`);
      groupOf.set(bull.id, group);

      const cows: AnimalRow[] = [];
      for (let i = 1; i <= group.cows; i++) {
        const cow: AnimalRow = {
          ...base,
          id: randomUUID(),
          sex: 'female',
          breed_id: breedId(group.species, pick(group.breeds)),
          birth_date: daysAgo(between(3, 9) * 365),
        };
        cows.push(cow);
        tags.set(cow.id, `${group.prefix}-${String(i).padStart(3, '0')}`);
        groupOf.set(cow.id, group);
      }
      // A little history: one sold, and one lost in the beef herd.
      cows[cows.length - 1].status = 'sold';
      if (!group.dairy) cows[cows.length - 2].status = 'dead';
      adults.push(...cows);

      for (let i = 1; i <= group.calves; i++) {
        const dam = cows[i - 1];
        const calf: AnimalRow = {
          ...base,
          id: randomUUID(),
          sex: random() < 0.5 ? 'male' : 'female',
          // Crosses are recorded as Mestizo; purebred dams pass on theirs.
          breed_id: dam.breed_id,
          birth_date: daysAgo(between(60, 700)),
          sire_id: bull.id,
          dam_id: dam.id,
        };
        calves.push(calf);
        tags.set(calf.id, `${group.prefix}-${String(100 + i)}`);
        groupOf.set(calf.id, group);
      }
    }

    // Parents first, so sire_id and dam_id point at existing rows.
    await prisma.animals.createMany({ data: adults });
    await prisma.animals.createMany({ data: calves });
    const all = [...adults, ...calves];

    await prisma.animal_identifiers.createMany({
      data: all.map((animal) => ({
        organization_id: orgId,
        animal_id: animal.id,
        id_type: 'tag',
        value: tags.get(animal.id)!,
        is_primary: true,
      })),
    });

    // Weighed every few months; calves follow a growth curve.
    const weights = all.flatMap((animal) => {
      const group = groupOf.get(animal.id)!;
      const ageDays = (Date.now() - animal.birth_date.getTime()) / DAY;
      const adultKg =
        animal.sex === 'male' && !animal.dam_id ? group.bullKg : group.cowKg;
      return [360, 180, 30]
        .filter((ago) => ago < ageDays - 30)
        .map((ago) => {
          const ageThen = ageDays - ago;
          const kg =
            Math.min(adultKg, 35 + ageThen * 0.65) * between(0.93, 1.07);
          return {
            animal_id: animal.id,
            weight_kg: Math.round(kg * 10) / 10,
            recorded_on: daysAgo(ago),
          };
        });
    });
    await prisma.weight_records.createMany({ data: weights });

    const active = all.filter((animal) => animal.status === 'active');
    const health = active.flatMap((animal) => {
      const group = groupOf.get(animal.id)!;
      const events: Prisma.health_eventsCreateManyInput[] = [
        {
          animal_id: animal.id,
          event_type: 'vaccination',
          occurred_on: daysAgo(120),
          product: 'Vacuna contra fiebre aftosa',
          description: 'Ciclo nacional de vacunación.',
        },
        {
          animal_id: animal.id,
          event_type: 'deworming',
          occurred_on: daysAgo(20),
          product: 'Ivermectina 1%',
          withdrawal_until: daysAgo(20 - 35),
        },
      ];
      if (
        group.dairy &&
        animal.sex === 'female' &&
        !animal.dam_id &&
        random() < 0.3
      ) {
        events.push({
          animal_id: animal.id,
          event_type: 'treatment',
          occurred_on: daysAgo(5),
          product: 'Oxitetraciclina',
          description: 'Mastitis clínica en un cuarto. Descartar la leche.',
          withdrawal_until: daysAgo(5 - 7),
        });
      }
      return events;
    });
    await prisma.health_events.createMany({ data: health });

    await prisma.notes.createMany({
      data: active
        .filter(() => random() < 0.25)
        .map((animal) => ({ animal_id: animal.id, body: pick(NOTES) })),
    });

    console.log(
      `Seeded "Finca Demo" (${all.length} animals) with owner ${email}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

// Removes an organization and everything in it, children first.
async function deleteOrganization(prisma: PrismaClient, orgId: string) {
  const inOrg = { organization_id: orgId };
  const ofAnimals = { animals: inOrg };
  await prisma.$transaction([
    prisma.notes.deleteMany({ where: ofAnimals }),
    prisma.health_events.deleteMany({ where: ofAnimals }),
    prisma.weight_records.deleteMany({ where: ofAnimals }),
    prisma.breeding_events.deleteMany({
      where: { animals_breeding_events_animal_idToanimals: inOrg },
    }),
    prisma.movements.deleteMany({ where: ofAnimals }),
    prisma.production_records.deleteMany({ where: { farms: inOrg } }),
    prisma.import_row_results.deleteMany({ where: { import_jobs: inOrg } }),
    prisma.animal_identifiers.deleteMany({ where: inOrg }),
    prisma.animals.deleteMany({ where: inOrg }),
    prisma.import_jobs.deleteMany({ where: inOrg }),
    prisma.farms.deleteMany({ where: inOrg }),
    prisma.users.deleteMany({ where: inOrg }), // cascades codes and tokens
    prisma.organizations.delete({ where: { id: orgId } }),
  ]);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
