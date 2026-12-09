import type { LabelColor } from '../../api/label';

const labelColorNames: Record<LabelColor, string> = {
  tomato: 'Tomate',
  amber: 'Ámbar',
  olive: 'Oliva',
  teal: 'Verde azulado',
  blue: 'Azul',
  violet: 'Violeta',
  pink: 'Rosa',
  slate: 'Pizarra',
};

export const labelsTexts = {
  newLabelLabel: 'Nueva etiqueta',
  labelColorLegend: 'Color',
  createLabelButton: 'Crear etiqueta',
  labelRequired: 'Escribir el nombre de la etiqueta.',
  labelTooLong: 'El nombre de la etiqueta no puede pasar de 30 caracteres.',
  labelTaken: 'Ya hay una etiqueta con ese nombre.',
  createLabelFailed: 'No se pudo crear la etiqueta. Intentar de nuevo.',
  labelCreated: 'Etiqueta creada',
  labelsHeading: 'Etiquetas',
  loadLabelsFailed: 'No se pudieron cargar las etiquetas.',
  noLabels: 'No hay etiquetas.',
  labelColorNames,
} as const;
