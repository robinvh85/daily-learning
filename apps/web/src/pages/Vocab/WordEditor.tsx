/** The add / edit dialog, and the audio error of the last edited word once it is closed. */
import type { VocabItemDto } from '@daily-learning/shared/api';
import { useState } from 'react';
import { WordDialog, type WordDialogProps } from './WordDialog';
import styles from './VocabPage.module.css';

/** The open dialog: a new word, or the word being edited. */
export type WordDialogTarget = 'add' | VocabItemDto | null;

export interface WordEditorProps {
  target: WordDialogTarget;
  onClose: () => void;
  /** A word was edited; its id changes with the word itself. */
  onEdited?: (oldId: number, wordId: number) => void;
  /** A word was added, or its word or example changed: generate its audio. */
  onAudioNeeded: (wordId: number) => void;
  audio: WordDialogProps['audio'];
}

export function WordEditor({ target, onClose, onEdited, onAudioNeeded, audio }: WordEditorProps) {
  /** Last edited word whose audio is generated again. */
  const [editedId, setEditedId] = useState<number | null>(null);

  if (target) {
    return (
      <WordDialog
        item={target === 'add' ? null : target}
        audio={audio}
        onClose={onClose}
        onSaved={(wordId, audioChanged) => {
          if (target !== 'add') {
            onEdited?.(target.wordId, wordId);
            setEditedId(wordId);
          }
          if (audioChanged) onAudioNeeded(wordId);
        }}
      />
    );
  }
  if (audio.status === 'error' && audio.wordId === editedId) {
    return (
      <p role="alert" className={styles.error}>
        {audio.error?.message}
      </p>
    );
  }
  return null;
}
