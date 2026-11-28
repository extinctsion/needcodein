import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";

// Self-hosted at build time by next/font: no requests to Google from the browser.
// The CSS variables are mapped to Tailwind's font-sans/serif/mono in globals.css.

export const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  display: "swap",
  weight: ["500", "600", "700"],
  variable: "--font-source-serif",
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500"],
  variable: "--font-jetbrains-mono",
});

export const fontVariables = [inter.variable, sourceSerif.variable, jetbrainsMono.variable].join(
  " ",
);
