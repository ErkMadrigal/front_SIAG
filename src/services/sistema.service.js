import api from './api.js'

export const sistemaService = {
  async estado() {
    const { data } = await api.get('/sistema/estado')
    return data.data // { hora_servidor, tareas: [...], version: {...} }
  },

  /** Ejecuta una tarea programada ahora (solo administradores). `opciones`: { horas } | { desde, cierre_h, lotes }. Puede tardar varios minutos. */
  async ejecutar(clave, opciones = {}) {
    const { data } = await api.post(`/sistema/tareas/${encodeURIComponent(clave)}/ejecutar`, opciones, { timeout: 300000 })
    return data // { status, message, data: { clave, http, resultado } }
  },
}
