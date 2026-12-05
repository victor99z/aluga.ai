import { describe, expect, test } from "bun:test";
import {
  extractEffectiveDescription,
  extractEffectivePriceAluguel,
  isCompleteExtractedListing,
  isIncompleteImovelRecord,
} from "../imovel-validation";

describe("imovel-validation", () => {
  test("accepts valid extracted listings with positive rent and meaningful description", () => {
    const valid = {
      ref: "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/123.html",
      text_description: "Apartamento 2 quartos no Bairro América",
      features: {
        price_aluguel: 2100,
        price_condominio: 350,
      },
    };

    expect(extractEffectivePriceAluguel(undefined, valid.features)).toBe(2100);
    expect(
      extractEffectiveDescription(valid.text_description, valid.features),
    ).toBe("Apartamento 2 quartos no Bairro América");
    expect(isIncompleteImovelRecord(valid)).toBe(false);
    expect(isCompleteExtractedListing(valid)).toBe(true);
  });

  test("rejects listings missing both price and description", () => {
    const missingBoth = {
      ref: "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/1.html",
      text_description: "",
      features: {
        price_aluguel: 0,
      },
    };

    expect(isIncompleteImovelRecord(missingBoth)).toBe(true);
    expect(isCompleteExtractedListing(missingBoth)).toBe(false);
  });

  test("rejects listings with price_aluguel = 0 even when price_condominio is positive", () => {
    const condoOnly = {
      ref: "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/2.html",
      text_description: "",
      features: {
        price_aluguel: 0,
        price_condominio: 570,
      },
    };

    expect(isIncompleteImovelRecord(condoOnly)).toBe(true);
    expect(isCompleteExtractedListing(condoOnly)).toBe(false);
  });

  test("rejects listings with price_aluguel = 0 even when description is valid", () => {
    const sobConsulta = {
      ref: "https://sc.olx.com.br/norte-de-santa-catarina/imoveis/casa-123",
      text_description: "Casa ampla no Bairro Centro",
      features: {
        price_aluguel: 0,
      },
    };

    expect(isIncompleteImovelRecord(sobConsulta)).toBe(true);
    expect(isCompleteExtractedListing(sobConsulta)).toBe(false);
  });

  test("rejects listings with positive rent but empty, whitespace, placeholder, or empty-JSON description", () => {
    for (const desc of ["", "   \n ", "Imóvel sem título", "imovel sem titulo", "{}"]) {
      const item = {
        ref: "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/3.html",
        text_description: desc,
        features: {
          price_aluguel: 1800,
        },
      };

      expect(isIncompleteImovelRecord(item)).toBe(true);
      expect(isCompleteExtractedListing(item)).toBe(false);
    }
  });

  test("supports legacy fallbacks for features.price_aluguel, features.title, and JSON text_description", () => {
    const fromFeatures = {
      price_aluguel: 0,
      text_description: "",
      features: JSON.stringify({
        price_aluguel: 1950,
        title: "Apartamento Centro",
      }),
    };
    expect(isIncompleteImovelRecord(fromFeatures)).toBe(false);

    const jsonDesc = {
      price_aluguel: 2300,
      text_description: JSON.stringify({
        title: "Apartamento 2 quartos",
        area_m2: 65,
      }),
      features: {},
    };
    expect(extractEffectiveDescription(jsonDesc.text_description)).toBe(
      "Apartamento 2 quartos",
    );
    expect(isIncompleteImovelRecord(jsonDesc)).toBe(false);
  });

  test("rejects extracted listings with empty or whitespace-only ref", () => {
    expect(
      isCompleteExtractedListing({
        ref: "   ",
        text_description: "Apartamento válido",
        features: { price_aluguel: 2000 },
      }),
    ).toBe(false);
  });
});
