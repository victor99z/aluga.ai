import { describe, test, expect } from "bun:test";
import {
  detectImageMimeType,
  DownloadImageAndCreateFile,
  resolveImageFilename,
} from "../download-image";

describe("DownloadImageAndCreateFile", () => {
  test("returns null for empty or invalid URLs without throwing", async () => {
    expect(await DownloadImageAndCreateFile("")).toBeNull();
    expect(await DownloadImageAndCreateFile("   ")).toBeNull();
    expect(await DownloadImageAndCreateFile("not-a-valid-url")).toBeNull();
    expect(await DownloadImageAndCreateFile("ftp://example.com/a.jpg")).toBeNull();
  });

  test("rejects empty bodies, HTML error pages, and SVG placeholders", async () => {
    const empty = await DownloadImageAndCreateFile("https://cdn.example.com/a.jpg", {
      fetchFn: async () => ({
        data: new Uint8Array(0),
        headers: { "content-type": "image/jpeg" },
      }),
    });
    expect(empty).toBeNull();

    const html = await DownloadImageAndCreateFile("https://cdn.example.com/a.jpg", {
      fetchFn: async () => ({
        data: new TextEncoder().encode("<html><body>Just a moment...</body></html>"),
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    });
    expect(html).toBeNull();

    const svg = await DownloadImageAndCreateFile("https://cdn.example.com/placeholder.svg", {
      fetchFn: async () => ({
        data: new TextEncoder().encode("<svg></svg>"),
        headers: { "content-type": "image/svg+xml" },
      }),
    });
    expect(svg).toBeNull();
  });

  test("sniffs WebP bytes served under .jpg URLs and normalizes file extension", async () => {
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    expect(detectImageMimeType(webpBytes)).toBe("image/webp");

    const file = await DownloadImageAndCreateFile(
      "https://www.chavesnamao.com.br/imn/photo-1.jpg",
      {
        fetchFn: async () => ({
          data: webpBytes,
          headers: { "content-type": "image/webp" },
        }),
      },
    );

    expect(file).not.toBeNull();
    expect(file?.type).toBe("image/webp");
    expect(file?.name).toBe("photo-1.webp");
  });

  test("keeps compatible .jpeg extension and appends extension when URL has none", () => {
    expect(
      resolveImageFilename(new URL("https://cdn.site/foto.jpeg"), "image/jpeg"),
    ).toBe("foto.jpeg");
    expect(
      resolveImageFilename(new URL("https://cdn.site/image/123"), "image/png"),
    ).toBe("123.png");
  });
});
