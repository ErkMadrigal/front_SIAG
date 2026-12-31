<template>
  <div class="sec">
    <div class="sec-hdr"><i class="ti ti-cloud-upload"></i><span>Publicar versión nueva de la app</span></div>
    <div class="pad">
      <p class="ayuda">
        Sube el APK, indica su versión y listo: se actualiza el <b>version.json</b> y los teléfonos lo descargan desde aquí.
        Se conserva la versión anterior por si hay que regresar.
      </p>

      <div class="grid">
        <label class="campo full">
          APK
          <input ref="archivoRef" type="file" accept=".apk,application/vnd.android.package-archive" :disabled="subiendo" @change="elegir" />
          <small v-if="archivo">{{ archivo.name }} · {{ mb(archivo.size) }}</small>
        </label>
        <label class="campo">
          Versión (nombre)
          <input v-model.trim="f.versionName" placeholder="2.3.7" :disabled="subiendo" />
        </label>
        <label class="campo">
          Código de versión
          <input v-model.number="f.versionCode" type="number" min="1" :disabled="subiendo" />
          <small>Debe ser mayor al publicado ({{ versionActual?.versionCode ?? '—' }}).</small>
        </label>
        <label class="campo full">
          Qué cambió (máx. 20 palabras recomendado)
          <textarea v-model="f.notas" rows="2" maxlength="400" :disabled="subiendo"></textarea>
          <small>{{ palabras }} palabras</small>
        </label>
        <label class="chk full">
          <input type="checkbox" v-model="f.obligatoria" :disabled="subiendo" />
          Actualización obligatoria (los teléfonos no podrán seguir sin actualizar)
        </label>
      </div>

      <div v-if="subiendo || progreso > 0" class="barra"><i :style="{ width: progreso + '%' }"></i></div>
      <p v-if="msg" class="msg" :class="{ err: esError, ok: !esError && hecho }">{{ msg }}</p>

      <div class="acc">
        <button class="btn-pri" :disabled="!puede" @click="publicar">
          <i class="ti" :class="subiendo ? 'ti-loader-2 spin' : 'ti-upload'"></i> {{ subiendo ? 'Subiendo…' : 'Subir y publicar' }}
        </button>
        <a v-if="hecho" class="btn-sm" :href="urlDescarga" target="_blank" rel="noopener"><i class="ti ti-download"></i> Probar descarga</a>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, computed, watch } from 'vue'
import { appPublicarService, TROZO } from '@/services/appPublicar.service.js'

const props = defineProps({ versionActual: { type: Object, default: null } })
const emit = defineEmits(['publicado'])

const archivoRef = ref(null)
const archivo = ref(null)
const f = reactive({ versionName: '', versionCode: null, notas: '', obligatoria: false })
const subiendo = ref(false), progreso = ref(0), msg = ref(''), esError = ref(false), hecho = ref(false), urlDescarga = ref('')

const mb = n => (n ? (n / 1048576).toFixed(1) + ' MB' : '—')
const palabras = computed(() => (f.notas.trim() ? f.notas.trim().split(/\s+/).length : 0))
const puede = computed(() => !!archivo.value && /^\d+(\.\d+){1,3}$/.test(f.versionName) && f.versionCode > 0 && !subiendo.value)

// Sugiere el siguiente código al conocer el publicado
watch(() => props.versionActual?.versionCode, c => { if (c && !f.versionCode) f.versionCode = Number(c) + 1 }, { immediate: true })

function elegir(e) {
  archivo.value = e.target.files?.[0] || null
  hecho.value = false; msg.value = ''; progreso.value = 0
  // Si el nombre trae la versión (kiosko_SIAG_2.3.7.apk) se llena sola
  const m = archivo.value?.name.match(/(\d+\.\d+(?:\.\d+){0,2})/)
  if (m && !f.versionName) f.versionName = m[1]
}

const unId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)

async function subirTrozo(args, intentos = 4) {
  for (let i = 1; ; i++) {
    try { return await appPublicarService.trozo(args) }
    catch (e) {
      const st = e?.response?.status
      if (i >= intentos || (st && st >= 400 && st < 500 && st !== 429 && st !== 408)) throw e
      await new Promise(r => setTimeout(r, 800 * i))
    }
  }
}

async function publicar() {
  if (!puede.value) return
  if (!confirm(`¿Publicar la versión ${f.versionName} (código ${f.versionCode})? Los teléfonos empezarán a recibir la actualización.`)) return
  subiendo.value = true; hecho.value = false; esError.value = false; progreso.value = 0; msg.value = 'Subiendo el APK…'
  const total = archivo.value.size, id = unId()
  const n = Math.ceil(total / TROZO)
  try {
    for (let i = 0; i < n; i++) {
      const blob = archivo.value.slice(i * TROZO, Math.min(total, (i + 1) * TROZO))
      await subirTrozo({ uploadId: id, index: i, total, blob })
      progreso.value = Math.round(((i + 1) / n) * 100)
      msg.value = `Subiendo el APK… ${progreso.value}%`
    }
    msg.value = 'Validando y publicando…'
    const r = await appPublicarService.finalizar({
      upload_id: id, total_bytes: total, versionName: f.versionName, versionCode: f.versionCode,
      notas: f.notas, obligatoria: f.obligatoria,
    })
    urlDescarga.value = r.url_descarga
    hecho.value = true
    msg.value = `Listo: la versión ${r.versionName} ya está publicada (${mb(r.tamano)}).`
    emit('publicado')
  } catch (e) {
    esError.value = true
    msg.value = e?.response?.data?.message || 'No se pudo subir el APK. Revisa tu conexión e inténtalo de nuevo.'
  } finally { subiendo.value = false }
}
</script>

<style scoped>
.sec { background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 12px; overflow: hidden; }
.sec-hdr { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--bdr); font-size: 13px; font-weight: 600; color: var(--tx0); }
.sec-hdr i { color: var(--acc); }
.pad { padding: 16px; }
.ayuda { margin: 0 0 12px; font-size: 12.5px; color: var(--tx2); line-height: 1.5; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.full { grid-column: 1 / -1; }
.campo { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--tx2); }
.campo input, .campo textarea { background: var(--bg2); color: var(--tx0); border: 0.5px solid var(--bdr2); border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit; }
.campo small { color: var(--tx3); font-size: 11px; }
.chk { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: var(--tx1); }
.barra { height: 8px; background: var(--bg3); border-radius: 6px; overflow: hidden; margin-top: 14px; }
.barra i { display: block; height: 100%; background: var(--acc); transition: width .2s; }
.msg { margin: 10px 0 0; font-size: 12.5px; color: var(--tx1); } .msg.err { color: var(--red); } .msg.ok { color: var(--grn); }
.acc { display: flex; gap: 10px; align-items: center; margin-top: 14px; }
.btn-pri { display: inline-flex; align-items: center; gap: 6px; padding: 9px 16px; border-radius: 9px; border: none; background: var(--acc); color: #fff; font-size: 13px; cursor: pointer; font-family: inherit; }
.btn-pri:disabled { opacity: .45; cursor: default; }
.btn-sm { display: inline-flex; align-items: center; gap: 5px; padding: 8px 12px; border-radius: 8px; border: 0.5px solid var(--bdr2); color: var(--tx1); font-size: 12px; text-decoration: none; }
.spin { animation: giro 1s linear infinite; } @keyframes giro { to { transform: rotate(360deg); } }
@media (max-width: 640px) { .grid { grid-template-columns: 1fr; } }
</style>
