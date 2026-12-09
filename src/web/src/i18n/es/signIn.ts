export const signInTexts = {
  signInHeading: 'Iniciar sesión',
  signInButton: 'Iniciar sesión',
  usernameRequired: 'Escribir el usuario.',
  passwordRequired: 'Escribir la contraseña.',
  signInRejected: 'Usuario o contraseña incorrectos.',
  signInLockedLead: 'Demasiados intentos fallidos. Se puede intentar de nuevo en ',
  signInLockedTime: (seconds: number) => `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`,
  signInWaitOver: 'Ya se puede intentar de nuevo.',
  signInFailed: 'No se pudo iniciar sesión. Intentar de nuevo.',
} as const;
