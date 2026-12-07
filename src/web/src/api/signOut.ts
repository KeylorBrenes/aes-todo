/**
 * Cierra la sesión de este navegador. `true` solo con un 204; cualquier otro estado o la red
 * caída dan `false`. No lee el cuerpo de la respuesta.
 */
export async function signOut(): Promise<boolean> {
  try {
    const response = await fetch('/api/session', { method: 'DELETE', credentials: 'same-origin' });

    return response.status === 204;
  } catch {
    return false;
  }
}
