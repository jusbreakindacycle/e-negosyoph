import expoConfig from "eslint-config-expo/flat.js";

export default [
  ...expoConfig,
  {
    ignores: ["dist/*", "node_modules/*", ".expo/*", "coverage/*"],
  },
  {
    rules: {
      // The domain layer must never silently swallow a failure.
      "no-empty": ["error", { allowEmptyCatch: false }],
    },
  },
];
