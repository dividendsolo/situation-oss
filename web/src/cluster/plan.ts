export const workersFor = (cores: number, asked: string | undefined) => {
  const cap = Math.max(1, Math.floor(cores));
  const wanted = Number.parseInt(asked ?? "", 10);
  return Number.isFinite(wanted) && wanted >= 1 ? Math.min(wanted, cap) : cap;
};

export const portsFor = (port: number, workers: number) =>
  Array.from({ length: workers }, (_, index) => port + index + 1);
