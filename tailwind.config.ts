import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Pepper / palm-oil accent. 500 is dark enough for white text (AA).
        brand: {
          50: "#FCF1EB",
          100: "#F8DDCE",
          200: "#F0BBA1",
          300: "#E7926D",
          400: "#DA6838",
          500: "#C74B1E",
          600: "#A73A17",
          700: "#872F16",
          800: "#6D2915",
          900: "#5B2414",
        },
        // Scent-leaf green for the shell, success states and calm accents.
        palm: {
          50: "#EFF6F1",
          100: "#D9EADF",
          200: "#B3D5C2",
          300: "#85B99F",
          400: "#57997C",
          500: "#357C5F",
          600: "#26624B",
          700: "#1F4E3D",
          800: "#1B4033",
          900: "#16342A",
          950: "#0D211B",
        },
        // Turmeric / jollof gold for highlights and secondary stats.
        gold: {
          50: "#FBF5E3",
          100: "#F6E9BE",
          200: "#EED383",
          300: "#E4B944",
          400: "#D5A023",
          500: "#B98514",
          600: "#966710",
          700: "#775013",
          800: "#624116",
          900: "#533615",
        },
        // Warm neutrals replace Tailwind's cool grey so existing classes stay coherent.
        stone: {
          50: "#FAF6EE",
          100: "#F4EEE2",
          200: "#E8DFCF",
          300: "#D8CCB7",
          400: "#B3A692",
          500: "#8A7D6B",
          600: "#6B604F",
          700: "#4F4739",
          800: "#332E26",
          900: "#211E18",
          950: "#14120E",
        },
        cream: "#F7F1E5",
        charcoal: "#1C1A16",
        paper: {
          DEFAULT: "#F7F1E5",
          raised: "#FFFCF5",
          sunken: "#EFE7D8",
        },
        ink: {
          DEFAULT: "#1C1A16",
          soft: "#4D463A",
          mute: "#7C7263",
        },
        line: "#E2D8C6",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "Georgia", "Cambria", "serif"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(28, 26, 22, 0.04), 0 14px 34px -24px rgba(28, 26, 22, 0.35)",
        lift: "0 28px 70px -34px rgba(13, 33, 27, 0.55)",
        inset: "inset 0 1px 0 rgba(255, 255, 255, 0.6)",
      },
      borderRadius: {
        "4xl": "2rem",
      },
    },
  },
  plugins: [],
};

export default config;
