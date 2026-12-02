import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 개발 서버: /api · /go · /uploads 요청은 Spring Boot(im010-api, 기본 8080 — IM010_API 로 바꿀 수 있다)로 넘긴다.
// 운영에서는 nginx가 같은 역할을 한다 (deploy/nginx/im010.conf).
const API = process.env.IM010_API || 'http://localhost:8080'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': API,
      '/go': API,
      '/uploads': API,
    },
  },
})
