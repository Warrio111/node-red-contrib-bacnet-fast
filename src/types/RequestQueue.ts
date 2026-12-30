// Runs BACnet requests with a cap on how many are in flight, in total and per device.
export interface RequestQueue {
  run<Result>(deviceKey: string, execute: () => Promise<Result> | Result): Promise<Result>
  stats(): { active: number, waiting: number }
}
