import api from './api.js'

export const gssSedesService = {
  async estado() {
    const { data } = await api.get('/gss-sedes/estado')
    return data.data // { configurado, columnas_nombre, activos, vinculados, pendientes, sin_coordenadas }
  },
  async zonas() {
    const { data } = await api.get('/gss-sedes/zonas')
    return data.data // [{ id, zona }]
  },
  async servicios(params = {}) {
    const { data } = await api.get('/gss-sedes/servicios', { params })
    return data.data // [{ id, servicio, zona, cliente, latitud, longitud, site_id, point_id, site_code, site_nombre }]
  },
  async sedes(q) {
    const { data } = await api.get('/gss-sedes/sedes', { params: { q }, timeout: 30000 })
    return data.data // [{ id, code, name, coordinates: [{ id, name, latitude, longitude }], servicios: [{ id, servicio }] }]
  },
  async vincular(body) {
    const { data } = await api.post('/gss-sedes/vincular', body, { timeout: 45000 })
    return data // { status, message, data: { coordenadas, point_id } }
  },
  async desvincular(id_servicio) {
    const { data } = await api.post('/gss-sedes/desvincular', { id_servicio })
    return data
  },
  async completar() {
    const { data } = await api.post('/gss-sedes/completar', {}, { timeout: 60000 })
    return data // { completados, pendientes, error }
  },
}
