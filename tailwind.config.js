/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    screens: {
      sm: '640px',
      // `md:` is the app's desktop-layout boundary, and the desktop layout
      // needs vertical room as well as horizontal: a phone in landscape is
      // 844x390. Height is part of the query so `md:` cannot disagree with
      // useIsMobile() (src/lib/useIsMobile.js) — if the two drift, a landscape
      // phone gets the compact shell from JS while every `hidden md:block`
      // route header still matches on width and paints the desktop header
      // inside it. Change both or neither.
      md: { raw: '(min-width: 768px) and (min-height: 501px)' },
      // The pure-width twin of `md`, for laying content out in columns rather
      // than switching the app's chrome. A landscape phone is 844x390: it has
      // no vertical room for the desktop shell, which is why `md` excludes it —
      // but it has plenty of horizontal room, and a card grid that stays one
      // column there wastes the whole screen and turns the page into a long
      // scroll on the shortest viewport the app has. Use `md:` to decide what
      // the shell looks like; use `wide:` to decide how many columns fit.
      wide: '768px',
      // Control *heights* are about the input device, not the screen size — a
      // finger needs 40px on a landscape phone just as much as on a portrait
      // one. index.css floors every button at 40px under `(pointer: coarse)`,
      // so anything that sets its own height has to opt out under the exact
      // same condition or the two disagree: a width-keyed `sm:h-8` made the
      // mode switch 32px on a landscape phone while the buttons beside it were
      // still 40px. Pair `h-10` with `fine:h-8`, never with `sm:h-8`.
      fine: { raw: '(pointer: fine)' },
      lg: '1024px',
      xl: '1280px',
      '2xl': '1536px',
    },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        interactive: 'hsl(var(--interactive))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        'destructive-text': 'hsl(var(--destructive-text))',
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
        },
        'success-text': 'hsl(var(--success-text))',
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
        },
        'warning-text': 'hsl(var(--warning-text))',
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontSize: {
        // The rung below `text-xs`, for badges, counts, and metadata lines.
        // Without one, dense UI reached for arbitrary values instead: an audit
        // found 33 uses of `text-[10px]` and 69 of `text-[11px]` across the
        // app, so the same kind of label was three different sizes depending on
        // the file. 11px is the floor — nothing should render smaller.
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
    },
  },
  plugins: [],
};
