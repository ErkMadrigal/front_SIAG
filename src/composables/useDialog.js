import { reactive } from 'vue'

/**
 * Diálogos bonitos para reemplazar alert() / confirm() nativos.
 *   const dialog = useDialog()
 *   if (!(await dialog.confirmar({ titulo, mensaje, tipo: 'peligro', confirmText: 'Eliminar' }))) return
 *   dialog.alerta({ titulo: 'Listo', mensaje: '...', tipo: 'exito' })
 *   const motivo = await dialog.pedir({ titulo: 'Motivo del rechazo', placeholder: '...', obligatorio: true })   // null = cancelado
 * tipo: 'info' | 'exito' | 'aviso' | 'error' | 'peligro'
 */
const state = reactive({ abierto: false, modo: 'alerta', titulo: '', mensaje: '', tipo: 'info', confirmText: 'Aceptar', cancelText: 'Cancelar', valor: '', placeholder: '', obligatorio: false, _resolve: null })

function abrir(modo, opts) {
  return new Promise(resolve => {
    // Si ya había uno abierto, se cierra como cancelado
    state._resolve?.(state.modo === 'pedir' ? null : false)
    Object.assign(state, {
      abierto: true, modo,
      titulo: opts.titulo || (modo === 'confirmar' ? '¿Estás seguro?' : modo === 'pedir' ? 'Escribe un dato' : 'Aviso'),
      mensaje: opts.mensaje || '',
      tipo: opts.tipo || (modo === 'confirmar' ? 'aviso' : 'info'),
      valor: opts.valor || '', placeholder: opts.placeholder || '', obligatorio: !!opts.obligatorio,
      confirmText: opts.confirmText || (modo === 'confirmar' || modo === 'pedir' ? 'Confirmar' : 'Entendido'),
      cancelText: opts.cancelText || 'Cancelar',
      _resolve: resolve,
    })
  })
}

export function cerrarDialogo(valor) {
  const r = state._resolve
  const modo = state.modo
  state.abierto = false
  state._resolve = null
  // pedir(): devuelve el texto escrito, o null si se canceló
  r?.(modo === 'pedir' ? (valor === true ? state.valor.trim() : null) : valor)
}

export function useDialog() {
  return {
    state,
    confirmar: (opts) => abrir('confirmar', opts),
    /** Reemplaza prompt(): devuelve el texto (puede ser '') o null si se cancela. */
    pedir: (opts) => abrir('pedir', opts),
    alerta: (opts) => abrir('alerta', typeof opts === 'string' ? { mensaje: opts } : opts),
  }
}
