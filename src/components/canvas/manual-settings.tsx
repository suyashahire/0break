import type { FormEvent } from "react";
import { FieldSelect } from "@/components/intake/field-select";
import type { WorkloadSpec } from "@/lib/workload";
import { BUDGET_OPTIONS, CAPABILITIES, STACK_OPTIONS, USE_OPTIONS } from "@/lib/workspace/intake";

const meters = [
  ["sessionsPerUserPerMonth", "Sessions per user / month"],
  ["apiRequestsPerSession", "API requests / session"],
  ["readsPerSession", "Database reads / session"],
  ["writesPerSession", "Database writes / session"],
  ["avgDbRowKb", "Database growth per user / month (KB)"],
  ["avgMediaUploadMbPerUser", "Media uploads per user / month (MB)"],
  ["avgMediaViewsPerUpload", "Views / upload"],
  ["avgComputeMsPerRequest", "Average CPU / request (ms)"],
  ["aiCallsPerUserPerMonth", "AI requests per user / month"],
  ["bgJobStepsPerTrigger", "Job steps / trigger"],
] as const satisfies ReadonlyArray<readonly [keyof WorkloadSpec["workload"], string]>;

export function ManualSettings({ spec, onApply }: { spec: WorkloadSpec; onApply: (spec: WorkloadSpec) => void }) {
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
  }

  return (
    <details className="manual-settings">
      <summary>Edit workload and constraints</summary>
      <form onSubmit={apply}>
        <div className="fields-grid">
          <label className="field"><span>Project name</span><input name="projectName" defaultValue={spec.projectName} maxLength={70} required /></label>
          <FieldSelect label="Budget" name="budget" options={BUDGET_OPTIONS} defaultValue={spec.budgetMode} />
          <FieldSelect label="Use" name="use" options={USE_OPTIONS} defaultValue={spec.useMode} />
          <FieldSelect label="Stack" name="stack" options={STACK_OPTIONS} defaultValue={spec.stackPreference} />
        </div>
        <fieldset className="capabilities">
          <legend>Capabilities</legend>
          {CAPABILITIES.map(([key, label]) => (
            <label className="check-field" key={key}><input type="checkbox" name={key} defaultChecked={spec.capabilities[key]} />{label}</label>
          ))}
        </fieldset>
        <div className="fields-grid">
          {meters.map(([key, label]) => (
            <label className="field" key={key}>
              <span>{label}</span><input type="number" name={key} defaultValue={spec.workload[key]} min={0} step="any" required />
            </label>
          ))}
        </div>
        <div className="manual-settings-footer">
          <label className="check-field"><input type="checkbox" name="noCard" defaultChecked={spec.noCreditCard} />No credit card available</label>
          <label className="check-field"><input type="checkbox" name="demo" defaultChecked={spec.workload.isDemoOrPortfolio} />Demo or portfolio project</label>
          <button className="button button-primary" type="submit">Apply and solve</button>
        </div>
      </form>
    </details>
  );
}
