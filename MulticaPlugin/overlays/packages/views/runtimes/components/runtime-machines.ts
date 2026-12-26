import type { RuntimeView } from '@multica/dsh/api/team-data';

export interface RuntimeMachine {
  id: string;
  name: string;
  runtimes: RuntimeView[];
}

export function buildRuntimeMachines(runtimes: RuntimeView[]): RuntimeMachine[] {
  const machines = new Map<string, RuntimeMachine>();
  for (const runtime of runtimes) {
    const machine = machines.get(runtime.machineId) ?? { id: runtime.machineId, name: runtime.machineName, runtimes: [] };
    machine.runtimes.push(runtime);
    machines.set(runtime.machineId, machine);
  }
  return [...machines.values()];
}

export function splitRuntimeName(runtime: RuntimeView): { provider: string; machine: string } {
  return { provider: runtime.provider, machine: runtime.machineName };
}
