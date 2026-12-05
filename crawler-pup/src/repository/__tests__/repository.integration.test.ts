import {
  describe,
  test,
  expect,
  beforeAll,
  afterEach,
  afterAll,
} from "bun:test";
import { setAdapter } from "../../clients/db";
import { SqliteAdapter } from "../../clients/sqlite-adapter";
import { Logger, setLogSink } from "../../config/logger";
import { CrawlerRunsRepository } from "../crawler-runs-repository";
import { ImoveisRepository } from "../imoveis-repository";

let sqlite: SqliteAdapter;

describe("ImoveisRepository (SqliteAdapter :memory:)", () => {
  beforeAll(async () => {
    sqlite = new SqliteAdapter(":memory:");
    await sqlite.ensureSchema();
    setAdapter(sqlite);
  });

  afterEach(() => {
    sqlite.reset();
  });

  afterAll(() => {
    setLogSink(null);
    sqlite.close();
    setAdapter(null);
  });

  test("create inserts a new imovel with structured fields", async () => {
    const data = {
      ref: "https://example.com/1",
      text_description: "Apartamento teste",
      features: {
        price_aluguel: 1500,
        price_condominio: 350,
        price_iptu: 80,
        area_m2: 68,
        bedroom: 2,
        bathroom: 1,
        garage: 1,
        neighborhood: "Atiradores",
        city: "Joinville",
        propertyType: "Apartamento",
      },
      id_listing: "listing-1",
      images: ["https://img.jpg"],
    };

    const result = await ImoveisRepository.create(data);
    expect(result.ref).toBe(data.ref);

    const rows = await ImoveisRepository.getByRef(data.ref);
    expect(rows.length).toBe(1);
    expect(rows[0]?.textDescription).toBe("Apartamento teste");
    expect(rows[0]?.priceAluguel).toBe(1500);
    expect(rows[0]?.priceCondominio).toBe(350);
    expect(rows[0]?.areaM2).toBe(68);
    expect(rows[0]?.bedroom).toBe(2);
    expect(rows[0]?.neighborhood).toBe("Atiradores");
    expect(rows[0]?.city).toBe("Joinville");
    expect(rows[0]?.propertyType).toBe("Apartamento");
  });

  test("create strips bugged spec-line neighborhoods before persisting", async () => {
    const ref = "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/123.html";
    await ImoveisRepository.create({
      ref,
      text_description: "Apartamento compacto",
      features: {
        price_aluguel: 1600,
        neighborhood: "1 Quarto·1 Vaga·32m²",
        city: "Joinville",
      },
    });

    const rows = await ImoveisRepository.getByRef(ref);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.neighborhood).toBeNull();
    expect(rows[0]?.city).toBe("Joinville");
  });

  test("create rejects empty ref", async () => {
    expect(
      ImoveisRepository.create({ ref: "   ", text_description: "Inválido" }),
    ).rejects.toThrow("Imovel ref is required");
  });

  test("create upserts on duplicate ref", async () => {
    const ref = "https://example.com/2";
    await ImoveisRepository.create({
      ref,
      text_description: "Original",
      features: { price_aluguel: 1000 },
    });

    await ImoveisRepository.create({
      ref,
      text_description: "Updated",
      features: { price_aluguel: 1200 },
    });

    const rows = await ImoveisRepository.getByRef(ref);
    expect(rows.length).toBe(1);
    expect(rows[0]?.textDescription).toBe("Updated");
    expect(rows[0]?.priceAluguel).toBe(1200);
  });

  test("update modifies an existing imovel", async () => {
    const ref = "https://example.com/3";
    await ImoveisRepository.create({
      ref,
      text_description: "Before",
      features: {},
    });

    const [existing] = await ImoveisRepository.getByRef(ref);
    expect(existing).toBeDefined();
    await ImoveisRepository.update(existing!.id, {
      text_description: "After",
      features: { area_m2: 55 },
    });

    const [updated] = await ImoveisRepository.getByRef(ref);
    expect(updated?.textDescription).toBe("After");
  });

  test("delete removes an imovel", async () => {
    const ref = "https://example.com/4";
    await ImoveisRepository.create({ ref, features: {} });

    const [existing] = await ImoveisRepository.getByRef(ref);
    expect(existing).toBeDefined();
    await ImoveisRepository.delete(existing!.id);

    const rows = await ImoveisRepository.getByRef(ref);
    expect(rows.length).toBe(0);
  });

  test("deleteAllInBatch removes all imoveis", async () => {
    await ImoveisRepository.create({ ref: "https://a.com", features: {} });
    await ImoveisRepository.create({ ref: "https://b.com", features: {} });

    const result = await ImoveisRepository.deleteAllInBatch();
    expect(result.deleted).toBe(2);
  });

  test("deleteInvalidOlxInBatch deletes only invalid OLX listings", async () => {
    const validOlx =
      "https://sc.olx.com.br/norte-de-santa-catarina/imoveis/apartamento-123";
    const invalidVi =
      "https://www.olx.com.br/vi/1553488450?rec=l&custom_tag=games";
    const invalidCat =
      "https://www.olx.com.br/celulares/iphone-14-pro-max-1553510706";
    const otherSite =
      "https://www.chavesnamao.com.br/imovel/apartamento-para-alugar/id-123/";

    await ImoveisRepository.create({ ref: validOlx, features: {} });
    await ImoveisRepository.create({ ref: invalidVi, features: {} });
    await ImoveisRepository.create({ ref: invalidCat, features: {} });
    await ImoveisRepository.create({ ref: otherSite, features: {} });

    const result = await ImoveisRepository.deleteInvalidOlxInBatch();
    expect(result.deleted).toBe(2);
    expect(await ImoveisRepository.getByRef(validOlx)).toHaveLength(1);
    expect(await ImoveisRepository.getByRef(otherSite)).toHaveLength(1);
    expect(await ImoveisRepository.getByRef(invalidVi)).toHaveLength(0);
    expect(await ImoveisRepository.getByRef(invalidCat)).toHaveLength(0);
  });

  test("deleteIncompleteInBatch deletes only incomplete imoveis while preserving complete rows", async () => {
    const validRef = "https://www.imoveis-sc.com.br/valid-1.html";
    const jsonTitleRef = "https://www.chavesnamao.com.br/imovel/valid-2/";
    const fallbackPriceRef = "https://www.olx.com.br/imoveis/valid-3";
    const noPriceRef = "https://www.imoveis-sc.com.br/no-price.html";
    const condoOnlyRef = "https://www.imoveis-sc.com.br/condo-only.html";
    const untitledRef = "https://www.imoveis-sc.com.br/untitled.html";
    const emptyJsonRef = "https://www.imoveis-sc.com.br/empty-json.html";

    await ImoveisRepository.create({
      ref: validRef,
      text_description: "Apartamento Costa e Silva",
      features: { price_aluguel: 2000 },
    });
    await ImoveisRepository.create({
      ref: jsonTitleRef,
      text_description: JSON.stringify({ title: "Apartamento Itaum", area_m2: 50 }),
      features: { price_aluguel: 1800 },
    });
    await ImoveisRepository.create({
      ref: fallbackPriceRef,
      text_description: "",
      features: { price_aluguel: 1650, title: "Casa Vila Nova" },
    });
    await ImoveisRepository.create({
      ref: noPriceRef,
      text_description: "Casa sem valor",
      features: { price_aluguel: 0 },
    });
    await ImoveisRepository.create({
      ref: condoOnlyRef,
      text_description: "",
      features: { price_aluguel: 0, price_condominio: 570 },
    });
    await ImoveisRepository.create({
      ref: untitledRef,
      text_description: "Imóvel sem título",
      features: { price_aluguel: 1900 },
    });
    await ImoveisRepository.create({
      ref: emptyJsonRef,
      text_description: "{}",
      features: { price_aluguel: 1900 },
    });

    const result = await ImoveisRepository.deleteIncompleteInBatch();
    expect(result.deleted).toBe(4);
    expect(await ImoveisRepository.getByRef(validRef)).toHaveLength(1);
    expect(await ImoveisRepository.getByRef(jsonTitleRef)).toHaveLength(1);
    expect(await ImoveisRepository.getByRef(fallbackPriceRef)).toHaveLength(1);
    expect(await ImoveisRepository.getByRef(noPriceRef)).toHaveLength(0);
    expect(await ImoveisRepository.getByRef(condoOnlyRef)).toHaveLength(0);
    expect(await ImoveisRepository.getByRef(untitledRef)).toHaveLength(0);
    expect(await ImoveisRepository.getByRef(emptyJsonRef)).toHaveLength(0);
  });

  test("getListingById throws for missing listing", async () => {
    expect(ImoveisRepository.getListingById("missing")).rejects.toThrow(
      "Listing not found: missing",
    );
  });

  test("updateListing modifies a listings row", async () => {
    sqlite.insertListing({
      id: "lst-1",
      name: "test-listing",
      active: true,
      lastPage: 1,
      maxPages: 50,
      delayMs: 2000,
    });

    await ImoveisRepository.updateListing("lst-1", {
      name: "updated-name",
      active: false,
      lastPage: 5,
    });

    const listing = await ImoveisRepository.getListingById("lst-1");
    expect(listing.name).toBe("updated-name");
    expect(listing.active).toBe(false);
    expect(listing.lastPage).toBe(5);
  });
});

describe("CrawlerRunsRepository (SqliteAdapter :memory:)", () => {
  beforeAll(async () => {
    sqlite = new SqliteAdapter(":memory:");
    await sqlite.ensureSchema();
    setAdapter(sqlite);
  });

  afterEach(() => {
    sqlite.reset();
  });

  afterAll(() => {
    setLogSink(null);
    sqlite.close();
    setAdapter(null);
  });

  test("create returns a run with id", async () => {
    const run = await CrawlerRunsRepository.create("olx-imoveis");
    expect(run.id).toBeGreaterThan(0);
  });

  test("finish updates run status and counters", async () => {
    const run = await CrawlerRunsRepository.create("zap-imoveis");
    await CrawlerRunsRepository.finish(run.id, {
      status: "completed",
      pagesCrawled: 10,
      listingsScraped: 200,
      errors: 2,
      finishedAt: new Date().toISOString(),
    });

    const latest = await CrawlerRunsRepository.getLatest(1);
    expect(latest[0]?.status).toBe("completed");
    expect(latest[0]?.pagesCrawled).toBe(10);
    expect(latest[0]?.listingsScraped).toBe(200);
    expect(latest[0]?.errors).toBe(2);
  });

  test("getLatest returns runs ordered by startedAt desc", async () => {
    await CrawlerRunsRepository.create("site-a");
    await new Promise((r) => setTimeout(r, 10));
    await CrawlerRunsRepository.create("site-b");

    const latest = await CrawlerRunsRepository.getLatest(10);
    expect(latest.length).toBe(2);
    expect(latest[0]?.siteName).toBe("site-b");
    expect(latest[1]?.siteName).toBe("site-a");
  });

  test("countSince returns number of runs in window", async () => {
    await CrawlerRunsRepository.create("site-a");
    const count = await CrawlerRunsRepository.countSince(1);
    expect(count).toBe(1);
  });

  test("countErrorsSince counts only error runs", async () => {
    const run = await CrawlerRunsRepository.create("site-a");
    await CrawlerRunsRepository.finish(run.id, {
      status: "error",
      finishedAt: new Date().toISOString(),
    });
    await CrawlerRunsRepository.create("site-b");

    const errors = await CrawlerRunsRepository.countErrorsSince(1);
    expect(errors).toBe(1);
  });

  test("getTotalListings counts imoveis_temp rows", async () => {
    await ImoveisRepository.create({ ref: "https://a.com", features: {} });
    await ImoveisRepository.create({ ref: "https://b.com", features: {} });

    const total = await CrawlerRunsRepository.getTotalListings();
    expect(total).toBe(2);
  });

  test("getLatestPerSite returns one run per site", async () => {
    await CrawlerRunsRepository.create("olx-imoveis");
    await new Promise((r) => setTimeout(r, 10));
    await CrawlerRunsRepository.create("olx-imoveis");
    await CrawlerRunsRepository.create("zap-imoveis");

    const perSite = await CrawlerRunsRepository.getLatestPerSite();
    const names = perSite.map((r) => r.siteName).sort();
    expect(names).toEqual(["olx-imoveis", "zap-imoveis"]);
  });

  test("init wires Logger sink to persist logs into crawler_logs", async () => {
    await CrawlerRunsRepository.init();
    Logger.info({ site: "olx-imoveis" }, "Test persisted log");
    await CrawlerRunsRepository.flushLogs();

    const logs = await CrawlerRunsRepository.getLatestLogs(10);
    expect(logs.length).toBe(1);
    expect(logs[0]?.level).toBe("info");
    expect(logs[0]?.message).toBe("Test persisted log");
    expect(logs[0]?.context).toContain("olx-imoveis");
    setLogSink(null);
  });
});
