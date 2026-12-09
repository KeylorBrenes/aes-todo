import { formatDateTime } from './dateTime';

export const tasksTexts = {
  newTaskLabel: 'Nueva tarea',
  addTaskButton: 'Agregar tarea',
  taskRequired: 'Escribir el texto de la tarea.',
  taskTooLong: 'El texto de la tarea no puede pasar de 500 caracteres.',
  addTaskFailed: 'No se pudo agregar la tarea. Intentar de nuevo.',
  taskAdded: 'Tarea agregada',
  tasksHeading: 'Tareas',
  loadTasksFailed: 'No se pudieron cargar las tareas.',
  noTasks: 'No hay tareas pendientes.',
  taskCreated: (createdAt: string) => `Creada el ${formatDateTime(new Date(createdAt))}`,
} as const;
