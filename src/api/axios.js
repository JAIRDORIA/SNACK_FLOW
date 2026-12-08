import axios from "axios";

// Tiempo máximo por petición. Sin esto, una red móvil que se cuelga (o el
// backend arrancando en frío) deja la pantalla en estado de carga para siempre.
// 45 s deja margen al cold start y corta los cuelgues reales.
const TIMEOUT_MS = 45000;

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:4000',
    timeout: TIMEOUT_MS,
    headers: {
        "Content-Type": "application/json"
    }
});

// Agrega el token automáticamente en cada petición
api.interceptors.request.use(config => {
    const token = localStorage.getItem("access_token")
    if (token) {
        config.headers.Authorization = `Bearer ${token}`
    }
    return config
})

// Si el token expira, bota al login
api.interceptors.response.use(
    response => response,
    error => {
        const esLogin = (error.config?.url || '').includes('/auth/login')

        if (error.response?.status === 401 && !esLogin) {
            localStorage.removeItem("access_token")
            localStorage.removeItem('usuario')
            if (window.location.pathname !== '/login') {
                window.location.replace("/login")
            }
        }
        return Promise.reject(error)
    }
)

export default api;