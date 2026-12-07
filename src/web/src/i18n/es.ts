export const texts = {
  appName: 'aes-todo',
  checking: 'Conectando…',
  connected: 'Conectado con el servidor',
  disconnected: 'No se pudo conectar con el servidor',
  retry: 'Reintentar',
  createAccountHeading: 'Crear la cuenta',
  usernameLabel: 'Usuario',
  passwordLabel: 'Contraseña',
  repeatPasswordLabel: 'Repetir la contraseña',
  showPassword: 'Mostrar contraseña',
  hidePassword: 'Ocultar contraseña',
  missingOne: 'Falta 1 carácter',
  missingMany: (count: number) => `Faltan ${count} caracteres`,
  usernameError:
    'El usuario debe tener de 3 a 32 caracteres: letras sin acento, números, punto, guion bajo o guion.',
  passwordError: 'La contraseña debe tener de 12 a 128 caracteres.',
  repeatError: 'Las contraseñas no coinciden.',
  createAccountButton: 'Crear cuenta',
  createFailed: 'No se pudo crear la cuenta. Intentar de nuevo.',
  signInHeading: 'Iniciar sesión',
  signInButton: 'Iniciar sesión',
  usernameRequired: 'Escribir el usuario.',
  passwordRequired: 'Escribir la contraseña.',
  signInRejected: 'Usuario o contraseña incorrectos.',
  signInLocked: (seconds: number) =>
    `Demasiados intentos fallidos. Se puede intentar de nuevo en ${seconds} ${
      seconds === 1 ? 'segundo' : 'segundos'
    }.`,
  signInFailed: 'No se pudo iniciar sesión. Intentar de nuevo.',
  signOutButton: 'Cerrar sesión',
  signOutFailed: 'No se pudo cerrar la sesión. Intentar de nuevo.',
  signedInAs: (username: string) => `Sesión iniciada como ${username}`,
} as const;
