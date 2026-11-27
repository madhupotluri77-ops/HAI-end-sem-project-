import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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

/**
 * Endpoint: POST /api/transcribe
 * Transcribes audio verbatim, strictly preserving fillers, false starts, and repetitions
 */
app.post('/api/transcribe', async (req: Request, res: Response) => {
  try {
    const { audioBase64, mimeType = 'audio/webm' } = req.body;

    if (!audioBase64) {
      return res.status(400).json({ error: 'No audio data provided' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please check the Secrets panel in AI Studio.',
      });
    }

    const cleanMime = mimeType.split(';')[0].trim() || 'audio/webm';

    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: audioBase64,
      },
    };

    const promptText = `Transcribe this speech recording VERBATIM in English.
CRITICAL SPEECH COACHING INSTRUCTIONS:
- You are producing a verbatim transcript for a public speaking coach.
- You MUST preserve all hesitation sounds, fillers, and stammers exactly as uttered, including:
  "um", "uh", "er", "ah", "like", "you know", "basically", "actually", "literally", "kind of", "sort of", "i mean", "so yeah", "right".
- You MUST preserve all immediate repeated words, false starts, or stammers (e.g. "and and", "we need we need", "I think, I think", "th-that").
- Do NOT clean up, fix grammar, censor, or omit any spoken word or filler sound.
- Return ONLY the exact verbatim transcript as plain text.`;

    let transcript = '';
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [audioPart, { text: promptText }],
        },
      });
      transcript = response.text || '';
    } catch (modelErr: any) {
      console.warn('gemini-3.5-transcribe attempt had an issue, falling back to gemini-4-hydrogen:', modelErr?.message);
      const fallbackResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [audioPart, { text: promptText }],
        },
      });
      transcript = fallbackResponse.text || '';
    }

    return res.json({ transcript: transcript.trim() });
  } catch (error: any) {
    console.error('Transcription error:', error);
    return res.status(500).json({
      error: error?.message || 'Failed to transcribe audio. Please try again or use the demo session.',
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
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
    });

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
    return res.status(500).json({
      error: error?.message || 'Speech clarity analysis could not be completed.',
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
    const { talkType, targetDuration, weakestMetrics, allMetrics, transcript, transcriptSnippet } = req.body;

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

    const systemInstruction = `You are a supportive, expert speech coach for students.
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

Weakest Metrics (chosen in code):
${JSON.stringify(weakestMetrics, null, 2)}

${allMetrics ? `All Evaluation Metrics:\n${JSON.stringify(allMetrics, null, 2)}\n` : ''}
${fullTranscript ? `Actual Presentation Transcript:\n"${fullTranscript}"` : ''}

Generate the 2 targeted coaching tips and the personalized feedback summary.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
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
