import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { GAME } from './src/config.ts'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'game-name',
      transformIndexHtml: (html) =>
        html
          .replaceAll('__GAME_NAME__', GAME.name)
          .replaceAll('__GAME_TAGLINE__', GAME.tagline),
    },
  ],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
