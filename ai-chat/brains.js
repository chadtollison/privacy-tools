// The three AIs the chat can talk to. Each one gets only the masked conversation
// and streams text back through onText. Each returns
// { url, headers, body, network } describing exactly what it was handed:
//   replay  a recorded answer, nothing is sent anywhere
//   local   a small open model running in this tab (transformers.js), nothing is sent anywhere
//   claude  Anthropic's API with the visitor's own key; the request really crosses the network

const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.8.0/+esm';
export const LOCAL_MODEL = 'onnx-community/Qwen2.5-0.5B-Instruct';
export const CLAUDE_MODELS = [
  ['claude-opus-5-5', 'Claude Opus 5.5'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5'],
  ['claude-haiku-5-5', 'Claude Haiku 5.5 (cheapest)'],
];

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Stopped', 'AbortError')); }, { once: true });
});

// The Messages API body, built the same way for every brain so the request panel
// always shows the real shape of what a cloud model would get.
export function messagesBody({ model, system, messages, maxTokens = 600 }) {
  return { model, max_tokens: maxTokens, system, messages, stream: true };
}

// ---------- replay ----------
export async function replay({ text, onText, signal, fast = false }) {
  const body = '(nothing: this is a recorded answer)';
  // Stream it the way a model does: a few characters at a time, a little bursty.
  let i = 0;
  await sleep(fast ? 0 : 420, signal);   // "time to first token"
  while (i < text.length) {
    const n = 2 + Math.floor(Math.random() * 5);
    onText(text.slice(i, i + n));
    i += n;
    if (!fast) await sleep(/[.,!?\n]/.test(text[i - 1]) ? 70 : 22, signal);
  }
  return { network: false, body };
}

// ---------- local model ----------
let localGen, localLoading, localDevice;
async function webgpuOk() {
  try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch { return false; }
}
// About what the download weighs, so the button can say so before anyone commits.
export async function localPlan() {
  const gpu = await webgpuOk();
  return { device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? 'q4f16' : 'q4', mb: gpu ? 480 : 790 };
}
export const localReady = () => !!localGen;
export function loadLocal(onProgress = () => {}) {
  if (localLoading) return localLoading;
  localLoading = (async () => {
    const plan = await localPlan();
    const tf = await import(TF_URL);
    // The detector loads its model from this site only. The chat model comes from
    // Hugging Face, so let this one load call out, without touching the local path.
    tf.env.allowRemoteModels = true;
    tf.env.allowLocalModels = false;
    const files = {};
    const progress_callback = (p) => {
      if (p.status === 'progress' && p.total) {
        files[p.file] = [p.loaded, p.total];
        const [l, t] = Object.values(files).reduce((s, [x, y]) => [s[0] + x, s[1] + y], [0, 0]);
        onProgress(l / t, l / 1e6, t / 1e6);
      }
    };
    localGen = { tf, pipe: await tf.pipeline('text-generation', LOCAL_MODEL, { dtype: plan.dtype, device: plan.device, progress_callback }) };
    localDevice = plan.device;
    return plan;
  })().catch((e) => { localLoading = null; throw e; });
  return localLoading;
}
export const localDeviceName = () => (localDevice === 'webgpu' ? 'your graphics card (WebGPU)' : 'your processor (WebAssembly)');

export async function local({ system, messages, onText, signal }) {
  if (!localGen) throw new Error('The in-browser model is not loaded yet.');
  const { tf, pipe } = localGen;
  const body = messagesBody({ model: LOCAL_MODEL, system, messages, maxTokens: 300 });
  const stopper = new tf.InterruptableStoppingCriteria();
  const onAbort = () => stopper.interrupt();
  signal?.addEventListener('abort', onAbort, { once: true });
  const streamer = new tf.TextStreamer(pipe.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: (t) => { if (!signal?.aborted) onText(t); } });
  try {
    await pipe([{ role: 'system', content: system }, ...messages], { max_new_tokens: 300, do_sample: false, repetition_penalty: 1.05, streamer, stopping_criteria: stopper });
  } finally { signal?.removeEventListener('abort', onAbort); }
  if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
  return { network: false, body: JSON.stringify(body, null, 2) };
}

// ---------- Claude, with the visitor's own key ----------
let Anthropic;
export async function claude({ apiKey, model, system, messages, onText, signal, onRequest }) {
  Anthropic ??= (await import(SDK_URL)).default;
  // Wrap fetch so the page can show the exact bytes the SDK sends, headers included.
  const seen = {};
  const client = new Anthropic({
    apiKey,
    dangerouslyAllowBrowser: true,   // the key is the visitor's own and stays in this tab's memory
    maxRetries: 1,
    fetch: (url, init) => {
      seen.url = String(url);
      seen.headers = Object.fromEntries(new Headers(init?.headers || {}).entries());
      seen.body = typeof init?.body === 'string' ? init.body : '';
      onRequest?.(seen);
      return fetch(url, init);
    },
  });
  const stream = client.messages.stream({ model, max_tokens: 600, system, messages, output_config: { effort: 'low' } }, { signal });
  stream.on('text', (t) => onText(t));
  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') onText('\n\n[The model declined to answer this one.]');
  return { network: true, ...seen, usage: final.usage, stop: final.stop_reason };
}

// A short, human reason for an API failure.
export function explainError(e) {
  const status = e?.status;
  if (e?.name === 'AbortError' || /abort/i.test(e?.message || '')) return 'Stopped.';
  if (status === 401) return "That API key wasn't accepted. Check it at console.anthropic.com → API keys.";
  if (status === 403) return "This key isn't allowed to use that model.";
  if (status === 404) return "That model isn't available to this key. Try another one.";
  if (status === 429) return 'The API is rate limiting this key. Wait a few seconds and try again.';
  if (status === 529 || status >= 500) return "Anthropic's API is busy right now. Try again in a moment.";
  if (status === 400) return `The API rejected the request: ${e?.error?.error?.message || e.message}`;
  if (/fetch|network|Failed to/i.test(e?.message || '')) return "Couldn't reach the API (offline, or a browser extension blocked it).";
  return e?.message || String(e);
}
