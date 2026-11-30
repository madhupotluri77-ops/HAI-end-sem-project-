import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { resolveGeminiAudioMimeType } from './src/utils/audioMime';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

// Generous body limit for audio uploads/recordings
app.use(express.json({ limit: '60mb' }));
app.use(express.urlencoded({ extended: true, limit: '60mb' }));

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

interface TranscriptWord {
  word: string;
  start: number;
  end: number;
}

function parseWordsResponse(rawText: string): TranscriptWord[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.words)
      ? parsed.words
      : null;

  if (!items) {
    throw new Error('Transcription response was not a JSON array of words');
  }

  const normalized: TranscriptWord[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const word = String(item.word ?? '').trim();
    const start = Number(item.start);
    const end = Number(item.end);
    if (!word || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    const safeStart = Math.max(0, Number(start.toFixed(3)));
    const safeEnd = Math.max(safeStart, Number(end.toFixed(3)));
    const rawConf = item.confidence !== undefined ? Number(item.confidence) : NaN;
    normalized.push({
      word,
      start: safeStart,
      end: safeEnd,
      ...(Number.isFinite(rawConf) && rawConf >= 0 ? { confidence: rawConf } : {}),
    });
  }

  return normalized;
}

const TRANSCRIBE_RETRY_DELAYS_MS = [2000, 5000, 10000]; // 2s, 5s, 10s

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatusCode(err: any): number {
  const candidates = [err?.status, err?.code, err?.httpStatus, err?.response?.status];
  for (const c of candidates) {
    const num = Number(c);
    if (Number.isInteger(num) && num >= 400 && num < 600) {
      return num;
    }
  }
  const msg = String(err?.message || '');
  if (/\b404\b|NOT_FOUND|not found|not supported for generateContent/i.test(msg)) return 404;
  if (/\b503\b|UNAVAILABLE|Service Unavailable|overloaded/i.test(msg)) return 503;
  if (/\b429\b|RESOURCE_EXHAUSTED|Too Many Requests|rate limit/i.test(msg)) return 429;
  return 500;
}

function isRetryableBusyError(err: any): boolean {
  const status = getErrorStatusCode(err);
  return status === 503 || status === 429;
}

function isModelNotFoundError(err: any): boolean {
  return getErrorStatusCode(err) === 404;
}

async function generateContentWith404Fallback(
  ai: GoogleGenAI,
  requestParams: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const models = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastErr: any = null;

  for (let i = 0; i < models.length; i++) {
    const modelName = models[i];
    try {
      return await ai.models.generateContent({
        ...requestParams,
        model: modelName,
      });
    } catch (err: any) {
      lastErr = err;
      if (isModelNotFoundError(err) && i < models.length - 1) {
        console.warn(`${modelName} returned 404, skipping to ${models[i + 1]}...`);
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}

/**
 * Endpoint: POST /api/transcribe
 * Transcribes audio verbatim as a JSON array of { word, start, end } objects.
 * Retries 503/429 up to 3 times (2s, 5s, 10s), skips straight to FALLBACK_MODEL on 404,
 * and falls back to FALLBACK_MODEL if retries fail.
 * Streams live retry status messages when SSE (`stream: true`) is requested.
 */
app.post('/api/transcribe', async (req: Request, res: Response) => {
  const wantsStream =
    Boolean(req.body?.stream) || Boolean(req.headers.accept?.includes('text/event-stream'));

  const sendSse = (payload: Record<string, unknown>) => {
    if (wantsStream && !res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  try {
    const { audioBase64, mimeType = 'audio/webm', fileName, customFillers = [] } = req.body;

    if (!audioBase64) {
      return res.status(400).json({ error: 'No audio data provided' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please check the Secrets panel in AI Studio.',
      });
    }

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
    }

    // Standardize mimeType (maps .mpeg, .mpg, .mpga, .mp3 -> audio/mpeg)
    const cleanMime = resolveGeminiAudioMimeType(mimeType, fileName);

    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    };

    const sanitizedCustomFillers: string[] = Array.isArray(customFillers)
      ? customFillers
          .map((w) => String(w || '').trim())
          .filter((w) => w.length > 0 && w.length <= 40)
          .slice(0, 30)
      : [];

    const customFillersPromptLine =
      sanitizedCustomFillers.length > 0
        ? `\n- Also preserve these speaker-specific filler words/phrases verbatim if uttered: ${sanitizedCustomFillers.map((w) => `"${w}"`).join(', ')}.`
        : '';

    const promptText = `Transcribe this speech recording VERBATIM in English as a JSON array of word objects with timestamps.
CRITICAL SPEECH COACHING INSTRUCTIONS:
- Return ONLY a JSON array where each element represents one spoken word in chronological order with:
  - "word": the exact spoken word (string)
  - "start": start time of the word in seconds (number)
  - "end": end time of the word in seconds (number)
- You MUST preserve all hesitation sounds, fillers, and stammers as separate word entries exactly as uttered, including:
  "um", "uh", "er", "ah", "like", "you", "know", "basically", "actually", "literally", "kind", "of", "sort", "i", "mean", "so", "yeah", "right", "matlab".${customFillersPromptLine}
- You MUST preserve all immediate repeated words or phrases as separate entries in order (e.g., "and", "and", "we", "need", "we", "need").
- Do NOT clean up, fix grammar, censor, or omit any spoken word or filler sound.
- Ensure "start" and "end" timestamps (in seconds) accurately reflect when each word begins and ends, including silent pauses between words.`;

    const wordArraySchema = {
      type: Type.ARRAY,
      description: 'Chronological array of every spoken word in the audio with start and end times in seconds.',
      items: {
        type: Type.OBJECT,
        properties: {
          word: {
            type: Type.STRING,
            description: 'Exact spoken word verbatim.',
          },
          start: {
            type: Type.NUMBER,
            description: 'Word start time in seconds.',
          },
          end: {
            type: Type.NUMBER,
            description: 'Word end time in seconds.',
          },
        },
        required: ['word', 'start', 'end'],
      },
    };

    const callTranscribeModel = async (modelName: string): Promise<TranscriptWord[]> => {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [audioPart, { text: promptText }],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: wordArraySchema,
        },
      });
      return parseWordsResponse(response.text || '[]');
    };

    let words: TranscriptWord[] | null = null;
    let lastError: any = null;

    // 1. Primary model call: on 404 skip immediately to FALLBACK_MODEL; on 503/429 retry up to 3 times (2s, 5s, 10s)
    try {
      words = await callTranscribeModel(PRIMARY_MODEL);
    } catch (primaryErr: any) {
      lastError = primaryErr;
      if (isModelNotFoundError(primaryErr)) {
        console.warn(`${PRIMARY_MODEL} returned 404, skipping directly to ${FALLBACK_MODEL}.`);
      } else if (isRetryableBusyError(primaryErr)) {
        for (let attempt = 1; attempt <= TRANSCRIBE_RETRY_DELAYS_MS.length; attempt++) {
          if (clientClosed) {
            return res.end();
          }
          const waitMs = TRANSCRIBE_RETRY_DELAYS_MS[attempt - 1];
          const statusMsg = `Service is busy, retrying (attempt ${attempt} of ${TRANSCRIBE_RETRY_DELAYS_MS.length})...`;
          console.warn(`${PRIMARY_MODEL} returned ${getErrorStatusCode(lastError)}. ${statusMsg}`);
          sendSse({ type: 'status', message: statusMsg, attempt, totalAttempts: TRANSCRIBE_RETRY_DELAYS_MS.length });

          await sleep(waitMs);
          if (clientClosed) {
            return res.end();
          }

          try {
            words = await callTranscribeModel(PRIMARY_MODEL);
            lastError = null;
            break;
          } catch (retryErr: any) {
            lastError = retryErr;
            if (isModelNotFoundError(retryErr) || !isRetryableBusyError(retryErr)) {
              break;
            }
          }
        }
      }
    }

    // 2. Fallback model if primary returned 404 or failed after retries
    if (words === null) {
      if (clientClosed) {
        return res.end();
      }
      const fallbackMsg = isModelNotFoundError(lastError)
        ? `Primary model unavailable, trying fallback model (${FALLBACK_MODEL})...`
        : `Primary model busy, trying fallback model (${FALLBACK_MODEL})...`;
      console.warn(`${PRIMARY_MODEL} failed (${getErrorStatusCode(lastError)}), trying ${FALLBACK_MODEL}:`, lastError?.message);
      sendSse({ type: 'status', message: fallbackMsg });

      try {
        words = await callTranscribeModel(FALLBACK_MODEL);
        lastError = null;
      } catch (fallbackErr: any) {
        lastError = fallbackErr;
        throw fallbackErr;
      }
    }

    const transcript = words.map((w) => w.word).join(' ').trim();
    if (wantsStream) {
      sendSse({ type: 'result', words, transcript });
      return res.end();
    }
    return res.json({ words, transcript });
  } catch (error: any) {
    console.error('Transcription error:', error);
    const statusCode = getErrorStatusCode(error);
    const message =
      error?.message || 'Failed to transcribe audio. Please try again or use the demo session.';

    if (wantsStream && res.headersSent) {
      sendSse({ type: 'error', status: statusCode, error: message });
      return res.end();
    }
    return res.status(statusCode).json({ error: message });
  }
});

/**
 * Endpoint: POST /api/coaching-tips
 * Generates 2 friendly, practical coaching tips for the two weakest metrics chosen in code.
 * Tells the model NOT to invent numbers.
 */
app.post('/api/coaching-tips', async (req: Request, res: Response) => {
  try {
    const { talkType, weakestMetrics, transcriptSnippet, coachingStyle = 'gentle' } = req.body;

    if (!weakestMetrics || !Array.isArray(weakestMetrics) || weakestMetrics.length === 0) {
      return res.status(400).json({ error: 'Missing weakestMetrics array' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const styleInstructions: Record<string, { label: string; guidance: string }> = {
      gentle: {
        label: 'Gentle',
        guidance:
          'Use warm, supportive, confidence-building language. Normalize the slip, frame feedback gently, and phrase the cue in a calm, reassuring voice.',
      },
      direct: {
        label: 'Direct',
        guidance:
          'Use crisp, blunt, no-fluff coaching language. Skip softening phrases and state exactly what went wrong and the exact physical correction in concise imperative sentences.',
      },
      exam_focused: {
        label: 'Exam-focused',
        guidance:
          'Use formal, assessment-oriented language framed around how an examiner, grading rubric, or viva/pitch panel evaluates delivery, clarity, and time discipline.',
      },
    };

    const resolvedStyle =
      styleInstructions[String(coachingStyle)] || styleInstructions.gentle;

    const systemInstruction = `You are an expert speech coach for university and school students.
You will be provided with exactly TWO metrics that are furthest from their targets for a presentation practice run, plus a requested Coaching Style.
For each of the two issues, generate:
1. "issue": A crisp, plain-language title of the problem (e.g., "Rushed Pace", "High Filler Word Count", "Unplanned Long Pauses", "Presentation Overrun").
2. "tip": ONE practical, actionable tip (1-2 sentences) with a concrete physical technique (e.g. taking a breath, grounding feet, pausing instead of saying "um", tapping notes).
3. "goal": ONE realistic target for the very next attempt (e.g., "Aim for under 5 filler words" or "Pace yourself to finish within 2 minutes").

COACHING STYLE (${resolvedStyle.label}):
- ${resolvedStyle.guidance}

CRITICAL RULES:
- Adjust ONLY the tone and wording to match the requested Coaching Style.
- Never invent, alter, or recalculate numbers, scores, or targets—stay strictly faithful to the provided metrics.
- Return strictly JSON matching the required schema.`;

    const prompt = `Talk Type: ${talkType || 'Presentation'}
Coaching Style: ${resolvedStyle.label}
Weakest Metrics (chosen in code):
${JSON.stringify(weakestMetrics, null, 2)}

${transcriptSnippet ? `Brief Transcript Sample: "${transcriptSnippet.slice(0, 400)}..."` : ''}

Provide coaching tips for these two metrics using the ${resolvedStyle.label} coaching style.`;

    const response = await generateContentWith404Fallback(ai, {
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tips: {
              type: Type.ARRAY,
              description: 'Exactly 2 coaching tips corresponding to the weakest metrics.',
              items: {
                type: Type.OBJECT,
                properties: {
                  metricId: { type: Type.STRING },
                  issue: { type: Type.STRING },
                  tip: { type: Type.STRING },
                  goal: { type: Type.STRING },
                },
                required: ['metricId', 'issue', 'tip', 'goal'],
              },
            },
          },
          required: ['tips'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{"tips":[]}');
    return res.json(parsed);
  } catch (error: any) {
    console.error('Coaching tips error:', error);
    return res.status(500).json({
      error: error?.message || 'Failed to generate coaching tips.',
    });
  }
});

/**
 * Endpoint: POST /api/ask-coach
 * Grounded Q&A over current run metrics, word timestamps array, and previous run metrics.
 */
app.post('/api/ask-coach', async (req: Request, res: Response) => {
  try {
    const {
      question,
      currentRunMetrics,
      words = [],
      previousRunMetrics = null,
      history = [],
    } = req.body;

    const trimmedQuestion = String(question || '').trim();
    if (!trimmedQuestion) {
      return res.status(400).json({ error: 'Please enter a question for your coach.' });
    }
    if (!currentRunMetrics) {
      return res.status(400).json({ error: 'Missing current run metrics context.' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const systemInstruction = `You are SpeakSharp's grounded speech coach answering a student's question about their speech recording.
CRITICAL GROUNDING & STYLE RULES:
- Answer ONLY from the provided data (current run's computed metrics, the word array with start/end timestamps in seconds, and the previous run's metrics if provided).
- Cite specific times (e.g. "at 42.0s" or "18.2s–20.4s") or exact words and numbers from the provided data.
- Keep your reply strictly UNDER 80 words.
- If the provided data does not support an answer (e.g., questions about body language, eye contact, slide layout, audience reaction, or a previous run when none is provided), say "I can't tell from this recording" and do not guess or invent facts.`;

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: any) => `${m?.role === 'assistant' ? 'Coach' : 'Student'}: ${String(m?.content || '').trim()}`)
          .join('\n')
      : '';

    const contextPayload = {
      currentRunMetrics,
      wordsWithTimestamps: Array.isArray(words) ? words : [],
      previousRunMetrics,
    };

    const prompt = `SPEECH RUN DATA (SOURCE OF TRUTH):
${JSON.stringify(contextPayload)}

${safeHistory ? `RECENT CONVERSATION:\n${safeHistory}\n\n` : ''}STUDENT QUESTION:
${trimmedQuestion}`;

    const response = await generateContentWith404Fallback(ai, {
      contents: prompt,
      config: {
        systemInstruction,
      },
    });

    const answer = (response.text || '').trim() || "I can't tell from this recording.";
    return res.json({ answer });
  } catch (error: any) {
    console.error('Ask coach error:', error);
    const statusCode = getErrorStatusCode(error);
    return res.status(statusCode).json({
      error: error?.message || 'Failed to get an answer from your coach.',
    });
  }
});

/**
 * Endpoint: POST /api/section-insight
 * Explains what happened in a user-selected timeline slice using ONLY that section's words, timestamps, and stats.
 * Strictly under 60 words, citing specific words or times, or saying "I can't tell from this recording".
 */
app.post('/api/section-insight', async (req: Request, res: Response) => {
  try {
    const {
      startSeconds,
      endSeconds,
      sectionTranscript = '',
      words = [],
      stats,
    } = req.body;

    if (!stats || typeof startSeconds !== 'number' || typeof endSeconds !== 'number') {
      return res.status(400).json({ error: 'Missing section range or stats.' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const systemInstruction = `You are SpeakSharp's grounded speech coach analyzing ONLY ONE selected section of a speech recording.
CRITICAL GROUNDING & LENGTH RULES:
- Use ONLY the provided section's words, timestamps (in seconds), and computed stats.
- Answer strictly in UNDER 60 words (aim for 30-55 words).
- Cite specific words and/or timestamps from this section (e.g., "um" at 18.4s, 2.3s pause from 21.0s to 23.3s, or 175 WPM).
- Do NOT invent external causes, body language, audience reaction, or events outside this section.
- If the provided words, timestamps, and stats do not support an explanation (for example, zero words and zero pauses, or missing data), say "I can't tell from this recording."`;

    const safeWords = Array.isArray(words)
      ? words.slice(0, 220).map((w: any) => ({
          word: String(w?.word ?? ''),
          start: Number(w?.start ?? 0),
          end: Number(w?.end ?? 0),
        }))
      : [];

    const payload = {
      sectionRangeSeconds: {
        start: Number(startSeconds.toFixed(1)),
        end: Number(endSeconds.toFixed(1)),
        duration: Number(Math.max(0, endSeconds - startSeconds).toFixed(1)),
      },
      sectionTranscript: String(sectionTranscript || '').slice(0, 1500),
      sectionStats: stats,
      wordsWithTimestamps: safeWords,
    };

    const prompt = `SELECTED SECTION DATA (ONLY SOURCE OF TRUTH):
${JSON.stringify(payload)}

Explain briefly what happened in this section (under 60 words, citing specific words or timestamps, or say "I can't tell from this recording").`;

    const response = await generateContentWith404Fallback(ai, {
      contents: prompt,
      config: {
        systemInstruction,
      },
    });

    let answer = (response.text || '').trim();
    if (!answer) {
      answer = "I can't tell from this recording.";
    } else {
      const wordTokens = answer.split(/\s+/).filter(Boolean);
      if (wordTokens.length > 59) {
        answer = `${wordTokens.slice(0, 58).join(' ').replace(/[.,;:!?-]+$/, '')}.`;
      }
    }

    return res.json({ answer });
  } catch (error: any) {
    console.error('Section insight error:', error);
    const statusCode = getErrorStatusCode(error);
    return res.status(statusCode).json({
      error: error?.message || 'Failed to analyze this section.',
    });
  }
});

/**
 * Endpoint: POST /api/comment-reply
 * Grounded Q&A for a margin comment thread with Gemini, strictly under 60 words,
 * citing specific words or times, and saying "I can't tell from this recording" when unsure.
 */
app.post('/api/comment-reply', async (req: Request, res: Response) => {
  try {
    const {
      question,
      threadObservation,
      timestampSeconds,
      words = [],
      stats,
      maxWords: rawMaxWords,
    } = req.body;
    const trimmed = String(question || '').trim();
    if (!trimmed) {
      return res.status(400).json({ error: 'Please enter a reply or question.' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const maxWords = Number(rawMaxWords) === 40 ? 40 : 60;
    const aimRange = maxWords === 40 ? '12-32' : '25-50';

    const systemInstruction = `You are SpeakSharp's grounded speech coach answering a student's question about one specific speech moment (${threadObservation} at ${timestampSeconds}s).
CRITICAL GROUNDING & LENGTH RULES:
- Use ONLY the provided moment's words, timestamps (in seconds), and stats.
- Answer strictly in UNDER ${maxWords} words (aim for ${aimRange} words).
- Cite specific words and/or timestamps from this moment when helpful.
- If the provided data does not support an answer, say "I can't tell from this recording."`;

    const safeWords = Array.isArray(words)
      ? words.slice(0, 100).map((w: any) => ({
          word: String(w?.word ?? ''),
          start: Number(w?.start ?? 0),
          end: Number(w?.end ?? 0),
        }))
      : [];

    const payload = {
      timestampSeconds: Number(Number(timestampSeconds || 0).toFixed(1)),
      observation: String(threadObservation || ''),
      wordsWithTimestamps: safeWords,
      momentStats: stats || {},
    };

    const prompt = `COMMENT MOMENT (SOURCE OF TRUTH):
${JSON.stringify(payload)}

STUDENT QUESTION:
${trimmed}`;

    const response = await generateContentWith404Fallback(ai, {
      contents: prompt,
      config: {
        systemInstruction,
      },
    });

    let answer = (response.text || '').trim();
    if (!answer) {
      answer = "I can't tell from this recording.";
    } else {
      const wordTokens = answer.split(/\s+/).filter(Boolean);
      const maxAllowed = maxWords - 1;
      if (wordTokens.length > maxAllowed) {
        answer = `${wordTokens
          .slice(0, maxAllowed - 1)
          .join(' ')
          .replace(/[.,;:!?-]+$/, '')}.`;
      }
    }

    return res.json({ answer });
  } catch (error: any) {
    console.error('Comment reply error:', error);
    const statusCode = getErrorStatusCode(error);
    return res.status(statusCode).json({
      error: error?.message || 'Failed to get coach reply.',
    });
  }
});

/**
 * Endpoint: POST /api/wrapped-captions
 * Generates 5 concise one-line editorial captions for "Your Talk, Wrapped" strictly from code-computed metrics.
 */
app.post('/api/wrapped-captions', async (req: Request, res: Response) => {
  try {
    const { stats } = req.body;
    if (!stats || typeof stats !== 'object') {
      return res.status(400).json({ error: 'Missing wrapped stats payload.' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const systemInstruction = `You write 5 crisp one-line captions for a student's speech practice recap called "Your Talk, Wrapped".
CRITICAL RULES:
- Each caption must be a single short sentence (strictly 6 to 14 words).
- All numbers are computed in code and supplied in the JSON input. NEVER invent, change, or estimate any numbers.
- If you cite a number, cite the exact number from the input JSON.
- Match each screen's focus:
  1. "guessCaption": noticing how many filler words showed up in this talk.
  2. "replayCaption": listening back to pacing, filler bubbles, and pauses over 1 second.
  3. "cleanerCaption": trimming filler clutter from the two heaviest lines.
  4. "missionCaption": picking one clear focus area for the next rehearsal.
  5. "progressCaption": tracking filler words per minute across comparable runs.
- Return strictly JSON matching the schema.`;

    const prompt = `CODE-COMPUTED RUN STATS (SOURCE OF TRUTH):
${JSON.stringify(stats)}

Write the 5 one-line captions.`;

    const response = await generateContentWith404Fallback(ai, {
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            guessCaption: { type: Type.STRING },
            replayCaption: { type: Type.STRING },
            cleanerCaption: { type: Type.STRING },
            missionCaption: { type: Type.STRING },
            progressCaption: { type: Type.STRING },
          },
          required: [
            'guessCaption',
            'replayCaption',
            'cleanerCaption',
            'missionCaption',
            'progressCaption',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json(parsed);
  } catch (error: any) {
    console.error('Wrapped captions error:', error);
    const statusCode = getErrorStatusCode(error);
    return res.status(statusCode).json({
      error: error?.message || 'Failed to generate wrapped captions.',
    });
  }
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
