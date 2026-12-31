<template>
  <Teleport to="body">
    <div class="au-overlay" @click.self="$emit('close')">
      <div class="au-box">
        <div class="au-head">
          <div>
            <h3><i class="ti ti-shield-check"></i> Auditoría de registros</h3>
            <p>{{ nombre }} · foto sellada y clip de cada intento. Los archivos de entradas y salidas se eliminan a los 6 meses; el enrolamiento se conserva.</p>
          </div>
          <button class="au-x" @click="$emit('close')"><i class="ti ti-x"></i></button>
        </div>

        <div class="au-filtros">
          <label>Desde <input type="date" v-model="f.desde" /></label>
          <label>Hasta <input type="date" v-model="f.hasta" /></label>
          <label>Resultado
            <select v-model="f.resultado">
              <option value="">Todos</option><option value="ok">Correctos</option><option value="fallo">Fallos</option>
            </select>
          </label>
          <label>Tipo
            <select v-model="f.tipo">
              <option value="">Todos</option><option value="entrada">Entrada</option><option value="salida">Salida</option><option value="enrolamiento">Enrolamiento</option>
            </select>
          </label>
          <button class="au-btn" :disabled="cargando" @click="buscar(1)"><i class="ti ti-search"></i> Buscar</button>
        </div>

        <div class="au-cuerpo">
          <div class="au-lista">
            <div v-if="cargando" class="au-msg">Cargando…</div>
            <div v-else-if="error" class="au-msg err">{{ error }}</div>
            <div v-else-if="!filas.length" class="au-msg">Sin registros en ese rango</div>
            <table v-else>
              <thead><tr><th>ID</th><th>Fecha y hora</th><th>Tipo</th><th>Resultado</th><th>Archivos</th></tr></thead>
              <tbody>
                <tr v-for="r in filas" :key="r.id" :class="{ sel: sel?.id === r.id }" @click="abrir(r)">
                  <td>#{{ r.id }}</td>
                  <td>{{ fmt(r.fecha_hora) }}</td>
                  <td>{{ r.tipo === 'enrolamiento' ? 'Enrolamiento' : r.tipo }}</td>
                  <td><span class="pill" :class="r.resultado">{{ r.resultado === 'ok' ? 'Correcto' : 'Fallo' }}</span></td>
                  <td>
                    <i v-if="r.tiene_foto" class="ti ti-camera" title="Foto"></i>
                    <i v-if="r.tiene_video" class="ti ti-video" title="Clip"></i>
                    <span v-if="r.archivos_vencidos" class="muted" title="Se borraron por retención">vencidos</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="total > filas.length || page > 1" class="au-pag">
              <button class="au-btn" :disabled="page <= 1 || cargando" @click="buscar(page - 1)">‹</button>
              <span>Pág. {{ page }} · {{ total }} registros</span>
              <button class="au-btn" :disabled="page * 50 >= total || cargando" @click="buscar(page + 1)">›</button>
            </div>
          </div>

          <div class="au-detalle" v-if="sel">
            <div class="au-media">
              <img v-if="fotoUrl" :src="fotoUrl" alt="Foto del registro" />
              <div v-else-if="cargandoMedia" class="au-msg">Cargando foto…</div>
              <div v-else class="au-msg">{{ sel.archivos_vencidos ? 'Foto eliminada por retención' : 'Sin foto' }}</div>
              <video v-if="videoUrl" :src="videoUrl" controls playsinline></video>
            </div>
            <dl>
              <dt>Registro</dt><dd>#{{ sel.id }}<template v-if="sel.id_asistencia"> · asistencia #{{ sel.id_asistencia }}</template></dd>
              <dt>Empleado</dt><dd>{{ sel.empleado }} (ID {{ sel.id_empleado }})</dd>
              <dt>Fecha y hora</dt><dd>{{ fmt(sel.fecha_hora) }}</dd>
              <dt>Tipo</dt><dd>{{ sel.tipo === 'enrolamiento' ? 'Enrolamiento facial' : sel.tipo }}</dd>
              <dt>Resultado</dt><dd>{{ sel.resultado === 'ok' ? 'Correcto' : 'Fallo' }}</dd>
              <dt v-if="sel.motivo">Motivo</dt><dd v-if="sel.motivo">{{ sel.motivo }}</dd>
              <dt v-if="sel.score != null">Coincidencia</dt><dd v-if="sel.score != null">{{ sel.score }}%</dd>
              <dt>Ubicación</dt><dd>{{ sel.ubicacion || '—' }}</dd>
              <dt>Coordenadas</dt>
              <dd v-if="sel.lat && sel.lon">
                {{ sel.lat }}, {{ sel.lon }}
                <a :href="`https://www.google.com/maps?q=${sel.lat},${sel.lon}`" target="_blank" rel="noopener">ver mapa</a>
              </dd>
              <dd v-else>sin GPS</dd>
              <dt>Equipo</dt><dd>{{ sel.device_id || '—' }} · IP {{ sel.ip || '—' }}</dd>
              <dt>Recibido</dt><dd>{{ fmt(sel.recibido_at) }}</dd>
            </dl>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { reactive, ref, onMounted, onBeforeUnmount } from 'vue'
import { auditoriaService } from '@/services/auditoria.service.js'

const props = defineProps({
  empleadoId: { type: [String, Number], required: true },
  nombre: { type: String, default: '' },
})
defineEmits(['close'])

const hoy = new Date()
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hace = new Date(hoy); hace.setDate(hace.getDate() - 30)
const f = reactive({ desde: iso(hace), hasta: iso(hoy), resultado: '', tipo: '' })

const filas = ref([]), total = ref(0), page = ref(1)
const cargando = ref(false), error = ref('')
const sel = ref(null), fotoUrl = ref(''), videoUrl = ref(''), cargandoMedia = ref(false)

const fmt = s => (s ? String(s).replace('T', ' ').slice(0, 19) : '—')

function liberar() {
  if (fotoUrl.value) URL.revokeObjectURL(fotoUrl.value)
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value)
  fotoUrl.value = ''; videoUrl.value = ''
}

async function buscar(p = 1) {
  cargando.value = true; error.value = ''
  try {
    const r = await auditoriaService.listar({
      id_empleado: props.empleadoId, desde: f.desde, hasta: f.hasta,
      resultado: f.resultado || undefined, tipo: f.tipo || undefined, page: p, limite: 50,
    })
    filas.value = r.data; total.value = r.total; page.value = r.page
  } catch (e) {
    error.value = e?.response?.data?.message || 'No se pudo cargar la auditoría'
  } finally { cargando.value = false }
}

async function abrir(r) {
  sel.value = r; liberar(); cargandoMedia.value = true
  try { sel.value = await auditoriaService.ver(r.id) } catch { /* se queda con lo de la lista */ }
  const [ft, vd] = await Promise.allSettled([
    r.tiene_foto ? auditoriaService.archivo(r.id, 'foto') : Promise.reject(),
    r.tiene_video ? auditoriaService.archivo(r.id, 'video') : Promise.reject(),
  ])
  if (sel.value?.id === r.id) {
    fotoUrl.value = ft.status === 'fulfilled' ? ft.value : ''
    videoUrl.value = vd.status === 'fulfilled' ? vd.value : ''
  }
  cargandoMedia.value = false
}

onMounted(() => buscar(1))
onBeforeUnmount(liberar)
</script>

<style scoped>
.au-overlay { position: fixed; inset: 0; background: rgba(0,0,0,.65); display: flex; align-items: center; justify-content: center; z-index: 1100; padding: 16px; }
.au-box { background: var(--bg1); border: 0.5px solid var(--bdr); border-radius: 14px; width: 100%; max-width: 980px; max-height: 92vh; display: flex; flex-direction: column; overflow: hidden; }
.au-head { display: flex; justify-content: space-between; gap: 12px; padding: 14px 18px; border-bottom: 0.5px solid var(--bdr); }
.au-head h3 { margin: 0 0 3px; font-size: 15px; color: var(--tx0); } .au-head h3 i { color: var(--acc); }
.au-head p { margin: 0; font-size: 11.5px; color: var(--tx3); }
.au-x { width: 28px; height: 28px; border-radius: 8px; border: 0.5px solid var(--bdr2); background: var(--bg2); color: var(--tx1); cursor: pointer; flex-shrink: 0; }
.au-filtros { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; padding: 10px 18px; border-bottom: 0.5px solid var(--bdr); }
.au-filtros label { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--tx3); }
.au-filtros input, .au-filtros select { background: var(--bg2); color: var(--tx0); border: 0.5px solid var(--bdr2); border-radius: 8px; padding: 6px 8px; font-size: 12.5px; }
.au-btn { background: var(--acc-dim); color: var(--acc); border: 0.5px solid var(--acc); border-radius: 8px; padding: 7px 12px; font-size: 12.5px; cursor: pointer; }
.au-btn:disabled { opacity: .5; cursor: default; }
.au-cuerpo { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 0; overflow: hidden; min-height: 320px; }
.au-lista { overflow: auto; padding: 8px 12px; border-right: 0.5px solid var(--bdr); }
.au-lista table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.au-lista th { text-align: left; font-weight: 500; color: var(--tx3); padding: 6px 6px; position: sticky; top: 0; background: var(--bg1); }
.au-lista td { padding: 7px 6px; color: var(--tx1); border-top: 0.5px solid var(--bdr); }
.au-lista tr { cursor: pointer; } .au-lista tbody tr:hover, .au-lista tr.sel { background: var(--bg2); }
.au-lista td i { margin-right: 5px; color: var(--acc); }
.pill { font-size: 11px; padding: 2px 8px; border-radius: 10px; }
.pill.ok { background: rgba(34,197,94,.15); color: var(--grn); } .pill.fallo { background: rgba(240,84,84,.15); color: var(--red); }
.au-msg { padding: 36px 10px; text-align: center; font-size: 13px; color: var(--tx2); } .au-msg.err { color: var(--red); }
.au-pag { display: flex; gap: 10px; justify-content: center; align-items: center; padding: 10px; font-size: 12px; color: var(--tx3); }
.au-detalle { overflow: auto; padding: 12px 16px; }
.au-media img, .au-media video { width: 100%; border-radius: 10px; display: block; margin-bottom: 8px; background: #000; }
dl { display: grid; grid-template-columns: 96px 1fr; gap: 5px 10px; font-size: 12.5px; margin: 6px 0 0; }
dt { color: var(--tx3); } dd { margin: 0; color: var(--tx0); word-break: break-word; }
dd a { color: var(--acc); margin-left: 6px; } .muted { color: var(--tx3); font-size: 11px; }
@media (max-width: 760px) { .au-cuerpo { grid-template-columns: 1fr; overflow: auto; } .au-lista { border-right: none; max-height: 40vh; } }
</style>
