/**
 * Google Cloud Text-to-Speech called from the browser, for the words learners add themselves.
 * (Lesson and dictionary audio is made offline by `content:tts*`.)
 *
 * The API key and the voice come from the Firestore document `config/tts`, written by
 * `npm run tts:web-key` and readable by granted learners only (firestore.rules), so the key is
 * not part of the public build.
 */
import { ApiRequestError } from '../api/errors';

export interface TtsVoice {
  name: string;
  /** Null for voices that do not support it (Chirp 3 HD). */
  speakingRate: number | null;
}

/** `config/tts` */
export interface TtsWebConfig {
  apiKey: string;
  /** Reads the word and the example. */
  voice: TtsVoice;
}

/** MP3 bytes of `text`. */
export type Synthesize = (text: string, voice: TtsVoice, apiKey: string) => Promise<Uint8Array>;

const URL = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const TIMEOUT_MS = 20_000;

const failed = (reason: string) =>
  new ApiRequestError(502, 'tts_failed', `Không tạo được âm thanh (${reason}). Hãy thử lại sau.`);

export const googleSynthesize: Synthesize = async (text, voice, apiKey) => {
  let res: Response;
  try {
    res = await fetch(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: 'en-US', name: voice.name },
        audioConfig: {
          audioEncoding: 'MP3',
          sampleRateHertz: 24000,
          ...(voice.speakingRate === null ? {} : { speakingRate: voice.speakingRate }),
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw failed('lỗi mạng');
  }
  if (!res.ok) throw failed(`HTTP ${res.status}`);
  const { audioContent } = (await res.json()) as { audioContent?: string };
  if (!audioContent) throw failed('không có dữ liệu');
  return Uint8Array.from(atob(audioContent), (c) => c.charCodeAt(0));
};
