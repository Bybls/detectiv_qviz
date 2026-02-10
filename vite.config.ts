import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const cwd = path.resolve(); 
  // Load all env vars (empty prefix loads everything)
  const env = loadEnv(mode, cwd, '');

  let importEnv: Record<string, string> = {};
  
  // Try to load import.env
  try {
    const importEnvPath = path.resolve(cwd, 'import.env');
    if (fs.existsSync(importEnvPath)) {
      console.log(`Loading env from ${importEnvPath}`);
      const content = fs.readFileSync(importEnvPath, 'utf-8');
      const lines = content.split(/\r?\n/);
      lines.forEach(line => {
          const match = line.match(/^\s*([\w_]+)\s*=\s*(.*)?\s*$/);
          if (match) {
              const key = match[1];
              let value = match[2] || '';
              // Remove wrapping quotes
              value = value.replace(/(^['"]|['"]$)/g, '').trim();
              if (key && value) {
                importEnv[key] = value;
              }
          }
      });
    } else {
        console.warn(`import.env file NOT found at ${importEnvPath}`);
    }
  } catch (e) {
      console.warn("Error loading import.env:", e);
  }

  // Merge: import.env takes precedence over .env, which takes precedence over system
  const finalEnv = { ...env, ...importEnv };

  // Debug log to check if keys are loaded (masking values)
  if (finalEnv.POLLINATIONS_KEY) {
      console.log("POLLINATIONS_KEY loaded: " + finalEnv.POLLINATIONS_KEY.substring(0, 5) + "...");
  } else {
      console.warn("POLLINATIONS_KEY is MISSING in finalEnv");
  }

  const safeStringify = (val: string | undefined) => val ? JSON.stringify(val) : 'undefined';

  return {
    plugins: [react()],
    define: {
      'process.env.API_KEY': safeStringify(finalEnv.API_KEY),
      'process.env.POLLINATIONS_KEY': safeStringify(finalEnv.POLLINATIONS_KEY),
      'process.env.POLLINATIONS_KEY2': safeStringify(finalEnv.POLLINATIONS_KEY2)
    },
  };
});