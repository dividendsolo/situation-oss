export type Period = {
  base: number;
  at: Date;
  perSecond: number;
};

export type ResetAware = Period & {
  resetsAt: Date | null;
  after: Period | null;
};

export const project = (period: Period, now: Date) =>
  period.base +
  period.perSecond * ((now.getTime() - period.at.getTime()) / 1000);

export const activePeriod = (reading: ResetAware, now: Date): Period =>
  reading.resetsAt &&
  reading.after &&
  now.getTime() >= reading.resetsAt.getTime()
    ? reading.after
    : { base: reading.base, at: reading.at, perSecond: reading.perSecond };

export const projectedValue = (reading: ResetAware, now: Date) =>
  project(activePeriod(reading, now), now);
