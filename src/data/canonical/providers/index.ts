import { bamboohrProvider } from "../bamboohr/seed";
import { sageProvider } from "../sage/provider";
import type { FinanceSource, HrSource } from "../types";
import type { FinanceProvider, HrProvider, ProviderRegistry } from "./types";

export type { FinanceProvider, HrProvider, ProviderHealth, ProviderRegistry } from "./types";

export const registry: ProviderRegistry = {
  hr: {
    bamboohr: bamboohrProvider,
  },
  finance: {
    sage: sageProvider,
  },
};

export function activeHrProvider(source: HrSource = "bamboohr"): HrProvider {
  const provider = registry.hr[source];
  if (!provider) throw new Error(`Unknown HR source: ${source}`);
  return provider;
}

export function activeFinanceProvider(source: FinanceSource | null = "sage"): FinanceProvider | null {
  if (!source) return null;
  const provider = registry.finance[source];
  if (!provider) throw new Error(`Unknown finance source: ${source}`);
  return provider;
}
