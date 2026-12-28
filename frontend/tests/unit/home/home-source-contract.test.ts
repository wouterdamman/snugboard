// Proves that the contract test itself works: the reference source passes it.
// The demo source and the real source get the same line in their own test file.
import { defineHomeSourceContract } from "./home-source-contract.ts";
import { type Break, createReferenceHarness } from "./support/reference-source.ts";

// `REFERENCE_BREAK` is set by home-source-contract.mutations.test.ts only.
const broken = process.env.REFERENCE_BREAK as Break | undefined;

defineHomeSourceContract(broken ? `reference (broken: ${broken})` : "reference", () =>
  createReferenceHarness(broken),
);
