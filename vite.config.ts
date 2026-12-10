import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
	// The API is its own server (tiny-icn-backend). In development and `vite preview` the page asks its
	// own origin for /api and Vite passes it on, so no CORS is needed; API_PROXY points elsewhere if it runs elsewhere.
	const env = loadEnv(mode, process.cwd(), '')
	const proxy = { '/api': env.API_PROXY || 'http://localhost:3000' }
	return {
		server: { proxy },
		preview: { proxy },
		// three.js is most of the bundle (about 170 kB gzipped): one chunk is fine for a single page.
		build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
	}
})
