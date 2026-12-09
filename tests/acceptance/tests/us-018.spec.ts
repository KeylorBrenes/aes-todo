import { type Page } from '@playwright/test';
import { test, expect, BASE_URL } from '../fixtures/app';
import { expectNoHorizontalScroll, expectNoWcagViolations, tabTo } from '../support/screen';
import {
  PASSWORD,
  USERNAME,
  apiLogin,
  createAccount,
  loginHeading,
  logoutButton,
  newApiContext,
  signIn,
  SESSION_PATH,
  usernameField,
} from '../support/session';
import {
  enterApp,
  holdApiLoad,
  taskField,
  tasksHeading,
} from '../support/tasks';
import {
  CREATE_FAILURE,
  LABELS_LOAD_FAILURE,
  LABELS_PATH,
  NAME_REQUIRED,
  NAME_TAKEN,
  NAME_TOO_LONG,
  PALETTE,
  apiCreateLabel,
  apiLabels,
  chooseColor,
  colorGroup,
  colorRadio,
  createLabelButton,
  createLabelOnScreen,
  expectLabelNames,
  expectPills,
  interceptLabels,
  labelField,
  labelItems,
  labelsAlert,
  labelsRegion,
  labelsRetryButton,
  noLabelsMessage,
  pressCreateLabel,
  pressCreateTwiceHeld,
  uniqueName,
  waitForLabelPost,
  type Label,
} from '../support/labels';

// Pruebas de aceptación de US-018 («Crear una etiqueta con un color»). Hablan con la app solo a
// través del contrato de specs/US-018/plan.md: GET y POST /api/labels y los roles, nombres
// accesibles, `data-color` y textos de la sección «Etiquetas». La cuenta y el inicio de sesión
// (US-001 y US-002) y las tareas (US-004) son solo el punto de partida de cada prueba.
//
// Cada prueba arranca su propio servidor con una base vacía (fixtures/app.ts), crea su cuenta y
// encuentra sus etiquetas por un nombre único: nunca compara totales. Toda búsqueda de la pantalla va
// dentro de la región «Etiquetas» (support/labels.ts).

const TOMATO = 'Tomate';

async function expectDefaultColor(page: Page): Promise<void> {
  for (const color of PALETTE) {
    if (color.name === TOMATO) await expect(colorRadio(page, color.name)).toBeChecked();
    else await expect(colorRadio(page, color.name)).not.toBeChecked();
  }
}

/** Entra a la app con una cuenta nueva y espera a ver la sección «Etiquetas». */
async function enterLabels(page: Page): Promise<void> {
  await enterApp(page);
  await expect(labelsRegion(page)).toBeVisible();
}

/** Deja etiquetas ya guardadas (por la API, en ese orden) y recarga la pantalla. */
async function seedLabels(page: Page, labels: [string, string][]): Promise<Label[]> {
  const saved: Label[] = [];
  for (const [name, color] of labels) saved.push(await apiCreateLabel(page.request, name, color));
  await page.reload();
  await expect(labelsRegion(page)).toBeVisible();
  return saved;
}

// ---------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------

test(
  'AC-01 al iniciar sesión sin etiquetas se ve la sección «Etiquetas» con el campo vacío, los 8 colores con Tomate marcado, «Crear etiqueta» y «No hay etiquetas.»',
  { tag: ['@US-018', '@US-018-AC-01'] },
  async ({ page }) => {
    await enterApp(page);

    const region = labelsRegion(page);
    await expect(region).toBeVisible();
    await expect(region.getByRole('heading', { level: 2, name: 'Etiquetas', exact: true })).toBeVisible();
    await expect(labelField(page)).toBeVisible();
    await expect(labelField(page)).toBeEditable();
    await expect(labelField(page)).toHaveValue('');
    await expect(createLabelButton(page)).toBeVisible();
    await expect(createLabelButton(page)).toBeEnabled();
    await expect(noLabelsMessage(page)).toBeVisible();

    // Los 8 colores de la paleta, en su orden, cada uno con su nombre; Tomate marcado.
    await expect(colorGroup(page)).toBeVisible();
    await expect(region.getByRole('radio')).toHaveCount(PALETTE.length);
    for (const [index, color] of PALETTE.entries()) {
      await expect(region.getByRole('radio').nth(index)).toHaveAccessibleName(color.name);
      await expect(colorGroup(page).getByText(color.name, { exact: true })).toBeVisible();
    }
    await expectDefaultColor(page);

    // Va debajo de la lista de tareas (D-01).
    const tasksBox = await tasksHeading(page).boundingBox();
    const labelsBox = await region.boundingBox();
    expect(tasksBox, 'el encabezado «Tareas» debe verse').not.toBeNull();
    expect(labelsBox, 'la sección «Etiquetas» debe verse').not.toBeNull();
    expect(labelsBox!.y).toBeGreaterThan(tasksBox!.y);
    // La sección de tareas sigue ahí.
    await expect(taskField(page)).toBeVisible();
  },
);

test(
  'AC-01 al abrir la app con la sesión iniciada y sin etiquetas se ve lo mismo: campo vacío, Tomate marcado y «No hay etiquetas.»',
  { tag: ['@US-018', '@US-018-AC-01'] },
  async ({ page }) => {
    await enterApp(page);

    await page.reload();
    await expect(labelsRegion(page)).toBeVisible();
    await expect(labelField(page)).toHaveValue('');
    await expect(createLabelButton(page)).toBeVisible();
    await expect(noLabelsMessage(page)).toBeVisible();
    await expect(labelsRegion(page).getByRole('radio')).toHaveCount(PALETTE.length);
    await expectDefaultColor(page);
  },
);

test(
  'AC-01 «No hay etiquetas.» no se ve mientras se cargan: solo aparece cuando ya se sabe que no hay ninguna',
  { tag: ['@US-018', '@US-018-AC-01'] },
  async ({ page }) => {
    await enterApp(page);
    const held = await holdApiLoad(page, LABELS_PATH);

    await page.reload();
    // Ancla positiva: la sección está a la vista y la petición ya salió.
    await expect(labelsRegion(page)).toBeVisible();
    await held.arrived;
    await expect(labelField(page)).toBeVisible();
    // Ausencia, después del ancla.
    await expect(noLabelsMessage(page)).toHaveCount(0);

    held.release();
    await expect(noLabelsMessage(page)).toBeVisible();
  },
);

// ---------------------------------------------------------------------------------------------
// AC-02
// ---------------------------------------------------------------------------------------------

test(
  'AC-02 al escribir un nombre, elegir un color y pulsar «Crear etiqueta» la etiqueta aparece con su color y su nombre, «No hay etiquetas.» desaparece y el formulario vuelve a su estado inicial',
  { tag: ['@US-018', '@US-018-AC-02'] },
  async ({ page }) => {
    const name = uniqueName('AC-02 primera');
    await enterLabels(page);
    await expect(noLabelsMessage(page)).toBeVisible();

    const created = await createLabelOnScreen(page, name, 'Azul');
    expect(Number.isInteger(created.id)).toBe(true);
    expect(created.name).toBe(name);
    expect(created.color).toBe('blue');

    await expectPills(page, [{ name, color: 'blue' }]);
    await expect(labelItems(page).filter({ hasText: name })).toBeVisible();
    // Ausencia, después del ancla positiva (la etiqueta ya está en la lista).
    await expect(noLabelsMessage(page)).toHaveCount(0);
    // El campo queda vacío y con el cursor, y Tomate marcado otra vez (D-07).
    await expect(labelField(page)).toHaveValue('');
    await expect(labelField(page)).toBeFocused();
    await expectDefaultColor(page);

    // Y está guardada.
    await page.reload();
    await expectPills(page, [{ name, color: 'blue' }]);
  },
);

test(
  'AC-02 la etiqueta recién creada aparece en su lugar alfabético entre las que ya había, con un punto de su color y su nombre',
  { tag: ['@US-018', '@US-018-AC-02'] },
  async ({ page }) => {
    const first = uniqueName('Bruno');
    const last = uniqueName('Zeta');
    const middle = uniqueName('Marta');
    await enterLabels(page);
    await seedLabels(page, [
      [last, 'slate'],
      [first, 'tomato'],
    ]);
    await expectLabelNames(page, [first, last]);

    await createLabelOnScreen(page, middle, 'Rosa');

    await expectPills(page, [
      { name: first, color: 'tomato' },
      { name: middle, color: 'pink' },
      { name: last, color: 'slate' },
    ]);
    const pill = labelItems(page).filter({ hasText: middle });
    await expect(pill).toBeVisible();
    // El punto de color no se anuncia: el nombre es lo que lee un lector de pantalla.
    await expect(pill.locator('[aria-hidden="true"]').first()).toBeAttached();
    await expect(pill.getByText(middle, { exact: true })).toBeVisible();
  },
);

test(
  'AC-02 aunque se pulse «Crear etiqueta» dos veces seguidas con la respuesta retenida, la etiqueta aparece y se guarda una sola vez',
  { tag: ['@US-018', '@US-018-AC-02'] },
  async ({ page }) => {
    const name = uniqueName('AC-02 doble clic');
    await enterLabels(page);

    await labelField(page).fill(name);
    await chooseColor(page, 'Violeta');
    const held = await pressCreateTwiceHeld(page);
    expect(held.posts(), 'la pantalla envió más de una petición para una sola etiqueta').toBe(1);
    held.release();

    await expectPills(page, [{ name, color: 'violet' }]);
    await expect(labelField(page)).toHaveValue('');
    await expect(labelField(page)).toBeFocused();

    // Guardada una sola vez, también en el servidor.
    await page.reload();
    await expectPills(page, [{ name, color: 'violet' }]);
    expect((await apiLabels(page.request)).filter((saved) => saved.name === name)).toHaveLength(1);
  },
);

test(
  'AC-02 se puede crear una etiqueta con cada uno de los 8 colores de la paleta, y después de cada una vuelve a estar marcado Tomate',
  { tag: ['@US-018', '@US-018-AC-02'] },
  async ({ page }) => {
    await enterLabels(page);

    const expected: { name: string; color: string }[] = [];
    for (const [index, color] of PALETTE.entries()) {
      const name = `Etiqueta ${index + 1}`;
      const created = await createLabelOnScreen(page, name, color.name);
      expect(created.color, `el color ${color.name}`).toBe(color.key);
      expected.push({ name, color: color.key });
      await expectPills(page, [...expected]);
      await expectDefaultColor(page);
    }

    // Dos etiquetas pueden compartir color (D-03).
    await createLabelOnScreen(page, 'Etiqueta repetida', 'Azul');
    await expectPills(page, [...expected, { name: 'Etiqueta repetida', color: 'blue' }]);
  },
);

test(
  'AC-02 el punto de cada etiqueta se ve del color de su paleta: los 8 puntos son distintos entre sí',
  { tag: ['@US-018', '@US-018-AC-02'] },
  async ({ page }) => {
    await enterLabels(page);
    await seedLabels(
      page,
      PALETTE.map((color, index) => [`Color ${index + 1}`, color.key] as [string, string]),
    );
    await expect(labelItems(page)).toHaveCount(PALETTE.length);

    const dots = await labelItems(page).evaluateAll((items) =>
      items.map((item) => {
        const dot = item.querySelector('[aria-hidden="true"]');
        return dot ? getComputedStyle(dot).backgroundColor : null;
      }),
    );
    for (const dot of dots) {
      expect(dot, 'cada píldora lleva un punto (aria-hidden) con color de fondo').not.toBeNull();
      expect(dot).not.toBe('rgba(0, 0, 0, 0)');
    }
    expect(new Set(dots).size, `los puntos: ${dots.join(' | ')}`).toBe(PALETTE.length);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-03
// ---------------------------------------------------------------------------------------------

const FIVE: [string, string][] = [
  ['compras', 'tomato'],
  ['Éxito', 'amber'],
  ['árbol', 'olive'],
  ['Casa', 'blue'],
  ['Azul', 'violet'],
];
const FIVE_SORTED = [
  { name: 'árbol', color: 'olive' },
  { name: 'Azul', color: 'violet' },
  { name: 'Casa', color: 'blue' },
  { name: 'compras', color: 'tomato' },
  { name: 'Éxito', color: 'amber' },
];

test(
  'AC-03 las mismas etiquetas con sus colores, en el orden «árbol», «Azul», «Casa», «compras», «Éxito», al recargar, al cerrar sesión y volver a entrar y desde otro navegador',
  { tag: ['@US-018', '@US-018-AC-03'] },
  async ({ page, browser }) => {
    await enterLabels(page);
    await seedLabels(page, FIVE);
    await expectPills(page, FIVE_SORTED);

    // Recargar.
    await page.reload();
    await expectPills(page, FIVE_SORTED);

    // Cerrar sesión y volver a entrar.
    await logoutButton(page).click();
    await expect(loginHeading(page)).toBeVisible();
    await expect(labelsRegion(page)).toHaveCount(0);
    await signIn(page, USERNAME, PASSWORD);
    await expectPills(page, FIVE_SORTED);

    // Otro navegador: otro contexto, sin las cookies del primero.
    const other = await browser.newContext({ baseURL: BASE_URL });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/');
      await expect(loginHeading(otherPage)).toBeVisible();
      await signIn(otherPage, USERNAME, PASSWORD);
      await expectPills(otherPage, FIVE_SORTED);
    } finally {
      await other.close();
    }
  },
);

test(
  'AC-03 la API entrega las etiquetas guardadas con su id, su nombre y su color, en el orden en que se crearon',
  { tag: ['@US-018', '@US-018-AC-03'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      const saved: Label[] = [];
      for (const [name, color] of FIVE) saved.push(await apiCreateLabel(api, name, color));
      expect(new Set(saved.map((label) => label.id)).size).toBe(FIVE.length);

      const response = await api.get(LABELS_PATH);
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.labels).toEqual(
        saved.map(({ id, name, color }) => ({ id, name, color })),
      );
      expect(body.labels.map((label: Label) => label.name)).toEqual(FIVE.map(([name]) => name));
    } finally {
      await api.dispose();
    }
  },
);

test(
  'AC-03 el orden alfabético es el del español: sin distinguir mayúsculas ni acentos y con la «ñ» después de la «n»',
  { tag: ['@US-018', '@US-018-AC-03'] },
  async ({ page }) => {
    await enterLabels(page);
    await seedLabels(page, [
      ['Zorro', 'tomato'],
      ['Ñandú', 'amber'],
      ['Oso', 'olive'],
      ['nube', 'teal'],
      ['Álamo', 'blue'],
      ['alba', 'pink'],
    ]);

    // Sin acentos ni mayúsculas «alamo» < «alba» (tercera letra: a < b).
    await expectLabelNames(page, ['Álamo', 'alba', 'nube', 'Ñandú', 'Oso', 'Zorro']);
  },
);

test(
  'AC-03 dos nombres que solo se distinguen por el acento («Café» y «Cafe») se listan por antigüedad: la más antigua primero',
  { tag: ['@US-018', '@US-018-AC-03'] },
  async ({ page }) => {
    await enterLabels(page);
    await seedLabels(page, [
      ['Café', 'tomato'],
      ['Zeta', 'slate'],
      ['Cafe', 'blue'],
    ]);

    await expectPills(page, [
      { name: 'Café', color: 'tomato' },
      { name: 'Cafe', color: 'blue' },
      { name: 'Zeta', color: 'slate' },
    ]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-04
// ---------------------------------------------------------------------------------------------

test(
  'AC-04 con el campo vacío o solo con espacios no se crea nada, se ve «Escribir el nombre de la etiqueta.» y el cursor queda en el campo; el mensaje desaparece al crear una válida',
  { tag: ['@US-018', '@US-018-AC-04'] },
  async ({ page }) => {
    const name = uniqueName('AC-04 válida');
    await enterLabels(page);
    await expect(noLabelsMessage(page)).toBeVisible();

    for (const typed of ['', '   ']) {
      await labelField(page).fill(typed);
      await createLabelButton(page).click();

      await expect(labelsRegion(page).getByText(NAME_REQUIRED, { exact: true })).toBeVisible();
      await expect(labelField(page)).toBeFocused();
      await expect(labelField(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(labelField(page)).toHaveAccessibleDescription(NAME_REQUIRED);
      // No se creó nada: sigue sin haber etiquetas, en la pantalla y en el servidor.
      await expect(noLabelsMessage(page)).toBeVisible();
      await expect(labelItems(page)).toHaveCount(0);
      expect(await apiLabels(page.request)).toEqual([]);
    }

    await createLabelOnScreen(page, name);
    await expectPills(page, [{ name, color: 'tomato' }]);
    await expect(labelsRegion(page).getByText(NAME_REQUIRED, { exact: true })).toHaveCount(0);
    await expect(labelField(page)).not.toHaveAttribute('aria-invalid', 'true');
  },
);

test(
  'AC-04 un nombre con espacios al principio y al final se crea sin ellos',
  { tag: ['@US-018', '@US-018-AC-04'] },
  async ({ page }) => {
    const name = uniqueName('AC-04 con espacios');
    await enterLabels(page);

    await labelField(page).fill(`   ${name}  `);
    const response = await pressCreateLabel(page);
    expect(response.status()).toBe(201);
    expect(((await response.json()) as Label).name).toBe(name);

    await expectPills(page, [{ name, color: 'tomato' }]);
    await page.reload();
    await expectPills(page, [{ name, color: 'tomato' }]);
    expect((await apiLabels(page.request)).map((label) => label.name)).toEqual([name]);
  },
);

test(
  'AC-04 el servidor rechaza un nombre vacío o de solo espacios con 400 validation_failed y name «required», y no guarda nada',
  { tag: ['@US-018', '@US-018-AC-04'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      for (const name of ['', ' ', '   ', '\t\n ']) {
        const response = await api.post(LABELS_PATH, { data: { name, color: 'tomato' } });
        expect(response.status(), JSON.stringify(name)).toBe(400);
        const body = await response.json();
        expect(body.error.code, JSON.stringify(name)).toBe('validation_failed');
        expect(body.error.fields, JSON.stringify(name)).toEqual({ name: 'required' });
      }
      expect(await apiLabels(api)).toEqual([]);

      // Con espacios en los extremos el servidor guarda el nombre ya sin ellos.
      const created = await api.post(LABELS_PATH, { data: { name: '  Casa  ', color: 'tomato' } });
      expect(created.status()).toBe(201);
      expect((await created.json()).name).toBe('Casa');
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-05
// ---------------------------------------------------------------------------------------------

test(
  'AC-05 con 30 caracteres la etiqueta se crea completa; con 31 no se crea, se ve «El nombre de la etiqueta no puede pasar de 30 caracteres.» y el nombre sigue entero en el campo',
  { tag: ['@US-018', '@US-018-AC-05'] },
  async ({ page }) => {
    const thirty = 'ñ'.repeat(30);
    const thirtyOne = 'M'.repeat(31);
    await enterLabels(page);

    // 30: se crea completa.
    const created = await createLabelOnScreen(page, thirty);
    expect(created.name).toBe(thirty);
    await expectPills(page, [{ name: thirty, color: 'tomato' }]);

    // 31: no se crea, el aviso se ve y el nombre sigue entero en el campo.
    await labelField(page).fill(thirtyOne);
    await createLabelButton(page).click();
    await expect(labelsRegion(page).getByText(NAME_TOO_LONG, { exact: true })).toBeVisible();
    await expect(labelField(page)).toHaveValue(thirtyOne);
    await expect(labelField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(labelField(page)).toHaveAccessibleDescription(NAME_TOO_LONG);
    await expectPills(page, [{ name: thirty, color: 'tomato' }]);
    expect((await apiLabels(page.request)).map((label) => label.name)).toEqual([thirty]);

    // Quitando un carácter ya se puede crear, y el aviso desaparece.
    await labelField(page).fill(thirtyOne.slice(0, 30));
    expect((await pressCreateLabel(page)).status()).toBe(201);
    await expectPills(page, [
      { name: thirtyOne.slice(0, 30), color: 'tomato' },
      { name: thirty, color: 'tomato' },
    ]);
    await expect(labelsRegion(page).getByText(NAME_TOO_LONG, { exact: true })).toHaveCount(0);
  },
);

test(
  'AC-05 los espacios de los extremos no cuentan: 30 caracteres con espacios al principio y al final se crean completos',
  { tag: ['@US-018', '@US-018-AC-05'] },
  async ({ page }) => {
    const thirty = 'abcdefghij'.repeat(3);
    await enterLabels(page);

    await labelField(page).fill(`  ${thirty}  `);
    const response = await pressCreateLabel(page);
    expect(response.status()).toBe(201);
    expect(((await response.json()) as Label).name).toBe(thirty);
    await expectPills(page, [{ name: thirty, color: 'tomato' }]);
  },
);

test(
  'AC-05 el servidor cuenta caracteres, no bytes: 30 «é» se guardan; 31 dan 400 validation_failed y name «length»',
  { tag: ['@US-018', '@US-018-AC-05'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      for (const char of ['M', 'é']) {
        const ok = await api.post(LABELS_PATH, {
          data: { name: char.repeat(30), color: 'tomato' },
        });
        expect(ok.status(), `30 «${char}»`).toBe(201);
        expect((await ok.json()).name).toBe(char.repeat(30));

        const tooLong = await api.post(LABELS_PATH, {
          data: { name: char.repeat(31), color: 'tomato' },
        });
        expect(tooLong.status(), `31 «${char}»`).toBe(400);
        const body = await tooLong.json();
        expect(body.error.code).toBe('validation_failed');
        expect(body.error.fields).toEqual({ name: 'length' });
      }
      expect((await apiLabels(api)).map((label) => label.name)).toEqual(['M'.repeat(30), 'é'.repeat(30)]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-06
// ---------------------------------------------------------------------------------------------

test(
  'AC-06 con «Casa» y «Cafe» ya creadas, « CASA » y «casa» no se crean (se ve «Ya hay una etiqueta con ese nombre.» y el nombre sigue en el campo) y «Café» sí',
  { tag: ['@US-018', '@US-018-AC-06'] },
  async ({ page }) => {
    await enterLabels(page);
    await seedLabels(page, [
      ['Casa', 'tomato'],
      ['Cafe', 'blue'],
    ]);
    await expectLabelNames(page, ['Cafe', 'Casa']);

    for (const typed of [' CASA ', 'casa']) {
      await labelField(page).fill(typed);
      await chooseColor(page, 'Pizarra');
      await createLabelButton(page).click();

      await expect(labelsRegion(page).getByText(NAME_TAKEN, { exact: true })).toBeVisible();
      // El nombre sigue en el campo (con o sin los espacios de los extremos).
      await expect(labelField(page)).toHaveValue(new RegExp(`^\\s*${typed.trim()}\\s*$`));
      await expect(labelField(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(labelField(page)).toHaveAccessibleDescription(NAME_TAKEN);
      // No se creó: sigue la misma lista, en la pantalla y en el servidor.
      await expectLabelNames(page, ['Cafe', 'Casa']);
      expect((await apiLabels(page.request)).map((label) => label.name)).toEqual(['Casa', 'Cafe']);
    }

    // Los acentos distinguen: «Café» no es «Cafe».
    await labelField(page).fill('Café');
    const response = await pressCreateLabel(page);
    expect(response.status()).toBe(201);
    expect(((await response.json()) as Label).name).toBe('Café');
    await expect(labelItems(page).filter({ hasText: /^Café$/ })).toHaveCount(1);
    await expect(labelItems(page)).toHaveCount(3);
    await expect(labelsRegion(page).getByText(NAME_TAKEN, { exact: true })).toHaveCount(0);
    await expect(labelItems(page).filter({ hasText: /^Casa$/ })).toHaveCount(1);
  },
);

test(
  'AC-06 el servidor decide si un nombre está repetido: sin distinguir mayúsculas (también con acentos) y distinguiendo los acentos; 400 validation_failed y name «taken»',
  { tag: ['@US-018', '@US-018-AC-06'] },
  async () => {
    await createAccount();
    const api = await apiLogin();
    try {
      await apiCreateLabel(api, 'Casa', 'tomato');
      await apiCreateLabel(api, 'Cafe', 'blue');
      await apiCreateLabel(api, 'Éxito', 'amber');

      for (const [name, color] of [
        ['casa', 'tomato'],
        [' CASA ', 'slate'],
        ['cAsA', 'blue'],
        ['éxito', 'pink'],
        ['ÉXITO', 'teal'],
      ]) {
        const response = await api.post(LABELS_PATH, { data: { name, color } });
        expect(response.status(), JSON.stringify(name)).toBe(400);
        const body = await response.json();
        expect(body.error.code, JSON.stringify(name)).toBe('validation_failed');
        expect(body.error.fields, JSON.stringify(name)).toEqual({ name: 'taken' });
      }

      // Con los acentos distintos, no es el mismo nombre.
      for (const name of ['Café', 'Exito']) {
        const response = await api.post(LABELS_PATH, { data: { name, color: 'tomato' } });
        expect(response.status(), name).toBe(201);
        expect((await response.json()).name).toBe(name);
      }

      expect((await apiLabels(api)).map((label) => label.name)).toEqual([
        'Casa',
        'Cafe',
        'Éxito',
        'Café',
        'Exito',
      ]);
    } finally {
      await api.dispose();
    }
  },
);

// ---------------------------------------------------------------------------------------------
// AC-07
// ---------------------------------------------------------------------------------------------

for (const [failure, mode] of [
  ['el servidor responde con un error', 'fail500'],
  ['no hay conexión', 'abort'],
] as const) {
  test(
    `AC-07 si ${failure} al crear, la etiqueta no aparece, el nombre y el color siguen y se ve «No se pudo crear la etiqueta. Intentar de nuevo.»; al volver a pulsar con el servidor disponible se crea una vez`,
    { tag: ['@US-018', '@US-018-AC-07'] },
    async ({ page }) => {
      const previous = uniqueName('AC-07 anterior');
      const name = uniqueName('AC-07 pendiente');
      await enterLabels(page);
      await seedLabels(page, [[previous, 'olive']]);
      await expectLabelNames(page, [previous]);
      const setPost = await interceptLabels(page, 'POST', mode);

      await labelField(page).fill(name);
      await chooseColor(page, 'Violeta');
      await createLabelButton(page).click();

      await expect(labelsAlert(page)).toHaveText(CREATE_FAILURE);
      await expect(labelField(page)).toHaveValue(name);
      await expect(colorRadio(page, 'Violeta')).toBeChecked();
      await expect(colorRadio(page, TOMATO)).not.toBeChecked();
      await expectLabelNames(page, [previous]);

      // En el servidor tampoco quedó (otra página de la misma sesión, como al recargar).
      const other = await page.context().newPage();
      try {
        await other.goto('/');
        await expectLabelNames(other, [previous]);
      } finally {
        await other.close();
      }

      // Con el servidor disponible: el aviso desaparece y la etiqueta se crea una vez.
      setPost('pass');
      const response = await pressCreateLabel(page);
      expect(response.status()).toBe(201);
      await expectPills(page, [
        { name: previous, color: 'olive' },
        { name, color: 'violet' },
      ]);
      await expect(labelsAlert(page)).toHaveCount(0);
      await expect(labelField(page)).toHaveValue('');

      await page.reload();
      await expectPills(page, [
        { name: previous, color: 'olive' },
        { name, color: 'violet' },
      ]);
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-08
// ---------------------------------------------------------------------------------------------

test(
  'AC-08 si la sesión se cerró en otra pestaña, al crear se ve «Iniciar sesión» y no las etiquetas, y no se creó ninguna',
  { tag: ['@US-018', '@US-018-AC-08'] },
  async ({ page }) => {
    const previous = uniqueName('AC-08 anterior');
    const name = uniqueName('AC-08 pendiente');
    await enterLabels(page);
    await seedLabels(page, [[previous, 'teal']]);
    await expectLabelNames(page, [previous]);
    await labelField(page).fill(name);

    // En otra pestaña del mismo navegador se cierra la sesión.
    const other = await page.context().newPage();
    try {
      await other.goto('/');
      await expect(logoutButton(other)).toBeVisible();
      await logoutButton(other).click();
      await expect(loginHeading(other)).toBeVisible();
    } finally {
      await other.close();
    }

    await createLabelButton(page).click();

    await expect(loginHeading(page)).toBeVisible();
    // Ausencias, después del ancla positiva.
    await expect(labelsRegion(page)).toHaveCount(0);
    await expect(labelItems(page)).toHaveCount(0);
    await expect(page.getByText(previous)).toHaveCount(0);
    await expect(page.getByText(name)).toHaveCount(0);

    // Al entrar de nuevo, solo está la etiqueta de antes: no se creó ninguna.
    await signIn(page, USERNAME, PASSWORD);
    await expectLabelNames(page, [previous]);
    expect((await apiLabels(page.request)).map((label) => label.name)).toEqual([previous]);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-09
// ---------------------------------------------------------------------------------------------

test(
  'AC-09 pedir o crear etiquetas directamente al servidor sin sesión, con una cookie desconocida o con una sesión cerrada da 401 unauthorized, no entrega ninguna y no guarda nada',
  { tag: ['@US-018', '@US-018-AC-09'] },
  async () => {
    await createAccount();
    const owner = await apiLogin();
    const anonymous = await newApiContext();
    const unknown = await newApiContext({ Cookie: 'aes_session=cookie-que-no-existe' });
    const closed = await apiLogin();
    try {
      const saved = await apiCreateLabel(owner, uniqueName('AC-09 guardada'), 'olive');
      expect((await closed.delete(SESSION_PATH)).status()).toBe(204);

      for (const [label, api] of [
        ['sin cookie', anonymous],
        ['con una cookie desconocida', unknown],
        ['con una sesión cerrada', closed],
      ] as const) {
        const list = await api.get(LABELS_PATH);
        expect(list.status(), `GET ${label}`).toBe(401);
        const listBody = await list.json();
        expect(listBody.error.code, `GET ${label}`).toBe('unauthorized');
        expect(listBody.labels, `GET ${label}`).toBeUndefined();
        expect(await list.text(), `GET ${label}`).not.toContain(saved.name);

        // Sea cual sea el cuerpo, sin sesión es 401.
        for (const data of [
          { name: 'no debe crearse', color: 'tomato' },
          { name: 'no debe crearse', color: 'morado' },
          { name: '', color: 'tomato' },
          { otra: 1 },
        ]) {
          const create = await api.post(LABELS_PATH, { data });
          expect(create.status(), `POST ${label} ${JSON.stringify(data)}`).toBe(401);
          expect((await create.json()).error.code, `POST ${label}`).toBe('unauthorized');
        }
      }

      // Nada se creó: el dueño solo tiene su etiqueta.
      expect(await apiLabels(owner)).toEqual([saved]);
    } finally {
      await owner.dispose();
      await anonymous.dispose();
      await unknown.dispose();
      await closed.dispose();
    }
  },
);

test(
  'AC-09 con sesión, crear una etiqueta con un color que no es de la paleta, sin color o sin nombre da 400 y no guarda nada',
  { tag: ['@US-018', '@US-018-AC-09'] },
  async () => {
    await createAccount();
    const owner = await apiLogin();
    try {
      const saved = await apiCreateLabel(owner, uniqueName('AC-09 guardada'), 'pink');

      // Un color que no es de la paleta (las claves son exactas): 400 y color «invalid».
      for (const color of ['purple', 'Tomato', 'TOMATO', ' tomato', 'tomato ', 'Tomate', '', '#d9482b']) {
        const response = await owner.post(LABELS_PATH, {
          data: { name: 'No debe guardarse', color },
        });
        expect(response.status(), `color ${JSON.stringify(color)}`).toBe(400);
        const body = await response.json();
        expect(body.error.code, `color ${JSON.stringify(color)}`).toBe('validation_failed');
        expect(body.error.fields, `color ${JSON.stringify(color)}`).toEqual({ color: 'invalid' });
      }

      // Si fallan el nombre y el color, vienen los dos.
      const both = await owner.post(LABELS_PATH, { data: { name: '   ', color: 'purple' } });
      expect(both.status()).toBe(400);
      expect((await both.json()).error.fields).toEqual({ name: 'required', color: 'invalid' });

      // Sin color o sin nombre, o con cuerpos que no son lo esperado: 400 invalid_body.
      for (const data of [
        { name: 'No debe guardarse' },
        { color: 'tomato' },
        { name: 'No debe guardarse', color: null },
        { name: null, color: 'tomato' },
        { name: 7, color: 'tomato' },
        { name: 'No debe guardarse', color: 7 },
        {},
      ]) {
        const response = await owner.post(LABELS_PATH, { data });
        expect(response.status(), JSON.stringify(data)).toBe(400);
        expect((await response.json()).error.code, JSON.stringify(data)).toBe('invalid_body');
      }
      const notJson = await owner.post(LABELS_PATH, {
        headers: { 'content-type': 'application/json' },
        data: 'esto no es JSON',
      });
      expect(notJson.status()).toBe(400);
      expect((await notJson.json()).error.code).toBe('invalid_body');

      // Nada de eso se guardó.
      expect(await apiLabels(owner)).toEqual([saved]);
    } finally {
      await owner.dispose();
    }
  },
);

test(
  'AC-09 quien abre la app sin sesión ve «Iniciar sesión» y ninguna etiqueta ni el campo para crear una',
  { tag: ['@US-018', '@US-018-AC-09'] },
  async ({ page }) => {
    await createAccount();
    const owner = await apiLogin();
    const name = uniqueName('AC-09 guardada');
    try {
      await apiCreateLabel(owner, name, 'amber');
    } finally {
      await owner.dispose();
    }

    await page.goto('/');
    await expect(loginHeading(page)).toBeVisible();
    await expect(usernameField(page)).toBeVisible();
    // Ausencias, después del ancla positiva.
    await expect(page.getByText(name)).toHaveCount(0);
    await expect(labelsRegion(page)).toHaveCount(0);
    await expect(labelField(page)).toHaveCount(0);
    await expect(createLabelButton(page)).toHaveCount(0);
  },
);

// ---------------------------------------------------------------------------------------------
// AC-10
// ---------------------------------------------------------------------------------------------

for (const [failure, mode] of [
  ['el servidor responde con un error', 'fail500'],
  ['no hay conexión', 'abort'],
] as const) {
  test(
    `AC-10 si ${failure} al cargar las etiquetas, se ve «No se pudieron cargar las etiquetas.» con «Reintentar» y no «No hay etiquetas.», se puede crear y al reintentar se ven todas`,
    { tag: ['@US-018', '@US-018-AC-10'] },
    async ({ page }) => {
      const older = uniqueName('Antigua');
      const newer = uniqueName('Reciente');
      const added = uniqueName('Agregada');
      await enterLabels(page);
      await seedLabels(page, [
        [older, 'olive'],
        [newer, 'slate'],
      ]);
      await expectLabelNames(page, [older, newer]);
      const setGet = await interceptLabels(page, 'GET', mode);

      await page.reload();

      await expect(labelsAlert(page)).toHaveText(LABELS_LOAD_FAILURE);
      await expect(labelsRetryButton(page)).toBeVisible();
      // Ausencias, después del ancla positiva (el aviso).
      await expect(noLabelsMessage(page)).toHaveCount(0);
      await expect(labelField(page)).toBeVisible();
      await expect(createLabelButton(page)).toBeVisible();

      // Se pueden seguir creando etiquetas.
      await labelField(page).fill(added);
      await chooseColor(page, 'Rosa');
      expect((await pressCreateLabel(page)).status()).toBe(201);
      await expect(labelField(page)).toHaveValue('');

      // Con el servidor disponible, «Reintentar» muestra todas las etiquetas.
      setGet('pass');
      await labelsRetryButton(page).click();
      await expectPills(page, [
        { name: added, color: 'pink' },
        { name: older, color: 'olive' },
        { name: newer, color: 'slate' },
      ]);
      await expect(labelsAlert(page)).toHaveCount(0);
      await expect(labelsRetryButton(page)).toHaveCount(0);
      await expect(noLabelsMessage(page)).toHaveCount(0);
    },
  );
}

// ---------------------------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------------------------

/**
 * Recorre los estados de la sección (sin etiquetas, error en el campo, con etiquetas, aviso al crear
 * y aviso al cargar) y en cada uno exige que no haya incumplimientos WCAG 2.2 AA ni desplazamiento
 * horizontal. `longName` es un nombre de 30 letras sin espacios.
 */
async function checkEveryLabelsState(page: Page, longName: string): Promise<void> {
  const viewport = page.viewportSize();
  async function expectSectionFits(): Promise<void> {
    const box = await labelsRegion(page).boundingBox();
    expect(box, 'la sección «Etiquetas» debe verse').not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    if (viewport) expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  }

  // Sin etiquetas.
  await expect(noLabelsMessage(page)).toBeVisible();
  await expectSectionFits();
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);

  // Un error en el campo.
  await createLabelButton(page).click();
  await expect(labelField(page)).toHaveAccessibleDescription(NAME_REQUIRED);
  await expectSectionFits();
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);

  // Con etiquetas, una de ellas con un nombre de 30 letras sin espacios.
  await createLabelOnScreen(page, longName, 'Verde azulado');
  await createLabelOnScreen(page, 'Corta', 'Pizarra');
  await expectPills(page, [
    { name: 'Corta', color: 'slate' },
    { name: longName, color: 'teal' },
  ]);
  await expectSectionFits();
  const pill = await labelItems(page).filter({ hasText: longName }).boundingBox();
  expect(pill, 'la píldora del nombre largo debe verse').not.toBeNull();
  if (viewport) expect(pill!.x + pill!.width).toBeLessThanOrEqual(viewport.width);
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);

  // El campo con el nombre largo y el aviso de que no se pudo crear.
  const setPost = await interceptLabels(page, 'POST', 'fail500');
  await labelField(page).fill('V'.repeat(30));
  await createLabelButton(page).click();
  await expect(labelsAlert(page)).toHaveText(CREATE_FAILURE);
  await expect(labelField(page)).toHaveValue('V'.repeat(30));
  await expectSectionFits();
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);
  setPost('pass');

  // El aviso de que no se pudieron cargar las etiquetas.
  await interceptLabels(page, 'GET', 'fail500');
  await page.reload();
  await expect(labelsAlert(page)).toHaveText(LABELS_LOAD_FAILURE);
  await expect(labelsRetryButton(page)).toBeVisible();
  await expectSectionFits();
  await expectNoHorizontalScroll(page);
  await expectNoWcagViolations(page);
}

test(
  'AC-11 en escritorio la sección «Etiquetas», sin etiquetas, con un error en el campo, con etiquetas y con cada aviso, no tiene incumplimientos WCAG 2.2 AA',
  { tag: ['@US-018', '@US-018-AC-11'] },
  async ({ page }) => {
    await enterLabels(page);
    await checkEveryLabelsState(page, 'W'.repeat(30));
  },
);

test(
  'AC-11 en un celular de 360 px la sección «Etiquetas», también con un nombre de 30 letras sin espacios, se ve completa sin desplazamiento horizontal y sin incumplimientos WCAG 2.2 AA',
  { tag: ['@US-018', '@US-018-AC-11'] },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await enterLabels(page);
    await checkEveryLabelsState(page, 'W'.repeat(30));
  },
);

test(
  'AC-11 cada color se anuncia con su nombre y se puede crear una etiqueta eligiendo su color solo con el teclado',
  { tag: ['@US-018', '@US-018-AC-11'] },
  async ({ page }) => {
    const name = uniqueName('AC-11 teclado');
    await enterLabels(page);

    // Cada color se anuncia con su nombre, dentro del grupo «Color».
    await expect(colorGroup(page).getByRole('radio')).toHaveCount(PALETTE.length);
    for (const [index, color] of PALETTE.entries()) {
      await expect(colorGroup(page).getByRole('radio').nth(index)).toHaveAccessibleName(color.name);
    }

    // Tab al campo, escribir, Tab al color marcado (Tomate), dos flechas hasta Oliva, Tab al botón y Enter.
    await tabTo(page, labelField(page));
    await expect(labelField(page)).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press('Tab');
    await expect(colorRadio(page, TOMATO)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(colorRadio(page, 'Ámbar')).toBeFocused();
    await expect(colorRadio(page, 'Ámbar')).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(colorRadio(page, 'Oliva')).toBeFocused();
    await expect(colorRadio(page, 'Oliva')).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(createLabelButton(page)).toBeFocused();

    const response = waitForLabelPost(page);
    await page.keyboard.press('Enter');
    const posted = await response;
    expect(posted.status()).toBe(201);
    expect(((await posted.json()) as Label).color).toBe('olive');

    await expectPills(page, [{ name, color: 'olive' }]);
    await expect(labelField(page)).toHaveValue('');
    await expect(labelField(page)).toBeFocused();
    await expectDefaultColor(page);
  },
);
