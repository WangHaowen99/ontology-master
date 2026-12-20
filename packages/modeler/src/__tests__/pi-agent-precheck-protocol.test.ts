import { describe, expect, test } from "vitest";
import {
  buildPiAgentDataPrecheckPrompt,
  extractPrecheckJsonBlock,
  parsePrecheckJsonBlock,
} from "../pi-agent-protocol.js";

describe("AI modeler data precheck protocol", () => {
  test("builds a prompt that asks for precheck-json only", () => {
    const prompt = buildPiAgentDataPrecheckPrompt({
      sources: [
        {
          id: "src-1",
          name: "customers.csv",
          kind: "csv",
          summary: "CSV file with customer_id, name, and order_id.",
        },
      ],
    });

    expect(prompt).toContain("precheck-json");
    expect(prompt).toContain("customers.csv");
    expect(prompt).toContain("qualityScore");
    expect(prompt).toContain("modelingDirections");
    expect(prompt).not.toContain("```ontology-json");
  });

  test("extracts and parses precheck-json with common agent formatting drift", () => {
    const block = extractPrecheckJsonBlock([
      "Data precheck complete.",
      "```precheck-json",
      "{",
      "  summary: 'Customer and order data are present',",
      "  qualityScore: 88,",
      "  qualityFindings: ['customer_id is present'],",
      "  qualityRisks: ['only one sample row'],",
      "  recommendations: ['confirm IDs'],",
      "  modelingDirections: [",
      "    { id: 'customer-order', title: 'Customer order modeling', description: 'Model customers and orders', rationale: 'customer_id and order_id exist' },",
      "  ],",
      "}",
      "```",
    ].join("\n"));

    expect(block).not.toBeNull();
    const parsed = parsePrecheckJsonBlock(block!);

    expect(parsed.qualityScore).toBe(88);
    expect(parsed.qualityFindings).toEqual(["customer_id is present"]);
    expect(parsed.modelingDirections[0]).toMatchObject({
      id: "customer-order",
      title: "Customer order modeling",
    });
  });
});
