export interface PrivacyFilterResult {
  sanitized: string;
  redactionCount: number;
  redactedTypes: string[];
}

const REDACTION_RULES: Array<{ label: string; regex: RegExp; replacement: string }> = [
  {
    label: "api_key",
    regex: /\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|ghp_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z-]{10,})\b/g,
    replacement: "[REDACTED_KEY]",
  },
  {
    label: "bearer_token",
    regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
    replacement: "Bearer [REDACTED_TOKEN]",
  },
  {
    label: "credential_assignment",
    regex: /\b(password|passwd|mot de passe|secret|api_key|token)\s*[:=]\s*([^\s,;]+)/gi,
    replacement: "$1=[REDACTED]",
  },
  {
    label: "payment_card",
    regex: /\b(?:\d[ -]*?){13,16}\b/g,
    replacement: "[REDACTED_CARD]",
  },
];

export class PrivacyFilter {
  private totalRedactions = 0;

  sanitize(input: string): PrivacyFilterResult {
    let text = input;
    let redactionCount = 0;
    const redactedTypes: string[] = [];

    for (const rule of REDACTION_RULES) {
      const matches = text.match(rule.regex);
      if (matches && matches.length > 0) {
        redactionCount += matches.length;
        redactedTypes.push(rule.label);
        text = text.replace(rule.regex, rule.replacement);
      }
    }

    this.totalRedactions += redactionCount;
    return {
      sanitized: text,
      redactionCount,
      redactedTypes,
    };
  }

  getTotalRedactions(): number {
    return this.totalRedactions;
  }
}
