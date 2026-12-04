# Charity Finder

A static charity-finding website using HTML, CSS, JavaScript modules, and Supabase for authentication and user data. No build step or React setup is currently required.

## Project Layout

| Location | Purpose |
| --- | --- |
| [index.html](index.html) | Homepage; stays at the root for GitHub Pages. |
| [pages/](pages/) | Charity directory and profiles, quiz pages, account pages, and the AI chat. |
| [css/](css/) | Shared styles. |
| [js/](js/) | Browser modules. Shared modules (`auth.js`, `supabase-client.js`, `quiz.js`) sit at the root; feature modules live in `js/charity/` (Every.org search and profiles), `js/chat/` (AI assistant), and `js/community/` (comments, favorites, charity suggestions, donation tracking, user profile). |
| [assets/](assets/) | Local images and other media when needed. |
| [data/](data/) | Static data files when needed, never private user data or secrets. |
| [supabase/](supabase/) | Database configuration, migrations, and SQL tests. |
| [tests/](tests/) | JavaScript tests. |
| [PROJECT_PROPOSAL.md](PROJECT_PROPOSAL.md) | Project goals, schedule, and detailed Supabase setup. |

## Run Locally

From the project root:

```powershell
python -m http.server 8765
```

Open http://localhost:8765/. Serve over HTTP rather than opening HTML files directly, because the site uses JavaScript modules.

GitHub Pages can serve this same project root without a build step. Secondary page URLs now start with `pages/`; update any external links or bookmarks that used the old root-level page URLs.

## Deployment and the Every.org API Key

Live charity search uses the [Every.org Nonprofit Search API](https://docs.every.org/docs/endpoints/nonprofits). The key never lives in this public repository; [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) injects it into [js/charity/charity-api-key.js](js/charity/charity-api-key.js) from a GitHub Actions secret when deploying to GitHub Pages.

One-time setup:

1. Sign in at <https://www.every.org/developer> and create an API key. Copy the **public** key (`pk_live_...`). Never use the private key (`sk_live_...`) anywhere in this project — it belongs only on a backend.
2. In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret**, name it `EVERY_ORG_API_KEY`, and paste the public key as the value.
3. Open **Settings → Pages** and set **Source** to **GitHub Actions** so the workflow (not branch serving) performs deployments.

Every push to `main` then deploys the site with the key included. Note that an Every.org public key is designed for client-side use and is visible in the deployed site's JavaScript; the secret keeps it out of the source code, not out of the browser.

For local development, paste your public key into [js/charity/charity-api-key.js](js/charity/charity-api-key.js) but do not commit it (`git update-index --skip-worktree js/charity/charity-api-key.js` keeps git from tracking the local edit).

## Tests

From the project root:

```powershell
node --experimental-vm-modules --test tests/*.test.mjs
```

This runs data-access, account-navigation, and chat-engine tests. Navigation tests include deployment under a GitHub Pages project subfolder. Chat tests use a mocked inference engine to exercise streaming, context, validation, stopping, and recovery without downloading a model. Database setup and SQL test instructions are in [the proposal](PROJECT_PROPOSAL.md#user-data-setup).

## Adding Features

Keep secondary HTML pages in [pages/](pages/), browser behavior in [js/](js/) (inside the matching feature folder: `js/charity/`, `js/chat/`, or `js/community/`), and shared styles in [css/](css/). Pages use `../css/` and `../js/` to load shared files, `../index.html` to return home, and sibling filenames to link to other pages.

## Free AI Chat

Choose **AI chat** on any site page to open the assistant in a popup without leaving that page, then choose **Start free assistant**. [The full chat page](pages/chat/chat.html) remains available as a fallback. No API key, account, paid AI service, or database change is needed. It also works on GitHub Pages.

The popup reuses the chat page in an embedded frame. Closing it with the close button, launcher, or Escape preserves its conversation and loaded model for that page visit. Navigating to another page or refreshing still clears the conversation; cached model files can be reused.

Before each question, the popup obtains a fresh, bounded summary of the current public page so references such as "this charity" have context. Only allowlisted public headings, charity descriptions, and quiz text are included. Account details, saved charities, comments, form inputs, and URL parameters are excluded. Quiz answers are never saved to an account; they only shape the suggested directory search on the results page. Parent/frame messages are restricted to the same origin and the expected source window.

- [WebLLM](https://webllm.mlc.ai/) 0.2.83 runs Llama 3.2 1B Instruct in a module worker so inference does not block the interface. Built with Llama; the model is subject to the [Llama 3.2 Community License](https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f32_1-MLC/blob/main/LICENSE).
- Visitors need a WebGPU-compatible browser and GPU, roughly 1.2 GB of available GPU memory, and HTTPS or localhost. Recent desktop Chrome or Edge with hardware acceleration enabled is recommended; not every phone or computer supports it.
- Starting downloads approximately 700 MB of model files from Hugging Face, plus runtime files from public CDNs/GitHub. Initial loading can take several minutes; browser caching may avoid later downloads. Network/data charges and device resource use still apply. The model is not downloaded just by opening the page.
- Chat prompts are processed locally, not sent to an AI provider or Supabase. Model/CDN hosts still receive normal download requests. The conversation exists only in tab memory; refreshing or leaving clears it. Cached model files can be removed through the browser's site-data settings.
- The assistant offers general charity-research guidance and points visitors to the directory's live Every.org search; it has no live web access or verified financial data and does not recommend specific organizations from memory. Its small local model can make mistakes. Model output is plain text, never HTML. The interface keeps only chat controls and a compact model attribution; page context is supplied in the background without an extra header or charity-link footer.
- Each message is limited to 400 characters and each answer to 256 generated tokens. The model receives the latest two completed exchanges; **New conversation** clears history, and **Stop response** interrupts generation.

[js/chat/chat-engine.js](js/chat/chat-engine.js) owns model loading and conversation limits; [js/chat/chat-worker.js](js/chat/chat-worker.js) runs WebLLM; [js/chat/chat.js](js/chat/chat.js) connects the page controls. [js/chat/chat-widget.js](js/chat/chat-widget.js) opens the popup and [js/chat/chat-context.js](js/chat/chat-context.js) selects its public page context. Keep the WebLLM version identical in the engine and worker.

If the browser cannot run WebGPU, the page reports that limitation and keeps the charity directory accessible. There is deliberately no silent paid-API fallback. Any future hosted AI provider secret must stay in a backend such as a Supabase Edge Function, never in browser JavaScript or this public repository.