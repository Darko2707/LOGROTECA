import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db.ts';
import { buildApp } from './server.ts';

describe('Logroteca API', async () => {
  const db = createDatabase(':memory:');
  const app = await buildApp({ db });

  it('CA-01: visitante busca un juego piloto en el catálogo', async () => {
    const res = await app.inject({ method: 'GET', url: '/games?q=Fallout' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.games.length, 1);
    assert.equal(body.games[0].title, 'Fallout: New Vegas');
  });

  it('CA-02 y CA-04: usuario se registra, añade juego sin duplicar y marca progreso manual', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'Tester', email: 'tester@logroteca.dev', password: 'Password123!' },
    });
    assert.equal(reg.statusCode, 201);
    const { token } = reg.json();

    const add1 = await app.inject({
      method: 'POST',
      url: '/me/library/game-re2',
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'playing' },
    });
    assert.equal(add1.statusCode, 201);

    const add2 = await app.inject({
      method: 'POST',
      url: '/me/library/game-re2',
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'playing' },
    });
    assert.equal(add2.statusCode, 200);
    assert.equal(add2.json().deduplicated, true);

    const prog = await app.inject({
      method: 'PUT',
      url: '/me/achievements/ach-re2-NEW_ACHIEVEMENT_1_1',
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'unlocked' },
    });
    assert.equal(prog.statusCode, 200);
    assert.equal(prog.json().source, 'manual');
  });

  it('CA-10 y CA-12: genera ruta personalizada y actualiza estado de paso', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'jugador@logroteca.dev', password: 'Logroteca2026!' },
    });
    const { token } = login.json();

    const routeRes = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        gameId: 'game-fnv',
        targetAchievementIds: ['ach-fnv-A40'],
        avoidSpoilers: true,
      },
    });
    assert.equal(routeRes.statusCode, 200);
    const routeBody = routeRes.json();
    assert.equal(routeBody.ok, true);
    assert.ok(routeBody.savedRouteId);
    assert.ok(routeBody.steps.length >= 3);

    const detail = await app.inject({
      method: 'GET',
      url: `/me/routes/${routeBody.savedRouteId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(detail.statusCode, 200);
    const firstStepId = detail.json().steps[0].id;

    const patch = await app.inject({
      method: 'PATCH',
      url: `/me/routes/${routeBody.savedRouteId}/steps/${firstStepId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'completed' },
    });
    assert.equal(patch.statusCode, 200);
    assert.equal(patch.json().status, 'completed');
  });

  it('CA-13 y CA-14: aporte comunitario queda pendiente y moderador lo aprueba', async () => {
    const collabLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'colaborador@logroteca.dev', password: 'Colaborador2026!' },
    });
    const collabToken = collabLogin.json().token;

    const contribRes = await app.inject({
      method: 'POST',
      url: '/contributions',
      headers: { authorization: `Bearer ${collabToken}` },
      payload: {
        guideId: 'guide-re2-1',
        contributionType: 'correction',
        proposedContent: { note: 'Agregar recordatorio de Mr. Raccoon en el autobús.' },
      },
    });
    assert.equal(contribRes.statusCode, 201);
    assert.equal(contribRes.json().status, 'pending');
    const contribId = contribRes.json().id;

    const modLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'moderador@logroteca.dev', password: 'Moderador2026!' },
    });
    const modToken = modLogin.json().token;

    const modRes = await app.inject({
      method: 'POST',
      url: `/contributions/${contribId}/moderate`,
      headers: { authorization: `Bearer ${modToken}` },
      payload: { action: 'approve', reason: 'Verificado con captura de ubicación.' },
    });
    assert.equal(modRes.statusCode, 200);
    assert.equal(modRes.json().status, 'approved');
  });

  it('RNF-03: respeta permisos por rol y aislamiento de recursos privados', async () => {
    const playerLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'jugador@logroteca.dev', password: 'Logroteca2026!' },
    });
    const playerToken = playerLogin.json().token;

    const collabLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'colaborador@logroteca.dev', password: 'Colaborador2026!' },
    });
    const collabToken = collabLogin.json().token;

    // Sin token -> 401
    const unauth = await app.inject({ method: 'GET', url: '/me/library' });
    assert.equal(unauth.statusCode, 401);

    // Jugador y colaborador no pueden moderar ni ver reportes -> 403
    const forbiddenMod = await app.inject({
      method: 'POST',
      url: '/contributions/contrib-demo-1/moderate',
      headers: { authorization: `Bearer ${collabToken}` },
      payload: { action: 'approve', reason: 'Intento sin rol' },
    });
    assert.equal(forbiddenMod.statusCode, 403);

    const forbiddenReports = await app.inject({
      method: 'GET',
      url: '/reports',
      headers: { authorization: `Bearer ${playerToken}` },
    });
    assert.equal(forbiddenReports.statusCode, 403);

    // Aislamiento: colaborador no puede ver rutas del jugador demo
    const routesRes = await app.inject({
      method: 'GET',
      url: '/me/routes',
      headers: { authorization: `Bearer ${playerToken}` },
    });
    const routeId = routesRes.json().routes[0].id;

    const otherRoute = await app.inject({
      method: 'GET',
      url: `/me/routes/${routeId}`,
      headers: { authorization: `Bearer ${collabToken}` },
    });
    assert.equal(otherRoute.statusCode, 404);
  });

  it('RN-04: vinculación Steam y sincronización sin sobrescribir progreso manual', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'SteamTester', email: 'steamtest@logroteca.dev', password: 'Password123!' },
    });
    const { token } = reg.json();

    // Marcar manualmente un logro como pendiente (locked)
    await app.inject({
      method: 'PUT',
      url: '/me/achievements/ach-fnv-A32',
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'locked' },
    });

    const linkRes = await app.inject({
      method: 'POST',
      url: '/me/steam/link',
      headers: { authorization: `Bearer ${token}` },
      payload: { steamId: '76561198000000001' },
    });
    assert.equal(linkRes.statusCode, 200);

    // Sincronizar con un logro manual (A32) y uno nuevo (A31)
    const syncRes = await app.inject({
      method: 'POST',
      url: '/me/steam/sync',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        gameId: 'game-fnv',
        unlockedApiNames: ['A31', 'A32'],
      },
    });
    assert.equal(syncRes.statusCode, 200);
    const body = syncRes.json();
    assert.equal(body.importedCount, 1);
    assert.equal(body.discrepancies.length, 1);
  });

  it('Anexo B: valida conteos reales de logros, ausencia de prefijos de prueba y DLCs sin AppIDs ficticios', async () => {
    const counts = db
      .prepare(
        `SELECT g.steam_app_id, COUNT(a.id) as cnt
         FROM games g LEFT JOIN achievements a ON a.game_id = g.id
         GROUP BY g.id`
      )
      .all() as Array<{ steam_app_id: number; cnt: number }>;

    const countMap = new Map(counts.map((c) => [c.steam_app_id, c.cnt]));
    assert.equal(countMap.get(22380), 75);
    assert.equal(countMap.get(883710), 44);
    assert.equal(countMap.get(729040), 80);
    assert.equal(countMap.get(2399830), 32);

    const fakeAchs = db
      .prepare(
        `SELECT api_name FROM achievements
         WHERE api_name LIKE 'FNV_%' OR api_name LIKE 'RE2_%' OR api_name LIKE 'BL_%' OR api_name LIKE 'ARK_%'`
      )
      .all();
    assert.equal(fakeAchs.length, 0);

    const fakeDlcs = db
      .prepare(
        `SELECT id, steam_app_id FROM game_dlc
         WHERE steam_app_id IN (729041, 729042, 729043, 729044, 920560)`
      )
      .all();
    assert.equal(fakeDlcs.length, 0);

    // Verificar rutas sin ciclos en RE2, ARK y Borderlands (12 actividades cubriendo los 80 logros)
    for (const gameId of ['game-re2', 'game-ark', 'game-bl1']) {
      const res = await app.inject({
        method: 'POST',
        url: '/routes/generate',
        payload: { gameId, save: false },
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().ok, true);
      if (gameId === 'game-bl1') {
        const steps = res.json().steps as Array<{ rationale: string }>;
        assert.equal(steps.length, 12);
        assert.ok(steps.some((s) => s.rationale.includes('Pagado en Fyrestone')));
      } else {
        assert.ok(
          res.json().steps.length >= 3,
          `${gameId} devolvió ${res.json().steps.length} pasos`
        );
      }
    }
  });

  it('Borderlands omite actividades cuyos logros ya fueron desbloqueados por el usuario', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'DarkoTest', email: 'darkotest@logroteca.dev', password: 'Password123!' },
    });
    const { token } = reg.json();

    // Desbloquear Bucherax el Invencible (Achievement_64), único logro de act-bl-11
    await app.inject({
      method: 'PUT',
      url: '/me/achievements/ach-bl1-Achievement_64',
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'unlocked' },
    });

    const routeRes = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${token}` },
      payload: { gameId: 'game-bl1', save: false },
    });
    assert.equal(routeRes.statusCode, 200);
    const steps = routeRes.json().steps as Array<{ activity: { id: string } }>;
    assert.equal(steps.length, 11);
    assert.ok(!steps.some((s) => s.activity.id === 'act-bl-11'));
  });

  it('DELETE /routes/:id valida propiedad (RNF-03) y elimina ruta con sus pasos', async () => {
    const ownerReg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'OwnerRoute', email: 'owner@logroteca.dev', password: 'Password123!' },
    });
    const ownerToken = ownerReg.json().token;

    const otherReg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'OtherRoute', email: 'other@logroteca.dev', password: 'Password123!' },
    });
    const otherToken = otherReg.json().token;

    const gen = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { gameId: 'game-bl1', save: true },
    });
    assert.equal(gen.statusCode, 200);
    const routeId = gen.json().savedRouteId as string;
    assert.ok(routeId);

    // Otro usuario no puede borrar la ruta ajena -> 403
    const forbiddenDel = await app.inject({
      method: 'DELETE',
      url: `/routes/${routeId}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    assert.equal(forbiddenDel.statusCode, 403);

    // El dueño sí puede borrarla -> 200 y desaparece de /me/routes
    const okDel = await app.inject({
      method: 'DELETE',
      url: `/routes/${routeId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(okDel.statusCode, 200);
    assert.equal(okDel.json().ok, true);

    const checkGet = await app.inject({
      method: 'GET',
      url: `/me/routes/${routeId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(checkGet.statusCode, 404);
  });

  it('Borderlands filtra sub-instrucciones solo a logros pendientes y omite prerrequisitos 100% completados', async () => {
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'FilterUser', email: 'filter@logroteca.dev', password: 'Password123!' },
    });
    const { token } = reg.json();

    // Completar 100% de act-bl-1 (1, 2, 7, 14, 15, 19, 20, 21) y parcial de act-bl-7 (33, 34, 35, 36, 40)
    const completed = [1, 2, 7, 14, 15, 19, 20, 21, 33, 34, 35, 36, 40];
    for (const n of completed) {
      await app.inject({
        method: 'PUT',
        url: `/me/achievements/ach-bl1-Achievement_${n}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status: 'unlocked' },
      });
    }

    const gen = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${token}` },
      payload: { gameId: 'game-bl1', save: true },
    });
    assert.equal(gen.statusCode, 200);
    const body = gen.json();
    const steps = body.steps as Array<{
      activity: { id: string };
      actionableSteps: string[];
    }>;

    // act-bl-1 completada al 100% no debe aparecer aunque sea prerrequisito de act-bl-2
    assert.ok(!steps.some((s) => s.activity.id === 'act-bl-1'));

    // act-bl-7 solo debe incluir Mapa + instrucciones de 32 (Palestra) y 37 (dos amigos), sin Duelicioso ni Curandero
    const coopStep = steps.find((s) => s.activity.id === 'act-bl-7');
    assert.ok(coopStep);
    assert.equal(coopStep.actionableSteps.length, 3);
    assert.ok(coopStep.actionableSteps[0].startsWith('Mapa:'));
    assert.ok(coopStep.actionableSteps.some((l) => l.includes('MÁS ALLÁ de la Cúpula del Trueno')));
    assert.ok(coopStep.actionableSteps.some((l) => l.includes('Y se lo dirán a dos amigos')));
    assert.ok(!coopStep.actionableSteps.some((l) => l.includes('Duelicioso')));
    assert.ok(!coopStep.actionableSteps.some((l) => l.includes('Curandero colectivo')));

    // Verificar que al consultar la ruta guardada también devuelve las mismas actionableSteps filtradas
    const saved = await app.inject({
      method: 'GET',
      url: `/me/routes/${body.savedRouteId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(saved.statusCode, 200);
    const savedCoop = (saved.json().steps as Array<{ activity_id: string; actionableSteps: string[] }>).find(
      (s) => s.activity_id === 'act-bl-7'
    );
    assert.deepEqual(savedCoop?.actionableSteps, coopStep.actionableSteps);
  });

  it('FNV, RE2 y ARK tienen substeps con Mapa:, cobertura completa y filtrado por logros pendientes', async () => {
    // Verificar que todas las actividades de los 4 juegos piloto tienen substeps y encabezado Mapa:
    const acts = db.prepare('SELECT id, guide_version_id FROM activities').all() as Array<{
      id: string;
      guide_version_id: string;
    }>;
    const validAchIds = new Set(
      (db.prepare('SELECT id FROM achievements').all() as Array<{ id: string }>).map((a) => a.id)
    );

    for (const act of acts) {
      const subs = db
        .prepare('SELECT instruction, achievement_ids FROM activity_substeps WHERE activity_id = ? ORDER BY step_order ASC')
        .all(act.id) as Array<{ instruction: string; achievement_ids: string }>;
      assert.ok(subs.length >= 2, `Actividad ${act.id} debe tener al menos 2 substeps`);
      assert.ok(subs[0].instruction.startsWith('Mapa:'), `Actividad ${act.id} debe iniciar con Mapa:`);
      assert.deepEqual(JSON.parse(subs[0].achievement_ids), []);
      for (const s of subs) {
        for (const aid of JSON.parse(s.achievement_ids) as string[]) {
          assert.ok(validAchIds.has(aid), `achievement_id inexistente ${aid} en ${act.id}`);
        }
      }
    }

    // Probar filtrado de substeps y omisión de prerrequisitos completados en FNV, RE2 y ARK
    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { username: 'PilotFilter', email: 'pilotfilter@logroteca.dev', password: 'Password123!' },
    });
    const { token } = reg.json();

    // FNV: completar 100% de act-fnv-1 (A01, A04, A08, A30, A31, A32) -> debe omitirse
    for (const api of ['A01', 'A04', 'A08', 'A30', 'A31', 'A32']) {
      await app.inject({
        method: 'PUT',
        url: `/me/achievements/ach-fnv-${api}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status: 'unlocked' },
      });
    }
    const fnvRes = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${token}` },
      payload: { gameId: 'game-fnv', save: false },
    });
    assert.equal(fnvRes.statusCode, 200);
    assert.equal(fnvRes.json().ok, true);
    const fnvSteps = fnvRes.json().steps as Array<{ activity: { id: string } }>;
    assert.ok(!fnvSteps.some((s) => s.activity.id === 'act-fnv-1'));
    assert.equal(fnvSteps.length, 11);

    // RE2: en act-re2-7 completar Frugal (38) y Pasito a pasito (40), dejar pendiente Minimalista (39)
    for (const api of ['NEW_ACHIEVEMENT_1_38', 'NEW_ACHIEVEMENT_1_40']) {
      await app.inject({
        method: 'PUT',
        url: `/me/achievements/ach-re2-${api}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status: 'unlocked' },
      });
    }
    const re2Res = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${token}` },
      payload: { gameId: 'game-re2', save: false },
    });
    assert.equal(re2Res.statusCode, 200);
    assert.equal(re2Res.json().ok, true);
    const re2Step7 = (
      re2Res.json().steps as Array<{ activity: { id: string; title: string }; actionableSteps: string[] }>
    ).find((s) => s.activity.title.includes('Frugal'));
    assert.ok(re2Step7);
    assert.equal(re2Step7.actionableSteps.length, 2);
    assert.ok(re2Step7.actionableSteps.some((l) => l.includes('Minimalista')));
    assert.ok(!re2Step7.actionableSteps.some((l) => l.includes('Frugal')));

    // ARK: completar 100% de act-ark-1 (ACHIEVEMENT_8, 9, 10, 18) -> debe omitirse
    for (const api of ['ACHIEVEMENT_8', 'ACHIEVEMENT_9', 'ACHIEVEMENT_10', 'ACHIEVEMENT_18']) {
      await app.inject({
        method: 'PUT',
        url: `/me/achievements/ach-ark-${api}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { status: 'unlocked' },
      });
    }
    const arkRes = await app.inject({
      method: 'POST',
      url: '/routes/generate',
      headers: { authorization: `Bearer ${token}` },
      payload: { gameId: 'game-ark', save: false },
    });
    assert.equal(arkRes.statusCode, 200);
    assert.equal(arkRes.json().ok, true);
    const arkSteps = arkRes.json().steps as Array<{ activity: { id: string } }>;
    assert.ok(!arkSteps.some((s) => s.activity.id === 'act-ark-1'));
    assert.equal(arkSteps.length, 6);
  });
});
