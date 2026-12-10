type DialogMethods = Partial<Pick<HTMLDialogElement, 'showModal' | 'close'>>;

/**
 * jsdom no implementa `showModal` ni `close` de `<dialog>`: los define en el prototipo si faltan
 * (`showModal` pone `open`; `close` lo quita y emite `close`) y devuelve la función que los quita.
 */
export function stubDialog(): () => void {
  const prototype: DialogMethods = HTMLDialogElement.prototype;
  const original: DialogMethods = {
    showModal: prototype.showModal,
    close: prototype.close,
  };

  prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };

  return () => {
    prototype.showModal = original.showModal;
    prototype.close = original.close;
  };
}
