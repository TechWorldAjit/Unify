import express from 'express';
import { z } from 'zod';
import { AIConversation, Resource } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { extractTextFromUploadedFile, generateGeminiContent } from '../services/gemini.js';

const router = express.Router();
router.use(requireAuth());

async function resolveMaterialInput(req) {
  let text = (req.body.text || '').toString().trim();
  let inlinePart = null;
  let sourceTitle = '';

  if (req.file) {
    sourceTitle = req.file.originalname;
    const extracted = await extractTextFromUploadedFile(req.file);
    if (extracted.text) {
      text = text ? `${text}\n\n${extracted.text}` : extracted.text;
    }
    if (extracted.inlinePart) {
      inlinePart = extracted.inlinePart;
    }
  } else if (req.body.resourceId) {
    const resource = await Resource.findOne({
      _id: req.body.resourceId,
      university: req.universityId,
      isRemoved: false,
    }).lean();
    if (resource) {
      sourceTitle = resource.title;
      const metaHeader = `Resource Title: ${resource.title}\nSubject: ${resource.subject}\nCourse: ${resource.course} (${resource.department})\nDescription: ${resource.description || 'N/A'}`;
      let fetchedText = '';
      try {
        const resp = await fetch(resource.file.url);
        if (resp.ok) {
          const buf = Buffer.from(await resp.arrayBuffer());
          const extracted = await extractTextFromUploadedFile({
            buffer: buf,
            mimetype: resource.file.mimeType,
            originalname: resource.file.originalName,
          });
          fetchedText = extracted.text;
          if (!inlinePart && extracted.inlinePart) inlinePart = extracted.inlinePart;
        }
      } catch {
        // Fallback to metadata if remote download fails
      }
      text = [text, metaHeader, fetchedText].filter(Boolean).join('\n\n');
    }
  }

  return { text, inlinePart, sourceTitle };
}

router.get('/conversations', async (req, res, next) => {
  try {
    const list = await AIConversation.find({ user: req.user._id, university: req.universityId })
      .select('mode title lastUsedAt createdAt')
      .sort({ lastUsedAt: -1 })
      .limit(40)
      .lean();
    res.json({ conversations: list });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', async (req, res, next) => {
  try {
    const conv = await AIConversation.findOne({
      _id: req.params.id,
      user: req.user._id,
      university: req.universityId,
    }).lean();
    if (!conv) return res.status(404).json({ error: 'AI conversation not found.' });
    res.json({ conversation: conv });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', async (req, res, next) => {
  try {
    await AIConversation.deleteOne({ _id: req.params.id, user: req.user._id, university: req.universityId });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/chat', async (req, res, next) => {
  try {
    const schema = z.object({
      prompt: z.string().trim().min(1).max(8000),
      mode: z.enum(['chat', 'study_assistant']).optional().default('chat'),
      subject: z.string().trim().max(120).optional().default(''),
      conversationId: z.string().trim().optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Prompt is required.' });
    }
    const { prompt, mode, subject, conversationId } = parsed.data;

    let conv = conversationId
      ? await AIConversation.findOne({ _id: conversationId, user: req.user._id, university: req.universityId })
      : null;

    if (!conv) {
      conv = await AIConversation.create({
        user: req.user._id,
        university: req.universityId,
        mode,
        title: prompt.slice(0, 64),
        messages: [],
      });
    }

    const history = conv.messages.slice(-12).map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const systemInstruction =
      mode === 'study_assistant'
        ? `You are UNIFY AI Study Assistant for ${req.user.fullName} (${req.user.role} in ${req.user.department} at ${req.user.university?.name || 'their university'}). ${subject ? `Current academic subject: ${subject}. ` : ''}Give accurate, clear, step-by-step academic explanations with concrete examples and concise study takeaways.`
        : `You are UNIFY AI Assistant, a helpful university community assistant for ${req.user.fullName} (${req.user.role} in ${req.user.department} at ${req.user.university?.name || 'their university'}). Help with coursework, academic guidance, campus productivity, and questions clearly and concisely.`;

    const contents = [...history, { role: 'user', parts: [{ text: prompt }] }];
    const { text: reply, model } = await generateGeminiContent({ systemInstruction, contents });

    conv.messages.push({ role: 'user', content: prompt });
    conv.messages.push({ role: 'model', content: reply, metadata: { model, subject } });
    conv.lastUsedAt = new Date();
    await conv.save();

    res.json({
      reply,
      model,
      conversationId: conv._id,
      conversation: conv,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/summarize', (req, res, next) => {
  uploadSingle('file', 15 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const { text, inlinePart, sourceTitle } = await resolveMaterialInput(req);
    if (!text && !inlinePart) {
      return res.status(400).json({ error: 'Provide study notes text, upload a PDF/TXT/image file, or choose a campus resource.' });
    }

    const parts = [];
    if (inlinePart) parts.push(inlinePart);
    parts.push({
      text: `Summarize the following study material clearly for a university student.\nFormat with clean markdown headings:\n- **Overview** (2-3 sentences)\n- **Key Concepts** (bullet points)\n- **Important Definitions / Formulas**\n- **Exam Takeaways & Quick Review Questions**\n\n${text ? `Material:\n${text}` : ''}`,
    });

    const { text: summary, model } = await generateGeminiContent({
      systemInstruction: 'You are an expert university academic summarizer. Be precise, structured, and faithful to the provided notes.',
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 2500 },
    });

    const conv = await AIConversation.create({
      user: req.user._id,
      university: req.universityId,
      mode: 'summarizer',
      title: `Summary: ${(sourceTitle || text.slice(0, 50) || 'Study Notes').trim()}`,
      messages: [
        { role: 'user', content: sourceTitle ? `Summarize ${sourceTitle}` : text.slice(0, 600) },
        { role: 'model', content: summary, metadata: { model } },
      ],
    });

    res.json({ summary, model, conversationId: conv._id });
  } catch (err) {
    next(err);
  }
});

router.post('/quiz', (req, res, next) => {
  uploadSingle('file', 15 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const count = Math.min(15, Math.max(3, Number.parseInt(req.body.count, 10) || 5));
    const difficulty = ['easy', 'medium', 'hard'].includes(req.body.difficulty) ? req.body.difficulty : 'medium';
    const { text, inlinePart, sourceTitle } = await resolveMaterialInput(req);

    if (!text && !inlinePart) {
      return res.status(400).json({ error: 'Provide study material, upload a file, or select a resource to generate a quiz.' });
    }

    const parts = [];
    if (inlinePart) parts.push(inlinePart);
    parts.push({
      text: `Generate a ${difficulty} difficulty multiple-choice quiz with exactly ${count} questions based on the material below. Return STRICT JSON only matching this shape:\n{"title":"string","questions":[{"id":1,"question":"string","options":["A","B","C","D"],"correctIndex":0,"explanation":"string"}]}\n\n${text ? `Material:\n${text}` : ''}`,
    });

    const { text: rawJson, model } = await generateGeminiContent({
      systemInstruction: 'You are a university quiz generator. Output strictly valid JSON with no markdown fences.',
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 3500,
        responseMimeType: 'application/json',
      },
    });

    let quiz;
    try {
      const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      quiz = JSON.parse(cleaned);
    } catch {
      return res.status(502).json({ error: 'AI response could not be parsed as quiz JSON. Please retry.' });
    }

    if (!quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
      return res.status(502).json({ error: 'Generated quiz was empty. Please try with more material.' });
    }

    const conv = await AIConversation.create({
      user: req.user._id,
      university: req.universityId,
      mode: 'quiz_generator',
      title: quiz.title || `Quiz: ${sourceTitle || 'Study Material'}`,
      messages: [
        { role: 'user', content: `Generate ${count} ${difficulty} questions` },
        { role: 'model', content: JSON.stringify(quiz), metadata: { model, quiz } },
      ],
    });

    res.json({ quiz, model, conversationId: conv._id });
  } catch (err) {
    next(err);
  }
});

router.post('/writing', async (req, res, next) => {
  try {
    const schema = z.object({
      text: z.string().trim().min(5).max(12000),
      task: z
        .enum(['improve_clarity', 'academic_tone', 'grammar_fix', 'concise', 'expand_outline', 'email_professor'])
        .optional()
        .default('improve_clarity'),
      instructions: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide at least 5 characters of text.' });
    }
    const { text, task, instructions } = parsed.data;

    const taskPrompts = {
      improve_clarity: 'Improve clarity, flow, and structure while preserving the author’s meaning.',
      academic_tone: 'Rewrite in polished, formal academic writing suitable for university assignments.',
      grammar_fix: 'Fix grammar, spelling, punctuation, and awkward phrasing with minimal style changes.',
      concise: 'Make the text significantly tighter and more concise without losing key points.',
      expand_outline: 'Expand this outline or draft into well-structured academic paragraphs.',
      email_professor: 'Rewrite as a respectful, clear, and concise email to a university professor or administrator.',
    };

    const { text: result, model } = await generateGeminiContent({
      systemInstruction: 'You are UNIFY AI Writing Assistant for university students and faculty. Provide the improved version first, followed by a brief bullet list of 2-4 key improvements made.',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Goal: ${taskPrompts[task]}\n${instructions ? `Extra instructions: ${instructions}\n` : ''}\nOriginal text:\n${text}`,
            },
          ],
        },
      ],
      generationConfig: { temperature: 0.4, maxOutputTokens: 2500 },
    });

    const conv = await AIConversation.create({
      user: req.user._id,
      university: req.universityId,
      mode: 'writing_assistant',
      title: `Writing (${task.replace(/_/g, ' ')}): ${text.slice(0, 40)}`,
      messages: [
        { role: 'user', content: text },
        { role: 'model', content: result, metadata: { model, task } },
      ],
    });

    res.json({ result, model, conversationId: conv._id });
  } catch (err) {
    next(err);
  }
});

export default router;
