/** Greeting by the store clock (Fortaleza), independent of the device timezone. */
const fortalezaHour = () =>
  Number(
    new Intl.DateTimeFormat('pt-BR', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'America/Fortaleza',
    }).format(new Date()),
  );

export function greeting(): string {
  const hour = fortalezaHour();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}
