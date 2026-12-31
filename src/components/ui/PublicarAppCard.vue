<template>
  <div class="sec">
    <div class="sec-hdr">
      <i class="ti ti-cloud-upload"></i><span>Publicar versión nueva de la app</span>
      <span v-if="versionActual?.publicada" class="hdr-ver">Publicada hoy: v{{ versionActual.versionName }} · código {{ versionActual.versionCode }}</span>
    </div>

    <div class="pad">
      <!-- Zona para soltar el APK -->
      <div
        class="drop"
        :class="{ over: arrastrando, lleno: !!archivo, bloqueado: subiendo }"
        @dragenter.prevent="arrastrando = !subiendo"
        @dragover.prevent="arrastrando = !subiendo"
        @dragleave.prevent="arrastrando = false"
        @drop.prevent="soltar"
        @click="!archivo && !subiendo && archivoRef?.click()"
      >
        <input ref="archivoRef" type="file" accept=".apk,application/vnd.android.package-archive" hidden @change="elegir" />

        <template v-if="!archivo">
          <div class="drop-ico"><i class="ti ti-package"></i></div>
          <p class="drop-t">Arrastra aquí el APK</p>
          <p class="drop-s">o <button type="button" class="link" @click.stop="archivoRef?.click()">elige el archivo</button> de tu computadora</p>
        </template>

        <template v-else>
          <div class="arch">
            <div class="arch-ico"><i class="ti ti-brand-android"></i></div>
            <div class="arch-info">
              <b>{{ archivo.name }}</b>
              <span>{{ mb(archivo.size) }} · se sube en {{ trozos }} partes</span>
            </div>
            <button v-if="!subiendo" type="button" class="arch-x" title="Quitar" @click.stop="quitar"><i class="ti ti-x"></i></button>
          </div>
        </template>
      </div>
      <p v-if="errArchivo" class="msg err">{{ errArchivo }}</p>

      <!-- Datos de la versión -->
      <div class="grid">
        <label class="campo">
          <span><i class="ti ti-tag"></i> Versión</span>
          <input v-model.trim="f.versionName" placeholder="2.3.7" :disabled="subiendo" />
        </label>
        <label class="campo">
          <span><i class="ti ti-hash"></i> Código de versión</span>
          <input v-model.number="f.versionCode" type="number" min="1" placeholder="237" :disabled="subiendo" @input="codigoManual = true" />
          <small :class="{ mal: codigoBajo }">
            {{ versionActual?.publicada ? `Debe ser mayor a ${versionActual.versionCode}` : 'Aún no hay versión publicada' }}
          </small>
        </label>
        <label class="campo full">
          <span><i class="ti ti-notes"></i> Qué cambió</span>
          <textarea v-model="f.notas" rows="2" maxlength="400" placeholder="Ej.: Checa sin internet; los registros se envían después." :disabled="subiendo"></textarea>
          <small :class="{ mal: palabras > 20 }">{{ palabras }} / 20 palabras recomendadas</small>
        </label>
      </div>

      <label class="switch" :class="{ on: f.obligatoria }">
        <input type="checkbox" v-model="f.obligatoria" :disabled="subiendo" hidden />
        <span class="sw"><i></i></span>
        <span class="sw-t">
          <b>Actualización obligatoria</b>
          <em>Los teléfonos no podrán seguir usando la app sin actualizar.</em>
        </span>
      </label>

      <!-- Progreso -->
      <div v-if="subiendo || progreso > 0" class="prog">
        <div class="prog-top">
          <span>{{ fase }}</span>
          <b>{{ progreso }}%</b>
        </div>
        <div class="barra"><i :style="{ width: progreso + '%' }" :class="{ fin: hecho }"></i></div>
        <div class="prog-sub" v-if="subiendo && velocidad">{{ mb(subidos) }} de {{ mb(archivo?.size) }} · {{ velocidad }}</div>
      </div>

      <p v-if="msg" class="msg" :class="{ err: esError, ok: !esError && hecho }">
        <i class="ti" :class="esError ? 'ti-alert-circle' : hecho ? 'ti-circle-check' : 'ti-info-circle'"></i> {{ msg }}
      </p>

      <div class="acc">
        <button class="btn-pri" :disabled="!puede" @click="publicar">
          <i class="ti" :class="subiendo ? 'ti-loader-2 spin' : 'ti-rocket'"></i> {{ subiendo ? 'Publicando…' : 'Subir y publicar' }}
        </button>
        <a v-if="hecho" class="btn-sec" :href="urlDescarga" target="_blank" rel="noopener"><i class="ti ti-download"></i> Probar descarga</a>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, computed, watch } from 'vue'
import { appPublicarService, TROZO } from '@/services/appPublicar.service.js'
import { useDialog } from '@/composables/useDialog.js'

const dialog = useDialog()

const props = defineProps({ versionActual: { type: Object, default: null } })
const emit = defineEmits(['publicado'])

const archivoRef = ref(null)
const archivo = ref(null)
const f = reactive({ versionName: '', versionCode: null, notas: '', obligatoria: false })
const codigoManual = ref(false)
const arrastrando = ref(false)
const subiendo = ref(false), progreso = ref(0), subidos = ref(0), velocidad = ref('')
const fase = ref(''), msg = ref(''), esError = ref(false), hecho = ref(false), urlDescarga = ref(''), errArchivo = ref('')

const mb = n => (n ? (n / 1048576).toFixed(1) + ' MB' : '—')
const trozos = computed(() => (archivo.value ? Math.ceil(archivo.value.size / TROZO) : 0))
const palabras = computed(() => (f.notas.trim() ? f.notas.trim().split(/\s+/).length : 0))
const codigoBajo = computed(() => props.versionActual?.publicada && f.versionCode > 0 && f.versionCode <= Number(props.versionActual.versionCode))
const puede = computed(() =>
  !!archivo.value && /^\d+(\.\d+){1,3}$/.test(f.versionName) && f.versionCode > 0 && !codigoBajo.value && !subiendo.value)

// 2.3.7 → 237 (la costumbre del proyecto), salvo que el código se escriba a mano
watch(() => f.versionName, v => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v)
  if (m && !codigoManual.value) f.versionCode = Number(m[1]) * 100 + Number(m[2]) * 10 + Number(m[3])
})

function aceptar(file) {
  errArchivo.value = ''
  if (!file) return
  if (!/\.apk$/i.test(file.name)) { errArchivo.value = 'Debe ser un archivo .apk'; return }
  if (file.size < 1024 * 1024) { errArchivo.value = 'El archivo es demasiado pequeño para ser el APK de la app'; return }
  archivo.value = file
  hecho.value = false; msg.value = ''; progreso.value = 0
  // kiosko_SIAG_2.3.7.apk → llena la versión
  const m = file.name.match(/(\d+\.\d+\.\d+)/)
  if (m && !f.versionName) f.versionName = m[1]
}
const elegir = e => { aceptar(e.target.files?.[0]); e.target.value = '' }
function soltar(e) { arrastrando.value = false; if (!subiendo.value) aceptar(e.dataTransfer?.files?.[0]) }
function quitar() { archivo.value = null; progreso.value = 0; msg.value = ''; hecho.value = false }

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
  const ok = await dialog.confirmar({
    titulo: `Publicar la versión ${f.versionName}`,
    mensaje: `Código ${f.versionCode}${f.obligatoria ? ' · actualización OBLIGATORIA' : ''}.\nLos teléfonos empezarán a recibir la actualización.`,
    tipo: f.obligatoria ? 'aviso' : 'info', confirmText: 'Publicar', cancelText: 'Cancelar',
  })
  if (!ok) return
  subiendo.value = true; hecho.value = false; esError.value = false; progreso.value = 0; subidos.value = 0; velocidad.value = ''
  msg.value = ''; fase.value = 'Subiendo el APK…'
  const total = archivo.value.size, id = unId(), n = trozos.value
  const t0 = Date.now()
  try {
    for (let i = 0; i < n; i++) {
      const blob = archivo.value.slice(i * TROZO, Math.min(total, (i + 1) * TROZO))
      await subirTrozo({ uploadId: id, index: i, total, blob })
      subidos.value = Math.min(total, (i + 1) * TROZO)
      progreso.value = Math.min(99, Math.round((subidos.value / total) * 100))
      const seg = (Date.now() - t0) / 1000
      if (seg > 1) velocidad.value = (subidos.value / 1048576 / seg).toFixed(1) + ' MB/s'
    }
    fase.value = 'Validando y publicando…'
    const r = await appPublicarService.finalizar({
      upload_id: id, total_bytes: total, versionName: f.versionName, versionCode: f.versionCode,
      notas: f.notas, obligatoria: f.obligatoria,
    })
    progreso.value = 100; fase.value = 'Publicado'
    urlDescarga.value = r.url_descarga
    hecho.value = true
    msg.value = `La versión ${r.versionName} ya está publicada (${mb(r.tamano)}). Los teléfonos la verán al abrir la app.`
    emit('publicado')
  } catch (e) {
    esError.value = true; fase.value = 'Se detuvo la subida'
    msg.value = e?.response?.data?.message || 'No se pudo subir el APK. Revisa tu conexión e inténtalo de nuevo.'
  } finally { subiendo.value = false }
}
</script>

<style scoped>
.sec { background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 12px; overflow: hidden; }
.sec-hdr { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--bdr); font-size: 13px; font-weight: 600; color: var(--tx0); }
.sec-hdr > i { color: var(--acc); font-size: 16px; }
.hdr-ver { margin-left: auto; font-size: 11.5px; font-weight: 400; color: var(--tx3); }
.pad { padding: 16px; display: flex; flex-direction: column; gap: 14px; }

/* Zona de arrastre */
.drop { border: 1.5px dashed var(--bdr2); border-radius: 14px; background: var(--bg2); padding: 26px 16px; text-align: center; cursor: pointer; transition: border-color .15s, background .15s, transform .15s; }
.drop:hover { border-color: var(--acc); }
.drop.over { border-color: var(--acc); background: var(--acc-dim); transform: scale(1.01); }
.drop.lleno { cursor: default; padding: 14px; border-style: solid; border-color: var(--bdr); }
.drop.bloqueado { opacity: .85; cursor: default; }
.drop-ico { width: 54px; height: 54px; margin: 0 auto 10px; border-radius: 16px; background: var(--acc-dim); color: var(--acc); display: flex; align-items: center; justify-content: center; font-size: 28px; }
.drop-t { margin: 0; font-size: 14px; font-weight: 600; color: var(--tx0); }
.drop-s { margin: 4px 0 0; font-size: 12.5px; color: var(--tx3); }
.link { background: none; border: none; padding: 0; color: var(--acc); cursor: pointer; font: inherit; text-decoration: underline; }
.arch { display: flex; align-items: center; gap: 12px; text-align: left; }
.arch-ico { width: 44px; height: 44px; border-radius: 12px; background: rgba(34,197,94,.14); color: var(--grn); display: flex; align-items: center; justify-content: center; font-size: 24px; flex-shrink: 0; }
.arch-info { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.arch-info b { font-size: 13.5px; color: var(--tx0); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.arch-info span { font-size: 12px; color: var(--tx3); }
.arch-x { width: 28px; height: 28px; border-radius: 8px; border: 0.5px solid var(--bdr2); background: var(--bg1); color: var(--tx2); cursor: pointer; }
.arch-x:hover { color: var(--red); border-color: var(--red); }

/* Campos */
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.full { grid-column: 1 / -1; }
.campo { display: flex; flex-direction: column; gap: 5px; }
.campo > span { font-size: 12px; color: var(--tx2); display: flex; align-items: center; gap: 5px; }
.campo input, .campo textarea { background: var(--bg2); color: var(--tx0); border: 0.5px solid var(--bdr2); border-radius: 9px; padding: 9px 11px; font-size: 13px; font-family: inherit; transition: border-color .15s; }
.campo input:focus, .campo textarea:focus { outline: none; border-color: var(--acc); }
.campo textarea { resize: vertical; }
.campo small { font-size: 11px; color: var(--tx3); } .campo small.mal { color: var(--red); }

/* Interruptor */
.switch { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 0.5px solid var(--bdr); border-radius: 10px; background: var(--bg2); cursor: pointer; }
.sw { width: 36px; height: 20px; border-radius: 12px; background: var(--bg3); position: relative; flex-shrink: 0; transition: background .15s; }
.sw i { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .15s; }
.switch.on .sw { background: var(--acc); } .switch.on .sw i { transform: translateX(16px); }
.sw-t { display: flex; flex-direction: column; }
.sw-t b { font-size: 12.5px; color: var(--tx0); font-weight: 500; } .sw-t em { font-style: normal; font-size: 11.5px; color: var(--tx3); }

/* Progreso */
.prog { display: flex; flex-direction: column; gap: 6px; }
.prog-top { display: flex; justify-content: space-between; font-size: 12.5px; color: var(--tx1); } .prog-top b { color: var(--tx0); }
.barra { height: 10px; background: var(--bg3); border-radius: 8px; overflow: hidden; }
.barra i { display: block; height: 100%; background: linear-gradient(90deg, var(--acc), #6ea8ff); border-radius: 8px; transition: width .25s; }
.barra i.fin { background: var(--grn); }
.prog-sub { font-size: 11.5px; color: var(--tx3); }

.msg { margin: 0; font-size: 12.5px; color: var(--tx1); display: flex; gap: 6px; align-items: flex-start; }
.msg.err { color: var(--red); } .msg.ok { color: var(--grn); }

.acc { display: flex; gap: 10px; align-items: center; }
.btn-pri { display: inline-flex; align-items: center; gap: 7px; padding: 10px 18px; border-radius: 10px; border: none; background: var(--acc); color: #fff; font-size: 13px; font-weight: 500; cursor: pointer; font-family: inherit; transition: filter .15s; }
.btn-pri:hover:not(:disabled) { filter: brightness(1.1); } .btn-pri:disabled { opacity: .4; cursor: default; }
.btn-sec { display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 10px; border: 0.5px solid var(--bdr2); color: var(--tx1); font-size: 12.5px; text-decoration: none; }
.btn-sec:hover { background: var(--bg3); }
.spin { animation: giro 1s linear infinite; } @keyframes giro { to { transform: rotate(360deg); } }
@media (max-width: 640px) { .grid { grid-template-columns: 1fr; } .hdr-ver { display: none; } }
</style>
