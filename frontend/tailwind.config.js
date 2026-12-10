/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#07111f",
        panel: "#0c1929",
        line: "#1d3043",
        cyan: "#32d6d5",
        ember: "#ff9d55",
      },
    },
  },
  plugins: [],
};
