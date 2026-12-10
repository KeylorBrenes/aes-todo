type DialogMethods = Pick<HTMLDialogElement, 'showModal' | 'close'>;

/**
 * jsdom no implementa `showModal` ni `close` de `<dialog>`: los define en el prototipo si faltan
 * (`showModal` pone `open`; `close` lo quita y emite `close`) y devuelve la función que los quita.
 */
export function stubDialog(): () => void {
  const prototype = HTMLDialogElement.prototype as Partial<DialogMethods>;
  const added: Array<keyof DialogMethods> = [];

  if (prototype.showModal === undefined) {
    prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    added.push('showModal');
  }

  if (prototype.close === undefined) {
    prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    added.push('close');
  }

  return () => {
    for (const name of added) {
      delete prototype[name];
    }
  };
}
