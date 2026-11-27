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
 * Transcribes audio verbatim, strictly preserving fillers and repetitions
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

    // Standardize mimeType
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
- You MUST preserve all immediate repeated words or phrases (e.g. "and and", "we need we need", "I think I think").
- Do NOT clean up, fix grammar, censor, or omit any spoken word or filler sound.
- Return ONLY the exact verbatim transcript as plain text.`;

    // Attempt with gemini-3.5-transcribe first (or gemini-3.8-flash fallback)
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
      console.warn('gemini-3.5-transcribe attempt had an issue, falling back to gemini-3.8-flash:', modelErr?.message);
      const fallbackResponse = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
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
 * Endpoint: POST /api/coaching-tips
 * Generates 2 friendly, practical coaching tips for the two weakest metrics chosen in code.
 * Tells the model NOT to invent numbers.
 */
app.post('/api/coaching-tips', async (req: Request, res: Response) => {
  try {
    const { talkType, weakestMetrics, transcriptSnippet } = req.body;

    if (!weakestMetrics || !Array.isArray(weakestMetrics) || weakestMetrics.length === 0) {
      return res.status(400).json({ error: 'Missing weakestMetrics array' });
    }

    const ai = getAiClient();
    if (!ai) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const systemInstruction = `You are a supportive, expert speech coach for university and school students.
You will be provided with exactly TWO metrics that are furthest from their targets for a presentation practice run.
For each of the two issues, generate:
1. "issue": A crisp, plain-language title of the problem (e.g., "Rushed Pace", "High Filler Word Count", "Unplanned Long Pauses", "Presentation Overrun").
2. "tip": ONE practical, actionable, reassuring tip (1-2 sentences). Give concrete physical techniques (e.g. taking a breath, grounding feet, pausing instead of saying "um", tapping notes).
3. "goal": ONE realistic target for the very next attempt (e.g., "Aim for under 5 filler words" or "Pace yourself to finish within 2 minutes").

CRITICAL RULES:
- Never invent numbers or contradict the provided metrics.
- Keep tips friendly, encouraging, and free of academic jargon.
- Return strictly JSON matching the required schema.`;

    const prompt = `Talk Type: ${talkType || 'Presentation'}
Weakest Metrics (chosen in code):
${JSON.stringify(weakestMetrics, null, 2)}

${transcriptSnippet ? `Brief Transcript Sample: "${transcriptSnippet.slice(0, 400)}..."` : ''}

Provide coaching tips for these two metrics.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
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
                required: ['issue', 'tip', 'goal'],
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
