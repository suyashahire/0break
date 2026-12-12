"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type FormEvent } from "react";
import { FieldSelect } from "@/components/intake/field-select";
import type { WorkloadSpec } from "@/lib/workload";
import { BUDGET_OPTIONS, CAPABILITIES, STACK_OPTIONS, USE_OPTIONS } from "@/lib/workspace/intake";

const meters = [
  ["sessionsPerUserPerMonth", "Sessions / user / mo"],
  ["apiRequestsPerSession", "API requests / session"],
  ["readsPerSession", "DB reads / session"],
  ["writesPerSession", "DB writes / session"],
  ["avgDbRowKb", "DB growth / user / mo (KB)"],
  ["avgMediaUploadMbPerUser", "Media / user / mo (MB)"],
  ["avgMediaViewsPerUpload", "Views / upload"],
  ["avgComputeMsPerRequest", "Avg CPU / request (ms)"],
  ["aiCallsPerUserPerMonth", "AI calls / user / mo"],
  ["bgJobStepsPerTrigger", "Job steps / trigger"],
] as const satisfies ReadonlyArray<readonly [keyof WorkloadSpec["workload"], string]>;

export function ManualSettings({
  spec, open, onClose, onApply,
}: {
  spec: WorkloadSpec;
  open: boolean;
  onClose: () => void;
  onApply: (spec: WorkloadSpec) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    if (open && !modal.open) modal.showModal();
    else if (!open && modal.open) modal.close();
  }, [open]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const projectName = String(data.get("projectName") ?? "").trim() || "Untitled project";
    const capabilities = { ...spec.capabilities };
    for (const [key] of CAPABILITIES) capabilities[key] = data.has(key);
    const workload = { ...spec.workload, isDemoOrPortfolio: data.has("demo") };
    for (const [key] of meters) workload[key] = Number(data.get(key));
    if (!capabilities.aiLlm) workload.aiCallsPerUserPerMonth = 0;
    if (!capabilities.backgroundJobs) workload.bgJobStepsPerTrigger = 0;

    onApply({
      ...spec,
      projectName,
      slugSuggestion: projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "manual",
      budgetMode: BUDGET_OPTIONS.find(([key]) => key === data.get("budget"))?.[0] ?? spec.budgetMode,
      useMode: USE_OPTIONS.find(([key]) => key === data.get("use"))?.[0] ?? spec.useMode,
      stackPreference: STACK_OPTIONS.find(([key]) => key === data.get("stack"))?.[0] ?? spec.stackPreference,
      noCreditCard: data.has("noCard"),
      capabilities,
      workload,
    });
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="workload-drawer"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="workload-drawer-header">
        <div>
          <span className="eyebrow">Workload &amp; policy controls</span>
          <h2 id={titleId}>Edit architecture inputs</h2>
        </div>
        <button className="icon-button" type="button" aria-label="Close workload settings" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <form key={JSON.stringify(spec)} onSubmit={apply} className="workload-drawer-form">
        <div className="drawer-section">
          <div className="fields-grid">
            <label className="field"><span>Project name</span><input name="projectName" defaultValue={spec.projectName} maxLength={70} required /></label>
            <FieldSelect label="Budget" name="budget" options={BUDGET_OPTIONS} defaultValue={spec.budgetMode} />
            <FieldSelect label="Use" name="use" options={USE_OPTIONS} defaultValue={spec.useMode} />
            <FieldSelect label="Stack" name="stack" options={STACK_OPTIONS} defaultValue={spec.stackPreference} />
          </div>
        </div>
        <fieldset className="capabilities cap-pills">
          <legend>Capabilities</legend>
          {CAPABILITIES.map(([key, label]) => (
            <label className="cap-pill" key={key}>
              <input type="checkbox" name={key} defaultChecked={spec.capabilities[key]} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <div className="drawer-section">
          <div className="fields-grid">
            {meters.map(([key, label]) => (
              <label className="field" key={key}>
                <span>{label}</span>
                <input type="number" name={key} defaultValue={spec.workload[key]} min={0} step="any" required />
              </label>
            ))}
          </div>
        </div>
        <div className="cap-pills">
          <label className="cap-pill">
            <input type="checkbox" name="noCard" defaultChecked={spec.noCreditCard} />
            <span>No credit card</span>
          </label>
          <label className="cap-pill">
            <input type="checkbox" name="demo" defaultChecked={spec.workload.isDemoOrPortfolio} />
            <span>Demo / portfolio</span>
          </label>
        </div>
        <div className="workload-drawer-footer">
          <button className="button button-outline" type="button" onClick={onClose}>Cancel</button>
          <button className="button button-primary" type="submit">Apply and solve</button>
        </div>
      </form>
    </dialog>
  );
}
