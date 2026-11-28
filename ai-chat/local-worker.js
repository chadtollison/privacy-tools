// The in-browser chat model runs here, off the page's main thread, so the page keeps
// scrolling, streaming and answering the Stop button while the model thinks.
// Messages in:  { type: 'load', device, dtype } | { type: 'gen', system, messages } | { type: 'stop' }
// Messages out: { type: 'progress', file, loaded, total } | { type: 'ready' } | { type: 'text', t } | { type: 'done' } | { type: 'error', message }
const TF_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const LOCAL_MODEL = 'onnx-community/Qwen2.5-0.5B-Instruct';
let tf, pipe, stopper;

self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      tf = await import(TF_URL);
      tf.env.allowRemoteModels = true;
      tf.env.allowLocalModels = false;
      const progress_callback = (p) => { if (p.status === 'progress' && p.total) self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total }); };
      pipe = await tf.pipeline('text-generation', LOCAL_MODEL, { dtype: m.dtype, device: m.device, progress_callback });
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'gen') {
      stopper = new tf.InterruptableStoppingCriteria();
      const streamer = new tf.TextStreamer(pipe.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: (t) => self.postMessage({ type: 'text', t }) });
      await pipe([{ role: 'system', content: m.system }, ...m.messages], { max_new_tokens: 300, do_sample: false, repetition_penalty: 1.05, streamer, stopping_criteria: stopper });
      self.postMessage({ type: 'done' });
    } else if (m.type === 'stop') {
      stopper?.interrupt();
    }
  } catch (e) {
    self.postMessage({ type: 'error', message: e?.message || String(e) });
  }
};
