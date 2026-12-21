import { describe, expect, it } from "vitest";
import { createSimulatedCae, isValidCuit, normalizeTaxId } from "../lib/fiscal";

describe("validación fiscal", () => {
  it("normaliza un CUIT con guiones", () => {
    expect(normalizeTaxId("20-12345678-6")).toBe("20123456786");
  });

  it("acepta un CUIT con dígito verificador correcto", () => {
    expect(isValidCuit("20-12345678-6")).toBe(true);
  });

  it("rechaza documentos incompletos o con verificador incorrecto", () => {
    expect(isValidCuit("20-12345678-0")).toBe(false);
    expect(isValidCuit("1234")).toBe(false);
  });

  it("genera un CAE simulado reconocible y con 14 dígitos", () => {
    const cae = createSimulatedCae(1_760_000_000_000);
    expect(cae).toMatch(/^99\d{12}$/);
    expect(cae).toHaveLength(14);
  });
});
