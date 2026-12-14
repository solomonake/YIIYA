"use client";

import { useCallback, useEffect, useRef } from "react";
import { trackProductEvent } from "@/lib/analytics/browser";
import { MAX_GENERATION_DURATION_MS, resolveGenerationOutcome, type GenerationMode, type GenerationRunState } from "@/lib/analytics/core";
import { useYiiyaStore } from "@/lib/store";
import type { GeneratedAsset, PipelineEvent } from "@/lib/interpret-pipeline";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { getSettings } from "@/lib/settings";
import { parseLocalEdit, classifyEditIntent } from "@/lib/scene/local-edit";
import { getRegionEditHandlers } from "@/lib/scene/region-edit-bridge";

// ─── Web Speech API types ────────────────────────────────────────────────────

type SpeechRecognitionAlternativeLike = { transcript: string };
type SpeechRecognitionResultLike = {
  readonly isFinal: boolean;
  readonly 0: SpeechRecognitionAlternativeLike;
};
type SpeechRecognitionEventLike = Event & {
  readonly resultIndex: number;
  readonly results: { readonly length: number; readonly [index: number]: SpeechRecognitionResultLike };
};
type SpeechRecognitionErrorEventLike = Event & { readonly error: string };
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

// ─── Main hook ───────────────────────────────────────────────────────────────

export function useSpeechInterpreter() {
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptAccumRef = useRef("");
  const abortControllerRef = useRef<AbortController | null>(null);
  // Synchronous re-entry guard. React state (`isListening`) updates a tick
  // late, so holding Space (OS key-repeat) fired startListening() many times
  // before the state caught up — each new recognition aborted the previous one,
  // producing the "[VOICE] Listening… / Error: aborted" flood. A ref is updated
  // immediately and blocks the repeats.
  const listeningRef = useRef(false);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    isListening,
    setIsListening,
    setIsInterpreting,
    setInterimTranscript,
    addLog,
    addGeneratedAsset,
    setActiveBrief,
    setSessionStyleDNA,
    addConversationMessage,
    sessionStyleDNA,
    conversationHistory,
    referenceImage
  } = useYiiyaStore();

  const activeRunRef = useRef<GenerationRunState & { mode: GenerationMode; startedAt: number; startedSent: boolean; reported: boolean } | null>(null);

  const notePipeline = (event: PipelineEvent) => {
    const run = activeRunRef.current;
    if (!run || run.reported) return;
    if (event.type === "generating" && event.log.startsWith("[CACHE]")) run.cacheHit = true;
    if (run.cacheHit) {
      if (event.type === "asset_ready") run.sawAsset = true;
      return;
    }
    if ((event.type === "generating" || event.type === "asset_ready") && !run.startedSent) {
      run.startedSent = true;
      run.startedAt = Date.now();
      trackProductEvent("generation_started", { mode: run.mode });
    }
    if (event.type === "asset_ready") run.sawAsset = true;
    if (event.type === "clarify") run.sawClarify = true;
    if (event.type === "error") run.errorCategory = event.code === "no_mesh" ? "no_mesh" : "pipeline";
  };

  const finishRun = (run: NonNullable<typeof activeRunRef.current>) => {
    if (run.reported) return;
    run.reported = true;
    if (activeRunRef.current === run) activeRunRef.current = null;
    const outcome = resolveGenerationOutcome(run);
    if (outcome.type === "none") return;
    if (!run.startedSent) {
      run.startedSent = true;
      run.startedAt = Date.now();
      trackProductEvent("generation_started", { mode: run.mode });
    }
    if (outcome.type === "success") {
      const durationMs = Math.max(0, Date.now() - run.startedAt);
      trackProductEvent("generation_succeeded", { mode: run.mode, durationMs: Math.min(durationMs, MAX_GENERATION_DURATION_MS) });
    } else {
      trackProductEvent("generation_failed", { errorCategory: outcome.errorCategory });
    }
  };

  const runTranscriptThroughPipeline = useCallback(async (transcript: string, opts?: { forceGenerate?: boolean; editMode?: "restyle"; mode?: GenerationMode }) => {
    if (!transcript.trim()) return;

    const store = useYiiyaStore.getState();
    // A new submission supersedes any paused clarify prompt and stale preview.
    store.setPendingClarify(null);
    store.setPendingEditConfirm(null);
    store.setGroundingPreviewUrl(null);

    // Local material fast-path: recolor / finish / glow / scale edits to the
    // active mesh run in-browser (lib/scene/local-edit.ts) — 0 tokens, instant,
    // no regeneration. Only when there's a real active mesh to edit; structural
    // edits and new objects return null from the parser and fall through to the
    // full pipeline below.
    const activeAsset = store.generatedAssets.find(a => a.id === store.activeAssetId);

    // Part targeting: "make THIS red" while a clicked region is selected on
    // the mesh recolors just that region (vertex colors) — instant, free.
    // Deictic words + an active selection are both required; otherwise the
    // phrase falls through to the normal whole-mesh / pipeline paths.
    const regionHandlers = getRegionEditHandlers();
    if (
      regionHandlers?.hasSelection() &&
      /\b(this|that|here)\b/i.test(transcript)
    ) {
      const edit = parseLocalEdit(transcript.replace(/\b(this|that|here)\b/gi, "it"));
      if (edit?.patch.color) {
        addLog(`[USER] ${transcript}`);
        store.addConversationMessage({ role: "user", content: transcript });
        regionHandlers.applyColor(edit.patch.color);
        addLog(`[EDIT] selected part → ${edit.label} (0 tokens, instant)`);
        store.addConversationMessage({ role: "assistant", content: `Recolored the selected part: ${edit.label}` });
        return;
      }
    }

    // Follow-up edits on a live mesh are triaged before spending anything.
    // A cut-off voice phrase ("make it…") used to fall straight through to a
    // full paid regeneration and silently produce a brand-new object — the
    // single most expensive misfire in the app. classifyEditIntent gates it.
    if (activeAsset && activeAsset.tier !== "fallback" && !opts?.forceGenerate) {
      const intent = classifyEditIntent(transcript);

      if (intent.kind === "local") {
        addLog(`[USER] ${transcript}`);
        store.addConversationMessage({ role: "user", content: transcript });
        store.applyLocalMaterialEdit(activeAsset.id, intent.edit.patch, intent.edit.scaleFactor);
        addLog(`[EDIT] ${intent.edit.label} — applied instantly (0 tokens, no regeneration)`);
        store.addConversationMessage({ role: "assistant", content: `Applied locally: ${intent.edit.label}` });
        return;
      }

      if (intent.kind === "contentless") {
        addLog(`[USER] ${transcript}`);
        addLog(`[SYSTEM] Didn't catch what to change — try "make it red", "bigger", or "add a handle".`);
        store.addConversationMessage({ role: "assistant", content: "Didn't catch that edit — what should I change?" });
        return;
      }

      if (intent.kind === "restyle") {
        addLog(`[USER] ${transcript}`);
        store.setPendingEditConfirm({ transcript, assetName: activeAsset.name, mode: "restyle" });
        addLog(`[SYSTEM] "${transcript}" changes the surface only. Restyling keeps "${activeAsset.name}"'s shape and regenerates its textures on Hugging Face's shared GPUs (wait times vary). Confirm to restyle.`);
        return;
      }

      if (intent.kind === "regen") {
        addLog(`[USER] ${transcript}`);
        store.setPendingEditConfirm({ transcript, assetName: activeAsset.name });
        addLog(`[SYSTEM] "${transcript}" needs a fresh generation and available provider quota. Queue times vary. Confirm to regenerate, or keep editing "${activeAsset.name}" for free.`);
        return;
      }
      // intent.kind === "new" → fall through to the normal pipeline below.
    }

    setIsInterpreting(true);
    const preGenId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    store.setGeneratingAssetId(preGenId);
    addLog(`[USER] ${transcript}`);
    store.addConversationMessage({ role: "user", content: transcript });

    const mode: GenerationMode = opts?.mode === "voice" || opts?.mode === "photo" || opts?.mode === "text" ? opts.mode : "text";
    const run: GenerationRunState & { mode: GenerationMode; startedAt: number; startedSent: boolean; reported: boolean } = {
      mode, startedAt: Date.now(), startedSent: false, reported: false,
      sawAsset: false, sawClarify: false, cacheHit: false,
      errorCategory: null, transport: "ok"
    };
    activeRunRef.current = run;

    abortControllerRef.current?.abort();
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    // Watchdog: if no event arrives for 35s the stream is dead (server killed,
    // network dropped). Abort and surface an error instead of spinning forever.
    // The server sends a heartbeat every 10s, so this only fires on real stalls.
    const WATCHDOG_MS = 35_000;
    let ownWatchdog: ReturnType<typeof setTimeout> | null = null;
    const armWatchdog = () => {
      if (ownWatchdog) clearTimeout(ownWatchdog);
      ownWatchdog = setTimeout(() => {
        addLog("[ERROR] Generation stalled — no response in 35s. Aborted, please try again.");
        if (activeRunRef.current === run) run.transport = "stalled";
        abortController.abort();
      }, WATCHDOG_MS);
      watchdogRef.current = ownWatchdog;
    };
    armWatchdog();

    try {
      // Signed-in users get their generations saved to /library; anonymous
      // requests still generate normally, they just aren't persisted.
      const client = getSupabaseBrowserClient();
      const accessToken = client ? (await client.auth.getSession()).data.session?.access_token : null;

      trackProductEvent("studio_generation_requested");
      const res = await fetch("/api/interpret/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        body: JSON.stringify({
          transcript,
          referenceImage: store.referenceImage
            ? {
                base64: store.referenceImage.base64,
                mediaType: store.referenceImage.mediaType,
                name: store.referenceImage.name,
                additionalViews: store.referenceImage.additionalViews
              }
            : null,
          sessionStyleDNA: store.sessionStyleDNA,
          history: store.conversationHistory.slice(-4),
          existingAssets: store.generatedAssets.map(a => ({ id: a.id, name: a.name })),
          userHfToken: getSettings().hfToken || undefined,
          forceGenerate: opts?.forceGenerate || undefined,
          // Restyle keeps the active mesh's geometry, so the server needs its
          // file. The server resolves and allowlists the URL before fetching.
          ...(opts?.editMode === "restyle" && activeAsset && activeAsset.tier !== "fallback"
            ? { editMode: "restyle" as const, activeAssetGlbUrl: activeAsset.glbUrl }
            : {})
        }),
        signal: abortController.signal
      });

      // Surface the daily free-generation quota (server sets these headers on
      // both the streaming and cached responses) so the UI can show N/M left.
      const remainingHeader = res.headers.get("X-Gen-Remaining");
      if (remainingHeader !== null) {
        const limitHeader = res.headers.get("X-Gen-Limit");
        store.setGenerationQuota(
          Number(remainingHeader),
          limitHeader ? Number(limitHeader) : null
        );
      }

      if (!res.ok || !res.body) {
        run.transport = "request";
        addLog(`[ERROR] Pipeline request failed: ${res.status}`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        armWatchdog(); // any byte (incl. heartbeat) means the stream is alive
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6)) as PipelineEvent | { type: "heartbeat" };
            if (event.type === "heartbeat") continue;
            notePipeline(event);
            handlePipelineEvent(event, transcript);
          } catch {
            /* skip malformed events */
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        if (run.transport !== "stalled") run.transport = "cancelled";
      } else if (err instanceof TypeError && (err.message.includes("fetch") || err.message.includes("network") || err.message.includes("Failed"))) {
        run.transport = "network";
        addLog("[ERROR] Network error — check your connection and try again.");
      } else {
        run.transport = "exception";
        addLog(`[ERROR] ${err instanceof Error ? err.message : "Pipeline error"}`);
      }
    } finally {
      finishRun(run);
      if (ownWatchdog) clearTimeout(ownWatchdog);
      if (watchdogRef.current === ownWatchdog) watchdogRef.current = null;
      useYiiyaStore.getState().setGeneratingAssetId(null);
      setIsInterpreting(false);
      setInterimTranscript("");
    }
  }, [addLog, addGeneratedAsset, setActiveBrief, setSessionStyleDNA, setIsInterpreting, setInterimTranscript]);

  function handlePipelineEvent(event: PipelineEvent, transcript: string) {
    const store = useYiiyaStore.getState();
    switch (event.type) {
      case "director":
        addLog(event.log);
        store.setActiveBrief(event.brief);
        break;
      case "grounding":
        addLog(event.log);
        // Surface the free reference photo the 3D build will follow — catches
        // a misread prompt while there's still time to abort, at zero cost.
        if (event.result.referenceImages[0]) {
          store.setGroundingPreviewUrl(event.result.referenceImages[0]);
        }
        break;
      case "clarify":
        addLog(event.log);
        store.setPendingClarify({
          question: event.question,
          options: event.options,
          previewImage: event.previewImage,
          transcript
        });
        store.addConversationMessage({ role: "assistant", content: event.question });
        break;
      case "style_dna":
        addLog(event.log);
        store.setSessionStyleDNA(event.dna);
        break;
      case "generating":
        addLog(event.log);
        break;
      case "asset_ready": {
        addLog(event.log);
        store.addGeneratedAsset(event.asset);
        const genId = store.generatingAssetId;
        if (genId && genId !== event.asset.id) {
          const pending = store.assetLogs[genId];
          if (pending?.length) {
            const next = { ...store.assetLogs, [event.asset.id]: pending };
            delete next[genId];
            useYiiyaStore.setState({ assetLogs: next, generatingAssetId: event.asset.id });
          } else {
            useYiiyaStore.setState({ generatingAssetId: event.asset.id });
          }
        }
        break;
      }
      case "qa":
        event.qa_log.forEach(l => addLog(l));
        break;
      case "done":
        // A clarify-gated run ends with zero assets — the question card is the
        // real output there, so skip the "0 asset(s)" noise.
        if (event.assets.length > 0) {
          addLog(`[DONE] ${event.assets.length} asset(s) ready.`);
          store.addConversationMessage({ role: "assistant", content: `Generated ${event.assets.length} asset(s): ${event.assets.map(a => a.name).join(", ")}` });
        }
        break;
      case "error":
        if (event.code === "no_mesh") useYiiyaStore.setState({ generationFailed: true });
        addLog(`[ERROR] ${event.message}`);
        break;
    }
  }

  // ─── Voice control ──────────────────────────────────────────────────────────

  const startListening = useCallback(() => {
    if (listeningRef.current) return; // already capturing — ignore repeats
    const SpeechRecognition = getSpeechRecognition();
    if (!SpeechRecognition) {
      addLog("[VOICE] Speech recognition not supported — type your prompt instead.");
      return;
    }
    listeningRef.current = true;

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";

    transcriptAccumRef.current = "";

    rec.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          final += text;
        } else {
          interim += text;
        }
      }
      if (interim) setInterimTranscript(interim);
      if (final) transcriptAccumRef.current += final;
    };

    rec.onerror = (event) => {
      listeningRef.current = false;
      setIsListening(false);
      // "aborted" (quick release / restart) and "no-speech" (silence) are
      // benign and were the source of the error flood — don't log them.
      if (event.error !== "aborted" && event.error !== "no-speech") {
        transcriptAccumRef.current = "";
        addLog(`[VOICE] ${event.error === "not-allowed" ? "Microphone permission denied. Allow microphone access in your browser or type your prompt." : `Speech recognition failed (${event.error}). Type your prompt or try the microphone again.`}`);
      }
    };

    rec.onend = () => {
      listeningRef.current = false;
      setIsListening(false);
      const transcript = transcriptAccumRef.current.trim();
      if (transcript) {
        void runTranscriptThroughPipeline(transcript, { mode: "voice" });
      }
    };

    recRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
      addLog("[VOICE] Listening...");
    } catch {
      listeningRef.current = false;
      recRef.current = null;
      setIsListening(false);
      addLog("[VOICE] Microphone could not start. Type your prompt or try again.");
    }
  }, [addLog, setIsListening, setInterimTranscript, runTranscriptThroughPipeline]);

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    try { recRef.current?.stop(); } catch { /* Recognition may already have ended. */ }
    finally { setIsListening(false); }
  }, [setIsListening]);

  // Generate directly from a dropped/uploaded image with no typed prompt.
  const generateFromImage = useCallback(() => {
    const img = useYiiyaStore.getState().referenceImage;
    if (!img) return;
    void runTranscriptThroughPipeline(
      "Reconstruct the object in this photo as a clean, production-ready 3D asset.",
      { mode: "photo" }
    );
  }, [runTranscriptThroughPipeline]);

  // Cancel an in-flight generation and reset UI state.
  const cancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    if (watchdogRef.current) clearTimeout(watchdogRef.current);
    setIsInterpreting(false);
    setInterimTranscript("");
    addLog("[SYSTEM] Generation cancelled.");
  }, [setIsInterpreting, setInterimTranscript, addLog]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const submitManualTranscript = useCallback((text: string, opts?: { forceGenerate?: boolean; editMode?: "restyle"; mode?: GenerationMode }) => {
    if (text.trim()) void runTranscriptThroughPipeline(text.trim(), { ...opts, mode: opts?.mode ?? "text" });
  }, [runTranscriptThroughPipeline]);

  // Hold-Space shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore OS key-repeat (e.repeat) and use the synchronous ref so a held
      // Space starts exactly one recognition session.
      if (e.code === "Space" && e.target === document.body && !e.repeat && !listeningRef.current) {
        e.preventDefault();
        startListening();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && isListening) {
        e.preventDefault();
        stopListening();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [isListening, startListening, stopListening]);

  return { toggleListening, submitManualTranscript, startListening, stopListening, generateFromImage, cancelGeneration };
}
