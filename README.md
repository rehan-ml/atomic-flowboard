# Flowboard

A calm Kanban workspace built for the Atomic Computing AI Software Engineering internship assessment.

**[Open live app](https://rehan-ml.github.io/atomic-flowboard/)** · **[Source repository](https://github.com/rehan-ml/atomic-flowboard)**

![Flowboard board view](docs/board.png)

## Run

Requires Node.js 20 or newer. No npm installation or build step is needed for the application.

```sh
npm start
```

Open http://localhost:4173. Use an HTTP server rather than opening `index.html` as a file: JavaScript modules and the AI worker require HTTP(S).

## Features

- Create, edit, and delete multiple boards, lists, and cards.
- Drag cards between lists or reorder within a list on desktop.
- Use **Move to list** in the card dialog for keyboard and touch access.
- Save changes in browser localStorage; reload or close and reopen on the same browser and origin.
- Set card descriptions, labels, priorities, assignees, due dates, and checklists.
- Search across card text and filter by priority.
- View completion, open high-priority work, and overdue cards in the board brief.
- Generate a real AI summary locally in a Web Worker with Transformers.js and a quantized DistilBART model.
- Export/import validated JSON backups and undo the last mutation with Ctrl/Cmd+Z.
- Handle empty boards, invalid backups, unavailable storage, and failed model downloads.

This is a personal workspace prototype. The avatar and assignee are labels, not authentication. There is no shared backend, real-time collaboration, or role-based access. The implemented bonus is **AI board summary**.

## AI summary

Open **Board brief → Generate AI summary**. A pinned Transformers.js module is loaded from jsDelivr; the model and ONNX runtime files are downloaded from Hugging Face/CDN services. The first run downloads a few hundred MB and can take minutes; subsequent runs can reuse browser caches. Use a current desktop Chrome or Edge browser with sufficient available memory. No API key, account, or paid cloud service is needed.

The model is `Xenova/distilbart-cnn-6-6`, running quantized WASM inference in a worker so the board stays usable. The worker receives a bounded snapshot of the current board. Task counts, overdue detection, and priority lists are computed directly in JavaScript and are deliberately separate from the AI-generated text. For large boards, the input is truncated to 3,600 characters and the UI discloses that limit. Inference results are cached in memory by board snapshot to avoid showing stale summaries as current results.

The summarizer was trained on news text, so project-management summaries can omit details or repeat text. Treat the output as a draft, not an authoritative status report. A production version should evaluate a task-specific instruction model against representative boards. External downloads reveal ordinary request metadata to their providers, but board text is not sent to an AI service. Google Fonts is an optional external style resource; system fonts remain available if it fails.

Model: https://huggingface.co/Xenova/distilbart-cnn-6-6 (Apache-2.0)

Library: https://huggingface.co/docs/transformers.js (Apache-2.0)

## Architecture and decisions

```text
index.html + style.css
       ↓
app.js — UI events, dialogs, safe DOM rendering
       ↓
model.js — validation, moves, progress, demo data
       ↓
localStorage — schema-versioned personal workspace

app.js → summary-worker.js → Transformers.js → local WASM inference
```

- **Vanilla JavaScript:** keeps a small assessment scope understandable, avoids a build toolchain, and works under a GitHub Pages subpath. This is still modular code rather than one monolithic HTML file.
- **localStorage:** meets the saved-data requirement without a paid database. It is origin/device-specific and can be cleared by the browser; export/import provides a portable backup. Storage failures are visible rather than falsely reporting a save.
- **Explicit list stages:** completion depends on `kind: done`, not the spelling of a list title. Renaming “Done” to “Shipped” preserves correct metrics.
- **Stable IDs:** UUIDs preserve card identity across edits and moves. Move operations preserve the entire card and validate destinations before removing it from its source.
- **Safe rendering:** user content uses `textContent`, not HTML interpolation. Backups are schema-checked, size-limited, and reject duplicate IDs. Imported work cannot silently replace existing work without confirmation.
- **Worker-based AI:** avoids blocking editing during model loading/inference, and removes server/API-key setup for evaluators. The larger initial download is an explicit trade-off.
- **Accessibility:** native modal dialogs, labelled inputs, keyboard-accessible cards, a move selector, visible focus states, and live status messages.

## Test

```sh
npm test
```

Nine unit tests cover schema validation, inter-list movement, ordering, invalid moves, completion semantics, overdue counts, empty backups, and bounded AI input.

Optional browser checks require Playwright installed separately:

```sh
npm install --no-save playwright
node tests/browser.cjs
```

The test uses installed Microsoft Edge by default (`BROWSER_CHANNEL=chrome` selects Chrome). It creates its own temporary browser context and test server on port 4178. It verifies CRUD, reload persistence, real drag/drop, search/filter, checklists, accessible movement, undo, export/import, malformed import handling, board/list creation, safe rendering, and mobile overflow. Set `TEST_AI=1` to also run a real first-download AI summary (can take several minutes). This optional installation is for development only; the deployed app needs no npm packages.

## Free deployment: GitHub Pages

1. Create a **public** repository named `atomic-flowboard`.
2. Upload the contents of this folder to the **repository root**. `index.html`, `app.js`, and `model.js` must sit at the top level. Do not upload the whole parent VaultChat project or `test-results/`.
3. Go to **Settings → Pages → Deploy from a branch**.
4. Choose **main** and **/(root)**, then Save.
5. When GitHub finishes publishing, open `https://rehan-ml.github.io/atomic-flowboard/`.
6. Verify creating/moving a card, refreshing, exporting, and generating an AI summary on the public origin. The localhost board does not transfer automatically; use export/import if needed.

All asset paths are relative, including the worker URL, so hosting under a repository subpath works. No credit card or API key is needed. An alternative is uploading this folder with Netlify manual deployment; use no build command and publish this folder.

## Limitations and next improvements

- localStorage is not a multi-user database. Next: authenticated API, persistent database, server-validated authorization, and conflict-aware collaboration.
- Only cards can be dragged; lists/boards can be edited but do not support drag reordering.
- Native drag/drop is primarily for desktop; the move selector works on touch/keyboard.
- Undo keeps one previous snapshot in memory and is lost on refresh.
- Concurrent tabs use last-write-wins browser storage events, not transactions or merge resolution.
- AI currently runs on desktop CPU/WASM, with a relatively large first download; a better task-tuned model and model-size evaluation would be next.
- This prototype is intended for demo task data, not sensitive business records.

## Submission

See `SUBMISSION_GUIDE.md` for the demo sequence, architecture explanation, and required submission artifacts. AI coding assistance was used during implementation and review; explain and demonstrate the code accurately rather than claiming an unassisted build.

## License

MIT — Rehan Raza. Third-party libraries and model weights retain their own licenses.
