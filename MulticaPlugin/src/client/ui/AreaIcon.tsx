import type { MulticaArea } from '../app/MulticaShell.tsx';
import { UiIcon } from './Icons.tsx';

export function AreaIcon({ area, size = 18 }: { area: MulticaArea; size?: number }) {
  return <UiIcon name={area} size={size} />;
}
