import api from './api.js'

export const TROZO = 512 * 1024   // 512 KB por petición: cabe aunque el hosting limite upload_max_filesize a 1 MB

export const appPublicarService = {
  /** Sube un trozo del APK (multipart). */
  async trozo({ uploadId, index, total, blob }) {
    const fd = new FormData()
    fd.append('upload_id', uploadId)
    fd.append('index', String(index))
    fd.append('tam', String(TROZO))
    fd.append('total_bytes', String(total))
    fd.append('trozo', blob, 'trozo.bin')
    // El cliente del panel manda JSON por defecto y convertiría el formulario (perdiendo el archivo): se fuerza multipart
    const { data } = await api.post('/app-publicar/trozo', fd, { timeout: 120000, headers: { 'Content-Type': 'multipart/form-data' } })
    return data
  },
  /** Valida y publica: actualiza version.json y deja el APK listo para descargar. */
  async finalizar(payload) {
    const { data } = await api.post('/app-publicar/finalizar', payload, { timeout: 180000 })
    return data.data
  },
}
