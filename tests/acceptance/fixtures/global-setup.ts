import { buildServer, buildWeb } from './app';

// El servidor y la web se compilan una sola vez por corrida, antes de que empiecen los workers
// (CH-015, AC-03). Si no compilan, la corrida falla aquí y el error dice por qué.
export default function globalSetup(): void {
  buildServer();
  buildWeb();
}
