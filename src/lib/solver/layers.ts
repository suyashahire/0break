import { getPolicyViolations, PROVIDER_LIST, supportsLayer } from "../registry/providers";
import type { Layer, Provider } from "../registry/types";
import type { WorkloadSpec } from "../workload";

export function resolveLayers(
  spec: WorkloadSpec,
  options: { readonly includeCache?: boolean } = {},
): readonly Layer[] {
  const layers: Layer[] = ["frontend_compute", "database"];

  if (spec.stackPreference === "python_fastapi" || spec.stackPreference === "mern") {
    layers.push("backend_server");
  }
  if (spec.capabilities.auth) layers.push("auth");
  if (spec.capabilities.fileUploads) layers.push("file_storage");
  if (options.includeCache) layers.push("cache");
  if (spec.capabilities.backgroundJobs) layers.push("background_jobs");
  if (spec.capabilities.aiLlm) layers.push("ai_llm");
  return layers;
}

export function eligibleProvidersForLayer(layer: Layer, spec: WorkloadSpec): readonly Provider[] {
  return PROVIDER_LIST.filter((provider) => {
    if (!supportsLayer(provider, layer) || getPolicyViolations(provider, spec).length > 0) {
      return false;
    }
    if (layer === "database") {
      if (spec.stackPreference === "mern" && provider.id !== "mongodb-atlas-m0") return false;
      if (spec.capabilities.realtime && !provider.supportsRealtime) return false;
    }
    // The catalog's general-purpose server is the only verified host for these runtimes.
    if (layer === "backend_server" && (spec.stackPreference === "python_fastapi" || spec.stackPreference === "mern")) {
      return provider.id === "render-free";
    }
    return true;
  });
}
