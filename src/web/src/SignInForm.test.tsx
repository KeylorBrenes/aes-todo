import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInForm } from './SignInForm';
import { texts } from './i18n/es';
import { jsonResponse, stubResponses } from './test/responses';

const USER_ERROR = 'Escribir el usuario.';
const PASSWORD_ERROR = 'Escribir la contraseña.';
const CREDENTIALS_ERROR = 'Usuario o contraseña incorrectos.';
const FAILURE_ALERT = 'No se pudo iniciar sesión. Intentar de nuevo.';
const LOCKOUT_ONE = 'Demasiados intentos fallidos. Se puede intentar de nuevo en 1 segundo.';
const LOCKOUT_45 = 'Demasiados intentos fallidos. Se puede intentar de nuevo en 45 segundos.';
const WAIT_OVER = 'Ya se puede intentar de nuevo.';
const SHOW_PASSWORD = 'Mostrar contraseña';
const HIDE_PASSWORD = 'Ocultar contraseña';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderForm(focusOnMount = false) {
  const onSignedIn = vi.fn();
  render(<SignInForm onSignedIn={onSignedIn} focusOnMount={focusOnMount} />);
  return { onSignedIn };
}

function fields() {
  return {
    username: screen.getByLabelText(texts.usernameLabel),
    password: screen.getByLabelText(texts.passwordLabel),
  };
}

function loginButton() {
  return screen.getByRole('button', { name: texts.signInButton });
}

function lockout(seconds: number): string {
  return `Demasiados intentos fallidos. Se puede intentar de nuevo en ${seconds} ${
    seconds === 1 ? 'segundo' : 'segundos'
  }.`;
}

async function flush(): Promise<void> {
  await act(async () => {});
}

function finishRegion(): HTMLElement {
  const regions = document.querySelectorAll<HTMLElement>(
    '[aria-live="polite"]:not([role="status"])',
  );
  expect(regions).toHaveLength(1);
  const region = regions[0];
  if (region === undefined) {
    throw new Error('el formulario no tiene la región aria-live del final');
  }
  return region;
}

describe('SignInForm: la pantalla', () => {
  it('muestra el encabezado, los dos campos, «Mostrar contraseña» e «Iniciar sesión» sin errores', () => {
    renderForm();
    const { username, password } = fields();

    expect(screen.getByRole('heading', { name: texts.signInHeading })).toBeVisible();
    expect(username).toHaveAttribute('type', 'text');
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(username).toHaveAttribute('autocapitalize', 'none');
    expect(username).toHaveAttribute('spellcheck', 'false');
    expect(username).not.toHaveAttribute('maxlength');
    expect(username).not.toHaveAttribute('required');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(password).not.toHaveAttribute('maxlength');
    expect(password).not.toHaveAttribute('required');
    expect(screen.getByRole('button', { name: SHOW_PASSWORD })).toBeVisible();
    expect(loginButton()).toHaveAttribute('type', 'submit');

    expect(username).not.toHaveAttribute('aria-describedby');
    expect(password).not.toHaveAttribute('aria-describedby');
    expect(username).not.toHaveAttribute('aria-invalid');
    expect(password).not.toHaveAttribute('aria-invalid');
  });

  it('muestra y oculta la contraseña sin mover el foco del botón', async () => {
    renderForm();
    const user = userEvent.setup();
    const { password } = fields();
    const showButton = screen.getByRole('button', { name: SHOW_PASSWORD });

    await user.click(showButton);
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: HIDE_PASSWORD })).toBe(showButton);
    expect(showButton).toHaveFocus();

    await user.click(showButton);
    expect(password).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: SHOW_PASSWORD })).toBe(showButton);
    expect(showButton).toHaveFocus();
  });

  it('no mueve el foco al montarse si no se llega desde «Crear la cuenta»', () => {
    renderForm();

    const { username } = fields();
    expect(username).not.toHaveFocus();
  });

  it('enfoca el campo «Usuario» al montarse cuando se llega desde «Crear la cuenta»', () => {
    renderForm(true);

    expect(fields().username).toHaveFocus();
  });
});

describe('SignInForm: campos vacíos', () => {
  it('con los dos campos vacíos no llama a la API, muestra un error junto a cada campo y enfoca Usuario', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.click(loginButton());

    expect(screen.getByText(USER_ERROR)).toBeVisible();
    expect(screen.getByText(PASSWORD_ERROR)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(username).toHaveFocus();

    expect(username).toHaveAttribute('aria-invalid', 'true');
    expect(username).toHaveAttribute('aria-describedby', 'signin-username-error');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAttribute('aria-describedby', 'signin-password-error');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con solo la contraseña vacía muestra ese error, enfoca Contraseña y no deja marcas en Usuario', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.click(loginButton());

    expect(screen.getByText(PASSWORD_ERROR)).toBeVisible();
    expect(screen.queryByText(USER_ERROR)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(password).toHaveFocus();
    expect(username).not.toHaveAttribute('aria-invalid');
    expect(username).not.toHaveAttribute('aria-describedby');
  });

  it('recalcula los avisos en cada envío: al completar un campo solo queda el del otro', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderForm();
    const user = userEvent.setup();
    const { username } = fields();

    await user.click(loginButton());
    expect(screen.getByText(USER_ERROR)).toBeVisible();
    expect(screen.getByText(PASSWORD_ERROR)).toBeVisible();

    await user.type(username, 'Ana');
    await user.click(loginButton());

    expect(screen.queryByText(USER_ERROR)).not.toBeInTheDocument();
    expect(screen.getByText(PASSWORD_ERROR)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('SignInForm: envío', () => {
  it('envía lo escrito tal cual, sin recortar, y avisa con el usuario devuelto', async () => {
    const fetchMock = stubResponses([jsonResponse({ username: 'ana' }, 200)]);
    const { onSignedIn } = renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, ' Ana ');
    await user.type(password, ' una frase larga y secreta ');
    await user.click(loginButton());

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledWith('ana');
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/session');
    expect(JSON.parse(String(init.body))).toEqual({
      username: ' Ana ',
      password: ' una frase larga y secreta ',
    });
  });

  it('ignora un segundo envío mientras hay uno en curso y no deshabilita el botón', async () => {
    let resolveFetch: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const fetchMock = vi.fn(() => pending);
    vi.stubGlobal('fetch', fetchMock);
    const { onSignedIn } = renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'secreta');
    await user.click(loginButton());
    await user.click(loginButton());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(loginButton()).toBeEnabled();
    expect(loginButton()).toHaveFocus();

    resolveFetch(jsonResponse({ username: 'ana' }, 200));
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledTimes(1);
    });
  });

  it('permite un nuevo envío cuando el anterior terminó', async () => {
    const fetchMock = stubResponses([
      jsonResponse({ error: { code: 'internal', message: 'm' } }, 500),
      jsonResponse({ username: 'ana' }, 200),
    ]);
    renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'secreta');
    await user.click(loginButton());
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    await user.click(loginButton());

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});

describe('SignInForm: resultados del servidor', () => {
  it('con un rechazo muestra «Usuario o contraseña incorrectos.», conserva el usuario, vacía la contraseña y enfoca Contraseña', async () => {
    stubResponses([jsonResponse({ error: { code: 'invalid_credentials', message: 'm' } }, 401)]);
    const { onSignedIn } = renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'incorrecta');
    await user.click(loginButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(CREDENTIALS_ERROR);
    expect(username).toHaveValue('Ana');
    expect(password).toHaveValue('');
    expect(password).toHaveFocus();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('con un bloqueo usa «1 segundo» en singular y «N segundos» en plural, sin deshabilitar el botón', async () => {
    stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 1 } }, 429),
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 45 } }, 429),
    ]);
    renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'secreta');
    await user.click(loginButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(LOCKOUT_ONE);
    expect(password).toHaveValue('');
    expect(username).toHaveValue('Ana');
    expect(loginButton()).toBeEnabled();
    expect(loginButton()).toHaveFocus();

    await user.type(password, 'secreta');
    await user.click(loginButton());

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(LOCKOUT_45);
    });
    expect(loginButton()).toBeEnabled();
  });

  it('con un fallo del servidor conserva lo escrito, avisa y deja el foco en «Iniciar sesión»', async () => {
    const fetchMock = stubResponses([
      jsonResponse({ error: { code: 'database_unavailable', message: 'm' } }, 503),
      jsonResponse({ error: { code: 'internal', message: 'm' } }, 500),
    ]);
    renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'secreta');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await user.click(loginButton());

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(FAILURE_ALERT);
      });
      expect(username).toHaveValue('Ana');
      expect(password).toHaveValue('secreta');
      expect(loginButton()).toHaveFocus();
    }

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sin conexión conserva lo escrito y avisa', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'secreta');
    await user.click(loginButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(FAILURE_ALERT);
    expect(username).toHaveValue('Ana');
    expect(password).toHaveValue('secreta');
  });

  it('quita el aviso al empezar el envío siguiente y entra con el resultado correcto', async () => {
    let resolveFetch: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const responses = [jsonResponse({ error: { code: 'internal', message: 'm' } }, 500), pending];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(responses.shift() as Response)),
    );
    const { onSignedIn } = renderForm();
    const user = userEvent.setup();
    const { username, password } = fields();

    await user.type(username, 'Ana');
    await user.type(password, 'secreta');
    await user.click(loginButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILURE_ALERT);

    await user.click(loginButton());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    resolveFetch(jsonResponse({ username: 'ana' }, 200));
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledWith('ana');
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('SignInForm: cuenta regresiva', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function advance(ms: number): void {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  function sendCredentials(usernameValue = 'Ana', passwordValue = 'secreta') {
    fireEvent.change(fields().username, { target: { value: usernameValue } });
    fireEvent.change(fields().password, { target: { value: passwordValue } });
    fireEvent.click(loginButton());
  }

  it('el número baja cada segundo y el aviso desaparece al llegar a 0', async () => {
    stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 2 } }, 429),
    ]);
    renderForm();

    sendCredentials();
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(2));

    advance(1000);
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(1));

    advance(1000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('escribir mientras corre la cuenta no reinicia el intervalo', async () => {
    stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 3 } }, 429),
    ]);
    renderForm();

    sendCredentials();
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(3));

    for (let step = 0; step < 10; step += 1) {
      advance(100);
      fireEvent.change(fields().username, { target: { value: `Ana${'x'.repeat(step + 1)}` } });
    }

    expect(screen.getByRole('alert')).toHaveTextContent(lockout(2));
  });

  it('al llegar a 0 el aviso desaparece, la región oculta anuncia el final y el siguiente envío la vacía', async () => {
    stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 2 } }, 429),
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 45 } }, 429),
    ]);
    renderForm();
    const finish = finishRegion();
    expect(finish.textContent).toBe('');

    sendCredentials();
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(2));

    advance(2000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(finish.textContent).toBe(WAIT_OVER);

    fireEvent.change(fields().password, { target: { value: 'secreta' } });
    fireEvent.click(loginButton());
    expect(finish.textContent).toBe('');

    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent(LOCKOUT_45);
    expect(finish.textContent).toBe('');
  });

  it('con un campo vacío durante la espera no envía nada y la cuenta sigue desde donde iba', async () => {
    const fetchMock = stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 60 } }, 429),
    ]);
    renderForm();

    sendCredentials();
    await flush();
    advance(1000);
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(59));

    fireEvent.change(fields().password, { target: { value: '' } });
    fireEvent.click(loginButton());
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(PASSWORD_ERROR)).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(59));
    expect(finishRegion().textContent).toBe('');

    advance(1000);
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(58));
  });

  it('un segundo 429 inserta un aviso nuevo y reinicia la cuenta con su tiempo', async () => {
    stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 10 } }, 429),
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 30 } }, 429),
    ]);
    renderForm();

    sendCredentials();
    await flush();
    advance(2000);
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(8));

    const first = screen.getByRole('alert');
    fireEvent.change(fields().password, { target: { value: 'secreta' } });
    fireEvent.click(loginButton());
    await flush();

    const second = screen.getByRole('alert');
    expect(second).not.toBe(first);
    expect(first).not.toBeInTheDocument();
    expect(second).toHaveTextContent(lockout(30));

    advance(1000);
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(29));
  });

  it('el envío con un campo vacío también vacía el anuncio del final', async () => {
    const fetchMock = stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 1 } }, 429),
    ]);
    renderForm();

    sendCredentials();
    await flush();
    advance(1000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(finishRegion().textContent).toBe(WAIT_OVER);

    fireEvent.change(fields().password, { target: { value: '' } });
    fireEvent.click(loginButton());

    expect(finishRegion().textContent).toBe('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      resultado: 'un rechazo 401',
      respuesta: jsonResponse({ error: { code: 'invalid_credentials', message: 'm' } }, 401),
      aviso: CREDENTIALS_ERROR,
    },
    {
      resultado: 'un nuevo bloqueo 429',
      respuesta: jsonResponse(
        { error: { code: 'too_many_attempts', message: 'm', retryAfter: 45 } },
        429,
      ),
      aviso: LOCKOUT_45,
    },
    {
      resultado: 'un fallo 500',
      respuesta: jsonResponse({ error: { code: 'internal' } }, 500),
      aviso: FAILURE_ALERT,
    },
  ])(
    'si la cuenta llega a 0 con un intento en curso, la respuesta ($resultado) vacía el anuncio del final',
    async ({ respuesta, aviso }) => {
      let resolverRespuesta: (response: Response) => void = () => {};
      const retenida = new Promise<Response>((resolve) => {
        resolverRespuesta = resolve;
      });
      stubResponses([
        jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 2 } }, 429),
        () => retenida,
      ]);
      renderForm();

      sendCredentials();
      await flush();
      fireEvent.change(fields().password, { target: { value: 'secreta' } });
      fireEvent.click(loginButton());

      advance(2000);
      expect(finishRegion().textContent).toBe(WAIT_OVER);

      resolverRespuesta(respuesta);
      await flush();

      expect(finishRegion().textContent).toBe('');
      expect(screen.getByRole('alert')).toHaveTextContent(aviso);
    },
  );

  it('un fallo del servidor reemplaza la cuenta, conserva lo escrito y no anuncia un final', async () => {
    stubResponses([
      jsonResponse({ error: { code: 'too_many_attempts', message: 'm', retryAfter: 2 } }, 429),
      jsonResponse({ error: { code: 'database_unavailable', message: 'm' } }, 503),
    ]);
    renderForm();

    sendCredentials();
    await flush();
    advance(1000);
    expect(screen.getByRole('alert')).toHaveTextContent(lockout(1));

    fireEvent.change(fields().password, { target: { value: 'secreta' } });
    fireEvent.click(loginButton());
    await flush();

    expect(screen.getByRole('alert')).toHaveTextContent(FAILURE_ALERT);
    expect(fields().username).toHaveValue('Ana');
    expect(fields().password).toHaveValue('secreta');

    advance(5000);
    expect(screen.getByRole('alert')).toHaveTextContent(FAILURE_ALERT);
    expect(finishRegion().textContent).toBe('');
  });
});
