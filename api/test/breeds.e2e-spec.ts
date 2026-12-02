import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/app.setup';
import { PrismaService } from './../src/prisma/prisma.service';
import {
  cleanupOrgs,
  createOrgWithOwner,
  loginAgent,
  TestAgent,
} from './helpers';

interface Breed {
  id: string;
  species: string;
  name: string;
}

interface BreedList {
  data: Breed[];
  total: number;
}

describe('Breeds (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const organizationIds: string[] = [];
  const createdBreedIds: string[] = [];
  let agentA: TestAgent;
  let agentB: TestAgent;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    organizationIds.push(await createOrgWithOwner(prisma, 'breeds-A'));
    organizationIds.push(await createOrgWithOwner(prisma, 'breeds-B'));
    ({ agent: agentA } = await loginAgent(app, prisma, organizationIds[0]));
    ({ agent: agentB } = await loginAgent(app, prisma, organizationIds[1]));
  });

  afterAll(async () => {
    await prisma.breeds.deleteMany({ where: { id: { in: createdBreedIds } } });
    await cleanupOrgs(prisma, organizationIds);
    await app.close();
  });

  it('requires a session', () => {
    return request(app.getHttpServer()).get('/api/v1/breeds').expect(401);
  });

  it('rejects an unknown species with 422', async () => {
    await agentA
      .post('/api/v1/breeds')
      .send({ species: 'dragon', name: 'Fire' })
      .expect(422);
  });

  it('serves the seeded catalog, filtered by species', async () => {
    const buffalo = await agentA
      .get('/api/v1/breeds?species=buffalo&limit=100')
      .expect(200);
    const names = (buffalo.body as BreedList).data.map((breed) => breed.name);
    expect(names).toEqual(expect.arrayContaining(['Murrah', 'Mestizo']));
    expect(
      (buffalo.body as BreedList).data.every((b) => b.species === 'buffalo'),
    ).toBe(true);
  });

  it('shares new breeds with every organization and rejects duplicates', async () => {
    const name = `E2E Breed ${Date.now()}`;
    const created = await agentA
      .post('/api/v1/breeds')
      .send({ species: 'cattle', name: `  ${name} ` })
      .expect(201);
    createdBreedIds.push((created.body as Breed).id);
    expect((created.body as Breed).name).toBe(name);

    // Same name and species, in any letter case and from any organization.
    await agentB
      .post('/api/v1/breeds')
      .send({ species: 'cattle', name: name.toUpperCase() })
      .expect(409);

    // Same name, different species: fine.
    const goat = await agentB
      .post('/api/v1/breeds')
      .send({ species: 'goat', name })
      .expect(201);
    createdBreedIds.push((goat.body as Breed).id);

    const seenByB = await agentB
      .get('/api/v1/breeds?species=cattle&limit=100')
      .expect(200);
    expect(
      (seenByB.body as BreedList).data.map((breed) => breed.name),
    ).toContain(name);
  });
});
