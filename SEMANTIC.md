# Semantic discovery pilot

Standard is the default. Choose **Try a personal goal · Experimental** after a recommendation search. Cancel stops the worker. End comparison restores Standard. Use the existing timer and useful marks to compare. Answers and model queries never enter the public vector cache.

## Build

Use Node 22, npm ci and a clean build directory. The jobsearch-fieldbook Render build includes the opt-in. Local builds use npm run build:semantic. The semantic build validates the pinned Xenova multilingual E5 small weights and tokenizer. Set FIELDBOOK_E5_DIR to a local directory containing model_quantized.onnx and tokenizer.json to avoid downloads.

1. Run npm run build:semantic to prepare assets using the included catalog/e5.json.
2. Save the current public /api/listings array locally as boards.json outside the web root. On a machine with numpy, tokenizers and onnxruntime run `python scripts/public-index.py boards.json public.json`. This offline helper needs no candidate data. Publish only public.json as the build input.
3. Set FIELDBOOK_E5_INDEX to the path of public.json and run npm run build:semantic again. Run npm start from the project directory. For an isolated trial, point the local server at a test copy of the ingestion database or run the browser check below.
4. Run `node scripts/check-semantic.mjs boards.json candidate.pdf` with local paths. The test intercepts the listings request, blocks external page requests, imports PDF in Chrome and reuses the extracted text in WebKit. It checks opt-in, results, narrow layout and Standard restoration. Keep private files out of the repo.

## Hosting

Serve dist/web on HTTPS. Allow WebAssembly compilation on /matcher/semantic.mjs using the worker-specific policy in src/server/main.mjs. Render allows same-origin scripts and WebAssembly compilation. The HTML adds a stricter script-src 'self' policy. Serve .wasm as application/wasm. Verify third-party notices, bandwidth allowances and physical phones before a public rollout. A first visit can transfer about 153 MB. Avoid caching public.json beyond the refresh interval.

Refresh the public index with each snapshot for best speed. The browser matches exact SHA-256 passage hashes. Changed or absent passages use on-device inference, which can be slow. The cache stores only public passage hashes and vectors. Model input is truncated to 512 tokens. The top ten are reranked using task passages if present, with five leads at most. Check who performs each task. Existing conflict checks remain incomplete.

Set FIELDBOOK_PERSONAL=off and redeploy a clean build. Restore the earlier Render header when rolling back. No candidate storage migration is needed.
