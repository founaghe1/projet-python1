/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: {
          50:  "#f0faf4",
          100: "#dcf5e7",
          200: "#bbe9d0",
          300: "#86d6ae",
          400: "#4cba87",
          500: "#25D366",
          600: "#1aa854",
          700: "#0a4d30",
          800: "#094228",
          900: "#083823",
        },
      },
    },
  },
  plugins: [],
};
