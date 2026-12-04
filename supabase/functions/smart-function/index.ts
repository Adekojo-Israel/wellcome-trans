// WELLCOME AI — authenticated Gemini primary + Groq backup.
// Deploy with: supabase functions deploy smart-function
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});

async function askGemini(apiKey: string, prompt: string, history: Array<{role:string;content:string}>) {
  const contents = [...history, { role: 'user', content: prompt }].slice(-10).map(item => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.content.slice(0, 5000) }],
  }));
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents, generationConfig: { temperature: 0.25, maxOutputTokens: 1800 } }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Gemini ${response.status}: ${data?.error?.message || 'request failed'}`);
  const answer = data?.candidates?.[0]?.content?.parts?.map((part: {text?:string}) => part.text || '').join('').trim();
  if (!answer) throw new Error('Gemini returned an empty answer.');
  return answer;
}

async function askGroq(apiKey: string, system: string, prompt: string, history: Array<{role:string;content:string}>) {
  const messages = [
    { role: 'system', content: system },
    ...history.slice(-8).map(item => ({ role: item.role === 'assistant' ? 'assistant' : 'user', content: item.content.slice(0, 4000) })),
    { role: 'user', content: prompt },
  ];
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model: 'llama-3.3-70b-versatile', messages, temperature: 0.25, max_tokens: 1800 }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Backup AI ${response.status}: ${data?.error?.message || 'request failed'}`);
  const answer = data?.choices?.[0]?.message?.content?.trim();
  if (!answer) throw new Error('Backup AI returned an empty answer.');
  return answer;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const authorization = req.headers.get('Authorization') || '';
    if (!supabaseUrl || !anonKey || !authorization.startsWith('Bearer ')) return json({ error: 'Sign in to your WELLCOME workspace first.' }, 401);
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: authorization } });
    if (!authResponse.ok) return json({ error: 'Your session could not be verified. Please sign in again.' }, 401);
    const user = await authResponse.json();
    if (!user?.id) return json({ error: 'The signed-in user could not be verified.' }, 401);

    const body = await req.json();
    if (body?.action === 'transcribe_audio') {
      const audioBase64 = String(body?.audioBase64 || '');
      const mimeType = String(body?.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      if (!audioBase64 || audioBase64.length > 9_500_000) return json({ error: 'Audio is missing or too large. Keep recordings short and under 7 MB.' }, 400);
      if (!['audio/webm','audio/ogg','audio/wav','audio/mp4','audio/mpeg'].includes(mimeType)) return json({ error: 'This audio format is not supported for transcription.' }, 415);
      const failures: string[] = [];
      const geminiKey = Deno.env.get('GEMINI_API_KEY');
      const groqKey = Deno.env.get('GROQ_API_KEY');
      if (geminiKey) {
        try {
          const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ role: 'user', parts: [
              { inline_data: { mime_type: mimeType, data: audioBase64 } },
              { text: 'Transcribe this audio faithfully. Return only the spoken words. Preserve names, amounts, dates, quantities and references exactly as heard. Mark genuinely unintelligible speech as [unclear]; do not guess or correct missing information.' }
            ] }], generationConfig: { temperature: 0, maxOutputTokens: 1800 } })
          });
          const result = await response.json().catch(() => ({}));
          const transcript = result?.candidates?.[0]?.content?.parts?.map((part: {text?:string}) => part.text || '').join('').trim();
          if (!response.ok || !transcript) throw new Error(`Gemini transcription ${response.status}: ${result?.error?.message || 'no transcript returned'}`);
          return json({ transcript, provider: 'Gemini' });
        } catch (error) { failures.push(error instanceof Error ? error.message : 'Gemini transcription failed'); }
      }
      if (groqKey) {
        try {
          const bytes = Uint8Array.from(atob(audioBase64), char => char.charCodeAt(0));
          const extension = mimeType === 'audio/ogg' ? 'ogg' : mimeType === 'audio/wav' ? 'wav' : mimeType === 'audio/mp4' ? 'm4a' : mimeType === 'audio/mpeg' ? 'mp3' : 'webm';
          const form = new FormData();
          form.append('file', new Blob([bytes], { type: mimeType }), `voice-note.${extension}`);
          form.append('model', 'whisper-large-v3-turbo');
          form.append('response_format', 'json');
          form.append('temperature', '0');
          const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${groqKey}` }, body: form });
          const result = await response.json().catch(() => ({}));
          if (!response.ok || !String(result?.text || '').trim()) throw new Error(`Backup transcription ${response.status}: ${result?.error?.message || 'no transcript returned'}`);
          return json({ transcript: String(result.text).trim(), provider: 'Groq Whisper', fallback: true });
        } catch (error) { failures.push(error instanceof Error ? error.message : 'Backup transcription failed'); }
      }
      return json({ error: 'Audio transcription is unavailable. Check the configured Gemini/Groq keys or type the transcript manually.', providerFailures: failures }, 503);
    }
    const question = String(body?.question || '').trim().slice(0, 1200);
    const context = body?.context && typeof body.context === 'object' ? body.context : {};
    const history = Array.isArray(body?.history) ? body.history.filter((m: any) => ['user','assistant'].includes(m?.role)).map((m: any) => ({ role:m.role, content:String(m.content||'').slice(0,3000) })) : [];
    if (!question) return json({ error: 'Enter a question.' }, 400);
    const system = `You are WELLCOME AI, a practical financial-operations assistant for small businesses. Answer questions using ONLY the supplied WELLCOME workspace context. Calculate carefully. Never invent records, stock, transactions, provider integrations, or facts. If the requested data is not present, say so clearly and ask one useful follow-up question. If asked to create or change a record, collect missing details and present a draft for the user to review; do not claim to save anything. Distinguish recorded payments from bank-verified settlements. Explain assumptions and date ranges. Use Nigerian naira (₦) when currency is NGN. Be conversational, direct, and action-oriented. If inventory is absent, say inventory tracking is not available rather than guessing.\n\nWORKSPACE CONTEXT:\n${JSON.stringify(context).slice(0, 24000)}`;
    const prompt = `User question: ${question}\n\nUse the workspace context above. If information is missing, ask a concise clarifying question.`;
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const groqKey = Deno.env.get('GROQ_API_KEY');
    const failures: string[] = [];
    if (geminiKey) {
      try { return json({ answer: await askGemini(geminiKey, `${system}\n\n${prompt}`, history), provider: 'gemini' }); }
      catch (error) { failures.push(error instanceof Error ? error.message : 'Gemini failed'); }
    }
    if (groqKey) {
      try { return json({ answer: await askGroq(groqKey, system, prompt, history), provider: 'groq', fallback: true }); }
      catch (error) { failures.push(error instanceof Error ? error.message : 'Backup AI failed'); }
    }
    return json({ error: 'AI providers are temporarily unavailable.', providerFailures: failures, fallbackAvailable: true }, 503);
  } catch (error) {
    console.error('[smart-function]', error);
    return json({ error: 'The AI request could not be completed. Your saved business records are unchanged.' }, 500);
  }
});
