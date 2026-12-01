import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { fontFamily: { serif: ["var(--font-serif)", "Georgia", "serif"] }, colors: { basil: { 50:"#f0f7f1",100:"#dceedf",500:"#3f8f55",600:"#2f7443",700:"#265c36",900:"#17361f" }, brass: { 100:"#f6ecd2",400:"#d4a537",500:"#b8892a",600:"#966c1e" } } } },
  plugins: [],
} satisfies Config;
