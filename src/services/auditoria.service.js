import api from './api.js'

export const auditoriaService = {
  /** Lista por rango de fechas. params: desde, hasta (AAAA-MM-DD), id_empleado, resultado (ok|fallo), tipo, page, limite */
  async listar(params = {}) {
    const { data } = await api.get('/auditoria/registros', { params })
    return data // { total, page, limite, data }
  },
  /** Detalle por id del registro de auditoría */
  async ver(id) {
    const { data } = await api.get(`/auditoria/registros/${id}`)
    return data.data
  },
  /** Foto o video como URL local (blob). Quien la pida debe liberarla con URL.revokeObjectURL. */
  async archivo(id, que) {
    const r = await api.get(`/auditoria/registros/${id}/${que}`, { responseType: 'blob' })
    return URL.createObjectURL(r.data)
  },
}
