window.PRESENTATION_CONFIG = {
  version: '1.0.0',
  timings: {
    baseTransitionMs: 820,
    fastMultiplier: 0.7,
    minTransitionMs: 520,
    maxTransitionMs: 1200
  },
  export: {
    pdfQualityScale: {
      light: 1.2,
      hd: 2.2
    }
  },
  shortcuts: {
    next: ['ArrowRight', 'PageDown', ' ', 'Enter'],
    prev: ['ArrowLeft', 'PageUp', 'Backspace'],
    home: 'Home',
    end: 'End',
    fullscreen: 'f',
    help: '?'
  },
  defaults: {
    theme: 'ira',
    lang: 'fr',
    textSize: 'normal',
    pdfQuality: 'light',
    readable: false,
    fast: false,
    lowMemory: false,
    mute: false
  }
};
