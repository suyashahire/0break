"use client";

import { useSyncExternalStore } from "react";
import { buildManualSpec, parseSelectionParam } from "@/lib/workspace/intake";
import { Workspace } from "./workspace";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function getFragment() {
  return window.location.hash.slice(1);
}

export function ManualWorkspace() {
  const fragment = useSyncExternalStore(subscribe, getFragment, () => "");
  const params = new URLSearchParams(fragment);
  return <Workspace key={fragment} initialSpec={buildManualSpec(params)} initialSelection={parseSelectionParam(params)} />;
}
