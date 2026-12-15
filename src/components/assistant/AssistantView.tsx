import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { askNutritionAssistant, type AssistantReply, type AssistantTurn } from "../../services/assistantService";
import { Button } from "../common/Button";
import { NutritionSummary } from "../common/NutritionSummary";

export function AssistantView({ onExpired, onOpenPrivacy }: { onExpired: () => void; onOpenPrivacy: () => void }) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<AssistantTurn[]>([]);
  const [pending, setPending] = useState("");
  const [reply, setReply] = useState<AssistantReply>();
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController>(null);
  const messagesEnd = useRef<HTMLDivElement>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ block: "nearest" });
  }, [history, pending]);

  async function send(question: string) {
    const message = question.trim();
    if (!message || activeRequest.current) return;
    const request = new AbortController();
    activeRequest.current = request;
    setError("");
    setPending(message);
    try {
      const result = await askNutritionAssistant(message, history, request.signal);
      if (request.signal.aborted) return;
      setHistory((previous) => [...previous, { role: "user", content: message }, { role: "assistant", content: result.message }]);
      setReply(result);
      setInput("");
    } catch (failure) {
      if (request.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else {
        setInput(message);
        setError(failure instanceof Error ? failure.message : "Could not send your question.");
      }
    } finally {
      activeRequest.current = null;
      if (!request.signal.aborted) setPending("");
    }
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h2>Ask NutriAI</h2>
          <p className="view-header-subtitle">Ask about today’s confirmed meals and your nutrition goals.</p>
        </div>
      </div>
      <div className="assistant-view-split">
        <section className="chat-panel-container" aria-label="Nutrition assistant">
          <div className="chat-messages-scroll" role="log" aria-label="Chat conversation">
            {[...history, ...(pending ? [{ role: "user", content: pending }] : [])].map((message, index) => (
              <div key={index} className={`chat-bubble-row chat-bubble-row--${message.role}`}>
                <div className="chat-bubble-content" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {message.content}
                </div>
              </div>
            ))}
            {pending && <p role="status">Checking your diary…</p>}
            <div ref={messagesEnd} />
          </div>
          {history.length === 0 && !pending && (
            <div className="dropzone-actions" style={{ padding: "var(--space-3)" }}>
              <Button size="sm" onClick={() => void send("How does my logged protein compare with my goal?")}>Compare my protein</Button>
              <Button size="sm" onClick={() => void send("Summarize my meals for today.")}>Summarize today</Button>
            </div>
          )}
          {error && <p role="alert" style={{ paddingInline: "var(--space-3)" }}>{error}</p>}
          <div className="chat-input-bar-wrap">
            <form className="chat-input-pill" onSubmit={(event) => { event.preventDefault(); void send(input); }}>
              <input aria-label="Nutrition question" placeholder="Ask about your nutrition"
                value={input} maxLength={4000} disabled={!!pending} onChange={(event) => setInput(event.target.value)} />
              <Button type="submit" size="sm" variant="primary" icon="send" disabled={!!pending || !input.trim()}>Send</Button>
            </form>
          </div>
        </section>
        <aside className="card" aria-label="Diary evidence">
          <h3>Diary evidence</h3>
          {reply ? (
            <>
              <p>{reply.mode === "ai" ? "AI answer" : "Diary summary"} · {reply.evidence.date} · {reply.evidence.mealCount} confirmed meals</p>
              {reply.evidence.mealCount > 0 && <NutritionSummary totals={reply.evidence.totals} />}
            </>
          ) : <p>Confirmed meals used for your answer will be summarized here.</p>}
          <p>AI chat uses your recent conversation, daily totals, and targets when you allow AI processing.</p>
          <p>For medical or dietary treatment, speak with a healthcare professional.</p>
          <Button size="sm" onClick={onOpenPrivacy}>Open privacy settings</Button>
        </aside>
      </div>
    </div>
  );
}
