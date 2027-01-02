import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#000000",
        surface: "#02090A",
        "surface-green": "#061A1C",
        muted: "#9DABAD",
        "muted-2": "#A1A1AA",
        mint: "#5FD5B6",
        violet: "#865CFF",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
      fontWeight: {
        book: "330",
        nav: "420",
        button: "550",
      },
    },
  },
  plugins: [],
} satisfies Config;
