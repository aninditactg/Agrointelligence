/**
 * Gemini advisory layer for the crop disease classifier.
 *
 * The trained ML model produces the diagnosis independently. Gemini may only
 * rephrase verified knowledge-base facts in the farmer's language; it can
 * never change the status, label or score. Missing Gemini or any network error
 * falls back deterministically to the same knowledge-base text.
 */

import { env } from "../../../src/config/env.config.js";
import { geminiAssistantClient } from "../../../src/services/ai/gemini.client.js";

function kbText(info, lang) {
  if (!info) return null;
  const l = lang === "bn" ? "bn" : "en";
  return ["name", "symptoms", "causes", "prevention", "management", "expert"]
    .map((k) => info[k]?.[l])
    .filter(Boolean)
    .join(" ");
}

export async function advise(result, lang = "en", generate = null) {
  const language = lang === "bn" ? "bn" : "en";
  const fallback = kbText(result?.info, language);
  const sourceText = fallback || (result?.status === "ok" ? kbText(result?.info, "en") : null);
  if (!sourceText) return { source: "none", language, text: null };

  const caller = generate || (async (prompt) => {
    if (!geminiAssistantClient.isConfigured()) throw new Error("GEMINI_NOT_CONFIGURED");
    const response = await geminiAssistantClient.ai.models.generateContent({
      model: env.geminiModel,
      contents: prompt,
      config: { temperature: 0 },
    });
    return String(response?.text || "").trim();
  });

  try {
    const prompt = [
      "You are explaining an already-final crop disease classifier result to a farmer.",
      `Write ONLY in ${language === "bn" ? "simple Bangla (cholito bhasha)" : "clear English"}.`,
      "STRICT RULES: Do not change, dispute, add or override the classifier label or status.",
      "Use ONLY the verified facts below. No chemical names, no dosages, no yields, no invented facts.",
      "Include the symptoms, general preventive steps, and the advice to consult a local agriculture officer.",
      "Keep it under 120 words in short, practical sentences.",
      `Verified facts: ${sourceText}`,
    ].join("\n");
    const text = await caller(prompt);
    if (!text || !text.trim()) throw new Error("EMPTY_ADVISORY");
    return { source: "gemini", language, text: text.trim() };
  } catch {
    return { source: "knowledge_base", language, text: fallback };
  }
}
