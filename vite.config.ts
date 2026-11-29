import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Relative base so the build works under the GitHub Pages project path.
export default defineConfig({ base: './', plugins: [svelte()] });
