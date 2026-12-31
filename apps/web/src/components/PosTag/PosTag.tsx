import { posAbbr, posLabel } from '../../lib/labels';
import styles from './PosTag.module.css';

/** Part of speech next to a word: "(v)", with the Vietnamese name on hover. Nothing when unknown. */
export function PosTag({ pos }: { pos: string | undefined }) {
  if (!pos) return null;
  return (
    <abbr className={styles.pos} title={posLabel(pos)}>
      ({posAbbr(pos)})
    </abbr>
  );
}
