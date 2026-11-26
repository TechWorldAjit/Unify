import { env } from '../config/env.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const CANDIDATE_MODELS = [
  env.geminiModel,
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

async function callModel(model, payload, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.geminiApiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
      err.statusCode = res.status;
      err.retryable = [404, 429, 500, 502, 503, 504].includes(res.status);
      throw err;
    }
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    if (!text) {
      const err = new Error('Gemini returned an empty response.');
      err.statusCode = 502;
      err.retryable = true;
      throw err;
    }
    return { text, model };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error(`Model ${model} timed out`);
      timeoutErr.statusCode = 504;
      timeoutErr.retryable = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateGeminiContent({
  systemInstruction,
  contents,
  generationConfig = {},
}) {
  if (!env.geminiApiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in .env.');
    err.statusCode = 503;
    throw err;
  }

  const payload = {
    contents,
    ...(systemInstruction
      ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
      : {}),
    generationConfig: {
      temperature: 0.5,
      maxOutputTokens: 2048,
      ...generationConfig,
    },
  };

  let lastErr;
  for (const model of CANDIDATE_MODELS) {
    try {
      return await callModel(model, payload);
    } catch (err) {
      lastErr = err;
      if (!err.retryable) break;
    }
  }
  const finalErr = new Error(lastErr?.message || 'Gemini AI request failed.');
  finalErr.statusCode = lastErr?.statusCode && lastErr.statusCode >= 400 ? 502 : 502;
  throw finalErr;
}

export async function extractTextFromUploadedFile(file) {
  if (!file || !file.buffer) return { text: '', inlinePart: null };
  const mime = file.mimetype || '';
  if (mime.startsWith('text/') || mime === 'application/json' || /\.(md|txt|csv)$/i.test(file.originalname || '')) {
    return { text: file.buffer.toString('utf8').slice(0, 45000), inlinePart: null };
  }
  if (mime === 'application/pdf' || /\.pdf$/i.test(file.originalname || '')) {
    try {
      const { createRequire } = await import('module');
      const require = createRequire(import.meta.url);
      const pdfParse = require('pdf-parse/lib/pdf-parse.js');
      const parsed = await pdfParse(file.buffer);
      if (parsed?.text && parsed.text.trim().length > 40) {
        return { text: parsed.text.slice(0, 45000), inlinePart: null };
      }
    } catch {
      // Fallback to sending PDF bytes directly to Gemini multimodal input
    }
    return {
      text: '',
      inlinePart: {
        inlineData: {
          mimeType: 'application/pdf',
          data: file.buffer.toString('base64'),
        },
      },
    };
  }
  if (mime.startsWith('image/')) {
    return {
      text: '',
      inlinePart: {
        inlineData: {
          mimeType: mime,
          data: file.buffer.toString('base64'),
        },
      },
    };
  }
  return { text: '', inlinePart: null };
}
