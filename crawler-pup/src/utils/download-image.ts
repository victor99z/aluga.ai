import axios from "axios";
import { Logger } from "../config/logger";
import { user_agent } from "../config/puppeteer_conf";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
};

const COMPATIBLE_EXTENSIONS: Record<string, Set<string>> = {
  ".jpg": new Set([".jpg", ".jpeg"]),
};

export interface DownloadImageResponse {
  data: ArrayBuffer | Uint8Array;
  headers: Record<string, unknown>;
}

export interface DownloadImageOptions {
  fetchFn?: (url: string) => Promise<DownloadImageResponse>;
}

function parseValidHttpUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    return ALLOWED_PROTOCOLS.has(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

function asciiAt(bytes: Uint8Array, start: number, len: number): string {
  if (bytes.length < start + len) return "";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i]!);
  }
  return out;
}

/**
 * Sniffs common raster image magic bytes so HTML challenge pages or mislabeled
 * responses (e.g. WebP served on `.jpg` URLs) are detected accurately.
 */
export function detectImageMimeType(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 6 && (asciiAt(bytes, 0, 6) === "GIF87a" || asciiAt(bytes, 0, 6) === "GIF89a")) {
    return "image/gif";
  }
  if (bytes.length >= 12 && asciiAt(bytes, 0, 4) === "RIFF" && asciiAt(bytes, 8, 4) === "WEBP") {
    return "image/webp";
  }
  if (
    bytes.length >= 12 &&
    asciiAt(bytes, 4, 4) === "ftyp" &&
    (asciiAt(bytes, 8, 4) === "avif" || asciiAt(bytes, 8, 4) === "avis")
  ) {
    return "image/avif";
  }
  return null;
}

function resolveEffectiveMimeType(
  bytes: Uint8Array,
  rawHeaderContentType: unknown,
): string | null {
  const sniffed = detectImageMimeType(bytes);
  if (sniffed) return sniffed;

  const headerType = String(rawHeaderContentType ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  if (!headerType) return null;
  if (headerType === "image/jpg") return "image/jpeg";
  if (headerType.startsWith("image/") && headerType !== "image/svg+xml") {
    return headerType;
  }
  return null;
}

export function resolveImageFilename(parsedUrl: URL, mimeType: string): string {
  const segment = parsedUrl.pathname.split("/").filter(Boolean).pop() || "image";
  const baseType = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  const expectedExt = MIME_EXTENSIONS[baseType];
  const extMatch = segment.match(/(\.[a-z0-9]{2,5})$/i);

  if (extMatch?.[1]) {
    const currentExt = extMatch[1].toLowerCase();
    if (!expectedExt) return segment;
    const compatible = COMPATIBLE_EXTENSIONS[expectedExt];
    if (currentExt === expectedExt || compatible?.has(currentExt)) {
      return segment;
    }
    return `${segment.slice(0, -extMatch[1].length)}${expectedExt}`;
  }

  return `${segment}${expectedExt ?? ".jpg"}`;
}

async function defaultFetchImage(url: string): Promise<DownloadImageResponse> {
  const response = await axios.get<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: 15000,
    headers: {
      "User-Agent": user_agent,
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    },
  });
  return {
    data: response.data,
    headers: (response.headers ?? {}) as Record<string, unknown>,
  };
}

export async function DownloadImageAndCreateFile(
  url: string,
  opts?: DownloadImageOptions,
): Promise<File | null> {
  const parsedUrl = parseValidHttpUrl(url);
  if (!parsedUrl) {
    Logger.warn({ url }, "Invalid or unsupported image URL skipped");
    return null;
  }

  try {
    const fetchFn = opts?.fetchFn ?? defaultFetchImage;
    const response = await fetchFn(parsedUrl.toString());
    const bytes =
      response.data instanceof Uint8Array
        ? response.data
        : new Uint8Array(response.data);

    if (bytes.byteLength === 0) {
      Logger.warn({ url: parsedUrl.toString() }, "Empty image response skipped");
      return null;
    }

    const contentType = resolveEffectiveMimeType(
      bytes,
      response.headers["content-type"],
    );
    if (!contentType) {
      Logger.warn(
        {
          url: parsedUrl.toString(),
          contentType: response.headers["content-type"],
        },
        "Non-image response skipped",
      );
      return null;
    }

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: contentType });
    const filename = resolveImageFilename(parsedUrl, contentType);

    return new File([blob], filename, { type: contentType });
  } catch (err) {
    Logger.warn(
      { url: parsedUrl.toString(), err: err instanceof Error ? err.message : String(err) },
      "Failed to download image",
    );
    return null;
  }
}
