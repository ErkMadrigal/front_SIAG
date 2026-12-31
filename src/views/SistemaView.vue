<template>
  <div class="sv">
    <div class="view-header">
      <div>
        <h1 class="view-title">Sistema</h1>
        <p class="view-sub">Versión de la app publicada y tareas programadas (crons). Se actualiza sola cada 30 segundos.</p>
      </div>
      <div class="hdr-r">
        <span v-if="est" class="muted-txt"><i class="ti ti-clock"></i> Hora del servidor: {{ hora(est.hora_servidor) }}</span>
        <button class="btn-sm" @click="cargar" title="Recargar"><i class="ti ti-refresh" :class="{ spin: cargando }"></i></button>
      </div>
    </div>

    <p v-if="error" class="aviso"><i class="ti ti-alert-triangle"></i> {{ error }}</p>

    <!-- Resultado de la última ejecución manual -->
    <div v-if="resultado" class="res" :class="resultado.ok ? 'res-ok' : 'res-bad'">
      <div class="res-top">
        <b><i class="ti" :class="resultado.ok ? 'ti-circle-check' : 'ti-alert-circle'"></i> {{ resultado.nombre }}: {{ resultado.mensaje }}</b>
        <button class="btn-sm" @click="resultado = null"><i class="ti ti-x"></i></button>
      </div>
      <pre v-if="resultado.detalle" class="res-det">{{ resultado.detalle }}</pre>
    </div>

    <!-- VERSIÓN DE LA APP -->
    <div class="sec">
      <div class="sec-hdr"><i class="ti ti-device-mobile"></i><span>Versión de la app publicada</span></div>
      <div v-if="!est" class="pad muted-txt">Cargando…</div>
      <div v-else-if="!est.version.publicada" class="pad"><span class="pill bad">Sin versión publicada</span> <span class="muted-txt">{{ est.version.error || 'No existe public/app/version.json' }}</span></div>
      <div v-else class="ver">
        <div class="ver-big">
          <span class="ver-n">v{{ est.version.versionName }}</span>
          <span class="ver-c">código {{ est.version.versionCode }}</span>
        </div>
        <div class="ver-info">
          <div class="chips">
            <span class="pill" :class="est.version.apk_disponible === true ? 'ok' : est.version.apk_disponible === false ? 'bad' : 'mute'">
              <i class="ti" :class="est.version.apk_disponible === true ? 'ti-circle-check' : est.version.apk_disponible === false ? 'ti-alert-circle' : 'ti-help'"></i>
              {{ est.version.apk_disponible === true ? 'APK descargable' : est.version.apk_disponible === false ? 'El APK no se encuentra (404)' : 'No se pudo verificar el APK' }}
            </span>
            <span class="pill mute">{{ mb(est.version.tamano) }}</span>
            <span class="pill" :class="est.version.obligatoria ? 'warn' : 'mute'">{{ est.version.obligatoria ? 'Obligatoria' : 'Opcional' }}</span>
          </div>
          <p class="muted-txt">Publicada en el servidor: {{ hora(est.version.actualizado_en) }}</p>
          <p class="notas" v-if="est.version.notas">{{ est.version.notas }}</p>
          <a v-if="est.version.apk_url" :href="est.version.apk_url" target="_blank" rel="noopener" class="btn-sm"><i class="ti ti-download"></i> Probar descarga</a>
        </div>
      </div>
    </div>

    <!-- PUBLICAR UNA VERSIÓN NUEVA (solo administradores) -->
    <PublicarAppCard v-if="auth.esAdmin" :version-actual="est?.version" @publicado="cargar" />

    <!-- TAREAS PROGRAMADAS -->
    <div class="sec">
      <div class="sec-hdr"><i class="ti ti-clock-play"></i><span>Tareas programadas (crons)</span></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Tarea</th><th>Programación</th><th>Última ejecución</th><th>Próxima ejecución</th><th style="text-align:center">Estado</th><th style="text-align:center">Acción</th></tr>
          </thead>
          <tbody>
            <tr v-if="!est"><td colspan="6" class="empty-row">Cargando…</td></tr>
            <tr v-for="t in est?.tareas" :key="t.clave">
              <td><div class="strong">{{ t.nombre }}</div><div class="sub">{{ t.detalle }}</div></td>
              <td>{{ t.programacion }}</td>
              <td>
                <template v-if="t.ultima">
                  <div class="strong">{{ hace(t.ultima.hace_min) }}</div>
                  <div class="sub">{{ hora(t.ultima.fecha) }} · {{ t.ultima.detalle }}</div>
                </template>
                <span v-else class="muted-txt">Aún no se ha ejecutado</span>
              </td>
              <td>
                <template v-if="t.proxima">
                  <div class="strong">{{ enMin(t.proxima_en_min) }}</div>
                  <div class="sub">{{ hora(t.proxima) }}</div>
                </template>
                <span v-else class="muted-txt">—</span>
              </td>
              <td style="text-align:center">
                <span class="pill" :class="clase(t.estado)">{{ etiqueta(t.estado) }}</span>
              </td>
              <td style="text-align:center">
                <button class="btn-run" :disabled="!!corriendo" @click="ejecutar(t)" :title="'Ejecutar ahora: ' + t.nombre">
                  <i class="ti" :class="corriendo === t.clave ? 'ti-loader-2 spin' : 'ti-player-play'"></i>
                  {{ corriendo === t.clave ? 'Ejecutando…' : 'Ejecutar ahora' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="ayuda">
        La programación real vive en el cPanel del servidor del backend (Cron Jobs); aquí se muestra cuándo corrió por última vez y cuándo le toca.
        Si una tarea aparece <b>atrasada</b> o <b>sin ejecutar</b>, revisa que el cron exista en cPanel y que la clave del comando coincida con <code>CRON_KEY</code> del <code>.env</code>.
        Las horas se muestran en horario de México.
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { sistemaService } from '@/services/sistema.service.js'
import { useDialog } from '@/composables/useDialog.js'
import PublicarAppCard from '@/components/ui/PublicarAppCard.vue'
import { useAuthStore } from '@/stores/auth.js'


const auth = useAuthStore()
const dialog = useDialog()
const est = ref(null)
const error = ref('')
const cargando = ref(false)
const corriendo = ref('')      // clave de la tarea que se está ejecutando
const resultado = ref(null)    // { nombre, ok, mensaje, detalle }
let timer = null

// Las que mandan datos a Grupo SS piden confirmación antes de correr
const CONFIRMA = {
  enviar_checadas: 'Esto manda las checadas pendientes a Grupo SS. ¿Ejecutar ahora?',
  enviar_checadas_diario: 'Esto manda a Grupo SS la entrada y salida de las sesiones de trabajo ya cerradas. ¿Ejecutar ahora?',
}
// Opciones por defecto de la ejecución manual (el cron usa las suyas)
const OPCIONES = {
  biometricos_sync: { horas: 6 },   // lectura corta para no saturar el hosting
}

async function ejecutar(t) {
  if (corriendo.value) return
  if (CONFIRMA[t.clave] && !(await dialog.confirmar({ titulo: t.nombre || 'Ejecutar tarea', mensaje: CONFIRMA[t.clave], tipo: 'aviso', confirmText: 'Ejecutar' }))) return
  corriendo.value = t.clave
  resultado.value = null
  try {
    const r = await sistemaService.ejecutar(t.clave, OPCIONES[t.clave] || {})
    resultado.value = { nombre: t.nombre, ok: r.status === 'ok', mensaje: r.message || 'Ejecutada', detalle: JSON.stringify(r.data?.resultado ?? {}, null, 2) }
  } catch (e) {
    const d = e?.response?.data
    const sinRespuesta = !e?.response
    resultado.value = {
      nombre: t.nombre, ok: false,
      mensaje: d?.message || (sinRespuesta ? 'El servidor no respondió a tiempo (si el hosting cortó la petición, revisa en unos minutos si corrió)' : 'No se pudo ejecutar'),
      detalle: d?.data?.resultado ? JSON.stringify(d.data.resultado, null, 2) : '',
    }
  } finally {
    corriendo.value = ''
    cargar()   // refresca "última ejecución"
  }
}

async function cargar() {
  cargando.value = true
  try { est.value = await sistemaService.estado(); error.value = '' }
  catch (e) { error.value = e?.response?.data?.message || 'No se pudo cargar el estado del sistema' }
  finally { cargando.value = false }
}

function hora(f) {
  if (!f) return '—'
  return new Date(String(f).replace(' ', 'T')).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
}
function mb(b) { return b ? (b / 1048576).toFixed(1) + ' MB' : 'Sin tamaño' }
function hace(min) {
  if (min < 1) return 'Hace menos de 1 min'
  if (min < 60) return `Hace ${min} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `Hace ${h} h ${min % 60} min` : `Hace ${Math.floor(h / 24)} d`
}
function enMin(min) {
  if (min === null || min === undefined) return '—'
  if (min <= 1) return 'En menos de 1 min'
  if (min < 60) return `En ${min} min`
  const h = Math.floor(min / 60)
  return `En ${h} h ${min % 60} min`
}
const clase = e => ({ ok: 'ok', atrasado: 'warn', error: 'bad', nunca: 'mute' }[e] || 'mute')
const etiqueta = e => ({ ok: 'Al corriente', atrasado: 'Atrasada', error: 'Con error', nunca: 'Sin ejecutar' }[e] || e)

onMounted(() => { cargar(); timer = setInterval(cargar, 30000) })
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.sv { display: flex; flex-direction: column; gap: 14px; }
.view-header { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; justify-content: space-between; }
.view-title { font-size: 20px; font-weight: 600; color: var(--tx0); margin: 0; }
.view-sub { font-size: 12px; color: var(--tx2); margin: 2px 0 0; max-width: 560px; }
.hdr-r { display: flex; align-items: center; gap: 10px; }
.sec { background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 12px; overflow: hidden; }
.sec-hdr { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 0.5px solid var(--bdr); font-size: 13px; font-weight: 600; color: var(--tx0); }
.pad { padding: 16px; }
.ver { display: flex; gap: 22px; padding: 18px 16px; flex-wrap: wrap; align-items: center; }
.ver-big { display: flex; flex-direction: column; min-width: 140px; }
.ver-n { font-size: 34px; font-weight: 700; color: var(--acc); line-height: 1.1; }
.ver-c { font-size: 12px; color: var(--tx2); }
.ver-info { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 240px; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.notas { margin: 0; font-size: 13px; color: var(--tx1); line-height: 1.5; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; padding: 10px 14px; font-size: 11px; color: var(--tx3); font-weight: 500; border-bottom: 0.5px solid var(--bdr); }
td { padding: 11px 14px; color: var(--tx1); border-bottom: 0.5px solid var(--bdr); vertical-align: top; }
.strong { color: var(--tx0); font-weight: 500; } .sub { font-size: 11px; color: var(--tx3); margin-top: 2px; }
.empty-row { text-align: center; color: var(--tx3); padding: 30px; }
.pill { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 500; padding: 3px 10px; border-radius: 20px; }
.pill.ok { background: var(--grn-dim); color: var(--grn); } .pill.warn { background: var(--amb-dim); color: var(--amb); }
.pill.bad { background: var(--red-dim); color: var(--red); } .pill.mute { background: var(--bg3); color: var(--tx2); }
.btn-sm { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 8px; border: 0.5px solid var(--bdr2); background: transparent; font-size: 12px; color: var(--tx1); cursor: pointer; text-decoration: none; font-family: inherit; width: fit-content; }
.btn-sm:hover { background: var(--bg3); color: var(--tx0); }
.muted-txt { font-size: 12px; color: var(--tx3); margin: 0; }
.aviso { color: var(--amb); font-size: 12px; margin: 0; }
.ayuda { padding: 12px 16px; font-size: 12px; line-height: 1.55; color: var(--tx2); border-top: 0.5px solid var(--bdr); margin: 0; }
.ayuda code { background: var(--bg2); padding: 1px 5px; border-radius: 4px; color: var(--tx1); }
.btn-run { display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px; border-radius: 8px; border: 0.5px solid var(--acc); background: transparent; color: var(--acc); font-size: 12px; font-weight: 500; cursor: pointer; font-family: inherit; white-space: nowrap; }
.btn-run:hover:not(:disabled) { background: var(--acc); color: #fff; }
.btn-run:disabled { opacity: .45; cursor: not-allowed; }
.res { border-radius: 12px; padding: 12px 16px; border: 0.5px solid var(--bdr); font-size: 13px; }
.res-ok { background: var(--grn-dim); color: var(--grn); } .res-bad { background: var(--red-dim); color: var(--red); }
.res-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.res-det { margin: 8px 0 0; padding: 10px; background: var(--bg2); color: var(--tx1); border-radius: 8px; font-size: 11px; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
.spin { animation: sv-spin .8s linear infinite; } @keyframes sv-spin { to { transform: rotate(360deg); } }
</style>
