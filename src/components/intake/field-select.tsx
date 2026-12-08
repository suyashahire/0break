export function FieldSelect({ label, name, options, defaultValue }: {
  label: string;
  name: string;
  options: ReadonlyArray<readonly [string, string]>;
  defaultValue?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={defaultValue}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );
}
