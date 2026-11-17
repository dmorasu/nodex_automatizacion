// Día de hoy en Colombia como AAAA-MM-DD (el servidor puede estar en otra zona horaria)
export const hoyEnColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
