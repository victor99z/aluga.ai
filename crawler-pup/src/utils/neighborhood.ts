const NON_NEIGHBORHOOD_KEYS = new Set(["cond", "condominio", "iptu"]);

const STREET_PREFIX_REGEX =
  /^(?:rua|r\.|av\.?|avenida|servidao|servidão|travessa|estrada|rod\.?|rodovia|alameda|praca|praça|loteamento)\s+/i;
const DATE_NEIGHBORHOOD_REGEX =
  /^\d{1,2}[º°ª]?\s+de\s+(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/;
const STATE_OR_COUNTRY_KEYS = new Set([
  "sc",
  "santa catarina",
  "pr",
  "parana",
  "rs",
  "rio grande do sul",
  "sp",
  "sao paulo",
  "brasil",
  "brazil",
]);

const EDGE_PUNCT_REGEX = /^[.,;:!?/\\\-–—\s]+|[.,;:!?/\\\-–—\s]+$/g;
const NEIGHBORHOOD_PREFIX_REGEX =
  /^(?:(?:no|na)\s+)?(?:bairro\s*:?\s*)?(?:(?:no|na)\s+)?/i;
const TRAILING_AD_NOISE_PATTERNS: RegExp[] = [
  /\s*[-–—]\s*\d.*$/u,
  /\s+(?:dispon[ií]vel\s+)?(?:para|pra|p\/)\s+(?:loca[cç]?[aã]?o?|alugar|aluguel|venda|vender|solteiro|estudante)(?!\p{L}).*$/iu,
  /\s+(?:por|a\s+partir\s+de|s[oó])\s*R?(?:\$|\b).*$/i,
  /\s+R\$\s*[\d.,]+.*$/i,
  /\s+(?:compost[oa]|contendo|com|sendo|possui|tendo)\s+(?:por\s+)?(?:\d+|um|uma|dois|duas|tr[eê]s|quatro)\b.*$/i,
  /\s+(?:mobiliad[oa]|semimobiliad[oa]|semi[\s-]mobiliad[oa])\b.*$/i,
  /\s+(?:ref\.?|c[oó]d\.?)\s*[:#.-]?\s*\d+.*$/i,
];
const PAREN_NOISE_REGEX = /\b(?:cod|ref|suite|quarto|dorm|vaga)\b/;

const PT_LOWER_WORDS = new Set([
  "da",
  "de",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
]);

export function normalizeLocationKey(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase();
}

function normalizeCityKey(rawCity?: string): string {
  if (!rawCity) return "";
  const cleaned = rawCity
    .trim()
    .replace(
      /\s*(?:,|\s*[-–—/])\s*(?:SC|Santa Catarina|PR|RS|SP|Brasil)\b.*$/i,
      "",
    )
    .replace(/\s*\/[A-Z]{2}\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return normalizeLocationKey(cleaned);
}

function isKnownCitySegment(segmentKey: string, cityKey: string): boolean {
  if (!segmentKey) return false;
  if (STATE_OR_COUNTRY_KEYS.has(segmentKey)) return true;
  if (!cityKey) return false;
  return (
    segmentKey === cityKey ||
    segmentKey.startsWith(`${cityKey} `) ||
    segmentKey.startsWith(`${cityKey}-`) ||
    segmentKey.startsWith(`${cityKey}/`)
  );
}

function toTitleCasePt(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && PT_LOWER_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

/**
 * Returns `true` when a string resembles property specs, area, or fees
 * (e.g. `"1 Quarto·1 Vaga·32m²"`, `"Cond. R$ 570"`, `"111..."`) rather than a location.
 */
export function isPropertySpecNoise(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const key = normalizeLocationKey(trimmed);

  if (
    /(?:^|[\s\d·•∙‧|])m(?:²|2)(?=$|[\s·•∙‧|,.;)!?])/i.test(trimmed) ||
    /\b\d+(?:[.,]\d+)?\s*(?:m2|m²|metros?\s+quadrados?)(?=$|[\s·•∙‧|,.;)!?])/i.test(
      trimmed,
    )
  ) {
    return true;
  }

  if (
    /\b\d+\s*(?:quartos?|dormitorios?|dorms?|suites?|banheiros?|baths?|vagas?|garagens?|garagem|wc|lavabos?)\b/.test(
      key,
    )
  ) {
    return true;
  }

  if (/^\d+(?:[.,]\d+)?\s*m?\.{0,3}$/.test(key)) {
    return true;
  }

  if (
    /r\s*\$/i.test(trimmed) ||
    /^(?:cond(?:ominio)?\.?|iptu|taxa)\s*(?:[:–\-•]|\d)/i.test(key) ||
    NON_NEIGHBORHOOD_KEYS.has(key.replace(/[.,;:!?]+$/g, ""))
  ) {
    return true;
  }

  return false;
}

/**
 * Returns `true` when a candidate neighborhood string is clearly invalid
 * (specs, street addresses, numeric codes, truncated text, or ad copy).
 */
export function isInvalidNeighborhood(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length < 2 || trimmed.length > 55) return true;
  if (trimmed.split(/\s+/).length > 7) return true;
  if (!/\p{L}/u.test(trimmed)) return true;
  if (isPropertySpecNoise(trimmed)) return true;
  if (/(?:\.{2,}|…|https?:\/\/|www\.|<[^>]+>|@)/i.test(trimmed)) return true;
  if (STREET_PREFIX_REGEX.test(trimmed)) return true;

  const key = normalizeLocationKey(trimmed);
  if (/^\d/.test(key) && !DATE_NEIGHBORHOOD_REGEX.test(key)) return true;

  if (
    /\b\d+[º°ª]?\s*(?:andar|piso|bloco|torre|apto?\.?|apartamento|sala|cj\.?|conjunto|lote)\b/i.test(
      trimmed,
    ) ||
    /\b(?:apto?\.?|bloco|torre|andar|sala|lote|n[º°]?)\s*\d+\b/i.test(trimmed)
  ) {
    return true;
  }

  if (/\d{4,}|\d+[.,]\d{2}\b/.test(key)) return true;

  if (
    /\b(?:dormitorios?|dorms?|suites?|banheiros?|vagas?|garagens?|garagem|iptu|aluguel|locacao|mobiliad[oa]s?|semimobiliad[oa]s?|churrasqueira|sacada|elevador|piscina|portaria|lavanderia|cozinha|armarios?|sob\s+consulta|\/mes|mensal|diaria|temporada)\b/.test(
      key,
    )
  ) {
    return true;
  }

  if (
    /^(?:cond|condominio|iptu|quartos?|apartamentos?|apto?s?|casas?|kitnets?|kitinetes?|quitinetes?|studios?|estudios?|lofts?|coberturas?|sobrados?|geminados?|germinados?|galpoes?|galpao|terrenos?|lotes?|salas?|lojas?|chacaras?|sitios?|fazendas?|pousadas?|chales?|imovel|imoveis|residencial|comercial|predio|edificio|alugo|aluga[\s-]?se|alugar|vende[\s-]?se|venda|vender|nao\s+informad[oa]|indisponivel|outros?|n\/a|sem\s+bairro|desconhecido|pronto\s+para\s+morar|otimo\s+estado|excelente\s+estado|otima\s+localizacao|excelente\s+localizacao)$/.test(
      key,
    )
  ) {
    return true;
  }

  if (
    /^(?:(?:alug[ao]|aluga[\s-]?se|alugamos|vende[\s-]?se|vendemos|locacao\s+de|disponivel|oportunidade|lancamento|imperdivel|perto\s+d[eao]|localizad[oa])\b|(?:otim[oa]|excelente|lind[oa]|ampl[oa])\s+(?:localizacao|estado|apto?\.?|apartamento|casa|imovel|oportunidade|kitnet|sala|sobrado|ponto)\b|proxim[oa]\s+(?:a|ao|as|aos|de|do|da)\b|(?:apartamento|apto\.?|kitnet|kitinete|quitinete|studio|estudio|loft|cobertura|sobrado|geminado|germinado|galpao|sala\s+comercial|ponto\s+comercial|imovel)\b|casa\s+(?:para|pra|com|de\s+\d|em|no|na|terrea|ampla|proxima)\b)/.test(
      key,
    )
  ) {
    return true;
  }

  return false;
}

function stripNeighborhoodNoise(segment: string): string {
  let cleaned = segment
    .trim()
    .replace(EDGE_PUNCT_REGEX, "")
    .replace(NEIGHBORHOOD_PREFIX_REGEX, "")
    .trim();

  for (const pattern of TRAILING_AD_NOISE_PATTERNS) {
    cleaned = cleaned.replace(pattern, "").trim();
  }

  return cleaned.replace(EDGE_PUNCT_REGEX, "").trim();
}

function isParentheticalNoise(insideKey: string, cityKey: string): boolean {
  if (!insideKey || insideKey.length <= 2) return true;
  if (/\d/.test(insideKey)) return true;
  if (PAREN_NOISE_REGEX.test(insideKey)) return true;
  return isKnownCitySegment(insideKey, cityKey);
}

function cleanNeighborhoodSegment(segment: string, cityKey: string): string {
  let cleaned = stripNeighborhoodNoise(segment);
  if (!cleaned) return "";

  const closedParenMatch = cleaned.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (closedParenMatch) {
    const outside = stripNeighborhoodNoise(closedParenMatch[1] ?? "");
    const inside = stripNeighborhoodNoise(closedParenMatch[2] ?? "");
    const insideKey = normalizeLocationKey(inside);

    cleaned = isParentheticalNoise(insideKey, cityKey)
      ? outside
      : stripNeighborhoodNoise(inside);
  } else {
    const unclosedParenMatch = cleaned.match(/^(.+?)\s*\(([^)]*)$/);
    if (unclosedParenMatch) {
      const outside = stripNeighborhoodNoise(unclosedParenMatch[1] ?? "");
      const inside = stripNeighborhoodNoise(unclosedParenMatch[2] ?? "");
      const outsideKey = normalizeLocationKey(outside);
      const insideKey = normalizeLocationKey(inside);

      if (
        (insideKey && outsideKey.startsWith(insideKey)) ||
        isParentheticalNoise(insideKey, cityKey)
      ) {
        cleaned = outside;
      }
    }
  }

  if (!cleaned.includes("(")) {
    cleaned = cleaned.replace(/[()]/g, "");
  }

  return cleaned.replace(EDGE_PUNCT_REGEX, "").trim();
}

/**
 * Cleans and validates a raw neighborhood string against property-spec noise,
 * street prefixes, city/state segments, and ad-copy patterns.
 */
export function sanitizeNeighborhood(
  raw: string | undefined,
  city?: string,
): string | undefined {
  if (!raw || !raw.trim()) return undefined;

  const cleanedRaw = raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\s*[-–—]\s*\d.*$/u, "")
    .trim();
  if (!cleanedRaw) return undefined;

  const cityKey = normalizeCityKey(city);

  const rawParts = cleanedRaw
    .split(/\s*(?:,|[·•∙‧|])\s*/)
    .flatMap((part) => {
      const subParts = part.split(/\s*(?:\s[-–—]\s|\/)\s*/);
      return subParts.length > 1 ? subParts : [part];
    })
    .map((part) => cleanNeighborhoodSegment(part, cityKey))
    .filter(Boolean);

  const validParts = rawParts.filter((part) => {
    if (/^\d+[a-z]?$/i.test(part)) return false;
    if (isInvalidNeighborhood(part)) return false;
    const key = normalizeLocationKey(part);
    if (!key) return false;
    return !isKnownCitySegment(key, cityKey);
  });

  if (validParts.length === 0) return undefined;

  const final = cleanNeighborhoodSegment(validParts[0]!, cityKey);
  return final && !isInvalidNeighborhood(final) ? final : undefined;
}

/**
 * Extracts and sanitizes an explicit `"Bairro <Name>"` reference from a title.
 */
export function extractNeighborhoodFromTitle(text: string): string | undefined {
  const match = text.match(
    /\bbairro\s+([A-Za-zÀ-ÿ0-9\s\-]+?)(?=\s+(?:em|com|para|pra|por|dispon[ií]vel|pr[oó]ximo|compost[oa]|contendo|mobiliad[oa]|semimobiliad[oa])\b|\s*[,.\-|!?:()]|$)/i,
  );
  return sanitizeNeighborhood(match?.[1]);
}

/**
 * Recovers a neighborhood name from a canonical 5-segment Imóveis-SC listing URL.
 */
export function extractNeighborhoodFromImoveisScUrl(
  ref: string,
  city?: string,
): string | undefined {
  if (!ref) return undefined;
  try {
    const url = new URL(ref);
    const host = url.hostname.toLowerCase();
    if (host !== "imoveis-sc.com.br" && !host.endsWith(".imoveis-sc.com.br")) {
      return undefined;
    }
    const segments = url.pathname.split("/").filter(Boolean);
    if (
      segments.length !== 5 ||
      !/^(?:alugar|comprar|temporada)$/i.test(segments[1] ?? "") ||
      !/\.html$/i.test(segments[4] ?? "")
    ) {
      return undefined;
    }
    const slug = decodeURIComponent(segments[3] ?? "")
      .replace(/-/g, " ")
      .trim();
    if (!slug) return undefined;
    return sanitizeNeighborhood(toTitleCasePt(slug), city);
  } catch {
    return undefined;
  }
}
