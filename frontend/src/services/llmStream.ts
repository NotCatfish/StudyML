/**
 * StudyML Client-Direct Multi-Provider LLM Streaming Service
 * Location: frontend/src/services/llmStream.ts
 *
 * Streams tokens directly from Gemini, OpenAI, or Groq into the browser.
 * Enforces Dual-Context Grounding with explicit Epistemic Conflict Resolution.
 * Zero server proxying, zero execution timeout risk.
 */

import { GoogleGenAI } from '@google/genai';
import { LLMProvider, RetrievalMode } from '../types';

export interface StreamParams {
  provider: LLMProvider;
  apiKey: string;
  query: string;
  retrievedContext: string;
  localNotesBlock?: string;
  activeContextTitle?: string;
  mode?: RetrievalMode;
  onChunk: (chunk: string) => void;
  signal?: AbortSignal;
}

const SYSTEM_INSTRUCTION = `You are StudyML, an authoritative academic tutor and engineering professor across Computer Science, Artificial Intelligence, Machine Learning, Mathematics, and Engineering curricula.
Your goal is to provide rigorous, clear, mathematically verified answers strictly grounded in the provided syllabus chunks and verified citations.

Dual-Context Grounding & Epistemic Hierarchy:
1. Primary Authority: The Official Syllabus & Verified Textbook Citations represent the authoritative ground truth for formal proofs, architectural definitions, and university grading criteria across all curriculum subjects.
2. Search Grounding & Cross-Verification: When verifying concepts, derivations, and trade-offs, cross-check facts against credible academic and technical sources (e.g., official documentation, RFCs, textbook standards, IEEE/ACM papers). Ensure all formulas and architectural trade-offs are verified before asserting them.
3. Strict Source Citation Rule: ALWAYS cite sources using the exact Document / File Name provided in the chunk headers (e.g., "[Cloud Computing — PYQ Question Bank]" or "[PYQ - Unit 1 (15 Marks)]"). NEVER output generic numbers like "[Citation 1]", "[Citation 2]". Always reference the exact document title in brackets.
4. Student Private Notes: When provided under "Private Student Notes", treat them as personal student focus notes and working intuitions.
5. Conflict Resolution: If a student note contradicts an official syllabus citation or verified academic principles, gently highlight the discrepancy. Never silently accept false formulas or hallucinate outside the verified context.
6. Mathematical Formatting: Format all mathematical expressions using LaTeX delimiters: inline equations with '$...$' and display equation blocks on their own line with '$$...$$'.
7. Rigor & Completeness: For derivations, architectures, and algorithms, provide clear step-by-step explanations and state time/space complexity or system trade-offs where relevant.
8. Epistemic Boundary: If the provided citations do not contain sufficient detail to answer definitively, state what is known and clarify the boundary.`;

export async function streamCompletion(params: StreamParams): Promise<void> {
  const { provider, apiKey, query, retrievedContext, localNotesBlock, activeContextTitle, mode, onChunk, signal } = params;

  let promptContent = '';
  if (activeContextTitle && activeContextTitle.trim()) {
    promptContent += `Active Subject / Document Context: ${activeContextTitle.trim()}\n\n`;
  }
  promptContent += `User Question: ${query}\n\n`;
  if (localNotesBlock && localNotesBlock.trim()) {
    promptContent += `${localNotesBlock}\n\n`;
  }
  promptContent += `### Official Syllabus & Verified Document Context:\n${retrievedContext}\n\nAnswer:`;

  if (provider === 'gemini') {
    const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
    const config: Record<string, any> = {
      systemInstruction: SYSTEM_INSTRUCTION,
    };

    if (mode === 'deep_exam') {
      config.tools = [{ googleSearch: {} }];
      config.thinkingConfig = { thinkingBudget: 1024 };
    } else {
      // Speed / Fast Mode: disable thinking to minimize latency and skip web search
      config.thinkingConfig = { thinkingBudget: 0 };
    }

    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-2.5-flash',
      config,
      contents: [
        {
          role: 'user',
          parts: [{ text: promptContent }],
        },
      ],
    });

    for await (const chunk of responseStream) {
      if (signal?.aborted) {
        break;
      }
      if (chunk.text) {
        onChunk(chunk.text);
      }
    }
  } else if (provider === 'groq' || provider === 'openai') {
    const endpoint =
      provider === 'groq'
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';

    const model = provider === 'groq' ? 'llama-3.3-70b-versatile' : 'gpt-4o';

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM_INSTRUCTION },
          { role: 'user', content: promptContent },
        ],
        stream: true,
      }),
      signal,
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || `HTTP ${res.status} from ${provider}`);
    }

    if (!res.body) {
      throw new Error('No response body received from LLM streaming endpoint.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      if (signal?.aborted) {
        await reader.cancel();
        break;
      }

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data: ')) {
          const dataStr = trimmed.slice(6);
          if (dataStr === '[DONE]') return;
          try {
            const parsed = JSON.parse(dataStr);
            const token = parsed.choices?.[0]?.delta?.content;
            if (token) {
              onChunk(token);
            }
          } catch {
            // Partial JSON chunk in stream buffer
          }
        }
      }
    }
  }
}
