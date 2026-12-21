import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import axios from 'axios'
import CryptoJS from 'crypto-js'
import { jwtDecode } from 'jwt-decode'
import {
  getApiBase,
  getActiveServerRoot,
  otherServerRoot,
  setActiveServerRoot,
  isServerDownError,
  isPublicServerHost,
  ensureLiveAdminServer,
  registerFailoverWorker,
  probeServer,
  moveBrowserTo,
} from './config/serverHost'

ensureLiveAdminServer().then((stay) => {
  if (!stay) return

  axios.defaults.baseURL = getApiBase()

  axios.interceptors.request.use(
    (config) => {
      const url = config.url || ''
      if (!/^https?:\/\//i.test(url)) {
        config.baseURL = getApiBase()
      }
      try {
        const encryptedToken = localStorage.getItem('authToken')
        const secretKey = import.meta.env.VITE_SECRET_KEY
        if (encryptedToken && secretKey) {
          const bytes = CryptoJS.AES.decrypt(encryptedToken, secretKey)
          const decrypted = bytes.toString(CryptoJS.enc.Utf8)
          if (decrypted) {
            const parsed = JSON.parse(decrypted)
            const token = parsed?.token
            if (token) {
              config.headers.Authorization = `Bearer ${token}`
              try {
                const decoded = jwtDecode(token)
                if (decoded) {
                  if (decoded.username) config.headers['X-Admin-User'] = decoded.username
                  if (decoded.role) config.headers['X-Admin-Role'] = decoded.role
                  if (decoded.category) config.headers['X-Admin-Category'] = decoded.category
                }
              } catch (_) {}
            }
          }
        }
      } catch (_) {}
      return config
    },
    (error) => Promise.reject(error)
  )

  axios.interceptors.response.use(
    (response) => response,
    async (error) => {
      const config = error?.config
      const url = config?.url || ''
      if (!config || config.__failoverTried || !isServerDownError(error)) {
        return Promise.reject(error)
      }
      if (/^https?:\/\//i.test(url) && !url.startsWith(getActiveServerRoot())) {
        return Promise.reject(error)
      }
      const next = otherServerRoot()
      if (!next) return Promise.reject(error)

      const currentOk = await probeServer(getActiveServerRoot())
      if (currentOk) return Promise.reject(error)
      const nextOk = await probeServer(next)
      if (!nextOk) return Promise.reject(error)

      config.__failoverTried = true
      setActiveServerRoot(next)
      axios.defaults.baseURL = getApiBase()
      config.baseURL = getApiBase()

      const hopped = new URL(window.location.href).searchParams.get('_srvhop') === '1'
      if (isPublicServerHost(window.location.hostname) && !hopped) {
        moveBrowserTo(next)
        return new Promise(() => {})
      }
      return axios.request(config)
    }
  )

  registerFailoverWorker()

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
