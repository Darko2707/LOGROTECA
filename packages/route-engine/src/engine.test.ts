import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateRoute } from './engine.js';
import type { ActivityNode } from './types.js';

const baseActivities: ActivityNode[] = [
  {
    id: 'act-1',
    title: 'Llegar a Goodsprings',
    description: 'Completar tutorial inicial',
    sequenceHint: 1,
    estimatedMinutes: 20,
    spoilerLevel: 'none',
    activityType: 'story',
    difficulty: 1,
    achievementIds: ['ach-1'],
    warnings: [],
  },
  {
    id: 'act-2',
    title: 'Decisión en Presa Hoover (Antes del punto de no retorno)',
    description: 'Guardar partida antes de elegir facción',
    sequenceHint: 2,
    estimatedMinutes: 45,
    spoilerLevel: 'major',
    activityType: 'missable',
    difficulty: 3,
    achievementIds: ['ach-2'],
    warnings: [
      {
        id: 'w-1',
        warningType: 'point_of_no_return',
        severity: 'critical',
        description: 'Elegir una facción bloquea los finales de las demás.',
        consequence: 'Requiere partida adicional si no guardas antes.',
      },
    ],
  },
  {
    id: 'act-3',
    title: 'Completar final RNC',
    description: 'Terminar la campaña con la RNC',
    sequenceHint: 3,
    estimatedMinutes: 60,
    spoilerLevel: 'major',
    activityType: 'story',
    difficulty: 3,
    requiresExtraPlaythrough: true,
    achievementIds: ['ach-3'],
    warnings: [],
  },
];

describe('generateRoute', () => {
  it('genera ruta respetando dependencias topológicas', () => {
    const result = generateRoute({
      activities: baseActivities,
      dependencies: [
        { activityId: 'act-2', prerequisiteActivityId: 'act-1', dependencyType: 'hard' },
        { activityId: 'act-3', prerequisiteActivityId: 'act-2', dependencyType: 'hard' },
      ],
      targetAchievementIds: ['ach-3'],
    });

    assert.equal(result.ok, true);
    assert.equal(result.steps.length, 3);
    assert.deepEqual(
      result.steps.map((s) => s.activity.id),
      ['act-1', 'act-2', 'act-3']
    );
    assert.ok(result.steps[1].warnings.length === 1);
    assert.ok(result.cost.totalMinutes === 125);
  });

  it('detecta ciclos en dependencias (RN-09)', () => {
    const result = generateRoute({
      activities: baseActivities,
      dependencies: [
        { activityId: 'act-2', prerequisiteActivityId: 'act-1', dependencyType: 'hard' },
        { activityId: 'act-1', prerequisiteActivityId: 'act-2', dependencyType: 'hard' },
      ],
      targetAchievementIds: ['ach-2'],
    });

    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('ciclo')));
  });

  it('detecta autorreferencia', () => {
    const result = generateRoute({
      activities: baseActivities,
      dependencies: [
        { activityId: 'act-1', prerequisiteActivityId: 'act-1', dependencyType: 'hard' },
      ],
      targetAchievementIds: ['ach-1'],
    });

    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('Autorreferencia')));
  });

  it('omite logros ya completados', () => {
    const result = generateRoute({
      activities: baseActivities,
      dependencies: [],
      targetAchievementIds: ['ach-1', 'ach-2'],
      completedAchievementIds: ['ach-1', 'ach-2'],
    });

    assert.equal(result.ok, true);
    assert.equal(result.steps.length, 0);
  });

  it('incluye nombres reales de logros en rationale y omite actividades ya completadas sin target explícito', () => {
    const result = generateRoute({
      activities: baseActivities,
      dependencies: [],
      targetAchievementIds: [],
      completedAchievementIds: ['ach-1'],
      achievementTitles: {
        'ach-2': 'Guardar antes de Presa Hoover',
        'ach-3': 'Final RNC',
      },
    });

    assert.equal(result.ok, true);
    assert.equal(result.steps.length, 2);
    assert.ok(result.steps[0].rationale.includes('Guardar antes de Presa Hoover'));
    assert.ok(result.steps[1].rationale.includes('Final RNC'));
  });

  it('omite prerrequisitos 100% completados y filtra substeps por logros pendientes', () => {
    const activitiesWithSubsteps: ActivityNode[] = [
      {
        ...baseActivities[0],
        substeps: [
          { id: 's1', instruction: 'Mapa: Goodsprings', achievementIds: [] },
          { id: 's2', instruction: 'Completar tutorial', achievementIds: ['ach-1'] },
        ],
      },
      {
        ...baseActivities[1],
        achievementIds: ['ach-2', 'ach-extra'],
        substeps: [
          { id: 's3', instruction: 'Mapa: Presa Hoover', achievementIds: [] },
          { id: 's4', instruction: 'Guardar antes de elegir facción', achievementIds: ['ach-2'] },
          { id: 's5', instruction: 'Logro extra opcional', achievementIds: ['ach-extra'] },
        ],
      },
    ];

    const result = generateRoute({
      activities: activitiesWithSubsteps,
      dependencies: [
        { activityId: 'act-2', prerequisiteActivityId: 'act-1', dependencyType: 'hard' },
      ],
      targetAchievementIds: [],
      completedAchievementIds: ['ach-1', 'ach-extra'],
    });

    assert.equal(result.ok, true);
    // act-1 está 100% completada aunque sea prerrequisito de act-2 -> se omite
    assert.equal(result.steps.length, 1);
    assert.equal(result.steps[0].activity.id, 'act-2');
    // Solo debe incluir Mapa + instrucción de ach-2 (no ach-extra)
    assert.deepEqual(result.steps[0].actionableSteps, [
      'Mapa: Presa Hoover',
      'Guardar antes de elegir facción',
    ]);
  });
});
