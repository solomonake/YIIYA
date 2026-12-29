# YIIYA

Describe an object or add a photo, and get a 3D model you can turn around, share
and export.

**[Open the site](https://yiiya.vercel.app)** · [How it works](https://yiiya.vercel.app/how-it-works) · [Accessibility](ACCESSIBILITY.md)

![The YIIYA home page with a 3D model of a small dinosaur figure](docs/images/home.png)

## A broken model can look like a good one

AI 3D services fail often, and some failures still return a file. YIIYA opens
and checks each file before it shows it. If a service fails or the file is bad,
it tries the next service. If none works, or one takes too long, it stops and
says so.

## What it does

- **Input:** text, voice or a photo.
- **Output:** a GLB model in the browser, with real OBJ and STL exports. They are converted, not renamed.
- **Sharing:** a public link anyone can turn around, with AR on phones that support it.
- **Cost control:** request limits, a daily quota and a budget check run before any paid service is called.

## How a request moves

```mermaid
flowchart LR
  A["Text, voice or photo"] --> B["Limits and budget check"]
  B --> C["First 3D service"]
  C -->|"fails or bad file"| D["Next service"]
  C --> E["Open and check the file"]
  D --> E
  E --> F["Studio, share link, OBJ and STL"]
```

| Part | Where |
|---|---|
| The order of services and what happens when one fails | [`lib/interpret-pipeline.ts`](lib/interpret-pipeline.ts) |
| Limits, quota and budget | [`app/api/interpret/guard.ts`](app/api/interpret/guard.ts) |
| Which outside hosts a model may come from | [`lib/provider-hosts.ts`](lib/provider-hosts.ts) |
| OBJ and STL export | [`app/api/3d/convert/route.ts`](app/api/3d/convert/route.ts) |

Built with Next.js, TypeScript, Three.js and Supabase.

## Run it

You need Node 20 or 22.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. Most 3D services need a key.
[`.env.example`](.env.example) lists them.

## Test it

```bash
npm run typecheck
npm run test
```

There were 425 tests in 74 files on December 25, 2026. They do not
measure how good a real model looks.

## What is not done

- On December 29, 2026 the live site's status check still failed, because its database settings are out of date. Pages open, but saving does not work.
- Model quality depends on the outside 3D services.
- USDZ export, scanning and CAD each need a separate service to be set up.

AI coding agents wrote much of this code at my direction. I chose the product,
the fallback order and what counts as a good file.

## Licence

[MIT](LICENSE)
