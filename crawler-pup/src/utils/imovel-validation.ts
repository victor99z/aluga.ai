const UNTITLED_KEY = "imovel sem titulo";

function parseFeaturesObject(features: unknown): Record<string, unknown> {
  if (!features) return {};
  if (typeof features === "string") {
    try {
      const parsed = JSON.parse(features);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof features === "object" && !Array.isArray(features)) {
    return features as Record<string, unknown>;
  }
  return {};
}

function normalizeTextKey(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function parsePositiveNumber(val: unknown): number {
  if (typeof val === "number") {
    return Number.isFinite(val) && val > 0 ? val : 0;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  return 0;
}

function unwrapDescriptionText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const title = (parsed as Record<string, unknown>).title;
        return typeof title === "string" ? title.trim() : "";
      }
    } catch {
      // Keep non-JSON text as-is.
    }
  }

  return trimmed;
}

function sanitizeDescriptionCandidate(raw: unknown): string {
  const unwrapped = unwrapDescriptionText(raw);
  if (!unwrapped) return "";
  return normalizeTextKey(unwrapped) === UNTITLED_KEY ? "" : unwrapped;
}

/**
 * Resolves the effective rental price (`price_aluguel`), checking the top-level
 * value first and falling back to `features.price_aluguel`.
 */
export function extractEffectivePriceAluguel(
  priceAluguel: unknown,
  features?: unknown,
): number {
  const direct = parsePositiveNumber(priceAluguel);
  if (direct > 0) return direct;
  const parsedFeatures = parseFeaturesObject(features);
  return parsePositiveNumber(parsedFeatures.price_aluguel);
}

/**
 * Resolves the effective listing description/title, unwrapping legacy JSON
 * payloads and rejecting placeholder titles such as "Imóvel sem título".
 */
export function extractEffectiveDescription(
  textDescription: unknown,
  features?: unknown,
): string {
  const direct = sanitizeDescriptionCandidate(textDescription);
  if (direct) return direct;
  const parsedFeatures = parseFeaturesObject(features);
  return sanitizeDescriptionCandidate(parsedFeatures.title);
}

export interface ImovelValidationInput {
  price_aluguel?: unknown;
  priceAluguel?: unknown;
  text_description?: unknown;
  textDescription?: unknown;
  features?: unknown;
}

/**
 * Returns `true` when a stored or extracted listing lacks a positive rent
 * price (`price_aluguel > 0`) or lacks a meaningful description/title.
 */
export function isIncompleteImovelRecord(record: ImovelValidationInput): boolean {
  const price = extractEffectivePriceAluguel(
    record.priceAluguel ?? record.price_aluguel,
    record.features,
  );
  if (price <= 0) return true;

  const description = extractEffectiveDescription(
    record.textDescription ?? record.text_description,
    record.features,
  );
  return description.length === 0;
}

/**
 * Returns `true` when an extracted listing has a non-empty `ref` URL,
 * a positive rent price, and a meaningful description/title.
 */
export function isCompleteExtractedListing(item: {
  ref?: unknown;
  text_description?: unknown;
  features?: unknown;
}): boolean {
  if (typeof item.ref !== "string" || item.ref.trim().length === 0) {
    return false;
  }
  return !isIncompleteImovelRecord(item);
}
