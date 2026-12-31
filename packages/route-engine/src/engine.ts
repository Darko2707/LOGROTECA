import type {
  ActivityDependencyEdge,
  ActivityNode,
  CostBreakdown,
  OptimizerWeights,
  RouteGenerationInput,
  RouteGenerationResult,
  RouteStepOutput,
  SpoilerLevel,
} from './types.js';

export const DEFAULT_OPTIMIZER_WEIGHTS: OptimizerWeights = {
  time: 1.0,
  playthroughs: 30.0,
  repetition: 10.0,
  spoilers: 15.0,
  difficulty: 5.0,
};

const SPOILER_SCORE: Record<SpoilerLevel, number> = {
  none: 0,
  mild: 1,
  major: 3,
};

function mergeWeights(partial?: Partial<OptimizerWeights>, avoidSpoilers?: boolean): OptimizerWeights {
  const merged: OptimizerWeights = {
    time: partial?.time ?? DEFAULT_OPTIMIZER_WEIGHTS.time,
    playthroughs: partial?.playthroughs ?? DEFAULT_OPTIMIZER_WEIGHTS.playthroughs,
    repetition: partial?.repetition ?? DEFAULT_OPTIMIZER_WEIGHTS.repetition,
    spoilers: partial?.spoilers ?? DEFAULT_OPTIMIZER_WEIGHTS.spoilers,
    difficulty: partial?.difficulty ?? DEFAULT_OPTIMIZER_WEIGHTS.difficulty,
  };
  if (avoidSpoilers) {
    merged.spoilers = Math.max(merged.spoilers, 40);
  }
  return merged;
}

function computeActivityStepCost(activity: ActivityNode, weights: OptimizerWeights): number {
  const minutes = Math.max(0, activity.estimatedMinutes);
  const playthrough = activity.requiresExtraPlaythrough ? 1 : 0;
  const repeat = activity.isRepeatable ? 1 : 0;
  const spoiler = SPOILER_SCORE[activity.spoilerLevel] ?? 0;
  const difficulty = activity.difficulty ?? 2;

  return (
    weights.time * (minutes / 10) +
    weights.playthroughs * playthrough +
    weights.repetition * repeat +
    weights.spoilers * spoiler +
    weights.difficulty * difficulty
  );
}

function buildRationale(
  activity: ActivityNode,
  prereqTitles: string[],
  unlocksIds: string[],
  achievementTitles: Record<string, string>,
  weights: OptimizerWeights
): string {
  const parts: string[] = [];

  if (prereqTitles.length > 0) {
    parts.push(`Requiere completar antes: ${prereqTitles.join(', ')}.`);
  } else {
    parts.push('Disponible desde el inicio sin prerrequisitos bloqueantes.');
  }

  const hasMissable = activity.warnings.some(
    (w) => w.warningType === 'missable' || w.warningType === 'point_of_no_return'
  );
  if (hasMissable) {
    parts.push('Priorizada por contener advertencia de logro perdible o punto de no retorno.');
  }

  if (unlocksIds.length > 0) {
    const names = unlocksIds.map((id) => `"${achievementTitles[id] ?? id}"`);
    const preview = names.slice(0, 4).join(', ');
    const extra = names.length > 4 ? ` y ${names.length - 4} más` : '';
    parts.push(`Contribuye a ${unlocksIds.length} logro(s) pendiente(s): ${preview}${extra}.`);
  }

  if (weights.time >= 2 && activity.estimatedMinutes <= 30) {
    parts.push(`Paso rápido (~${activity.estimatedMinutes} min) acorde a tu prioridad de tiempo.`);
  }

  if (activity.spoilerLevel === 'major' && weights.spoilers >= 20) {
    parts.push('Contiene spoilers mayores; se posterga lo más posible según tus preferencias.');
  }

  return parts.join(' ');
}

function computeTradeoffs(steps: RouteStepOutput[], weights: OptimizerWeights): string[] {
  const tradeoffs: string[] = [];
  const totalMinutes = steps.reduce((acc, s) => acc + s.activity.estimatedMinutes, 0);
  const extraPlaythroughs = steps.filter((s) => s.activity.requiresExtraPlaythrough).length;
  const majorSpoilers = steps.filter((s) => s.activity.spoilerLevel === 'major').length;
  const missableCount = steps.filter((s) =>
    s.warnings.some((w) => w.warningType === 'missable' || w.warningType === 'point_of_no_return')
  ).length;

  if (extraPlaythroughs > 0) {
    tradeoffs.push(
      `Incluye ${extraPlaythroughs} actividad(es) que requieren partida adicional debido a decisiones o rutas excluyentes.`
    );
  }
  if (missableCount > 0) {
    tradeoffs.push(
      `Contiene ${missableCount} paso(s) con riesgo de logro perdible o punto de no retorno; revisa las advertencias antes de avanzar.`
    );
  }
  if (majorSpoilers > 0 && weights.spoilers >= 20) {
    tradeoffs.push(
      `Aunque configuraste evitar spoilers, ${majorSpoilers} actividad(es) necesaria(s) para tus logros tienen spoilers mayores.`
    );
  }
  if (totalMinutes > 300) {
    tradeoffs.push(
      `Tiempo total estimado de ${Math.round((totalMinutes / 60) * 10) / 10} horas; puedes filtrar logros objetivo para dividir la ruta en sesiones.`
    );
  }
  tradeoffs.push(
    'Nota: La ruta garantiza el orden de dependencias registradas; no asume distancias espaciales no documentadas.'
  );

  return tradeoffs;
}

/**
 * Genera una ruta personalizada validando dependencias (DAG), aplicando ordenamiento
 * topológico con cola priorizada por la función de costo C(R) y explicando cada paso.
 */
export function generateRoute(input: RouteGenerationInput): RouteGenerationResult {
  const errors: string[] = [];
  const weights = mergeWeights(input.weights, input.avoidSpoilers);
  const activityMap = new Map<string, ActivityNode>();

  for (const act of input.activities) {
    activityMap.set(act.id, act);
  }

  // Validar dependencias globales (autorreferencias y nodos faltantes)
  const validEdges: ActivityDependencyEdge[] = [];
  for (const edge of input.dependencies) {
    if (edge.activityId === edge.prerequisiteActivityId) {
      errors.push(`Autorreferencia detectada en la actividad "${edge.activityId}".`);
      continue;
    }
    if (!activityMap.has(edge.activityId) || !activityMap.has(edge.prerequisiteActivityId)) {
      errors.push(
        `Dependencia con actividad inexistente: ${edge.prerequisiteActivityId} -> ${edge.activityId}.`
      );
      continue;
    }
    validEdges.push(edge);
  }

  if (errors.length > 0) {
    return {
      ok: false,
      errors,
      steps: [],
      cost: {
        totalMinutes: 0,
        extraPlaythroughs: 0,
        repeatedActivities: 0,
        spoilerExposureScore: 0,
        averageDifficulty: 0,
        totalCost: 0,
      },
      tradeoffs: [],
    };
  }

  const completedSet = new Set(input.completedAchievementIds ?? []);
  const pendingTargets = new Set(
    input.targetAchievementIds.filter((id) => !completedSet.has(id))
  );

  // Si el usuario especificó logros objetivo y todos ya están completados, no hay pasos pendientes
  if (input.targetAchievementIds.length > 0 && pendingTargets.size === 0) {
    return {
      ok: true,
      errors: [],
      steps: [],
      cost: {
        totalMinutes: 0,
        extraPlaythroughs: 0,
        repeatedActivities: 0,
        spoilerExposureScore: 0,
        averageDifficulty: 0,
        totalCost: 0,
      },
      tradeoffs: ['Todos los logros objetivo seleccionados ya están completados.'],
    };
  }

  // Seleccionar actividades relevantes para los logros objetivo pendientes
  const neededIds = new Set<string>();
  for (const act of input.activities) {
    if (input.targetAchievementIds.length === 0) {
      const hasAnyPending = act.achievementIds.some((aid) => !completedSet.has(aid));
      if (hasAnyPending || act.achievementIds.length === 0) {
        neededIds.add(act.id);
      }
    } else if (act.achievementIds.some((aid) => pendingTargets.has(aid))) {
      neededIds.add(act.id);
    }
  }

  // Expandir hacia atrás con todos los prerrequisitos transitivos, pero omitir actividades
  // cuyos logros vinculados ya estén al 100% completados por el usuario.
  const isActivityFullyCompleted = (act: ActivityNode): boolean =>
    act.achievementIds.length > 0 && act.achievementIds.every((aid) => completedSet.has(aid));

  const prereqsByActivity = new Map<string, string[]>();
  for (const edge of validEdges) {
    const list = prereqsByActivity.get(edge.activityId) ?? [];
    list.push(edge.prerequisiteActivityId);
    prereqsByActivity.set(edge.activityId, list);
  }

  const visitedExpand = new Set<string>(neededIds);
  const queueExpand = Array.from(neededIds);
  while (queueExpand.length > 0) {
    const currentId = queueExpand.pop()!;
    const prereqs = prereqsByActivity.get(currentId) ?? [];
    for (const pId of prereqs) {
      if (!visitedExpand.has(pId)) {
        visitedExpand.add(pId);
        queueExpand.push(pId);
        const prereqAct = activityMap.get(pId);
        if (prereqAct && !isActivityFullyCompleted(prereqAct)) {
          neededIds.add(pId);
        }
      }
    }
  }

  // Asegurar que ninguna actividad 100% completada quede en neededIds
  for (const id of Array.from(neededIds)) {
    const act = activityMap.get(id);
    if (act && isActivityFullyCompleted(act)) {
      neededIds.delete(id);
    }
  }

  if (neededIds.size === 0) {
    return {
      ok: true,
      errors: [],
      steps: [],
      cost: {
        totalMinutes: 0,
        extraPlaythroughs: 0,
        repeatedActivities: 0,
        spoilerExposureScore: 0,
        averageDifficulty: 0,
        totalCost: 0,
      },
      tradeoffs: ['No hay actividades pendientes para los logros seleccionados.'],
    };
  }

  // Construir grafo del subconjunto necesario para Kahn's topological sort
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const subPrereqs = new Map<string, string[]>();

  for (const id of neededIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
    subPrereqs.set(id, []);
  }

  for (const edge of validEdges) {
    if (neededIds.has(edge.activityId) && neededIds.has(edge.prerequisiteActivityId)) {
      adjacency.get(edge.prerequisiteActivityId)!.push(edge.activityId);
      inDegree.set(edge.activityId, (inDegree.get(edge.activityId) ?? 0) + 1);
      subPrereqs.get(edge.activityId)!.push(edge.prerequisiteActivityId);
    }
  }

  const available: ActivityNode[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      available.push(activityMap.get(id)!);
    }
  }

  const ordered: ActivityNode[] = [];
  while (available.length > 0) {
    // Ordenar disponibles: menor costo primero, desempate por sequenceHint y título
    available.sort((a, b) => {
      const aMissable = a.warnings.some(
        (w) => w.warningType === 'missable' || w.warningType === 'point_of_no_return'
      )
        ? -5
        : 0;
      const bMissable = b.warnings.some(
        (w) => w.warningType === 'missable' || w.warningType === 'point_of_no_return'
      )
        ? -5
        : 0;
      const costDiff =
        computeActivityStepCost(a, weights) + aMissable - (computeActivityStepCost(b, weights) + bMissable);
      if (Math.abs(costDiff) > 0.001) return costDiff;
      if (a.sequenceHint !== b.sequenceHint) return a.sequenceHint - b.sequenceHint;
      return a.title.localeCompare(b.title);
    });

    const chosen = available.shift()!;
    ordered.push(chosen);

    for (const nextId of adjacency.get(chosen.id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        available.push(activityMap.get(nextId)!);
      }
    }
  }

  if (ordered.length !== neededIds.size) {
    const cycleNodes = Array.from(neededIds)
      .filter((id) => (inDegree.get(id) ?? 0) > 0)
      .map((id) => activityMap.get(id)?.title ?? id);
    return {
      ok: false,
      errors: [
        `Se detectó un ciclo en las dependencias entre actividades (${cycleNodes.join(' <-> ')}). Los datos son inconsistentes.`,
      ],
      steps: [],
      cost: {
        totalMinutes: 0,
        extraPlaythroughs: 0,
        repeatedActivities: 0,
        spoilerExposureScore: 0,
        averageDifficulty: 0,
        totalCost: 0,
      },
      tradeoffs: [],
    };
  }

  const achievementTitles = input.achievementTitles ?? {};
  const steps: RouteStepOutput[] = ordered.map((act, idx) => {
    const prereqIds = subPrereqs.get(act.id) ?? [];
    const prereqTitles = prereqIds.map((pid) => activityMap.get(pid)?.title ?? pid);
    const unlocks =
      pendingTargets.size > 0
        ? act.achievementIds.filter((aid) => pendingTargets.has(aid))
        : act.achievementIds.filter((aid) => !completedSet.has(aid));
    const stepCost = Math.round(computeActivityStepCost(act, weights) * 100) / 100;

    let actionableSteps: string[];
    if (act.substeps && act.substeps.length > 0) {
      actionableSteps = act.substeps
        .filter((sub) => {
          if (sub.achievementIds.length === 0) return true;
          return sub.achievementIds.some((aid) =>
            pendingTargets.size > 0
              ? pendingTargets.has(aid) && !completedSet.has(aid)
              : !completedSet.has(aid)
          );
        })
        .map((sub) => sub.instruction);
    } else {
      actionableSteps = act.description
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    }

    return {
      stepOrder: idx + 1,
      activity: act,
      rationale: buildRationale(act, prereqTitles, unlocks, achievementTitles, weights),
      actionableSteps,
      unlocksAchievementIds: unlocks,
      prerequisiteIds: prereqIds,
      warnings: act.warnings,
      stepCost,
    };
  });

  const totalMinutes = steps.reduce((acc, s) => acc + s.activity.estimatedMinutes, 0);
  const extraPlaythroughs = steps.filter((s) => s.activity.requiresExtraPlaythrough).length;
  const repeatedActivities = steps.filter((s) => s.activity.isRepeatable).length;
  const spoilerExposureScore = steps.reduce(
    (acc, s) => acc + (SPOILER_SCORE[s.activity.spoilerLevel] ?? 0),
    0
  );
  const averageDifficulty =
    steps.length > 0
      ? Math.round(
          (steps.reduce((acc, s) => acc + (s.activity.difficulty ?? 2), 0) / steps.length) * 100
        ) / 100
      : 0;
  const totalCost = Math.round(steps.reduce((acc, s) => acc + s.stepCost, 0) * 100) / 100;

  const cost: CostBreakdown = {
    totalMinutes,
    extraPlaythroughs,
    repeatedActivities,
    spoilerExposureScore,
    averageDifficulty,
    totalCost,
  };

  const hasEstimatedData = steps.some((s) => s.activity.estimatedMinutes <= 0);

  return {
    ok: true,
    errors: [],
    steps,
    cost,
    tradeoffs: computeTradeoffs(steps, weights),
    incompleteDataNotice: hasEstimatedData
      ? 'Algunas actividades tienen tiempo estimado incompleto; el resultado es una guía aproximada y no un óptimo matemático global.'
      : undefined,
  };
}
