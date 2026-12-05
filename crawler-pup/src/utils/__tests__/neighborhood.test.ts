import { describe, expect, test } from "bun:test";
import {
  extractNeighborhoodFromImoveisScUrl,
  extractNeighborhoodFromTitle,
  isInvalidNeighborhood,
  isPropertySpecNoise,
  sanitizeNeighborhood,
} from "../neighborhood";

describe("neighborhood sanitization utilities", () => {
  test("rejects property specs, numeric codes, street names, and ad-copy strings", () => {
    const invalidInputs = [
      "1 Quarto·1 Vaga·32m²",
      "1 Quarto·1 Vaga·35m²",
      "1 Quarto·1 Vaga·40m²",
      "1 Quarto·2 Vagas·111...",
      "2 Quartos • 1 Suíte • 2 Vagas • 66m²",
      "32m²",
      "2 Quartos",
      "Cond. R$ 570",
      "Cond.",
      "IPTU R$ 95",
      "05432.001",
      "89201-000",
      "Rua Otto Boehm, 450, Joinville - SC",
      "Apartamento com 2 quartos",
      "Casa para alugar",
      "Ótima localização",
      "Próximo ao shopping",
      "Não informado",
    ];

    for (const raw of invalidInputs) {
      expect(sanitizeNeighborhood(raw, "Joinville")).toBeUndefined();
      expect(isInvalidNeighborhood(raw)).toBe(true);
    }

    expect(isPropertySpecNoise("1 Quarto·1 Vaga·32m²")).toBe(true);
    expect(isPropertySpecNoise("Cond. R$ 570")).toBe(true);
    expect(isPropertySpecNoise("Condomínio Solar")).toBe(false);
  });

  test("preserves valid neighborhoods including edge cases and strips city/spec noise", () => {
    const validCases: Array<[string, string]> = [
      ["Condomínio Solar", "Condomínio Solar"],
      ["Bela Vista", "Bela Vista"],
      ["Linda Vista", "Linda Vista"],
      ["Casa Branca", "Casa Branca"],
      ["Casa Nova", "Casa Nova"],
      ["13 de Maio", "13 de Maio"],
      ["Quarto Centenário", "Quarto Centenário"],
      ["Zona Industrial Norte", "Zona Industrial Norte"],
      ["América · 2 Quartos · 65m²", "América"],
      ["Centro • Joinville", "Centro"],
      ["Glória, Joinville/SC", "Glória"],
      ["Dona Francisca (Pirabeiraba)", "Pirabeiraba"],
    ];

    for (const [input, expected] of validCases) {
      expect(sanitizeNeighborhood(input, "Joinville")).toBe(expected);
      expect(isInvalidNeighborhood(expected)).toBe(false);
    }
  });

  test("extractNeighborhoodFromTitle extracts explicit Bairro references and ignores noisy phrases", () => {
    expect(
      extractNeighborhoodFromTitle(
        "Apartamento no Bairro Costa e Silva em Joinville com 2 quartos",
      ),
    ).toBe("Costa e Silva");
    expect(
      extractNeighborhoodFromTitle(
        "Apartamento no bairro Pirabeiraba para locação",
      ),
    ).toBe("Pirabeiraba");
    expect(
      extractNeighborhoodFromTitle("Apartamento no bairro 2 quartos em Joinville"),
    ).toBeUndefined();
  });

  test("extractNeighborhoodFromImoveisScUrl recovers neighborhood from 5-segment URLs only", () => {
    expect(
      extractNeighborhoodFromImoveisScUrl(
        "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/boehmerwald/apartamento-123.html",
        "Joinville",
      ),
    ).toBe("Boehmerwald");
    expect(
      extractNeighborhoodFromImoveisScUrl(
        "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/costa-e-silva/apto-1.html",
        "Joinville",
      ),
    ).toBe("Costa e Silva");
    expect(
      extractNeighborhoodFromImoveisScUrl(
        "https://www.imoveis-sc.com.br/joinville/alugar/apartamento/broken-1.html",
        "Joinville",
      ),
    ).toBeUndefined();
    expect(
      extractNeighborhoodFromImoveisScUrl(
        "https://sc.olx.com.br/norte-de-santa-catarina/imoveis/joinville/centro/apto-1.html",
      ),
    ).toBeUndefined();
  });
});
