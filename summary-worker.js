// Remote code is pinned; only model/runtime files are fetched. Inference runs here.
let summarizer;
self.onmessage = async ({ data }) => {
  try {
    if (!summarizer) {
      const { pipeline, env } =
        await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js");
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1; // Static hosts do not need cross-origin isolation headers.
      const files = new Map();
      summarizer = await pipeline(
        "summarization",
        "Xenova/distilbart-cnn-6-6",
        {
          device: "wasm",
          dtype: "q8",
          progress_callback: (p) => {
            if (p.status === "progress") {
              files.set(p.file, p.progress || 0);
              self.postMessage({
                type: "progress",
                message: `Downloading AI model: ${Math.round([...files.values()].reduce((a, b) => a + b, 0) / files.size)}% of active downloads. First use only; cached when supported.`,
              });
            } else if (p.status === "ready")
              self.postMessage({
                type: "progress",
                message: "Model ready. Reading your board locally…",
              });
          },
        },
      );
    }
    self.postMessage({
      type: "progress",
      message: "Writing a short summary on your device…",
    });
    const result = await summarizer(data.text, {
      max_new_tokens: 110,
      min_new_tokens: 25,
      do_sample: false,
      repetition_penalty: 1.15,
    });
    const summary = result?.[0]?.summary_text?.trim();
    if (!summary) throw Error("The model returned an empty draft.");
    self.postMessage({ type: "result", summary, key: data.key });
  } catch (error) {
    self.postMessage({
      type: "error",
      message: error.message || "Model download or inference failed.",
    });
  }
};
