const LABEL: Record<string, [string, string]> = {
  verified_live: ["Live", "text-status border-status/50"],
  active_demo: ["Active (demo)", "text-amber border-amber/50"],
  simulated: ["Simulated", "text-[#b9a3e3] border-[#5b4a7d]"],
  awaiting_configuration: ["Awaiting configuration", "text-alloy border-[#4a4e52]"],
  awaiting_approval: ["Configured — not verified", "text-[#d9c27a] border-[#6d6040]"],
  fixture_only: ["Fixture-tested only", "text-alloy border-[#4a4e52]"],
  disabled_policy: ["Disabled (policy)", "text-[#e59a85] border-[#7a3b2a]"],
  disabled_flag: ["Disabled (flag)", "text-alloy border-[#4a4e52]"],
  unavailable: ["Unavailable", "text-[#e59a85] border-[#7a3b2a]"],
};

export function IntegrationList({ items }: { items: Array<{ key: string; name: string; state: string; detail: string }> }) {
  return (
    <ul className="mt-3 divide-y divide-[#2a2d30] rounded-xl border border-[#2a2d30]" data-testid="integration-status">
      {items.map((i) => {
        const [l, c] = LABEL[i.state] ?? [i.state, ""];
        return (
          <li key={i.key} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="text-sm text-sleeve">{i.name}</div>
              <div className="text-xs text-ink-muted">{i.detail}</div>
            </div>
            <span className={`tag shrink-0 self-start rounded border px-1.5 py-0.5 ${c}`} data-state={i.state}>
              {l}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
