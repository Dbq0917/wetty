type ControlStatus = 'idle' | 'armed';

interface ControlState {
  status: ControlStatus;
}

export interface TerminalControls {
  install(): void;
  reset(): void;
}

const LETTER_CODES: Readonly<Record<string, number>> = Object.fromEntries(
  Array.from({ length: 26 }, (_, index) => [String.fromCharCode(65 + index), index + 1]),
);

const CONTROL_CODES: Readonly<Partial<Record<string, number>>> = {
  ...LETTER_CODES,
  '@': 0,
  ' ': 0,
  '[': 27,
  '\\': 28,
  ']': 29,
  '^': 30,
  _: 31,
  '?': 127,
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Escape: 27,
};

export function createTerminalControls(
  windowTarget: Window = window,
  documentTarget: Document = document,
): TerminalControls {
  let state: ControlState = { status: 'idle' };
  let installed = false;

  function controlButton(): HTMLElement | null {
    return documentTarget.querySelector<HTMLElement>('#onscreen-ctrl');
  }

  function transition(status: ControlStatus): void {
    state = { status };
    controlButton()?.classList.toggle('active', status === 'armed');
  }

  function reset(): void {
    transition('idle');
  }

  function toggleCTRL(): void {
    transition(state.status === 'armed' ? 'idle' : 'armed');
    windowTarget.wetty_term?.focus();
  }

  function handleControlKeyUp(event: KeyboardEvent): void {
    if (state.status !== 'armed') return;
    transition('idle');
    const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
    const code = CONTROL_CODES[key];
    if (code === undefined) return;
    windowTarget.wetty_term?.input(String.fromCharCode(code), false);
  }

  function handleWindowBlur(): void {
    reset();
  }

  function handleVisibilityChange(): void {
    if (documentTarget.visibilityState === 'hidden') reset();
  }

  function press(data: string): void {
    if (state.status === 'armed') transition('idle');
    windowTarget.wetty_term?.input(data, false);
    windowTarget.wetty_term?.focus();
  }

  function toggleFunctions(): void {
    const element = documentTarget.querySelector('div#functions > div.onscreen-buttons');
    if (element?.classList.contains('active')) {
      element.classList.remove('active');
    } else {
      element?.classList.add('active');
      documentTarget.querySelector('#options')?.classList.remove('opened');
    }
  }

  function install(): void {
    if (installed) return;
    installed = true;
    documentTarget.addEventListener('keyup', handleControlKeyUp);
    windowTarget.addEventListener('blur', handleWindowBlur);
    documentTarget.addEventListener('visibilitychange', handleVisibilityChange);
    windowTarget.toggleFunctions = toggleFunctions;
    windowTarget.toggleCTRL = toggleCTRL;
    windowTarget.pressESC = () => {
      press('\x1B');
    };
    windowTarget.pressUP = () => {
      press('\x1B[A');
    };
    windowTarget.pressDOWN = () => {
      press('\x1B[B');
    };
    windowTarget.pressTAB = () => {
      press('\x09');
    };
    windowTarget.pressLEFT = () => {
      press('\x1B[D');
    };
    windowTarget.pressRIGHT = () => {
      press('\x1B[C');
    };
  }

  return { install, reset };
}
