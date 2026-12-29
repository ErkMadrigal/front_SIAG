<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { gssSedesService as svc } from '@/services/gssSedes.service'

// ── Estado general ─────────────────────────────────────────────
const estado = ref({ configurado: true, columnas_nombre: true, activos: 0, vinculados: 0, pendientes: 0, sin_coordenadas: 0 })
const zonas = ref([])

// ── Lista izquierda: nuestros servicios ────────────────────────
const servicios = ref([])
const cargando = ref(false)
const error = ref('')
const modo = ref('pendientes')            // pendientes | vinculados | todos
const busqueda = ref('')
const zonaSel = ref('')
const seleccionado = ref(null)            // servicio elegido (click) o arrastrado
const arrastrando = ref(null)

// ── Lista derecha: sedes de Grupo SS ───────────────────────────
const qSede = ref('')
const sedes = ref([])
const buscando = ref(false)
const errSedes = ref('')
const buscoAlgo = ref(false)
const sobre = ref(null)                   // id de la sede sobre la que se está arrastrando

// ── Mensajes y confirmación ────────────────────────────────────
const toast = ref(null)
let toastT = null
const confirmar = ref(null)               // { servicio, sede, dist, avisos: [] }
const trabajando = ref(null)              // id del servicio que se está vinculando

function avisar(tipo, texto) {
  toast.value = { tipo, texto }
  clearTimeout(toastT)
  toastT = setTimeout(() => { toast.value = null }, tipo === 'bad' ? 8000 : 4500)
}

// ── Carga ──────────────────────────────────────────────────────
async function cargarEstado() {
  try { estado.value = await svc.estado() } catch (e) { error.value = e?.response?.data?.message || 'No se pudo consultar el estado' }
}
async function cargarServicios() {
  cargando.value = true; error.value = ''
  try {
    servicios.value = await svc.servicios({ modo: modo.value, q: busqueda.value.trim(), zona: zonaSel.value || undefined })
  } catch (e) { error.value = e?.response?.data?.message || 'No se pudieron cargar los servicios' }
  finally { cargando.value = false }
}
async function refrescarTodo() { await Promise.all([cargarEstado(), cargarServicios()]); if (qSede.value.trim().length >= 3) buscarSedes() }

let tBus = null
watch(busqueda, () => { clearTimeout(tBus); tBus = setTimeout(cargarServicios, 350) })
watch([modo, zonaSel], cargarServicios)

// Búsqueda de sedes (mínimo 3 caracteres, con espera para no pasar el límite de consultas)
let tSede = null
watch(qSede, v => {
  clearTimeout(tSede)
  if (v.trim().length < 3) { sedes.value = []; buscoAlgo.value = false; errSedes.value = ''; return }
  tSede = setTimeout(buscarSedes, 500)
})
async function buscarSedes() {
  const q = qSede.value.trim()
  if (q.length < 3) return
  buscando.value = true; errSedes.value = ''
  try { sedes.value = await svc.sedes(q); buscoAlgo.value = true }
  catch (e) { sedes.value = []; errSedes.value = e?.response?.data?.message || 'No se pudo consultar Grupo SS' }
  finally { buscando.value = false }
}

// Completa código y nombre de sede en los ya vinculados que no lo tienen (se hace una vez al abrir "Vinculados")
let completando = false
let completadoYa = false          // una sola vez por visita: si alguna sede no se encuentra, no se insiste
async function completarNombres() {
  if (completando || completadoYa || !estado.value.columnas_nombre) return
  if (!servicios.value.some(s => s.site_id && !s.site_code)) return
  completando = true; completadoYa = true
  try {
    for (let i = 0; i < 6; i++) {
      const r = await svc.completar()
      if (r.error || !r.completados || !r.pendientes) break
    }
    await cargarServicios()
  } catch { /* se queda mostrando el id */ }
  finally { completando = false }
}
watch([modo, servicios], () => { if (modo.value !== 'pendientes') completarNombres() })

// ── Lista izquierda agrupada por zona ──────────────────────────
const grupos = computed(() => {
  const m = new Map()
  for (const s of servicios.value) {
    const z = s.zona || 'Sin zona'
    if (!m.has(z)) m.set(z, [])
    m.get(z).push(s)
  }
  return [...m.entries()].map(([zona, items]) => ({ zona, items }))
})

const pctVinc = computed(() => estado.value.activos ? Math.round(estado.value.vinculados * 100 / estado.value.activos) : 0)

// ── Distancia servicio ↔ sede (para ayudar a no ligar mal) ─────
function km(la1, lo1, la2, lo2) {
  const r = 6371, rad = Math.PI / 180
  const dLa = (la2 - la1) * rad, dLo = (lo2 - lo1) * rad
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dLo / 2) ** 2
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)))
}
function distancia(serv, sede) {
  if (!serv || serv.latitud == null || serv.longitud == null) return null
  const pts = sede.coordinates || []
  if (!pts.length) return null
  let best = null
  for (const p of pts) { const d = km(serv.latitud, serv.longitud, p.latitude, p.longitude); if (best === null || d < best) best = d }
  return best
}
const fmtDist = d => d == null ? '' : d < 1 ? `${Math.round(d * 1000)} m` : d < 100 ? `${d.toFixed(1)} km` : `${Math.round(d)} km`
const claseDist = d => d == null ? 'mute' : d <= 0.5 ? 'ok' : d <= 2 ? 'warn' : 'off'

const activo = computed(() => arrastrando.value || seleccionado.value)
function chipDist(sede) { const d = distancia(activo.value, sede); return d == null ? null : { txt: fmtDist(d), cls: claseDist(d) } }

// ── Arrastrar y soltar ─────────────────────────────────────────
function onDragStart(e, s) {
  arrastrando.value = s
  seleccionado.value = s
  e.dataTransfer.effectAllowed = 'link'
  e.dataTransfer.setData('text/plain', String(s.id))
  if (qSede.value.trim().length < 3) { qSede.value = nombreBusqueda(s) }   // sugiere la búsqueda con el nombre del servicio
}
function onDragEnd() { arrastrando.value = null; sobre.value = null }
function onDragOver(e, sede) { if (!arrastrando.value) return; e.preventDefault(); e.dataTransfer.dropEffect = 'link'; sobre.value = sede.id }
function onDragLeave(sede) { if (sobre.value === sede.id) sobre.value = null }
function onDrop(e, sede) {
  e.preventDefault()
  const s = arrastrando.value
  sobre.value = null; arrastrando.value = null
  if (s) pedirVinculo(s, sede)
}

// Nombre del servicio listo para buscar en GSS (sin dobles espacios, hasta ~60 caracteres)
function nombreBusqueda(s) { return (s.servicio || '').replace(/\s+/g, ' ').trim().slice(0, 60) }
function buscarParecidas(s) { seleccionado.value = s; qSede.value = nombreBusqueda(s); buscarSedes() }
function elegir(s) { seleccionado.value = seleccionado.value?.id === s.id ? null : s }

function pedirVinculo(s, sede) {
  const d = distancia(s, sede)
  const avisos = []
  if (s.site_id && s.site_id !== sede.id) avisos.push(`Este servicio ya está vinculado a ${s.site_code || 'otra sede'}${s.site_nombre ? ' · ' + s.site_nombre : ''}. Se cambiará a la nueva.`)
  if (d != null && d > 2) avisos.push(`La sede queda a ${fmtDist(d)} de las coordenadas del servicio. Revisa que sea la correcta.`)
  if (s.latitud == null) avisos.push('El servicio no tiene coordenadas: se vincula, pero no se manda ningún punto a Grupo SS.')
  if ((sede.servicios || []).some(x => x.id !== s.id)) avisos.push(`Esa sede ya tiene ${(sede.servicios || []).filter(x => x.id !== s.id).length} servicio(s) vinculado(s).`)
  // Si todo se ve normal, se vincula directo; con avisos de distancia o cambio de sede se pide confirmación
  const graves = (d != null && d > 2) || (s.site_id && s.site_id !== sede.id)
  if (graves) confirmar.value = { servicio: s, sede, dist: d, avisos }
  else vincular(s, sede)
}

async function vincular(s, sede) {
  confirmar.value = null
  trabajando.value = s.id
  try {
    const r = await svc.vincular({ id_servicio: s.id, site_id: sede.id, site_code: sede.code, site_name: sede.name, mandar_coordenadas: true })
    const c = r?.data?.coordenadas
    avisar(c === 'enviadas' || c === 'ya_enviadas' || c === 'punto_existente' || c === 'omitidas' ? 'ok' : 'warn',
      `${s.servicio} → ${sede.code || sede.name}. ${r.message || 'Vinculado'}`)
    // Actualiza la lista local sin recargar todo
    const i = servicios.value.findIndex(x => x.id === s.id)
    if (i >= 0) {
      if (modo.value === 'pendientes') servicios.value.splice(i, 1)
      else servicios.value[i] = { ...servicios.value[i], site_id: sede.id, site_code: sede.code, site_nombre: sede.name, point_id: r?.data?.point_id || null }
    }
    if (seleccionado.value?.id === s.id) seleccionado.value = null
    // Marca la sede como vinculada con ese servicio
    const si = sedes.value.findIndex(x => x.id === sede.id)
    if (si >= 0) sedes.value[si] = { ...sedes.value[si], servicios: [...(sedes.value[si].servicios || []).filter(x => x.id !== s.id), { id: s.id, servicio: s.servicio }] }
    cargarEstado()
  } catch (e) { avisar('bad', e?.response?.data?.message || 'No se pudo vincular') }
  finally { trabajando.value = null }
}

async function desvincular(s) {
  trabajando.value = s.id
  try {
    await svc.desvincular(s.id)
    avisar('ok', `${s.servicio}: desvinculado`)
    if (modo.value === 'vinculados') servicios.value = servicios.value.filter(x => x.id !== s.id)
    else {
      const i = servicios.value.findIndex(x => x.id === s.id)
      if (i >= 0) servicios.value[i] = { ...servicios.value[i], site_id: null, site_code: null, site_nombre: null, point_id: null }
    }
    cargarEstado()
    if (qSede.value.trim().length >= 3) buscarSedes()
  } catch (e) { avisar('bad', e?.response?.data?.message || 'No se pudo desvincular') }
  finally { trabajando.value = null }
}

const fmtCoord = n => (n == null ? '' : Number(n).toFixed(5))
const idCorto = id => (id || '').length > 10 ? id.slice(0, 8) + '…' : id

onMounted(async () => {
  try { zonas.value = await svc.zonas() } catch { zonas.value = [] }
  await refrescarTodo()
})
onBeforeUnmount(() => { clearTimeout(tBus); clearTimeout(tSede); clearTimeout(toastT) })
</script>

<template>
  <div class="gs-view">
    <header class="view-header">
      <div>
        <h1 class="view-title">Vincular servicios con Grupo SS</h1>
        <p class="view-sub">Arrastra un servicio nuestro hacia la sede (EP) de Grupo SS que le corresponde. Al soltarlo se guarda el vínculo y se manda a Grupo SS la coordenada del servicio, que es lo que usan las checadas.</p>
      </div>
      <div class="acc">
        <button class="btn-sm" :disabled="cargando" @click="refrescarTodo"><i class="ti ti-refresh" :class="{ girar: cargando }"></i> Actualizar</button>
      </div>
    </header>

    <div class="kpis">
      <div class="kpi"><span class="kpi-n">{{ estado.activos }}</span><span class="kpi-l">Servicios activos</span></div>
      <div class="kpi ok"><span class="kpi-n">{{ estado.vinculados }}</span><span class="kpi-l">Vinculados · {{ pctVinc }}%</span>
        <div class="bar"><i :style="{ width: pctVinc + '%' }"></i></div></div>
      <div class="kpi info"><span class="kpi-n">{{ estado.pendientes }}</span><span class="kpi-l">Por vincular</span></div>
      <div class="kpi warn"><span class="kpi-n">{{ estado.sin_coordenadas }}</span><span class="kpi-l">Sin coordenadas</span></div>
    </div>

    <p v-if="!estado.configurado" class="aviso bad"><i class="ti ti-alert-triangle"></i> Falta <code>GSS_API_URL</code> o <code>GSS_COORDENADAS_KEY</code> en el .env del servidor: no se pueden buscar sedes.</p>
    <p v-if="error" class="aviso bad"><i class="ti ti-alert-triangle"></i> {{ error }}</p>
    <p v-if="!estado.columnas_nombre" class="aviso info"><i class="ti ti-info-circle"></i> Para ver el código y nombre de la sede en los ya vinculados, corre una vez <code>migracion_gss_sedes_nombre.sql</code>. Mientras tanto se muestra solo el id.</p>

    <div class="tablero">
      <!-- ───────── Izquierda: nuestros servicios ───────── -->
      <section class="panel">
        <div class="p-head">
          <h2><i class="ti ti-building-community"></i> Nuestros servicios</h2>
          <div class="tabs">
            <button :class="{ on: modo === 'pendientes' }" @click="modo = 'pendientes'">Por vincular</button>
            <button :class="{ on: modo === 'vinculados' }" @click="modo = 'vinculados'">Vinculados</button>
            <button :class="{ on: modo === 'todos' }" @click="modo = 'todos'">Todos</button>
          </div>
        </div>
        <div class="filtros">
          <div class="buscador"><i class="ti ti-search"></i><input v-model="busqueda" class="inp" placeholder="Buscar servicio, zona o cliente…" /></div>
          <select v-model="zonaSel" class="inp sel">
            <option value="">Todas las zonas</option>
            <option v-for="z in zonas" :key="z.id" :value="z.id">{{ z.zona }}</option>
          </select>
        </div>

        <div class="lista">
          <div v-if="cargando && !servicios.length" class="skeleton-wrap"><div v-for="i in 6" :key="i" class="skeleton-row"></div></div>
          <div v-else-if="!servicios.length" class="vacio">
            <i class="ti" :class="modo === 'pendientes' ? 'ti-circle-check' : 'ti-inbox'"></i>
            <b>{{ modo === 'pendientes' ? '¡No queda nada por vincular!' : 'Sin resultados' }}</b>
            <span>{{ modo === 'pendientes' ? 'Todos los servicios de este filtro ya tienen sede.' : 'Prueba con otra búsqueda o zona.' }}</span>
          </div>
          <template v-else>
            <div v-for="g in grupos" :key="g.zona" class="grupo">
              <div class="g-zona">{{ g.zona }} <span>{{ g.items.length }}</span></div>
              <article v-for="s in g.items" :key="s.id" class="serv"
                :class="{ sel: seleccionado?.id === s.id, drag: arrastrando?.id === s.id, vinc: !!s.site_id, trab: trabajando === s.id }"
                draggable="true" @dragstart="onDragStart($event, s)" @dragend="onDragEnd" @click="elegir(s)">
                <i class="ti ti-grip-vertical grip"></i>
                <div class="s-main">
                  <div class="s-nombre">{{ s.servicio }}</div>
                  <div class="s-meta">
                    <span v-if="s.cliente"><i class="ti ti-briefcase"></i> {{ s.cliente }}</span>
                    <span v-if="s.latitud != null" class="mono"><i class="ti ti-map-pin"></i> {{ fmtCoord(s.latitud) }}, {{ fmtCoord(s.longitud) }}</span>
                    <span v-else class="pill warn"><i class="ti ti-map-pin-off"></i> Sin coordenadas</span>
                  </div>
                  <div v-if="s.site_id" class="s-vinc">
                    <i class="ti ti-link"></i>
                    <b>{{ s.site_code || ('Sede ' + idCorto(s.site_id)) }}</b>
                    <span v-if="s.site_nombre">· {{ s.site_nombre }}</span>
                    <span v-if="s.point_id" class="pill ok"><i class="ti ti-check"></i> coordenada enviada</span>
                    <span v-else class="pill mute">sin punto en GSS</span>
                  </div>
                </div>
                <div class="s-acc">
                  <button class="ico" title="Buscar sedes parecidas en Grupo SS" @click.stop="buscarParecidas(s)"><i class="ti ti-search"></i></button>
                  <button v-if="s.site_id" class="ico mal" title="Quitar el vínculo" :disabled="trabajando === s.id" @click.stop="desvincular(s)"><i class="ti ti-link-off"></i></button>
                </div>
              </article>
            </div>
          </template>
        </div>
      </section>

      <!-- ───────── Derecha: sedes de Grupo SS ───────── -->
      <section class="panel" :class="{ armado: !!arrastrando }">
        <div class="p-head">
          <h2><i class="ti ti-map-2"></i> Sedes de Grupo SS</h2>
          <span v-if="seleccionado" class="chip-sel" title="Servicio elegido"><i class="ti ti-pointer"></i> {{ seleccionado.servicio }}
            <button @click="seleccionado = null"><i class="ti ti-x"></i></button></span>
        </div>
        <div class="filtros">
          <div class="buscador"><i class="ti ti-search"></i>
            <input v-model="qSede" class="inp" placeholder="Busca la sede por nombre, código o id (mínimo 3 letras)…" @keyup.enter="buscarSedes" />
          </div>
          <button class="btn-sm" :disabled="buscando || qSede.trim().length < 3" @click="buscarSedes"><i class="ti ti-search"></i> Buscar</button>
        </div>

        <div class="lista">
          <div v-if="buscando" class="skeleton-wrap"><div v-for="i in 4" :key="i" class="skeleton-row alto"></div></div>
          <p v-else-if="errSedes" class="aviso bad m"><i class="ti ti-alert-triangle"></i> {{ errSedes }}</p>
          <div v-else-if="!buscoAlgo" class="vacio">
            <i class="ti ti-arrows-exchange"></i>
            <b>Busca una sede y arrastra aquí un servicio</b>
            <span>Al arrastrar un servicio se llena solo la búsqueda con su nombre. También puedes tocar un servicio y luego «Vincular aquí».</span>
          </div>
          <div v-else-if="!sedes.length" class="vacio">
            <i class="ti ti-mood-empty"></i><b>Grupo SS no encontró sedes con «{{ qSede }}»</b><span>Prueba con parte del nombre o con el código (por ejemplo MEX-SERP-…).</span>
          </div>
          <template v-else>
            <article v-for="e in sedes" :key="e.id" class="sede"
              :class="{ sobre: sobre === e.id, armada: !!arrastrando }"
              @dragover="onDragOver($event, e)" @dragleave="onDragLeave(e)" @drop="onDrop($event, e)">
              <div class="e-top">
                <div class="e-main">
                  <div class="e-nombre">{{ e.name }}</div>
                  <div class="e-code mono">{{ e.code }}</div>
                </div>
                <span v-if="chipDist(e)" class="pill" :class="chipDist(e).cls" title="Distancia entre el servicio y el punto más cercano de la sede">
                  <i class="ti ti-ruler-2"></i> {{ chipDist(e).txt }}</span>
              </div>
              <div class="e-pts">
                <span class="pill mute"><i class="ti ti-map-pin"></i> {{ e.coordinates.length }} punto(s)</span>
                <span v-for="p in e.coordinates.slice(0, 2)" :key="p.id || p.name" class="pt mono" :title="p.name">{{ fmtCoord(p.latitude) }}, {{ fmtCoord(p.longitude) }}</span>
                <span v-if="e.coordinates.length > 2" class="pt">+{{ e.coordinates.length - 2 }}</span>
              </div>
              <div v-if="e.servicios && e.servicios.length" class="e-vinc">
                <i class="ti ti-link"></i> Ya vinculada con:
                <span v-for="x in e.servicios.slice(0, 3)" :key="x.id" class="tag">{{ x.servicio }}</span>
                <span v-if="e.servicios.length > 3" class="tag">+{{ e.servicios.length - 3 }}</span>
              </div>
              <div class="e-pie">
                <button v-if="seleccionado" class="btn" :disabled="trabajando === seleccionado.id" @click="pedirVinculo(seleccionado, e)">
                  <i class="ti ti-link"></i> Vincular aquí «{{ seleccionado.servicio.slice(0, 28) }}{{ seleccionado.servicio.length > 28 ? '…' : '' }}»</button>
                <span v-else class="hint">Suelta aquí un servicio para vincularlo</span>
              </div>
              <div class="drop-tag"><i class="ti ti-download"></i> Suelta para vincular</div>
            </article>
          </template>
        </div>
      </section>
    </div>

    <!-- Confirmación cuando algo se ve raro -->
    <div v-if="confirmar" class="overlay" @click.self="confirmar = null">
      <div class="modal">
        <div class="m-head"><h2><i class="ti ti-alert-triangle"></i> Confirma el vínculo</h2>
          <button class="x" @click="confirmar = null"><i class="ti ti-x"></i></button></div>
        <div class="m-body">
          <div class="par">
            <div><small>Servicio</small><b>{{ confirmar.servicio.servicio }}</b></div>
            <i class="ti ti-arrow-right"></i>
            <div><small>Sede de Grupo SS</small><b>{{ confirmar.sede.name }}</b><span class="mono">{{ confirmar.sede.code }}</span></div>
          </div>
          <ul class="avisos"><li v-for="a in confirmar.avisos" :key="a"><i class="ti ti-point"></i> {{ a }}</li></ul>
        </div>
        <div class="m-pie">
          <button class="btn-sm" @click="confirmar = null">Cancelar</button>
          <button class="btn" @click="vincular(confirmar.servicio, confirmar.sede)"><i class="ti ti-link"></i> Vincular de todos modos</button>
        </div>
      </div>
    </div>

    <transition name="fade">
      <div v-if="toast" class="toast" :class="toast.tipo"><i class="ti" :class="toast.tipo === 'ok' ? 'ti-circle-check' : toast.tipo === 'warn' ? 'ti-alert-circle' : 'ti-alert-triangle'"></i> {{ toast.texto }}</div>
    </transition>
  </div>
</template>

<style scoped>
.gs-view { display: flex; flex-direction: column; gap: 14px; }
.view-header { display: flex; align-items: flex-start; gap: 14px; flex-wrap: wrap; justify-content: space-between; }
.view-title { font-size: 20px; font-weight: 600; color: var(--tx0); margin: 0; }
.view-sub { font-size: 12px; color: var(--tx2); margin: 4px 0 0; max-width: 640px; line-height: 1.5; }
.acc { display: flex; gap: 8px; }
.kpis { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 10px; }
.kpi { background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
.kpi-n { font-size: 22px; font-weight: 600; color: var(--tx0); } .kpi-l { font-size: 11px; color: var(--tx2); }
.kpi.ok .kpi-n { color: var(--grn); } .kpi.info .kpi-n { color: var(--acc); } .kpi.warn .kpi-n { color: var(--amb); }
.bar { height: 4px; background: var(--bg3); border-radius: 4px; margin-top: 6px; overflow: hidden; } .bar i { display: block; height: 100%; background: var(--grn); border-radius: 4px; transition: width .4s; }
.aviso { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 10px; font-size: 13px; margin: 0; }
.aviso.bad { background: var(--red-dim); color: var(--red); } .aviso.info { background: var(--acc-dim); color: var(--acc); } .aviso.m { margin: 12px; }
.aviso code { background: rgba(0,0,0,.18); padding: 1px 5px; border-radius: 4px; }

.tablero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.panel { background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; transition: border-color .2s, box-shadow .2s; }
.panel.armado { border-color: var(--acc); box-shadow: 0 0 0 3px var(--acc-dim); }
.p-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-bottom: 0.5px solid var(--bdr); flex-wrap: wrap; }
.p-head h2 { margin: 0; font-size: 14px; font-weight: 600; color: var(--tx0); display: flex; align-items: center; gap: 8px; } .p-head h2 i { color: var(--acc); }
.tabs { display: inline-flex; background: var(--bg2); border-radius: 9px; padding: 3px; gap: 2px; }
.tabs button { border: 0; background: none; color: var(--tx2); font-size: 12px; padding: 5px 11px; border-radius: 7px; cursor: pointer; font-family: inherit; }
.tabs button.on { background: var(--bg1); color: var(--tx0); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.25); }
.chip-sel { display: inline-flex; align-items: center; gap: 6px; background: var(--acc-dim); color: var(--acc); border-radius: 20px; padding: 3px 6px 3px 11px; font-size: 11px; font-weight: 500; max-width: 60%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.chip-sel button { border: 0; background: none; color: inherit; cursor: pointer; display: flex; padding: 2px; border-radius: 50%; }
.filtros { display: flex; gap: 8px; padding: 10px 14px; border-bottom: 0.5px solid var(--bdr); flex-wrap: wrap; }
.buscador { position: relative; flex: 1; min-width: 180px; } .buscador i { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--tx3); }
.buscador .inp { width: 100%; padding-left: 32px; box-sizing: border-box; }
.inp { background: var(--bg2); border: 0.5px solid var(--bdr2); border-radius: 8px; padding: 9px 11px; font-size: 13px; color: var(--tx0); outline: none; font-family: inherit; }
.inp:focus { border-color: var(--acc); } .sel { min-width: 150px; }
.lista { max-height: calc(100vh - 380px); min-height: 420px; overflow-y: auto; padding: 6px 10px 12px; }

.g-zona { position: sticky; top: 0; z-index: 1; background: var(--bg1); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--tx3); padding: 10px 4px 6px; display: flex; gap: 8px; align-items: center; }
.g-zona span { background: var(--bg3); border-radius: 10px; padding: 0 7px; font-size: 10px; color: var(--tx2); }
.serv { display: flex; align-items: center; gap: 8px; background: var(--bg2); border: 0.5px solid var(--bdr); border-left: 3px solid var(--bdr2); border-radius: 10px; padding: 9px 10px; margin-bottom: 6px; cursor: grab; transition: transform .12s, box-shadow .12s, border-color .12s, opacity .12s; user-select: none; }
.serv:hover { border-left-color: var(--acc); transform: translateX(2px); }
.serv.sel { border-color: var(--acc); border-left-color: var(--acc); background: var(--acc-dim); }
.serv.drag { opacity: .45; } .serv.vinc { border-left-color: var(--grn); } .serv.trab { opacity: .5; pointer-events: none; }
.grip { color: var(--tx3); font-size: 16px; } .serv:active { cursor: grabbing; }
.s-main { flex: 1; min-width: 0; } .s-nombre { font-size: 13px; font-weight: 500; color: var(--tx0); line-height: 1.35; }
.s-meta { display: flex; gap: 10px; flex-wrap: wrap; font-size: 11px; color: var(--tx3); margin-top: 3px; align-items: center; } .s-meta i { margin-right: 3px; }
.s-vinc { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--grn); margin-top: 5px; } .s-vinc b { color: var(--tx0); } .s-vinc span:not(.pill) { color: var(--tx2); }
.s-acc { display: flex; gap: 4px; }
.ico { border: 0.5px solid var(--bdr2); background: var(--bg1); color: var(--tx2); width: 28px; height: 28px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.ico:hover { background: var(--bg3); color: var(--tx0); } .ico.mal:hover { background: var(--red-dim); color: var(--red); border-color: var(--red); }

.sede { position: relative; background: var(--bg2); border: 1.5px dashed var(--bdr2); border-radius: 12px; padding: 12px 14px; margin: 6px 0 10px; transition: border-color .15s, background .15s, transform .15s; }
.sede.armada { border-color: var(--acc); }
.sede.sobre { background: var(--acc-dim); border-style: solid; transform: scale(1.01); }
.e-top { display: flex; justify-content: space-between; gap: 10px; align-items: flex-start; }
.e-nombre { font-size: 13.5px; font-weight: 600; color: var(--tx0); line-height: 1.35; } .e-code { font-size: 11px; color: var(--tx3); margin-top: 2px; }
.e-pts { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 9px; }
.pt { font-size: 11px; color: var(--tx2); background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 6px; padding: 2px 7px; }
.e-vinc { margin-top: 9px; font-size: 11px; color: var(--grn); display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.tag { background: var(--grn-dim); color: var(--grn); border-radius: 6px; padding: 1px 8px; font-size: 10.5px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.e-pie { margin-top: 10px; } .hint { font-size: 11.5px; color: var(--tx3); }
.drop-tag { display: none; position: absolute; inset: 0; border-radius: 11px; align-items: center; justify-content: center; gap: 8px; font-weight: 600; color: var(--acc); background: rgba(59,130,246,.10); pointer-events: none; font-size: 14px; }
.sede.sobre .drop-tag { display: flex; }

.mono { font-family: ui-monospace, monospace; }
.pill { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; font-weight: 500; padding: 2px 9px; border-radius: 20px; white-space: nowrap; }
.pill.ok { background: var(--grn-dim); color: var(--grn); } .pill.warn { background: var(--amb-dim); color: var(--amb); }
.pill.off { background: var(--red-dim); color: var(--red); } .pill.mute { background: var(--bg3); color: var(--tx2); }
.btn { display: inline-flex; align-items: center; gap: 7px; background: var(--acc); color: #fff; border: 0; border-radius: 9px; padding: 8px 14px; font-weight: 600; font-size: 12.5px; cursor: pointer; font-family: inherit; }
.btn:hover { background: var(--acc2); } .btn:disabled { opacity: .45; cursor: default; }
.btn-sm { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 8px; border: 0.5px solid var(--bdr2); background: var(--bg1); font-size: 12px; color: var(--tx1); cursor: pointer; font-family: inherit; }
.btn-sm:hover { background: var(--bg3); color: var(--tx0); } .btn-sm:disabled { opacity: .5; cursor: default; }
.girar { animation: girar 1s linear infinite; } @keyframes girar { to { transform: rotate(360deg); } }
.vacio { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 54px 24px; color: var(--tx3); text-align: center; }
.vacio i { font-size: 38px; } .vacio b { color: var(--tx1); font-size: 14px; } .vacio span { font-size: 12px; max-width: 340px; line-height: 1.5; }
.skeleton-wrap { padding: 8px 4px; display: flex; flex-direction: column; gap: 8px; }
.skeleton-row { height: 46px; background: var(--bg2); border-radius: 10px; animation: pulse 1.5s ease-in-out infinite; } .skeleton-row.alto { height: 96px; }
@keyframes pulse { 0%,100% { opacity: 1 } 50% { opacity: .5 } }

.overlay { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: flex; align-items: center; justify-content: center; z-index: 200; padding: 16px; }
.modal { background: var(--bg1); border: 0.5px solid var(--bdr2); border-radius: 14px; width: min(560px, 100%); box-shadow: 0 20px 60px rgba(0,0,0,.4); }
.m-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 0.5px solid var(--bdr); }
.m-head h2 { margin: 0; font-size: 16px; font-weight: 600; color: var(--tx0); display: flex; align-items: center; gap: 8px; } .m-head h2 i { color: var(--amb); }
.x { background: none; border: 0; color: var(--tx2); cursor: pointer; font-size: 18px; border-radius: 6px; padding: 4px; } .x:hover { background: var(--bg3); color: var(--tx0); }
.m-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }
.par { display: flex; align-items: center; gap: 12px; } .par > i { color: var(--acc); font-size: 20px; }
.par > div { flex: 1; display: flex; flex-direction: column; gap: 2px; background: var(--bg2); border-radius: 10px; padding: 10px 12px; min-width: 0; }
.par small { font-size: 10.5px; color: var(--tx3); text-transform: uppercase; letter-spacing: .04em; } .par b { color: var(--tx0); font-size: 13px; } .par span { font-size: 11px; color: var(--tx3); }
.avisos { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; } .avisos li { font-size: 12.5px; color: var(--amb); display: flex; gap: 6px; line-height: 1.45; }
.m-pie { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; border-top: 0.5px solid var(--bdr); }
.toast { position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%); z-index: 300; display: flex; align-items: center; gap: 9px; padding: 11px 18px; border-radius: 12px; font-size: 13px; font-weight: 500; box-shadow: 0 10px 30px rgba(0,0,0,.4); max-width: min(680px, 92vw); }
.toast.ok { background: var(--grn); color: #04210f; } .toast.warn { background: var(--amb); color: #2b1b00; } .toast.bad { background: var(--red); color: #fff; }
.fade-enter-active, .fade-leave-active { transition: opacity .25s, transform .25s; } .fade-enter-from, .fade-leave-to { opacity: 0; transform: translate(-50%, 8px); }
@media (max-width: 960px) { .tablero { grid-template-columns: 1fr; } .kpis { grid-template-columns: repeat(2, minmax(0,1fr)); } .lista { max-height: 60vh; } }
</style>
