import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT =
  !Number.isNaN(cliPort) && cliPort > 0
    ? cliPort
    : process.env.NODE_ENV !== 'production'
    ? 3000
    : Number(process.env.PORT) || 3000;

// Generous body limit for audio uploads/recordings
app.use(express.json({ limit: '60mb' }));
app.use(express.urlencoded({ extended: true, limit: '60mb' }));

// Session signing key (never hardcoded; fallback to ephemeral runtime secret)
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'speaksharp-store.json');

interface StoredAttemptRecord {
  id: string;
  studentSessionId: string;
  participantId: string;
  group: 'Coach' | 'Practice alone';
  attemptNumber: number;
  timestamp: number;
  talkTypeId: 'pitch' | 'viva' | 'presentation';
  targetDurationSeconds?: number;
  audioDuration: number;
  transcript: string;
  words?: Array<{ word: string; start: number; end: number }>;
  wordCount: number;
  metrics: Record<string, any>;
  overallScore: number;
  weakestMetricIds: [string, string];
  topCoachingTips: any[];
  pauses: any[];
  longestPauseSeconds: number;
  totalLongPauses: number;
  averagePauseSeconds?: number;
  naturalPausesCount?: number;
  warningPausesCount?: number;
  longPausesOver3sCount?: number;
  fillersCount: number;
  fillersPerMinute: number;
  fillerList: any[];
  repetitionsCount: number;
  repetitionList: string[];
  falseStartsCount?: number;
  falseStartList?: string[];
  repeatedPhrasesCount?: number;
  repeatedPhraseList?: any[];
  intentionalRepetitionsCount?: number;
  repetitionPercentage?: number;
  repeatedWordStats: any[];
  vocalDynamicScore: number;
  pitchVariationHz: number;
  pitchVariationScore?: number;
  loudnessVariationScore?: number;
  vocalEmphasisScore?: number;
  waveformPeaks: number[];
  highlightSpans: any[];
  clarityAnalysis?: any;
  personalizedFeedback?: any;
  questionnaire?: {
    feedbackClear: number | null;
    feedbackUseful: number | null;
    feelMoreConfident: number | null;
    submittedAt?: number;
  };
  isDemo?: boolean;
  predictedFillers?: number;
  negotiatedGoal?: any;
  goalMet?: boolean;
  intentionalIssues?: string[];
  disagreedIssues?: string[];
  adaptiveTargetNotice?: any;
  coachingLevel?: 'just_data' | 'suggest' | 'coach_me';
  coachingStyle?: 'encouraging' | 'direct' | 'analytical';
  targetMode?: 'standard' | 'adaptive';
  languageMix?: 'en' | 'en_hi' | 'en_ta' | 'other';
  customFillers?: string[];
  suppressedIssues?: string[];
  cueFeedback?: Record<string, { rating?: 'up' | 'down'; reason?: string }>;
  transcriptCorrectionsCount?: number;
  askCoachQuestionsCount?: number;
  excludedFillers?: string[];
  originalTranscript?: string;
  isEdited?: boolean;
}

interface SpeakSharpStore {
  attempts: StoredAttemptRecord[];
}

let writeQueue: Promise<void> = Promise.resolve();

async function readStore(): Promise<SpeakSharpStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      attempts: Array.isArray(parsed?.attempts) ? parsed.attempts : [],
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return { attempts: [] };
    }
    console.warn('Could not read store, initializing fresh store:', err?.message);
    return { attempts: [] };
  }
}

async function writeStore(store: SpeakSharpStore): Promise<void> {
  const op = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    await fs.rename(tmpPath, STORE_PATH);
  });
  writeQueue = op.catch(() => {});
  return op;
}

interface TokenPayload {
  role: 'creator' | 'student';
  sid?: string;
  pid?: string;
  exp: number;
}

function signToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    if (parsed.role !== 'creator' && parsed.role !== 'student') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getBearerPayload(req: Request): TokenPayload | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return verifyToken(token);
}

function stripInternalAttemptFields(record: StoredAttemptRecord) {
  const { studentSessionId: _sid, ...publicAttempt } = record;
  return publicAttempt;
}

function sanitizeParticipantId(raw: unknown): string {
  if (typeof raw !== 'string') return 'Unassigned';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 64);
  return cleaned || 'Unassigned';
}

// Shared server-side Gemini client
const getAiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

// Transcription models
const PRIMARY_MODEL = 'gemini-3.5-transcribe';
const FALLBACK_MODEL = 'gemini-4-hydrogen';
const SECONDARY_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

interface TranscribeWord {
  word: string;
  start: number;
  end: number;
}

interface TranscribeResult {
  transcript: string;
  words: TranscribeWord[];
}

function extractCleanApiError(
  err: any,
  fallbackMessage: string
): { status: number; message: string } {
  let rawMsg =
    typeof err?.message === 'string' && err.message.trim()
      ? err.message.trim()
      : fallbackMessage;
  let numericStatus = typeof err?.status === 'number' ? err.status : 0;

  for (let depth = 0; depth < 3; depth++) {
    const trimmed = rawMsg.trim();
    const braceStart = trimmed.indexOf('{');
    const braceEnd = trimmed.lastIndexOf('}');
    if (braceStart >= 0 && braceEnd > braceStart) {
      try {
        const parsed = JSON.parse(trimmed.slice(braceStart, braceEnd + 1));
        if (parsed?.error) {
          if (typeof parsed.error.code === 'number' && !numericStatus) {
            numericStatus = parsed.error.code;
          }
          if (typeof parsed.error.message === 'string') {
            rawMsg = parsed.error.message;
            continue;
          }
        } else if (typeof parsed?.message === 'string') {
          if (typeof parsed.code === 'number' && !numericStatus) {
            numericStatus = parsed.code;
          }
          rawMsg = parsed.message;
          continue;
        }
      } catch {
        break;
      }
    }
    break;
  }

  if (!numericStatus) {
    if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) numericStatus = 429;
    else if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE')) numericStatus = 503;
    else if (rawMsg.includes('404') || rawMsg.includes('NOT_FOUND')) numericStatus = 404;
    else if (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED')) numericStatus = 403;
    else if (rawMsg.includes('413') || rawMsg.includes('PayloadTooLarge')) numericStatus = 413;
    else if (rawMsg.includes('400') || rawMsg.includes('INVALID_ARGUMENT')) numericStatus = 400;
    else numericStatus = 500;
  }

  const cleanMsg =
    rawMsg.replace(/\{[\s\S]*\}/g, '').replace(/\s+/g, ' ').trim() || fallbackMessage;

  return { status: numericStatus, message: cleanMsg };
}

function buildEstimatedWords(transcriptText: string): TranscribeWord[] {
  const splitTokens = transcriptText.trim() ? transcriptText.trim().split(/\s+/) : [];
  const estDuration = 0.35;
  return splitTokens.map((token: string, idx: number) => ({
    word: token,
    start: Number((idx * estDuration).toFixed(2)),
    end: Number(((idx + 1) * estDuration).toFixed(2)),
  }));
}

function extractResponseText(response: any): string {
  const direct = typeof response?.text === 'string' ? response.text.trim() : '';
  if (direct) return direct;
  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const joined = parts
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .join(' ')
      .trim();
    if (joined) return joined;
  }
  return '';
}

async function generateWithFallback<T>(
  ai: GoogleGenAI,
  models: string[],
  callFn: (model: string) => Promise<T>
): Promise<T> {
  let lastErr: any;
  for (const model of models) {
    try {
      return await callFn(model);
    } catch (err: any) {
      lastErr = err;
      const info = extractCleanApiError(err, 'Model call failed');
      console.warn(`Model ${model} failed (${info.status}): ${info.message}`);
      // Only stop early on auth/invalid key errors; otherwise try next fallback model
      if (info.status === 401 || info.status === 403) {
        throw err;
      }
    }
  }
  throw lastErr;
}

async function callTranscribeModel(
  ai: GoogleGenAI,
  modelName: string,
  audioPart: { inlineData: { mimeType: string; data: string } },
  promptText: string
): Promise<TranscribeResult> {
  const isDedicatedTranscribe = modelName === PRIMARY_MODEL;
  const response = await ai.models.generateContent({
    model: modelName,
    contents: {
      parts: [audioPart, { text: promptText }],
    },
    ...(isDedicatedTranscribe
      ? {}
      : {
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                transcript: {
                  type: Type.STRING,
                  description:
                    'Complete verbatim transcript preserving all fillers, stammers, and repetitions exactly as uttered.',
                },
              },
              required: ['transcript'],
            },
          },
        }),
  });

  let rawText = extractResponseText(response);
  // Strip optional markdown code fences if present
  if (rawText.startsWith('```')) {
    rawText = rawText
      .replace(/^```(?:json|text)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();
  }

  try {
    const parsed = JSON.parse(rawText);
    const parsedTranscript = typeof parsed?.transcript === 'string' ? parsed.transcript.trim() : '';
    const parsedWords: TranscribeWord[] = Array.isArray(parsed?.words)
      ? parsed.words.map((w: any) => ({
          word: String(w.word || ''),
          start: Number(w.start) || 0,
          end: Number(w.end) || 0,
        }))
      : buildEstimatedWords(parsedTranscript);

    const finalTranscript = parsedTranscript || parsedWords.map((w) => w.word).join(' ');
    return { transcript: finalTranscript, words: parsedWords };
  } catch {
    return { transcript: rawText, words: buildEstimatedWords(rawText) };
  }
}

/**
 * Endpoint: POST /api/transcribe
 * Transcribes audio verbatim with strict schema preserving all fillers, stammers, and repetitions
 */
app.post('/api/transcribe', async (req: Request, res: Response) => {
  try {
    const {
      audioBase64,
      mimeType = 'audio/wav',
      extraFillers,
      languageMix,
      useFallback = false,
      hasSpeechSignal = false,
    } = req.body;

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ error: 'No audio data provided', status: 400 });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        status: 500,
      });
    }

    let cleanMime = mimeType.split(';')[0].trim().toLowerCase() || 'audio/wav';
    if (
      cleanMime === 'audio/mpg' ||
      cleanMime === 'audio/mpga' ||
      cleanMime === 'video/mpeg' ||
      cleanMime === 'audio/mpeg'
    ) {
      cleanMime = 'audio/mpeg';
    } else if (cleanMime === 'audio/wave' || cleanMime === 'audio/x-wav') {
      cleanMime = 'audio/wav';
    }

    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    };

    const extraFillerList = Array.isArray(extraFillers)
      ? extraFillers.map((w: unknown) => String(w).trim()).filter(Boolean).slice(0, 30)
      : [];
    const extraFillersNote =
      extraFillerList.length > 0
        ? `\n- Additionally preserve these custom or multilingual fillers verbatim if spoken (language mix: ${languageMix || 'mixed'}): ${extraFillerList.map((w: string) => `"${w}"`).join(', ')}.`
        : '';

    const promptText = `Transcribe this speech recording VERBATIM.
CRITICAL SPEECH COACHING INSTRUCTIONS:
- Preserve all hesitation sounds, fillers, and stammers exactly as uttered, including:
  "um", "uh", "er", "ah", "like", "you know", "basically", "actually", "literally", "kind of", "sort of", "i mean", "so yeah", "right".${extraFillersNote}
- Preserve all immediate repeated words, false starts, or stammers (e.g. "and and", "we need we need", "I think, I think", "th-that").
- Do NOT clean up, fix grammar, or omit any spoken word or filler sound.`;

    let result: TranscribeResult;
    const initialModel = useFallback ? FALLBACK_MODEL : PRIMARY_MODEL;

    try {
      result = await callTranscribeModel(ai, initialModel, audioPart, promptText);
      // If dedicated transcribe model returned empty despite clear speech energy, verify with fallback model
      if (!result.transcript.trim() && hasSpeechSignal && initialModel === PRIMARY_MODEL) {
        try {
          const fallbackRes = await generateWithFallback(
            ai,
            [FALLBACK_MODEL, SECONDARY_FALLBACK_MODEL],
            (m) => callTranscribeModel(ai, m, audioPart, promptText)
          );
          if (fallbackRes.transcript.trim()) {
            result = fallbackRes;
          }
        } catch {
          // Keep original empty result if fallback fails
        }
      }
    } catch (primaryErr: any) {
      const errInfo = extractCleanApiError(primaryErr, 'Transcription request failed.');
      console.warn(`Transcribe attempt (${initialModel}) failed (${errInfo.status}): ${errInfo.message}`);

      // Switch straight to fallback chain on 404 or when already retrying in fallback mode
      if (errInfo.status === 404 || useFallback) {
        const fallbackChain =
          initialModel === FALLBACK_MODEL
            ? [SECONDARY_FALLBACK_MODEL]
            : [FALLBACK_MODEL, SECONDARY_FALLBACK_MODEL];
        try {
          result = await generateWithFallback(ai, fallbackChain, (m) =>
            callTranscribeModel(ai, m, audioPart, promptText)
          );
        } catch (fallbackErr: any) {
          const fallbackInfo = extractCleanApiError(
            fallbackErr,
            'Transcription with fallback model failed.'
          );
          return res.status(fallbackInfo.status).json({
            error: fallbackInfo.message,
            status: fallbackInfo.status,
            usedFallback: true,
          });
        }
      } else {
        return res.status(errInfo.status).json({
          error: errInfo.message,
          status: errInfo.status,
        });
      }
    }

    return res.json({
      transcript: result.transcript.trim(),
      words: result.words,
    });
  } catch (error: any) {
    console.error('Transcription error:', error);
    const info = extractCleanApiError(error, 'Failed to transcribe audio.');
    return res.status(info.status).json({
      error: info.message,
      status: info.status,
    });
  }
});

/**
 * Endpoint: POST /api/analyze-clarity
 * Evaluates pronunciation, articulation, and speech intelligibility directly from audio + transcript
 */
app.post('/api/analyze-clarity', async (req: Request, res: Response) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', transcript } = req.body;

    if (!audioBase64 || !transcript) {
      return res.status(400).json({ error: 'Missing audioBase64 or transcript for clarity analysis' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const cleanMime = mimeType.split(';')[0].trim() || 'audio/webm';
    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    };

    const systemInstruction = `You are a speech intelligibility and pronunciation coach evaluating a student presentation recording.
Listen carefully to the audio alongside the verbatim transcript.
Evaluate:
1. "score": Integer 0-100 reflecting overall pronunciation clarity, consonant crispness, and intelligibility.
2. "intelligibilityLabel": One of "Clear", "Mostly Clear", or "Needs Clarity".
3. "summary": 1-2 specific, encouraging sentences describing how clearly the speaker articulated words in this recording.
4. "unclearWords": Up to 6 words or short phrases actually present in the transcript that sounded rushed, slurred, mumbled, clipped, or mispronounced in the audio. Return an empty array [] if articulation was clean throughout. Never invent words that are not in the transcript.
5. "suggestions": 2-3 concrete, practical articulation/pronunciation tips tailored to what you heard in this recording.`;

    const response = await generateWithFallback(
      ai,
      [FALLBACK_MODEL, SECONDARY_FALLBACK_MODEL],
      (model) =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              audioPart,
              {
                text: `Verbatim transcript of this recording:\n"${transcript.slice(0, 4000)}"\n\nEvaluate pronunciation and speech intelligibility accurately.`,
              },
            ],
          },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                score: { type: Type.INTEGER },
                intelligibilityLabel: {
                  type: Type.STRING,
                  enum: ['Clear', 'Mostly Clear', 'Needs Clarity'],
                },
                summary: { type: Type.STRING },
                unclearWords: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      word: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      suggestion: { type: Type.STRING },
                    },
                    required: ['word', 'reason', 'suggestion'],
                  },
                },
                suggestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['score', 'intelligibilityLabel', 'summary', 'unclearWords', 'suggestions'],
            },
          },
        })
    );

    const parsed = JSON.parse(response.text || '{}');
    return res.json({
      available: true,
      score: typeof parsed.score === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.score))) : undefined,
      intelligibilityLabel: parsed.intelligibilityLabel || 'Mostly Clear',
      summary: parsed.summary || '',
      unclearWords: Array.isArray(parsed.unclearWords) ? parsed.unclearWords : [],
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
    });
  } catch (error: any) {
    console.error('Clarity analysis error:', error);
    const info = extractCleanApiError(error, 'Speech clarity analysis could not be completed.');
    return res.status(info.status).json({
      error: info.message,
      status: info.status,
    });
  }
});

/**
 * Endpoint: POST /api/coaching-tips
 * Generates 2 coaching tips for the weakest metrics AND personalized AI feedback
 * (strongest areas, weakest areas, and 3 specific improvement suggestions grounded in the actual presentation).
 */
app.post('/api/coaching-tips', async (req: Request, res: Response) => {
  try {
    const {
      talkType,
      targetDuration,
      weakestMetrics,
      allMetrics,
      transcript,
      transcriptSnippet,
      coachingStyle = 'encouraging',
    } = req.body;

    if (!weakestMetrics || !Array.isArray(weakestMetrics) || weakestMetrics.length === 0) {
      return res.status(400).json({ error: 'Missing weakestMetrics array' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const fullTranscript = (transcript || transcriptSnippet || '').slice(0, 4000);

    const styleDirective =
      coachingStyle === 'direct'
        ? 'Tone/Wording Style ("direct"): Use crisp, concise, action-first sentences with zero fluff. Change ONLY wording—keep every number, metric, and target identical.'
        : coachingStyle === 'analytical'
          ? 'Tone/Wording Style ("analytical"): Use objective, data-grounded, precision phrasing referencing exact rates and gaps. Change ONLY wording—keep every number, metric, and target identical.'
          : 'Tone/Wording Style ("encouraging"): Use warm, supportive, confidence-building phrasing. Change ONLY wording—keep every number, metric, and target identical.';

    const systemInstruction = `You are a supportive, expert speech coach for students.
${styleDirective}
Note: Accent and pronunciation are NEVER scored—do not critique accent.
You will be given:
- The presentation format and target duration
- Computed speech evaluation metrics (chosen strictly in code)
- The verbatim transcript of the student's actual presentation

Generate:
1. "tips": Exactly 2 practical coaching tips corresponding to the 2 weakest metrics provided. Each has: "metricId", "issue", "tip" (concrete physical cue, 1-2 sentences), and "goal" (realistic target for the next run).
2. "personalizedFeedback": Tailored strictly to THIS presentation's actual metrics and transcript content:
   - "strongestAreas": Exactly 2 items ({ "area", "detail" }) highlighting what the speaker did best, citing actual metrics or moments from their transcript.
   - "weakestAreas": Exactly 2 items ({ "area", "detail" }) highlighting the 2 weakest areas based on the metrics, referencing specific transcript moments where relevant.
   - "suggestions": Exactly 3 specific, non-generic improvement suggestions ({ "title", "action", "impact" }) directly tied to this speech's content, phrasing, pacing, or structure.

CRITICAL RULES:
- Never invent numbers or contradict the provided metrics.
- Never write generic advice like "practice more" or "be confident"—reference specific words, transitions, or metrics from this speech.
- Return strictly JSON matching the schema.`;

    const prompt = `Talk Type: ${talkType || 'Presentation'}
Target Duration: ${targetDuration ? `${targetDuration}s` : 'Not specified'}
Requested Coaching Style: ${coachingStyle}

Weakest Metrics (chosen in code):
${JSON.stringify(weakestMetrics, null, 2)}

${allMetrics ? `All Evaluation Metrics:\n${JSON.stringify(allMetrics, null, 2)}\n` : ''}
${fullTranscript ? `Actual Presentation Transcript:\n"${fullTranscript}"` : ''}

Generate the 2 targeted coaching tips and the personalized feedback summary.`;

    const response = await generateWithFallback(
      ai,
      [FALLBACK_MODEL, SECONDARY_FALLBACK_MODEL],
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tips: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      metricId: { type: Type.STRING },
                      issue: { type: Type.STRING },
                      tip: { type: Type.STRING },
                      goal: { type: Type.STRING },
                    },
                    required: ['issue', 'tip', 'goal'],
                  },
                },
                personalizedFeedback: {
                  type: Type.OBJECT,
                  properties: {
                    strongestAreas: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          area: { type: Type.STRING },
                          detail: { type: Type.STRING },
                        },
                        required: ['area', 'detail'],
                      },
                    },
                    weakestAreas: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          area: { type: Type.STRING },
                          detail: { type: Type.STRING },
                        },
                        required: ['area', 'detail'],
                      },
                    },
                    suggestions: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING },
                          action: { type: Type.STRING },
                          impact: { type: Type.STRING },
                        },
                        required: ['title', 'action', 'impact'],
                      },
                    },
                  },
                  required: ['strongestAreas', 'weakestAreas', 'suggestions'],
                },
              },
              required: ['tips', 'personalizedFeedback'],
            },
          },
        })
    );

    const parsed = JSON.parse(response.text || '{"tips":[]}');
    return res.json(parsed);
  } catch (error: any) {
    console.error('Coaching tips error:', error);
    const info = extractCleanApiError(error, 'Failed to generate coaching tips.');
    return res.status(info.status).json({
      error: info.message,
      status: info.status,
    });
  }
});

/**
 * Endpoint: POST /api/moment-coach
 * Answers questions about an isolated speech moment under 60 words, strictly grounded
 */
app.post('/api/moment-coach', async (req: Request, res: Response) => {
  try {
    const { momentType, text, duration, start, end, userQuestion, surroundingContext } = req.body;
    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const prompt = `You are SpeakSharp's focused speech coach answering about an isolated moment in a student presentation.
Moment Details:
- Issue Type: ${momentType || 'speech moment'}
- Spoken Words: "${text || ''}"
- Duration: ${duration ? `${duration}s` : 'N/A'}
- Timestamps: ${start !== undefined ? `${start}s` : 'N/A'} to ${end !== undefined ? `${end}s` : 'N/A'}
${surroundingContext ? `- Surrounding Context: "${surroundingContext}"` : ''}
${userQuestion ? `Student asked: "${userQuestion}"` : 'Explain why this was flagged and how to deliver this moment cleanly.'}

CRITICAL RULES:
- Answer must be UNDER 60 WORDS.
- Strictly grounded in the provided moment data. Never invent facts or numbers.
- If you are unsure or cannot tell from this specific data, reply: "I can't tell from this recording."`;

    const response = await generateWithFallback(
      ai,
      [FALLBACK_MODEL, SECONDARY_FALLBACK_MODEL],
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
        })
    );

    return res.json({ reply: (response.text || '').trim() || "I can't tell from this recording." });
  } catch (error: any) {
    console.error('Moment coach error:', error);
    const info = extractCleanApiError(error, "I can't tell from this recording.");
    return res.status(info.status).json({ error: info.message });
  }
});

/**
 * Endpoint: POST /api/ask-coach
 * Answers student questions grounded in current run, word array, and previous summaries under 80 words
 */
app.post('/api/ask-coach', async (req: Request, res: Response) => {
  try {
    const { message, currentRun, previousRunsSummary } = req.body;
    if (!message || !currentRun) {
      return res.status(400).json({ error: 'Missing message or currentRun data' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const prompt = `You are SpeakSharp's speech coach answering a student question.
Ground your response STRICTLY in this rehearsal's data:
Current Run:
- Talk Format: ${currentRun.talkType || 'Presentation'}
- Target Duration: ${currentRun.targetDuration ? `${currentRun.targetDuration}s` : 'Not set'} (Recorded: ${currentRun.audioDuration ? `${currentRun.audioDuration}s` : 'N/A'})
- Overall Score: ${currentRun.overallScore ?? 'N/A'}/100
- Pace: ${currentRun.metrics?.pace?.valueDisplay || 'N/A'} (target: ${currentRun.metrics?.pace?.targetDisplay || 'N/A'})
- Fillers: ${currentRun.metrics?.fillers?.valueDisplay || 'N/A'}
- Pauses: ${currentRun.metrics?.pauses?.valueDisplay || 'N/A'}
- Repetition: ${currentRun.metrics?.repetition?.valueDisplay || 'N/A'}
- Vocal Variation: ${currentRun.metrics?.vocalVariation?.valueDisplay || 'N/A'}
${currentRun.wordsSnippet ? `Word transcript snippet: "${currentRun.wordsSnippet}"` : ''}
${Array.isArray(previousRunsSummary) && previousRunsSummary.length > 0 ? `Previous Runs Summary:\n${JSON.stringify(previousRunsSummary, null, 2)}` : ''}

Student question: "${message}"

CRITICAL RULES:
- Keep your answer UNDER 80 WORDS.
- Strictly grounded in the provided numbers and data. NEVER invent numbers or details not in the data.
- If unsure or if data cannot answer the question, state: "I can't tell from this recording."`;

    const response = await generateWithFallback(
      ai,
      [FALLBACK_MODEL, SECONDARY_FALLBACK_MODEL],
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
        })
    );

    return res.json({ answer: (response.text || '').trim() || "I can't tell from this recording." });
  } catch (error: any) {
    console.error('Ask coach error:', error);
    const info = extractCleanApiError(error, "I can't tell from this recording.");
    return res.status(info.status).json({ error: info.message });
  }
});

// ============================================================================
// Creator Student-Wise Dashboard Endpoints
// ============================================================================

app.get('/api/creator/records', async (_req: Request, res: Response) => {
  try {
    const store = await readStore();
    const grouped = new Map<string, StoredAttemptRecord[]>();

    for (const attempt of store.attempts) {
      const pid = sanitizeParticipantId(attempt.participantId);
      const list = grouped.get(pid) || [];
      list.push(attempt);
      grouped.set(pid, list);
    }

    const students = Array.from(grouped.entries()).map(([participantId, list]) => {
      const sorted = [...list].sort((a, b) => a.timestamp - b.timestamp);
      const first = sorted[0];
      const latest = sorted[sorted.length - 1];
      const scores = sorted.map((a) => Number(a.overallScore) || 0);
      const bestScore = Math.max(...scores);
      const averageScore = Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length);

      return {
        participantId,
        group: latest.group || 'Coach',
        attemptCount: sorted.length,
        latestScore: latest.overallScore,
        bestScore,
        averageScore,
        firstScore: first.overallScore,
        scoreDelta: latest.overallScore - first.overallScore,
        latestTimestamp: latest.timestamp,
        attempts: sorted.map(stripInternalAttemptFields),
      };
    });

    students.sort((a, b) => b.latestTimestamp - a.latestTimestamp);
    return res.json({ students });
  } catch (error: any) {
    console.error('Creator records fetch error:', error);
    return res.status(500).json({ error: 'Failed to load student records.' });
  }
});

app.delete('/api/creator/students/:participantId', async (req: Request, res: Response) => {
  try {
    const targetPid = sanitizeParticipantId(decodeURIComponent(String(req.params.participantId || '')));
    const store = await readStore();
    const beforeCount = store.attempts.length;
    store.attempts = store.attempts.filter(
      (a) => sanitizeParticipantId(a.participantId) !== targetPid
    );
    await writeStore(store);
    return res.json({ removedCount: beforeCount - store.attempts.length });
  } catch (error: any) {
    console.error('Creator delete student error:', error);
    return res.status(500).json({ error: 'Failed to remove student records.' });
  }
});

// ============================================================================
// Student Session & Strictly Scoped Attempt Endpoints
// ============================================================================

app.post('/api/student/session', (req: Request, res: Response) => {
  const pid = sanitizeParticipantId(req.body?.participantId);
  const sid = crypto.randomUUID();
  const token = signToken({
    role: 'student',
    sid,
    pid,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  });
  return res.json({ token, participantId: pid });
});

app.get('/api/student/attempts', async (req: Request, res: Response) => {
  const payload = getBearerPayload(req);
  if (!payload || payload.role !== 'student' || !payload.sid) {
    return res.status(401).json({ error: 'Valid student session required.' });
  }

  try {
    const store = await readStore();
    const ownAttempts = store.attempts
      .filter((a) => a.studentSessionId === payload.sid)
      .sort((a, b) => a.timestamp - b.timestamp)
      .map(stripInternalAttemptFields);

    return res.json({ attempts: ownAttempts });
  } catch (error: any) {
    console.error('Student attempts fetch error:', error);
    return res.status(500).json({ error: 'Failed to load your attempts.' });
  }
});

app.delete('/api/student/attempts', async (req: Request, res: Response) => {
  const payload = getBearerPayload(req);
  if (!payload || payload.role !== 'student' || !payload.sid) {
    return res.status(401).json({ error: 'Valid student session required.' });
  }

  try {
    const store = await readStore();
    const beforeCount = store.attempts.length;
    store.attempts = store.attempts.filter((a) => a.studentSessionId !== payload.sid);
    await writeStore(store);
    return res.json({ removedCount: beforeCount - store.attempts.length });
  } catch (error: any) {
    console.error('Student attempts delete error:', error);
    return res.status(500).json({ error: 'Failed to delete your attempts.' });
  }
});

app.post('/api/attempts', async (req: Request, res: Response) => {
  const payload = getBearerPayload(req);
  if (!payload || payload.role !== 'student' || !payload.sid) {
    return res.status(401).json({ error: 'Valid student session required.' });
  }

  try {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Invalid attempt payload.' });
    }

    const participantId = sanitizeParticipantId(body.participantId || payload.pid);
    const group: 'Coach' | 'Practice alone' =
      body.group === 'Practice alone' ? 'Practice alone' : 'Coach';
    const talkTypeId: 'pitch' | 'viva' | 'presentation' =
      body.talkTypeId === 'viva' || body.talkTypeId === 'presentation'
        ? body.talkTypeId
        : 'pitch';

    const store = await readStore();

    // Compute per-student attempt number cleanly if non-demo
    const existingForStudent = store.attempts.filter(
      (a) => sanitizeParticipantId(a.participantId) === participantId && !a.isDemo
    ).length;

    const recordId =
      typeof body.id === 'string' && body.id.trim().length > 0
        ? body.id.trim().slice(0, 80)
        : `attempt-${crypto.randomUUID()}`;

    const sanitizedRecord: StoredAttemptRecord = {
      id: recordId,
      studentSessionId: payload.sid,
      participantId,
      group,
      attemptNumber:
        typeof body.attemptNumber === 'number' && body.isDemo
          ? body.attemptNumber
          : existingForStudent + 1,
      timestamp: typeof body.timestamp === 'number' ? body.timestamp : Date.now(),
      talkTypeId,
      targetDurationSeconds:
        typeof body.targetDurationSeconds === 'number' ? body.targetDurationSeconds : undefined,
      audioDuration: Number(body.audioDuration) || 0,
      transcript: typeof body.transcript === 'string' ? body.transcript.slice(0, 30000) : '',
      words: Array.isArray(body.words) ? body.words.slice(0, 5000) : undefined,
      wordCount: Number(body.wordCount) || 0,
      metrics: body.metrics && typeof body.metrics === 'object' ? body.metrics : {},
      overallScore: Math.max(0, Math.min(100, Math.round(Number(body.overallScore) || 0))),
      weakestMetricIds: Array.isArray(body.weakestMetricIds)
        ? [String(body.weakestMetricIds[0] || ''), String(body.weakestMetricIds[1] || '')]
        : ['fillers', 'pauses'],
      topCoachingTips: Array.isArray(body.topCoachingTips) ? body.topCoachingTips.slice(0, 4) : [],
      pauses: Array.isArray(body.pauses) ? body.pauses.slice(0, 200) : [],
      longestPauseSeconds: Number(body.longestPauseSeconds) || 0,
      totalLongPauses: Number(body.totalLongPauses) || 0,
      averagePauseSeconds:
        typeof body.averagePauseSeconds === 'number' ? body.averagePauseSeconds : undefined,
      naturalPausesCount:
        typeof body.naturalPausesCount === 'number' ? body.naturalPausesCount : undefined,
      warningPausesCount:
        typeof body.warningPausesCount === 'number' ? body.warningPausesCount : undefined,
      longPausesOver3sCount:
        typeof body.longPausesOver3sCount === 'number' ? body.longPausesOver3sCount : undefined,
      fillersCount: Number(body.fillersCount) || 0,
      fillersPerMinute: Number(body.fillersPerMinute) || 0,
      fillerList: Array.isArray(body.fillerList) ? body.fillerList.slice(0, 100) : [],
      repetitionsCount: Number(body.repetitionsCount) || 0,
      repetitionList: Array.isArray(body.repetitionList) ? body.repetitionList.slice(0, 100) : [],
      falseStartsCount:
        typeof body.falseStartsCount === 'number' ? body.falseStartsCount : undefined,
      falseStartList: Array.isArray(body.falseStartList) ? body.falseStartList.slice(0, 100) : undefined,
      repeatedPhrasesCount:
        typeof body.repeatedPhrasesCount === 'number' ? body.repeatedPhrasesCount : undefined,
      repeatedPhraseList: Array.isArray(body.repeatedPhraseList)
        ? body.repeatedPhraseList.slice(0, 100)
        : undefined,
      intentionalRepetitionsCount:
        typeof body.intentionalRepetitionsCount === 'number'
          ? body.intentionalRepetitionsCount
          : undefined,
      repetitionPercentage:
        typeof body.repetitionPercentage === 'number' ? body.repetitionPercentage : undefined,
      repeatedWordStats: Array.isArray(body.repeatedWordStats)
        ? body.repeatedWordStats.slice(0, 100)
        : [],
      vocalDynamicScore: Number(body.vocalDynamicScore) || 0,
      pitchVariationHz: Number(body.pitchVariationHz) || 0,
      pitchVariationScore:
        typeof body.pitchVariationScore === 'number' ? body.pitchVariationScore : undefined,
      loudnessVariationScore:
        typeof body.loudnessVariationScore === 'number' ? body.loudnessVariationScore : undefined,
      vocalEmphasisScore:
        typeof body.vocalEmphasisScore === 'number' ? body.vocalEmphasisScore : undefined,
      waveformPeaks: Array.isArray(body.waveformPeaks)
        ? body.waveformPeaks.slice(0, 200).map((n: unknown) => Number(n) || 0)
        : [],
      highlightSpans: Array.isArray(body.highlightSpans) ? body.highlightSpans.slice(0, 500) : [],
      clarityAnalysis: body.clarityAnalysis,
      personalizedFeedback: body.personalizedFeedback,
      questionnaire: body.questionnaire,
      isDemo: Boolean(body.isDemo),
      predictedFillers:
        typeof body.predictedFillers === 'number' ? body.predictedFillers : undefined,
      negotiatedGoal: body.negotiatedGoal,
      goalMet: typeof body.goalMet === 'boolean' ? body.goalMet : undefined,
      intentionalIssues: Array.isArray(body.intentionalIssues)
        ? body.intentionalIssues.slice(0, 20)
        : undefined,
      disagreedIssues: Array.isArray(body.disagreedIssues)
        ? body.disagreedIssues.slice(0, 20)
        : undefined,
      adaptiveTargetNotice: body.adaptiveTargetNotice,
      coachingLevel:
        body.coachingLevel === 'just_data' ||
        body.coachingLevel === 'suggest' ||
        body.coachingLevel === 'coach_me'
          ? body.coachingLevel
          : undefined,
      coachingStyle:
        body.coachingStyle === 'encouraging' ||
        body.coachingStyle === 'direct' ||
        body.coachingStyle === 'analytical'
          ? body.coachingStyle
          : undefined,
      targetMode:
        body.targetMode === 'standard' || body.targetMode === 'adaptive'
          ? body.targetMode
          : undefined,
      languageMix:
        body.languageMix === 'en' ||
        body.languageMix === 'en_hi' ||
        body.languageMix === 'en_ta' ||
        body.languageMix === 'other'
          ? body.languageMix
          : undefined,
      customFillers: Array.isArray(body.customFillers)
        ? body.customFillers.slice(0, 30)
        : undefined,
      suppressedIssues: Array.isArray(body.suppressedIssues)
        ? body.suppressedIssues.slice(0, 20)
        : undefined,
      cueFeedback:
        body.cueFeedback && typeof body.cueFeedback === 'object' ? body.cueFeedback : undefined,
      transcriptCorrectionsCount:
        typeof body.transcriptCorrectionsCount === 'number'
          ? body.transcriptCorrectionsCount
          : undefined,
      askCoachQuestionsCount:
        typeof body.askCoachQuestionsCount === 'number'
          ? body.askCoachQuestionsCount
          : undefined,
      excludedFillers: Array.isArray(body.excludedFillers)
        ? body.excludedFillers.slice(0, 30)
        : undefined,
      originalTranscript:
        typeof body.originalTranscript === 'string'
          ? body.originalTranscript.slice(0, 30000)
          : undefined,
      isEdited: typeof body.isEdited === 'boolean' ? body.isEdited : undefined,
    };

    const existingIdx = store.attempts.findIndex(
      (a) => a.id === recordId && a.studentSessionId === payload.sid
    );
    if (existingIdx >= 0) {
      store.attempts[existingIdx] = sanitizedRecord;
    } else {
      store.attempts.push(sanitizedRecord);
    }

    await writeStore(store);
    return res.status(201).json({ attempt: stripInternalAttemptFields(sanitizedRecord) });
  } catch (error: any) {
    console.error('Save attempt error:', error);
    return res.status(500).json({ error: 'Failed to save attempt.' });
  }
});

app.patch('/api/attempts/:id/questionnaire', async (req: Request, res: Response) => {
  const payload = getBearerPayload(req);
  if (!payload || payload.role !== 'student' || !payload.sid) {
    return res.status(401).json({ error: 'Valid student session required.' });
  }

  try {
    const attemptId = String(req.params.id || '').trim();
    const store = await readStore();
    const idx = store.attempts.findIndex((a) => a.id === attemptId);

    if (idx === -1) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }
    if (store.attempts[idx].studentSessionId !== payload.sid) {
      return res.status(403).json({ error: 'You can only update your own attempt.' });
    }

    const validateRating = (val: unknown): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const num = Number(val);
      if (Number.isInteger(num) && num >= 1 && num <= 5) return num;
      return null;
    };

    store.attempts[idx].questionnaire = {
      feedbackClear: validateRating(req.body?.feedbackClear),
      feedbackUseful: validateRating(req.body?.feedbackUseful),
      feelMoreConfident: validateRating(req.body?.feelMoreConfident),
      submittedAt: Date.now(),
    };

    await writeStore(store);
    return res.json({ attempt: stripInternalAttemptFields(store.attempts[idx]) });
  } catch (error: any) {
    console.error('Questionnaire update error:', error);
    return res.status(500).json({ error: 'Failed to save questionnaire answers.' });
  }
});

// JSON body parse / payload too large error handler for /api/* routes
app.use((err: any, req: Request, res: Response, next: express.NextFunction) => {
  if (req.path.startsWith('/api/')) {
    const info = extractCleanApiError(err, 'Request payload could not be processed.');
    return res.status(info.status).json({ error: info.message, status: info.status });
  }
  return next(err);
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SpeakSharp server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
