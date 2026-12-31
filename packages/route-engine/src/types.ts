export type SpoilerLevel = 'none' | 'mild' | 'major';
export type ActivityType = 'story' | 'collectible' | 'missable' | 'farm' | 'challenge' | 'dlc';
export type WarningType = 'missable' | 'point_of_no_return' | 'buggy' | 'multi_playthrough';
export type WarningSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface ActivityWarningInput {
  id: string;
  warningType: WarningType;
  severity: WarningSeverity;
  description: string;
  consequence?: string;
  sourceTitle?: string;
  confidence?: string;
}

export interface ActivitySubstep {
  id: string;
  instruction: string;
  achievementIds: string[]; // vacío = encabezado/contexto (ej. Mapa), no vacío = solo si alguno está pendiente
}

export interface ActivityNode {
  id: string;
  title: string;
  description: string;
  sequenceHint: number;
  estimatedMinutes: number;
  spoilerLevel: SpoilerLevel;
  activityType: ActivityType;
  difficulty?: number; // 1..5, default 2
  requiresExtraPlaythrough?: boolean;
  isRepeatable?: boolean;
  achievementIds: string[];
  substeps?: ActivitySubstep[];
  warnings: ActivityWarningInput[];
}

export interface ActivityDependencyEdge {
  activityId: string;
  prerequisiteActivityId: string;
  dependencyType: 'hard' | 'recommended';
  rationale?: string;
}

export interface OptimizerWeights {
  time: number;            // w_t: peso de tiempo estimado
  playthroughs: number;    // w_p: peso de partidas adicionales
  repetition: number;      // w_r: peso de actividades repetidas
  spoilers: number;        // w_s: peso de exposición a spoilers
  difficulty: number;      // w_d: peso de dificultad estimada
}

export interface RouteGenerationInput {
  activities: ActivityNode[];
  dependencies: ActivityDependencyEdge[];
  targetAchievementIds: string[];
  completedAchievementIds?: string[];
  achievementTitles?: Record<string, string>;
  weights?: Partial<OptimizerWeights>;
  avoidSpoilers?: boolean;
}

export interface RouteStepOutput {
  stepOrder: number;
  activity: ActivityNode;
  rationale: string;
  actionableSteps: string[];
  unlocksAchievementIds: string[];
  prerequisiteIds: string[];
  warnings: ActivityWarningInput[];
  stepCost: number;
}

export interface CostBreakdown {
  totalMinutes: number;
  extraPlaythroughs: number;
  repeatedActivities: number;
  spoilerExposureScore: number;
  averageDifficulty: number;
  totalCost: number;
}

export interface RouteGenerationResult {
  ok: boolean;
  errors: string[];
  steps: RouteStepOutput[];
  cost: CostBreakdown;
  tradeoffs: string[];
  incompleteDataNotice?: string;
}
