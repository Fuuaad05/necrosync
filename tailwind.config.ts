import type { Config } from "tailwindcss";

/**
 * NecroSync design tokens. Source of truth: .kiro/steering/design-system.md
 * globals.css re-exports these as CSS variables via theme(), so values are
 * defined in exactly one place.
 */
const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    // Replaced, not extended: the design system allows rounded-none / rounded-sm
    // only, so larger radii must not exist.
    borderRadius: {
      none: "0px",
      sm: "2px",
      DEFAULT: "0px",
    },
    extend: {
      colors: {
        // Left zone: 1985 legacy terminal
        legacy: {
          bg: "#050D08",
          green: "#00FF66",
          border: "#004D1A",
        },
        // Right zone: 2026 vector store
        vector: {
          bg: "#0D0E12",
          text: "#E2E8F0",
          accent: "#8B5CF6",
        },
        // Structural dividers between zones
        frame: "#1E2028",
        // Corrupt-record marker (muted warning red)
        alert: "#FF3366",
      },
      fontFamily: {
        // Mainframe / CRT terminal
        mono: [
          '"IBM Plex Mono"',
          '"Lucida Console"',
          "Consolas",
          '"Courier New"',
          "monospace",
        ],
        // Vector-store workbench
        sans: [
          "var(--font-geist-sans)",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        code: [
          "var(--font-geist-mono)",
          '"JetBrains Mono"',
          "ui-monospace",
          "Consolas",
          "monospace",
        ],
      },
      keyframes: {
        blink: {
          "0%, 49%": { opacity: "1" },
          "50%, 100%": { opacity: "0" },
        },
      },
      animation: {
        blink: "blink 1.1s steps(1, end) infinite",
      },
    },
  },
  plugins: [],
};
export default config;
