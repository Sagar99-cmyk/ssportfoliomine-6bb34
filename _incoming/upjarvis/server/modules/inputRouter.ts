import {
  ComplexityTier,
  InputRouteResult,
  ResearchStrategy,
  TaskCategory,
} from "../types.ts";

const URL_REGEX = /(https?:\/\/[^\s]+|(?:www\.)?[a-z0-9-]+\.(?:com|org|net|io|dev|ai|edu|gov|fr)(?:\/[^\s]*)?)/i;

const SENSITIVE_INTENT_REGEX =
  /\b(checkout|purchase|buy|pay|order|delete account|remove account|submit form|sign in|log in|password|transfer money)\b/i;

const DEEP_RESEARCH_REGEX =
  /\b(deep research|comprehensive report|detailed report|research report|compare|comparison|in-depth|analyze|analysis|pros and cons|etat de l'art|rapport|analyse détaillée|recherche approfondie|comparatif)\b/i;

const QUICK_LOOKUP_REGEX =
  /\b(wikipedia|who is|what is|define|definition|summary of|qui est|qu'est-ce|définition|résumé de|search for|look up|chercher)\b/i;

const BROWSER_REGEX =
  /\b(open|browse|navigate|website|webpage|click|scroll|google|youtube|github|virtual computer|virtual pc|ouvre|navigue|site web|page web|pc virtuel)\b/i;

const SCHEDULE_REGEX =
  /\b(remind me|schedule|set a reminder|alarm|timer|in \d+ (?:min|minute|minutes|hour|hours|hr)|tomorrow at|rappelle-moi|planifie|programme|alarme|minuteur|dans \d+ (?:min|minute|minutes|heure|heures))\b/i;

const TIME_DATE_REGEX =
  /\b(what time|current time|today's date|what date|day is it|timezone|quelle heure|quel jour|quelle date|fuseau horaire)\b/i;

const NOTE_REGEX = /\b(take a note|save a note|note that|write down|prends une note|enregistre une note|note que)\b/i;
const MEDIA_REGEX = /\b(play music|pause music|next track|previous track|stop music|joue de la musique|pause la musique|piste suivante)\b/i;
const SCREENSHOT_REGEX = /\b(take a screenshot|screenshot|capture screen|capture d'écran|prends une capture)\b/i;
const SYSTEM_REGEX = /\b(shut down|shutdown|restart computer|reboot|sleep mode|éteindre|redémarrer|mettre en veille)\b/i;

export class InputRouter {
  route(
    rawInput: string,
    preferredLanguage: "en" | "fr" | "auto" = "auto"
  ): InputRouteResult {
    const text = rawInput.trim();
    const low = text.toLowerCase();

    const looksFrench =
      preferredLanguage === "fr" ||
      (preferredLanguage === "auto" &&
        /\b(bonjour|salut|merci|heure|aujourd|demain|musique|note|capture|éteindre|redémarrer|ouvrir|qui est|qu'est|rapport|recherche|dans \d+|rappelle)\b/i.test(
          low
        ));
    const language: "en" | "fr" = looksFrench ? "fr" : "en";

    const urlMatch = text.match(URL_REGEX);
    const extractedUrl = urlMatch ? urlMatch[0] : undefined;

    const permissionSensitive = SENSITIVE_INTENT_REGEX.test(low);
    const permissionReason = permissionSensitive
      ? "Sensitive action detected (account, payment, form submission, or deletion) — requires explicit user confirmation."
      : undefined;

    let category: TaskCategory = "chat";
    let complexity: ComplexityTier = "simple";
    let requiresBrowser = false;
    let requiresResearch: ResearchStrategy = "none";

    if (SYSTEM_REGEX.test(low)) {
      category = "system_command";
      complexity = "simple";
    } else if (SCREENSHOT_REGEX.test(low)) {
      category = "screenshot";
      complexity = "simple";
    } else if (NOTE_REGEX.test(low)) {
      category = "note";
      complexity = "simple";
    } else if (MEDIA_REGEX.test(low)) {
      category = "media";
      complexity = "simple";
    } else if (SCHEDULE_REGEX.test(low)) {
      category = "schedule";
      complexity = "simple";
    } else if (TIME_DATE_REGEX.test(low)) {
      category = "time_date";
      complexity = "simple";
    } else if (DEEP_RESEARCH_REGEX.test(low)) {
      category = "deep_research";
      complexity = "deep";
      requiresResearch = "deep_research";
      requiresBrowser = true;
    } else if (extractedUrl || BROWSER_REGEX.test(low)) {
      category = "browser_automation";
      complexity = "standard";
      requiresBrowser = true;
      requiresResearch = extractedUrl ? "none" : "quick_lookup";
    } else if (QUICK_LOOKUP_REGEX.test(low) || text.split(/\s+/).length >= 12) {
      category = QUICK_LOOKUP_REGEX.test(low) ? "quick_lookup" : "chat";
      complexity = QUICK_LOOKUP_REGEX.test(low) ? "standard" : "simple";
      requiresResearch = QUICK_LOOKUP_REGEX.test(low) ? "quick_lookup" : "none";
    }

    const extractedQuery = text
      .replace(/^(hey\s+)?jarvis[,:\s]*/i, "")
      .replace(/^(please\s+|veuillez\s+)/i, "")
      .trim();

    return {
      category,
      complexity,
      language,
      requiresBrowser,
      requiresResearch,
      extractedQuery: extractedQuery || text,
      extractedUrl,
      permissionSensitive,
      permissionReason,
    };
  }
}
