import { lifecycleLabel, stageLabel } from '../utils/format.js';

/** Colored pill for a deal stage or account lifecycle stage. */
export function StageBadge({ stage }) {
  return <span className={`badge badge-${stage}`}>{stageLabel(stage)}</span>;
}

export function LifecycleBadge({ stage }) {
  return <span className={`badge badge-${stage}`}>{lifecycleLabel(stage)}</span>;
}
