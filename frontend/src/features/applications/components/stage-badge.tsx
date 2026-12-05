import { Badge } from '@/components/ui/badge';
import { label } from '@/lib/utils/format';
import { STAGE_TONE } from '../lib/stages';
import type { Stage } from '../types';

export function StageBadge({ stage }: { stage: Stage }) {
  return <Badge tone={STAGE_TONE[stage]}>{label(stage)}</Badge>;
}
