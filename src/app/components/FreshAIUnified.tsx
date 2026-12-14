import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useLayout } from "../contexts/useLayout";
import { supabase } from "../../lib/supabase";
import { createFreshAIWorkspaceContext } from "../../core/fresh-ai/FreshAIWorkspaceContext";
import { getFreshAICapability, type FreshAICapabilityId } from "../../core/fresh-ai/FreshAICapabilityRegistry";
import { conversationService } from "../../features/ai/services/conversationService";
import { PendingSealQueue, type PendingSeal, type SealOutcome } from "../../features/ai/services/pendingSeals";
import { freshSecureVault } from "../../core/crypto/FreshSecureVault";
import { hasFreshAnswerDefects } from "../../core/fresh-ai/FreshAnswerIntegrity.mjs";
import FreshAIRichText from "./FreshAIRichText";
import "./FreshAIUnified.css";
import "./FreshAIVault.css";
import "./FreshAIArtifactPresentation.css";

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};


type Turn = { role: "user" | "assistant"; content: string; createdAt: string };
type Evidence = { title: string; snippet?: string; url?: string; publishedAt?: string; provider?: string; kind?: string };
type Attachment = { id: string; name: string; mimeType: string; size: number; url?: string };
type DimensionalArtifact = {
  engine: string;
  dimension: number;
  kind: string;
  title: string;
  mimeType: string;
  data: unknown;
  previewDataUrl?: string;
};
function safeEvidenceUrl(value?: string): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

type AskPayload = {
  requestId?: string;
  conversationId?: string | null;
  answer?: string;
  error?: string;
  source?: string;
  evidence?: Evidence[];
  image?: { url?: string; dataUrl?: string; assetId?: string; model: string; size: string };
  native?: boolean;
  dimensionalArtifact?: DimensionalArtifact;
  status?: "completed" | "approval-required" | "failed";
};

const modes = ["Chat", "Research", "Create", "Build", "Learn", "Act"] as const;
type FreshAIMode = (typeof modes)[number];
const modeCapabilityIds: Record<FreshAIMode, FreshAICapabilityId> = {
  Chat: "conversation",
  Research: "research",
  Create: "creation",
  Build: "code",
  Learn: "knowledge",
  Act: "work",
};
function isModeAvailable(candidate: FreshAIMode): boolean {
  return getFreshAICapability(modeCapabilityIds[candidate]).status === "implemented";
}
const capabilities = [
  ["◈", "Research", "Find, compare and verify information", "research", "Research"],
  ["✧", "Astra", "Multimodal perception and future device intelligence", "astra", "Chat"],
  ["✦", "Create", "Images, media and native artifacts", "creation", "Create"],
  ["⌘", "Build", "Code, systems and engineering", "code", "Build"],
  ["◇", "Analyze", "Understand files, data and context", "vision", "Chat"],
  ["◎", "Learn", "Teach, explain and build knowledge", "knowledge", "Learn"],
  ["✓", "Verify", "Check evidence and trust", "trust", "Chat"],
  ["↗", "Act", "Governed actions and automation", "work", "Act"],
  ["▱", "Organize", "Projects and workspace organization", "projects", "Chat"],
] as const;

export default function FreshAIUnified() {
  const { activeRoute } = useLayout();
  const context = useMemo(() => createFreshAIWorkspaceContext(activeRoute ?? "/"), [activeRoute]);
  const normalizedRoute = (activeRoute ?? "").replace(/\/$/, "").toLowerCase();
  const isAI = ["ai", "/ai", "fresh-ai", "/fresh-ai"].includes(normalizedRoute);
  const [open, setOpen] = useState(isAI);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [mode, setMode] = useState<FreshAIMode>("Chat");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [astraAnalyzingId, setAstraAnalyzingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [image, setImage] = useState<AskPayload["image"]>();
  const [artifact, setArtifact] = useState<DimensionalArtifact>();
  const [requestId, setRequestId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, number>>({});
  const [voice, setVoice] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [constellation, setConstellation] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(() => freshSecureVault.status().unlocked);
  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMessage, setVaultMessage] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<HTMLElement | null>(null);
  const stickRef = useRef(true);
  const historyLoadedRef = useRef(false);
  const pendingSealsRef = useRef(new PendingSealQueue());

  useEffect(() => { setOpen(isAI); setConstellation(false); }, [activeRoute, isAI]);

  useEffect(() => {
    let owner: string | null = null;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      freshSecureVault.setOwner(next);
      if (owner && next !== owner) {
        pendingSealsRef.current.clear();
        historyLoadedRef.current = false;
        setTurns([]);
        setConversationId(null);
        setVaultUnlocked(false);
        setVaultMessage(null);
      }
      owner = next;
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: loading ? "auto" : "smooth" }); }, [turns, loading]);

  useEffect(() => {
    if ((!open && !isAI) || historyLoadedRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const response = await fetch("/api/ai/conversations", { headers: { authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const payload = await response.json() as { conversation?: { id: string } | null; turns?: Array<{ role: "user" | "assistant"; content: string; created_at: string; request_id?: string }> };
        if (cancelled) return;
        if (!payload.conversation) {
          if (vaultUnlocked) historyLoadedRef.current = true;
          return;
        }
        setConversationId(payload.conversation.id);
        const rawTurns = (payload.turns ?? []).map((turn) => ({ role: turn.role, content: turn.content, createdAt: turn.created_at }));
        const opened = await conversationService.openTurns(rawTurns);
        if (cancelled) return;
        const userId = data.session?.user.id ?? "";
        setTurns(opened.map((turn, index) => {
          const requestId = payload.turns?.[index]?.request_id;
          const held = requestId ? pendingSealsRef.current.textFor(userId, requestId, turn.role) : null;
          return { role: turn.role, content: held ?? turn.content, createdAt: turn.createdAt };
        }));
        const hasUnreadableEncrypted = opened.some((turn) =>
          turn.encrypted && turn.content.startsWith("[Encrypted"),
        );
        // Do not mark history complete while locked or while an ephemeral/wrong key
        // leaves sealed turns unreadable. A later vault unlock must retry decryption.
        if (vaultUnlocked && !hasUnreadableEncrypted) historyLoadedRef.current = true;
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [open, isAI, vaultUnlocked]);

  useEffect(() => {
    if (!open || isAI) return;
    const closeOnEscape = (event: Event) => {
      if ((event as globalThis.KeyboardEvent).key === "Escape") {
        setOpen(false);
        setConstellation(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, isAI]);

  useEffect(() => {
    const handler = (event: Event) => {
      const prompt = (event as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (!prompt) return;
      setDraft(prompt);
      setOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    window.addEventListener("fresh-ai-open", handler);
    return () => window.removeEventListener("fresh-ai-open", handler);
  }, []);

  async function unlockVault() {
    if (vaultBusy) return;
    setVaultBusy(true);
    setVaultMessage(null);
    try {
      // A temporary key cannot be re-created, so anything sealed with it is lost on reload.
      if (vaultPassphrase.trim().length < 8) {
        setVaultMessage("Enter a passphrase of at least 8 characters. Use the same one later to read your history.");
        return;
      }
      await conversationService.unlockVault(vaultPassphrase.trim());
      setVaultPassphrase("");
      // Save anything held while locked before history reloads, so the reload includes it.
      const flushed = await flushPendingSeals().catch(() => null);
      setVaultMessage(flushed?.held
        ? "Vault unlocked, but some exchanges from this tab are still not saved."
        : "Vault unlocked. History sealed with this passphrase can be read; other entries stay encrypted.");
      setVaultUnlocked(true);
    } catch (reason) {
      setVaultMessage(reason instanceof Error ? reason.message : "Unable to unlock vault.");
      setVaultUnlocked(false);
    } finally {
      setVaultBusy(false);
    }
  }

  function lockVault() {
    conversationService.lockVault();
    setVaultUnlocked(false);
    setVaultMessage("Vault locked.");
  }

  async function sendSeal(entry: PendingSeal, token: string): Promise<SealOutcome> {
    const sealedUser = await conversationService.sealForStorage(entry.userText, "fresh-ai-conversation");
    const sealedAssistant = await conversationService.sealForStorage(entry.assistantText, "fresh-ai-conversation");
    if (!sealedUser.encrypted || !sealedAssistant.encrypted) return "retry";
    const response = await fetch("/api/ai/conversations", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        conversationId: entry.conversationId,
        requestId: entry.requestId,
        action: "seal-latest",
        sealedUserContent: sealedUser.payload,
        sealedAssistantContent: sealedAssistant.payload,
      }),
    });
    if (!response.ok) return response.status === 404 ? "gone" : "retry";
    return "saved";
  }

  async function flushPendingSeals() {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session || !freshSecureVault.status().unlocked) return null;
    return pendingSealsRef.current.flush(session.user.id, (entry) => sendSeal(entry, session.access_token));
  }

  function forgetDeviceKey() {
    // Safe for saved history: every sealed message carries its own salt, so the right passphrase still opens it.
    freshSecureVault.resetStoredKdf();
    historyLoadedRef.current = false;
    setVaultUnlocked(false);
    setVaultMessage("This device's vault settings were cleared. Enter your passphrase again.");
  }

  async function sealRecentTurns(userText: string, assistantText: string, activeConversationId: string | null, requestId: string | undefined, userId: string | undefined) {
    if (!activeConversationId || !requestId || !userId || !assistantText) {
      setVaultMessage("This exchange was not linked to a saved conversation and could not be sealed.");
      return;
    }
    const evicted = pendingSealsRef.current.add({ userId, conversationId: activeConversationId, requestId, userText, assistantText });
    if (!freshSecureVault.status().unlocked) {
      setVaultMessage("Vault is locked, so this exchange is not saved yet. It is held in this tab only: unlock the vault to save it. Reloading or closing the tab loses it." + (evicted ? " Only the latest 20 are held, so the oldest was dropped." : ""));
      return;
    }
    try {
      const result = await flushPendingSeals();
      if (!result) setVaultMessage("The vault is unlocked, but Fresh could not confirm that this exchange was saved. Keep this tab open and retry before reloading.");
      else if (result.gone) setVaultMessage("The server has no pending record for this exchange, so it could not be saved to history.");
      else if (result.held) setVaultMessage("Secure history could not be saved. The exchange is held only in this tab and will be retried; reloading or closing the tab may lose it.");
      else if (result.saved) setVaultMessage("Secure history saved for this exchange.");
    } catch {
      setVaultMessage("Fresh answered, but secure history could not be confirmed as saved. Keep this tab open and retry before reloading; the exchange is not guaranteed to be recoverable.");
    }
  }

  function resizeInput() {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 180)}px`;
  }
  function onScroll() {
    const element = messagesRef.current;
    if (element) stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
  }

  async function uploadFiles(files: FileList | null) {
    if (!files?.length || uploading) return;
    setUploading(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in to attach files to Fresh AI.");
      const uploaded: Attachment[] = [];
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.set("file", file);
        const response = await fetch("/api/ai/upload", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
        const payload = await response.json() as { asset?: Attachment; error?: string };
        if (!response.ok || !payload.asset) throw new Error(payload.error || `Unable to attach ${file.name}`);
        uploaded.push(payload.asset);
      }
      setAttachments((current) => [...current, ...uploaded]);
      setDraft((current) => `${current}${current ? "\n" : ""}${uploaded.map((file) => `[Attached: ${file.name} · ${file.id}]`).join("\n")}`);
      requestAnimationFrame(resizeInput);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Fresh AI could not attach the selected files.");
    } finally {
      setUploading(false);
    }
  }

  async function analyzeImageAttachment(file: Attachment) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.mimeType) || astraAnalyzingId) return;
    const approved = window.confirm(`Allow Fresh AI Astra to analyze “${file.name}”? The image will be processed by a configured Fresh-owned vision engine when one is available.`);
    if (!approved) return;
    setAstraAnalyzingId(file.id);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in to analyze images with Astra.");
      const response = await fetch("/api/ai/astra/vision", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ assetId: file.id, consentGranted: true }),
      });
      const payload = await response.json() as {
        result?: { summary?: string; worldState?: { entities?: Array<{ label: string; confidence: number }>; uncertainty?: string[] } };
        error?: string;
      };
      if (!response.ok || !payload.result) throw new Error(payload.error || "Astra image understanding is unavailable.");
      const entities = payload.result.worldState?.entities ?? [];
      const uncertainty = payload.result.worldState?.uncertainty ?? [];
      const detail = [
        `Astra image analysis — ${file.name}`,
        payload.result.summary || "No scene summary was returned.",
        entities.length ? `Detected: ${entities.map((entity) => `${entity.label} (${Math.round(entity.confidence * 100)}%)`).join(", ")}` : "No entities were returned.",
        uncertainty.length ? `Uncertainty: ${uncertainty.join(" ")}` : "",
      ].filter(Boolean).join("\n\n");
      setTurns((current) => [...current, { role: "assistant", content: detail, createdAt: new Date().toISOString() }]);
      setSource("Fresh AI · Astra Vision");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Astra could not analyze this image.");
    } finally {
      setAstraAnalyzingId(null);
    }
  }

  async function submit(goal: string, approve = false) {
    if (!goal || loading || uploading) return;
    const now = new Date().toISOString();
    const previous = turns.slice(-12);
    setTurns((current) => [...current, { role: "user", content: goal, createdAt: now }, { role: "assistant", content: "", createdAt: new Date().toISOString() }]);
    setDraft("");
    setAttachments([]);
    requestAnimationFrame(resizeInput);
    setLoading(true);
    setError(null);
    setEvidence([]);
    setImage(undefined);
    setArtifact(undefined);
    setSource(null);
    setPendingAction(null);
    stickRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, goal, route: activeRoute ?? "/", mode: mode.toLowerCase(), model: "fresh-unified-1", voiceModel: context.activeVoiceModelId, conversationId, conversation: previous, workspaceContext: context, approve, image: mode === "Create" ? { size: "1024x1024", quality: "auto" } : undefined }),
      });
      const payload = await response.json() as AskPayload;
      if (!response.ok) throw new Error(payload.error || `Fresh AI request failed (${response.status})`);
      const rawAnswer = typeof payload.answer === "string" ? payload.answer : "";
      const unsafeAnswer = hasFreshAnswerDefects(rawAnswer);
      const safeAnswer = unsafeAnswer
        ? "Fresh AI withheld an internal or incomplete response. No usable answer was produced. Please retry; this failure needs engineering review."
        : rawAnswer || "Fresh AI completed the request.";
      if (unsafeAnswer) {
        setError("Fresh AI's response was withheld because it contained internal instructions or an incomplete response template. The unsafe text was not displayed or saved to secure history.");
      }
      setTurns((current) => {
        const copy = [...current];
        const last = copy[copy.length - 1];
        if (last?.role === "assistant") copy[copy.length - 1] = { ...last, content: safeAnswer };
        return copy;
      });
      setRequestId(payload.requestId ?? null);
      setConversationId(payload.conversationId ?? conversationId);
      setSource(payload.native ? "Fresh Native Engine" : payload.source ?? "Fresh AI");
      setEvidence(Array.isArray(payload.evidence) ? payload.evidence : []);
      setImage(payload.image);
      setArtifact(payload.dimensionalArtifact);
      setPendingAction(payload.status === "approval-required" ? goal : null);
      await sealRecentTurns(goal, safeAnswer, payload.conversationId ?? conversationId, payload.requestId, data.session?.user.id);
      if (!unsafeAnswer && voice && safeAnswer && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(safeAnswer));
      }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      const message = reason instanceof Error ? reason.message : "Fresh AI could not complete that request.";
      setError(message);
      setTurns((current) => current[current.length - 1]?.role === "assistant" && !current[current.length - 1].content ? current.slice(0, -1) : current);
    } finally {
      abortRef.current = null;
      setLoading(false);
    }
  }

  function ask(event?: FormEvent) { event?.preventDefault(); void submit(draft.trim()); }
  function stop() { abortRef.current?.abort(); setLoading(false); setPendingAction(null); }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(draft.trim()); }
  }
  function cancelPendingAction() { setPendingAction(null); }
  function suggestion(text: string) { setDraft(text); setOpen(true); requestAnimationFrame(() => inputRef.current?.focus()); }
  function regenerate() { const userTurn = [...turns].reverse().find((turn) => turn.role === "user"); if (userTurn && !loading) void submit(userTurn.content); }
  async function feedbackFor(id: string, rating: number) {
    if (feedback[id]) return;
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setError("Sign in to submit feedback to Fresh AI.");
        return;
      }
      let shareTrainingCorrection = false, correction = "";
      const lastUser = [...turns].reverse().find((turn) => turn.role === "user");
      const lastAssistant = [...turns].reverse().find((turn) => turn.role === "assistant" && turn.content);
      if (rating <= 2 && lastUser && lastAssistant) {
        const typed = window.prompt("What should Fresh AI have said? Your correction is not shared unless you choose to share it.", "");
        if (typed && typed.trim()) {
          correction = typed.trim().slice(0, 2000);
          shareTrainingCorrection = window.confirm("Explicit training consent: share this question, Fresh AI's answer and your correction privately for human review and possible future model training? It will remain pending review and will not change model weights now. Choose OK only if you agree.");
        }
      }
      const headers = { "content-type": "application/json", authorization: `Bearer ${token}` };
      const ratingResponse = await fetch("/api/ai/feedback", {
        method: "POST",
        headers,
        body: JSON.stringify({ requestId: id, rating, correct: rating >= 4, share: false }),
      });
      if (!ratingResponse.ok) {
        setError("Fresh AI could not save your rating. Please try again.");
        return;
      }
      if (shareTrainingCorrection && lastUser && lastAssistant && correction) {
        const trainingResponse = await fetch("/api/ai/feedback", {
          method: "POST",
          headers,
          body: JSON.stringify({
            requestId: id,
            question: lastUser.content.slice(0, 4000),
            answer: lastAssistant.content.slice(0, 8000),
            correction,
            trainingConsent: "explicit-training-opt-in",
            consentVersion: "fresh-ai-feedback-consent-v1",
          }),
        });
        if (!trainingResponse.ok) {
          let message = "Your rating was saved, but the training correction could not be stored. It has not been used for training.";
          try {
            const payload = await trainingResponse.json() as { error?: unknown };
            if (typeof payload.error === "string" && payload.error.trim()) {
              message = payload.error.trim() + " Your rating was saved; the correction has not been used for training.";
            }
          } catch {
            // Keep the safe fallback when the server does not return readable JSON.
          }
          setError(message);
          return;
        }
      }
      setFeedback((current) => ({ ...current, [id]: rating }));
      setError(null);
    } catch {
      setError("Fresh AI feedback could not be submitted. Please try again.");
    }
  }
  function startVoiceInput() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      setVoiceStatus("Voice input stopped.");
      return;
    }
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus("Voice input is not supported by this browser. You can still type your message.");
      setVoice(false);
      return;
    }
    setError(null);
    setVoiceStatus("Listening… speak clearly, then stop when finished.");
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = navigator.language || "en-US";
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript ?? "").join(" ").trim();
      if (transcript) setDraft((current) => `${current}${current && !current.endsWith(" ") ? " " : ""}${transcript}`);
    };
    recognition.onerror = (event) => {
      const reason = event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Microphone permission was denied. Allow microphone access and try again."
        : event.error === "no-speech"
          ? "No speech was detected. Tap the microphone and try again."
          : `Voice input stopped (${event.error || "browser error"}). You can type instead.`;
      setVoiceStatus(reason);
      setVoice(false);
      recognitionRef.current = null;
    };
    recognition.onend = () => {
      setVoice(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setVoice(true);
    } catch {
      recognitionRef.current = null;
      setVoice(false);
      setVoiceStatus("Could not start voice input. Check microphone permission and try again.");
    }
  }

  useEffect(() => () => {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognitionRef.current = null;
      try { recognition.stop(); } catch { /* already stopped */ }
    }
  }, []);

  function speak(text: string) { if (!("speechSynthesis" in window)) { setVoiceStatus("Read aloud is not supported by this browser."); return; } window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(text)); }

  const capabilityPanel = constellation ? (
    <div className="fresh-ai-constellation" role="dialog" aria-label="Fresh AI capabilities">
      <div className="fresh-ai-constellation-head"><div><b>Fresh Intelligence</b><small>Choose a capability. Fresh keeps one intelligence underneath.</small></div><button type="button" onClick={() => setConstellation(false)} aria-label="Close capabilities">×</button></div>
      <div className="fresh-ai-capability-grid">
        {capabilities.map(([icon, name, description, capabilityId, nextMode]) => {
          const contract = getFreshAICapability(capabilityId);
          const available = contract.status === "implemented";
          return (
            <button key={name} type="button" disabled={!available} title={available ? description : "In development — this capability is not executable yet"} aria-label={`${name}: ${available ? "available" : "in development"}`} onClick={() => { if (!available) return; setMode(nextMode); setConstellation(false); inputRef.current?.focus(); }}>
              <i>{icon}</i><span><b>{name}</b><small>{description}</small><small className="fresh-ai-capability-status">{available ? "Available" : "In development · not executable yet"}</small></span><em>{available ? "›" : "Soon"}</em>
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  const messageList = turns.length === 0 ? (
    <div className="fresh-ai-unified-welcome"><div className="fresh-ai-welcome-crystal">✦</div><h2>What can Fresh help you do?</h2><p>One intelligence for conversation, knowledge, creation, work and action across Fresh Web Lite.</p><div className="fresh-ai-suggestions">{["Understand something", "Research this", "Create an image", "Generate a 3D object", "Native Dimensions 1D–11D"].map((text) => <button key={text} type="button" onClick={() => suggestion(text)}><span>◇</span>{text}</button>)}</div></div>
  ) : turns.map((turn, index) => (
    <article key={`${turn.createdAt}-${index}`} className={`fresh-ai-unified-message ${turn.role}`}>
      <div className="fresh-ai-unified-avatar">{turn.role === "assistant" ? <span>✦</span> : "You"}</div>
      <div><small>{turn.role === "assistant" ? "Fresh AI" : "You"}</small>{turn.role === "assistant" ? <FreshAIRichText text={turn.content || ""} /> : <p>{turn.content}</p>}
        {turn.role === "assistant" && index === turns.length - 1 && turn.content ? <nav><button type="button" onClick={() => void navigator.clipboard?.writeText(turn.content)}>Copy</button><button type="button" onClick={regenerate}>Regenerate</button><button type="button" onClick={() => speak(turn.content)}>Read aloud</button>{requestId ? <><button type="button" onClick={() => void feedbackFor(requestId, 5)} disabled={Boolean(feedback[requestId])}>👍</button><button type="button" onClick={() => void feedbackFor(requestId, 1)} disabled={Boolean(feedback[requestId])}>👎</button></> : null}</nav> : null}
      </div>
    </article>
  ));

  const evidencePanel = evidence.length > 0 ? <aside className="fresh-ai-unified-evidence"><strong>Sources used · {evidence.length}</strong>{evidence.map((item, index) => { const href = safeEvidenceUrl(item.url); return <div key={`${item.title}-${index}`}>{href ? <a href={href} target="_blank" rel="noreferrer">{item.title}</a> : <span>{item.title}</span>}{item.snippet ? <small>Retrieved excerpt · not independently verified: {item.snippet}</small> : null}{item.provider ? <small>Source: {item.provider}</small> : null}</div>; })}</aside> : null;
  const artifactPanel = artifact ? <aside className="fresh-ai-unified-evidence"><strong>◇ Fresh Native · {artifact.dimension}D · {artifact.engine}</strong>{artifact.previewDataUrl ? <img src={artifact.previewDataUrl} alt={`${artifact.dimension}D Fresh native artifact preview`} /> : null}<small>{artifact.title} · {artifact.kind} · {artifact.mimeType}</small><pre>{JSON.stringify(artifact.data, null, 2)}</pre></aside> : null;
  const imagePanel = image ? <div className="fresh-ai-unified-image">{image.url || image.dataUrl ? <img src={image.url || image.dataUrl} alt="Generated by Fresh AI" /> : null}<small>{image.model} · {image.size}{image.assetId ? " · saved to Fresh media" : ""}</small></div> : null;
  const actionPanel = pendingAction ? <aside className="fresh-ai-action-approval"><strong>Action prepared — not executed</strong><span>Fresh has not performed this action. This chat panel is not yet connected to the signed, one-time approval service. Sensitive side effects remain blocked until the exact action is shown, explicitly confirmed and verified server-side.</span><div><button type="button" onClick={cancelPendingAction} disabled={loading}>Dismiss</button></div></aside> : null;
  const errorPanel = error ? <div className="fresh-ai-unified-error"><b>Fresh AI couldn't complete that request.</b><span>{error}</span><button type="button" onClick={() => { const userTurn = [...turns].reverse().find((turn) => turn.role === "user"); setError(null); if (userTurn) void submit(userTurn.content); }}>Retry</button></div> : null;

  const body = <div className="fresh-ai-unified-shell">
    <header><div className="fresh-ai-unified-brand"><button className="fresh-ai-unified-orb" type="button" onClick={() => setConstellation((current) => !current)} aria-label="Open Fresh AI capabilities"><span>✦</span></button><div><strong>Fresh AI</strong><small>One intelligence. Everywhere.</small></div></div><div className="fresh-ai-unified-actions"><span>{context.featureName}</span><button className="fresh-ai-home-return" type="button" onClick={() => { window.location.assign("/"); }} aria-label="Back to Fresh Home" title="Back to Fresh Home">⌂ <span>Back to Home</span></button>{!isAI ? <button type="button" onClick={() => setOpen(false)} aria-label="Close">×</button> : null}</div></header>
    {capabilityPanel}
    <div className="fresh-ai-unified-context"><span className="fresh-ai-context-diamond">◇</span>{context.surface}<span>·</span>{context.featureName}<span>·</span>{conversationId ? `Session ${conversationId.slice(0, 8)}` : "New session"}</div>
    <section className="fresh-ai-unified-messages" ref={messagesRef} onScroll={onScroll}>{messageList}{loading ? <div className="fresh-ai-progress"><span className="fresh-ai-progress-diamond">◇</span><div><b>Fresh is working</b><small>Understanding · retrieving · checking · preparing</small></div></div> : null}{evidencePanel}{artifactPanel}{imagePanel}{actionPanel}{errorPanel}<div ref={endRef} /></section>
    <div className="fresh-ai-unified-composer"><div className="fresh-ai-composer-hint"><span className="fresh-ai-hint-diamond">◇</span><small>{mode} mode · Context aware</small>{voiceStatus ? <small role="status" aria-live="polite">{voiceStatus}</small> : null}</div>
      <div className="fresh-ai-vault-bar" aria-label="Fresh AI vault">
        <span className="fresh-ai-vault-label">{vaultUnlocked ? "🔓 Vault unlocked" : "🔒 Vault locked"}</span>
        {!vaultUnlocked ? (
          <>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Passphrase (8+ characters)"
              value={vaultPassphrase}
              onChange={(event) => setVaultPassphrase(event.target.value)}
              disabled={vaultBusy}
            />
            <button type="button" onClick={() => void unlockVault()} disabled={vaultBusy}>{vaultBusy ? "Unlocking…" : "Unlock"}</button>
            {vaultMessage?.startsWith("Incorrect vault passphrase") ? <button type="button" onClick={forgetDeviceKey} disabled={vaultBusy}>Reset on this device</button> : null}
          </>
        ) : (
          <button type="button" onClick={lockVault} disabled={vaultBusy}>Lock</button>
        )}
        {vaultMessage ? <small className="fresh-ai-vault-msg">{vaultMessage}</small> : <small className="fresh-ai-vault-msg">At-rest E2EE when unlocked — live AI requests still use plaintext on the server.</small>}
      </div>
      <form onSubmit={ask}><button className="fresh-ai-add" type="button" onClick={() => setConstellation((current) => !current)} aria-label="Open capabilities">＋</button><textarea ref={inputRef} rows={1} value={draft} onChange={(event) => { setDraft(event.target.value); resizeInput(); }} onKeyDown={keyDown} placeholder="Message Fresh AI…" /><button className={`fresh-ai-voice ${voice ? "active" : ""}`} type="button" onClick={startVoiceInput} aria-label={voice ? "Stop voice input" : "Start voice input"} title={voice ? "Stop voice input" : "Speak to Fresh AI"}>{voice ? "◉" : "◌"}</button><button className="fresh-ai-send" type="submit" disabled={!draft.trim() || loading || uploading} aria-label="Send">↑</button></form>
      <div className="fresh-ai-composer-tools"><label className="fresh-ai-attach">⌕ {uploading ? "Uploading…" : "Attach"}<input type="file" multiple onChange={(event) => { void uploadFiles(event.target.files); event.currentTarget.value = ""; }} /></label><div className="fresh-ai-mode-strip">{modes.map((item) => { const available = isModeAvailable(item); return <button key={item} className={mode === item ? "active" : ""} type="button" disabled={!available} title={available ? `${item} mode` : `${item} mode is in development and is not executable yet`} aria-label={`${item} mode — ${available ? "available" : "in development"}`} onClick={() => setMode(item)}>{item}{available ? "" : " · Soon"}</button>; })}</div><span>{loading ? "Fresh is working…" : uploading ? "Securing files…" : "Enter to send · Shift+Enter for newline"}</span>{loading ? <button type="button" onClick={stop}>Stop</button> : null}</div>
      {attachments.length > 0 ? <div className="fresh-ai-composer-attachments" aria-label="Attached files">{attachments.map((file) => <span key={file.id}>◇ {file.name}{["image/png", "image/jpeg", "image/webp"].includes(file.mimeType) ? <button type="button" onClick={() => void analyzeImageAttachment(file)} disabled={Boolean(astraAnalyzingId)}>{astraAnalyzingId === file.id ? "Astra analyzing…" : "Analyze with Astra"}</button> : null}</span>)}</div> : null}
      <small className="fresh-ai-unified-status"><span>✦</span> {source || "Fresh AI"} · Runtime evolving · Vault {vaultUnlocked ? "unlocked · at-rest E2EE" : "locked"} · Weights training-required · Beyond-SI doctrine</small>
    </div>
  </div>;

  if (isAI) return <main className="fresh-ai-unified-page">{body}</main>;
  return <>{!open ? <button className="fresh-ai-unified-trigger" type="button" onClick={() => setOpen(true)} aria-label="Open Fresh AI assistant" title="Open Fresh AI"><span>✦</span>Fresh AI</button> : null}{open ? <div className="fresh-ai-unified-overlay" role="dialog" aria-modal="true" aria-label="Fresh AI" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>{body}</div> : null}</>;
}
