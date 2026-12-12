export const appTexts = {
  appName: 'aes-todo',
  checking: 'Conectando…',
  connected: 'Conectado con el servidor',
  disconnected: 'No se pudo conectar con el servidor',
  signedInAs: (username: string) => `Sesión iniciada como ${username}`,
  signOutButton: 'Cerrar sesión',
  signOutFailed: 'No se pudo cerrar la sesión. Intentar de nuevo.',
} as const;
