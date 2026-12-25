import { pipeline, env } from '@huggingface/transformers'
import wasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url'

// The brief stays in the worker. Only static model files come from Hugging Face.
env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
const options = {
  device: 'wasm',
  progress_callback(event) {
    if (event.status === 'progress' && event.file.endsWith('.onnx')) {
      self.postMessage({ progress: Math.floor(event.progress) })
    }
  },
}
let generator, encoder
self.onmessage = async ({data: prompt}) => {
  try {
    if (Array.isArray(prompt)) {
      encoder ??= await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { ...options, dtype: 'q8' })
      self.postMessage({ generating: true })
      const [query, ...goals] = (await encoder(prompt, {pooling:'mean', normalize:true})).tolist()
      const scores = goals.map(v => v.reduce((n, x, i) => n + query[i] * x, 0))
      self.postMessage({ scores })
      return
    }
    generator ??= await pipeline('text-generation', 'HuggingFaceTB/SmolLM2-135M-Instruct', {
      ...options, revision: '12fd25f77366fa6b3b4b768ec3050bf629380bac', dtype: 'q4',
    })
    self.postMessage({ generating: true })
    const [result] = await generator(prompt, {
      do_sample: false, max_new_tokens: 32, repetition_penalty: 1.12,
      eos_token_id: [...generator.tokenizer.encode('?', {add_special_tokens:false}), generator.tokenizer.eos_token_id],
    })
    self.postMessage({ text: result.generated_text.split('\n').at(-1) })
  } catch (err) {
    self.postMessage({ error: String(err.message) })
  }
}
