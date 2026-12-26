// npm run tts:web-key -- (--emulator | --project <id>) [--remove]
//
// Let the web app generate audio for the words learners add ("Thêm từ" in the word book). Writes
// the Firestore document `config/tts`: the API key and the `learnerWord` voice of
// content/tts.config.yaml.
// Only accounts with the `learner` claim can read it (firestore.rules). Run it again after
// changing the key or the voice; `--remove` turns the generation off.
//
// The key is GOOGLE_TTS_WEB_API_KEY in .env: browsers see it, so use a separate key restricted to
// the Text-to-Speech API and to the site's address (README). With --emulator, GOOGLE_TTS_API_KEY
// is used when it is missing.
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { getFirestore } from 'firebase-admin/firestore';
import { loadEnvFile } from '../packages/content/src/config.js';
import { loadTtsConfig } from '../packages/content/src/content/tts/config.js';
import { TIER_FEATURES, voiceTier } from '../packages/content/src/content/tts/voices.js';
import { initAdmin } from './lib/firebase-admin.js';

const { values } = parseArgs({
  options: {
    emulator: { type: 'boolean', default: false },
    project: { type: 'string' },
    remove: { type: 'boolean', default: false },
  },
});

try {
  const { app, label } = initAdmin({ emulator: values.emulator, project: values.project });
  const ref = getFirestore(app).doc('config/tts');
  if (values.remove) {
    await ref.delete();
    console.log(`Removed the TTS key from ${label}.`);
  } else {
    loadEnvFile();
    const apiKey = (
      process.env.GOOGLE_TTS_WEB_API_KEY ||
      (values.emulator ? process.env.GOOGLE_TTS_API_KEY : '') ||
      ''
    ).trim();
    if (!apiKey) throw new Error('GOOGLE_TTS_WEB_API_KEY is empty. Put the browser key in .env.');
    const config = loadTtsConfig(fileURLToPath(new URL('../content', import.meta.url)));
    const name = config.learnerWord;
    const voice = {
      name,
      speakingRate: TIER_FEATURES[voiceTier(name)!].speakingRate ? config.speakingRate : null,
    };
    await ref.set({ apiKey, voice });
    console.log(`Saved the TTS key and voice ${voice.name} in ${label}. Reload the site.`);
  }
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
