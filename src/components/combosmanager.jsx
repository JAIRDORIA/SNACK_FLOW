import React, { useState, useEffect, useRef } from 'react';
import {
  Plus, Pencil, Trash2, X,
  Search, DollarSign, Layers, AlertTriangle,
  PackageOpen, ChevronLeft, ChevronRight
} from 'lucide-react';
import api from '../api/axios';

const FORM_INICIAL = { nombre: '', precio_frito: '', precio_congelado: '' };
const POR_PAGINA = 15;
const DEBOUNCE_MS = 350;

export default function CombosManager() {
  const [combos, setCombos] = useState([]);
  const [productos, setProductos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [formData, setFormData] = useState(FORM_INICIAL);
  const [productosSeleccionados, setProductosSeleccionados] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  

  const [searchTerm, setSearchTerm] = useState('');
  const [deleteId, setDeleteId] = useState(null);
  const [deleteNombre, setDeleteNombre] = useState('');
  const [buscarProducto, setBuscarProducto] = useState('');
  const [showProductoPicker, setShowProductoPicker] = useState(false);

  // Paginación y búsqueda en servidor. `qBusqueda` es el término ya
  // "debounceado" (el que se envía); `searchTerm` es lo que se escribe.
  const [page, setPage] = useState(1);
  const [qBusqueda, setQBusqueda] = useState('');
  const [total, setTotal] = useState(0);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [buscando, setBuscando] = useState(false);
  // Id de la última petición y su AbortController: se ignoran las respuestas
  // de búsquedas/páginas anteriores.
  const peticionRef = useRef(0);
  const abortRef = useRef(null);

  useEffect(() => {
    loadProductos();
    return () => abortRef.current?.abort();
  }, []);

  // Debounce del buscador: cada término nuevo vuelve a la página 1.
  useEffect(() => {
    const termino = searchTerm.trim();
    if (termino === qBusqueda) return;
    const t = setTimeout(() => {
      setQBusqueda(termino);
      setPage(1);
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchTerm, qBusqueda]);

  useEffect(() => {
    loadCombos(page, qBusqueda);
    // loadCombos recibe page/q por parámetro; solo debe recargar cuando cambian.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, qBusqueda]);

  const loadCombos = async (pagina = page, q = qBusqueda) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const idPeticion = ++peticionRef.current;
    setBuscando(true);
    try {
      const res = await api.get('/combos/', {
        params: { page: pagina, per_page: POR_PAGINA, q: q || undefined },
        signal: controller.signal,
      });
      if (idPeticion !== peticionRef.current) return;
      const data = res.data;
      const items = Array.isArray(data) ? data : data.items || [];
      // La página quedó vacía (p. ej. tras eliminar el último combo de ella).
      if (items.length === 0 && pagina > 1) {
        setPage(pagina - 1);
        return;
      }
      setCombos(items);
      setTotal(Number(data.total ?? items.length) || 0);
      setTotalPaginas(Math.max(1, Number(data.total_paginas) || 1));
      setError(null);
    } catch (err) {
      if (controller.signal.aborted || idPeticion !== peticionRef.current) return;
      // Página fuera de rango (400): retroceder una.
      if (err.response?.status === 400 && pagina > 1) {
        setPage(pagina - 1);
        return;
      }
      console.error(err);
      setError(err.response?.data?.mensaje || 'No se pudieron cargar los combos');
    } finally {
      if (idPeticion === peticionRef.current) {
        setLoading(false);
        setBuscando(false);
      }
    }
  };

  const loadProductos = async () => {
    try {
      const res = await api.get('/productos/', { params: { pagina: 1, limite: 100 } });
      const data = res.data;
      setProductos(Array.isArray(data) ? data : data.datos || []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const agregarProducto = (producto) => {
    const existe = productosSeleccionados.find(p => p.producto_id === producto.id);
    if (existe) return;
    setProductosSeleccionados([
      ...productosSeleccionados,
      { producto_id: producto.id, nombre: producto.nombre, cantidad_unidades: 1 }
    ]);
    setBuscarProducto('');
    setShowProductoPicker(false);
  };

  const actualizarCantidad = (producto_id, cantidad) => {
    setProductosSeleccionados(prev =>
      prev.map(p => p.producto_id === producto_id
        ? { ...p, cantidad_unidades: Number(cantidad) }
        : p
      )
    );
  };

  const quitarProducto = (producto_id) => {
    setProductosSeleccionados(prev => prev.filter(p => p.producto_id !== producto_id));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (productosSeleccionados.length === 0) {
      alert('Debes agregar al menos un producto al combo');
      return;
    }
    if (productosSeleccionados.some(p => p.cantidad_unidades < 1)) {
      alert('La cantidad de unidades debe ser mayor a 0');
      return;
    }
    try {
      const payload = {
        nombre: formData.nombre,

        precio_frito: Number(formData.precio_frito),
        precio_congelado: Number(formData.precio_congelado),
        productos: productosSeleccionados.map(p => ({
          producto_id: p.producto_id,
          cantidad_unidades: p.cantidad_unidades,
        })),
      };
      if (editingId) {
        await api.put(`/combos/${editingId}`, payload);
      } else {
        await api.post('/combos/', payload);
      }
      setFormData(FORM_INICIAL);
      setProductosSeleccionados([]);
      setEditingId(null);
      setShowForm(false);
      loadCombos();
    } catch (err) {
      console.error(err);
      const msg = err.response?.data?.error || err.response?.data?.mensaje || 'Error al guardar el combo';
      alert(msg);
    }
  };

  const handleEdit = (combo) => {
    setEditingId(combo.id);
    setFormData({
      nombre: combo.nombre || '',
      precio_frito: combo.precio_frito || '',
      precio_congelado: combo.precio_congelado
    });
    if (combo.productos && Array.isArray(combo.productos)) {
      setProductosSeleccionados(combo.productos.map(p => ({
        producto_id: p.producto_id,
        nombre: p.nombre_producto || p.nombre || '',
        cantidad_unidades: p.cantidad_unidades,
      })));
    } else {
      setProductosSeleccionados([]);
    }
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/combos/${deleteId}`);
      setDeleteId(null);
      setDeleteNombre('');
      loadCombos();
    } catch (err) {
      console.error(err);
      alert('No se pudo eliminar el combo');
    }
  };

  const handleCancelar = () => {
    setEditingId(null);
    setFormData(FORM_INICIAL);
    setProductosSeleccionados([]);
    setShowForm(false);
  };

  const productosFiltrados = productos.filter(p =>
    p.nombre?.toLowerCase().includes(buscarProducto.toLowerCase()) &&
    !productosSeleccionados.find(s => s.producto_id === p.id)
  );

  // `total` viene del servidor (ya filtrado por q). Promedio y valor total
  // solo pueden calcularse sobre la página actual: se rotulan así cuando hay
  // más de una página.
  const totalCombos = total;
  const soloPaginaActual = totalPaginas > 1;
  const precioPromedio = combos.length > 0
    ? Math.round(combos.reduce((acc, c) => acc + Number(c.precio_frito || 0), 0) / combos.length)
    : 0;
  const valorTotal = combos.reduce((acc, c) => acc + Number(c.precio_frito || 0), 0);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-slate-500 text-sm">Cargando combos...</p>
      </div>
    </div>
  );

  return (
    <div className="flex-1 bg-gray-50 sm:p-6 lg:p-8 p-4">

      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <p className="mb-1" style={{ fontSize: '11px', letterSpacing: '0.2em', color: '#6366f1', fontWeight: 600, textTransform: 'uppercase' }}>
            módulo operativo
          </p>
          <h1 className="m-0" style={{ fontSize: '28px', fontWeight: 700, color: '#000000', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
            Gestión de Combos
          </h1>
        </div>
        <button
          onClick={() => { setShowForm(true); setEditingId(null); setFormData(FORM_INICIAL); setProductosSeleccionados([]); }}

          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-md shadow-indigo-500/30 active:scale-95 py-2 px-4"
        >
          <Plus className="w-4 h-4" />
          <span className="text-sm">Nuevo Combo</span>
        </button>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <div className="bg-[#1B1D2E] rounded-2xl flex items-center gap-4 p-2.5"
          onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.boxShadow = '0 20px 40px rgba(0,0,0,0.3)' }}
          onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = 'none' }}
          style={{ transition: 'all 0.2s' }}>
          <div className="bg-[#13152280] ring-2 ring-indigo-500/30 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-3 mr-0 mb-3 ml-3.5">
            <Layers size={18} className="text-indigo-300" />
          </div>
          <div>
            <p style={{ fontSize: '24px', fontWeight: 800, color: 'white', lineHeight: 1 }}>{totalCombos}</p>
            <p className="mt-0.5" style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)' }}>{qBusqueda ? 'Combos encontrados' : 'Combos activos'}</p>
          </div>
        </div>

        <div className="bg-[#1B1D2E] rounded-2xl flex items-center gap-4"
          onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.boxShadow = '0 20px 40px rgba(0,0,0,0.3)' }}
          onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = 'none' }}
          style={{ transition: 'all 0.2s' }}>
          <div className="bg-[#13152280] ring-2 ring-cyan-500/30 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-3 mr-0 mb-3 ml-3.5">
            <PackageOpen size={18} className="text-cyan-300" />
          </div>
          <div>
            <p style={{ fontSize: '23px', fontWeight: 800, color: 'white', lineHeight: 1 }}>${precioPromedio.toLocaleString('es-CO')}</p>
            <p className="mt-0.5" style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)' }}>Precio promedio{soloPaginaActual ? ' (esta página)' : ''}</p>
          </div>
        </div>

        <div className="bg-[#1B1D2E] rounded-2xl flex items-center gap-4"
          onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.05)'; e.currentTarget.style.boxShadow = '0 20px 40px rgba(0,0,0,0.3)' }}
          onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = 'none' }}
          style={{ transition: 'all 0.2s' }}>
          <div className="bg-[#13152280] ring-2 ring-emerald-500/30 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-3 mr-0 mb-3 ml-3.5">
            <DollarSign size={18} className="text-emerald-300" />
          </div>
          <div>
            <p style={{ fontSize: '23px', fontWeight: 800, color: 'white', lineHeight: 1 }}>${valorTotal.toLocaleString('es-CO')}</p>
            <p className="mt-0.5" style={{ fontSize: '14px', color: 'rgba(255,255,255,0.5)' }}>Valor total{soloPaginaActual ? ' (esta página)' : ''}</p>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-100 border border-red-200 text-red-700 rounded-xl p-3 flex items-center gap-2 text-sm mb-5">
          <AlertTriangle size={16} />{error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">

        {showForm && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm h-fit xl:sticky top-6 p-6">
            <div className="mb-5" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 className="m-0" style={{ fontSize: '16px', fontWeight: 700, color: '#1e293b' }}>
                {editingId ? 'Editar Combo' : 'Registrar Combo'}
              </h3>
              <button onClick={handleCancelar}
                style={{ width: '28px', height: '28px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onMouseEnter={e => e.currentTarget.style.background = '#f1f5f9'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <X size={16} color="#64748b" />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="mb-1.5" style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Nombre *</label>
                <input
                  type="text"
                  name="nombre"
                  placeholder="Ej: Combo Tradicional"
                  value={formData.nombre}
                  onChange={(e) => {
                    const valor = e.target.value.slice(0, 40)  // Máximo 40 caracteres
                    handleChange({ target: { name: 'nombre', value: valor } })
                  }}
                  required
                  className="py-2.5 px-3.5" style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => { e.target.style.borderColor = '#6366f1'; e.target.style.boxShadow = '0 0 0 3px rgba(99,102,241,0.1)' }}
                  onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.boxShadow = 'none' }}
                />
              </div>

              <div>
                <label className="mb-2" style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Productos del combo *
                </label>
                <div style={{ position: 'relative' }}>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      placeholder="Buscar y agregar producto..."
                      value={buscarProducto}
                      onChange={e => { setBuscarProducto(e.target.value); setShowProductoPicker(true); }}
                      onFocus={() => setShowProductoPicker(true)}
                      className="pt-2.5 pr-3.5 pb-2.5 pl-9" style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                    />
                    <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                  </div>
                  {showProductoPicker && productosFiltrados.length > 0 && (
                    <div className="mt-1" style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'white', border: '1px solid #e2e8f0', borderRadius: '10px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', zIndex: 50, maxHeight: '200px', overflowY: 'auto' }}>
                      {productosFiltrados.map(p => (
                        <div key={p.id} onClick={() => agregarProducto(p)}
                          className="py-2.5 px-3.5" style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '14px', borderBottom: '1px solid #f1f5f9' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                          onMouseLeave={e => e.currentTarget.style.background = 'white'}>
                          <span style={{ fontWeight: 500, color: '#334155' }}>{p.nombre}</span>
                          <span style={{ fontSize: '11px', color: '#94a3b8' }}>{p.unidades_por_bandeja} und/bandeja</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {productosSeleccionados.length > 0 && (
                  <div className="mt-2.5" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {productosSeleccionados.map(p => (
                      <div key={p.producto_id} className="py-2 px-3" style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                        <div style={{ flex: 1 }}>
                          <p className="m-0" style={{ fontSize: '13px', fontWeight: 600, color: '#334155' }}>{p.nombre}</p>
                          <p className="m-0" style={{ fontSize: '11px', color: '#94a3b8' }}>unidades en el combo</p>
                        </div>
                        <input type="number" min="1" value={p.cantidad_unidades}
                          onChange={e => actualizarCantidad(p.producto_id, e.target.value)}
                          maxLength={5}
                          className="py-1.5 px-2" style={{ width: '64px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', fontWeight: 600, textAlign: 'center', outline: 'none', color: '#4f46e5' }}
                          onFocus={e => e.target.style.borderColor = '#6366f1'}
                          onBlur={e => e.target.style.borderColor = '#e2e8f0'} />
                        <button type="button" onClick={() => quitarProducto(p.producto_id)}
                          style={{ width: '28px', height: '28px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                          onMouseEnter={e => e.currentTarget.style.background = '#fef2f2'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                          <X size={14} color="#ef4444" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {productosSeleccionados.length === 0 && (
                  <div className="mt-2 p-3" style={{ background: '#fafafa', border: '1px dashed #e2e8f0', borderRadius: '10px', textAlign: 'center' }}>
                    <p className="m-0" style={{ fontSize: '12px', color: '#94a3b8' }}>Busca y agrega productos al combo</p>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5" style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Precio Frito *</label>
                <input type="number" name="precio_frito" placeholder="$ 0"
                  value={formData.precio_frito} onChange={handleChange} required min="0" step="0.01"
                  className="py-2.5 px-3.5" style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => { e.target.style.borderColor = '#6366f1'; e.target.style.boxShadow = '0 0 0 3px rgba(99,102,241,0.1)'; }}
                  onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.boxShadow = 'none'; }} />
              </div>

              {/* Precio Congelado */}
              <div>
                <label className="mb-1.5" style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Precio Congelado *</label>
                <input type="number" name="precio_congelado" placeholder="$ 0"
                  value={formData.precio_congelado} onChange={handleChange} required min="0" step="0.01"
                  className="py-2.5 px-3.5" style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                  onFocus={e => { e.target.style.borderColor = '#6366f1'; e.target.style.boxShadow = '0 0 0 3px rgba(99,102,241,0.1)'; }}
                  onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.boxShadow = 'none'; }} />
              </div>

              <div className="mt-1" style={{ display: 'flex', gap: '12px' }}>
                <button type="submit"
                  className="p-2.5" style={{ flex: 1, background: 'linear-gradient(to right, #4f46e5, #7c3aed)', color: 'white', borderRadius: '10px', fontWeight: 600, fontSize: '14px', border: 'none', cursor: 'pointer' }}>
                  {editingId ? 'Actualizar' : 'Guardar Combo'}
                </button>
                <button type="button" onClick={handleCancelar}
                  className="py-2.5 px-4" style={{ background: '#f1f5f9', border: 'none', borderRadius: '10px', fontWeight: 500, fontSize: '14px', cursor: 'pointer', color: '#475569' }}>
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}

        <div className={showForm ? 'xl:col-span-2' : 'xl:col-span-3'}
          style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: '16px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', overflow: 'hidden' }}>

          <div className="py-3 px-4" style={{ borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ position: 'relative', maxWidth: '360px' }}>
              <input type="text" placeholder="Buscar combo..." maxLength={50}
                value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
                className="pt-2.5 pr-4 pb-2.5 pl-10" style={{ width: '100%', border: '1px solid #e2e8f0', borderRadius: '10px', fontSize: '14px', outline: 'none', boxSizing: 'border-box' }}
                onFocus={e => { e.target.style.borderColor = '#6366f1'; e.target.style.boxShadow = '0 0 0 3px rgba(99,102,241,0.1)' }}
                onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.boxShadow = 'none' }} />
              <Search size={15} style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', pointerEvents: 'none' }} />
            </div>
          </div>

          {combos.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-400" role="status">
              {qBusqueda
                ? <>No se encontraron combos para &lsquo;<strong className="text-slate-600">{qBusqueda}</strong>&rsquo;</>
                : 'No hay combos registrados'}
            </div>
          ) : (
          <div
            className={`transition-opacity ${buscando ? 'opacity-60' : ''}`}
            aria-busy={buscando}
            style={{ overflowX: 'auto' }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '460px' }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  {[
                    { label: 'Combo', align: 'left' },
                    { label: 'Productos', align: 'left' },
                    { label: 'Precio frito', align: 'right' },
                    { label: 'Precio congelado', align: 'right' },
                    { label: 'Acciones', align: 'center' },
                  ].map(h => (
                    <th key={h.label} className="py-2.5 px-4" style={{ textAlign: h.align, fontSize: '11px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      {h.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {combos.map((combo) => (
                  <tr key={combo.id} style={{ borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                    onMouseLeave={e => e.currentTarget.style.background = 'white'}>
                    <td className="py-3 px-4" style={{ fontWeight: 600, color: '#334155', fontSize: '14px', whiteSpace: 'nowrap' }}>{combo.nombre}</td>
                    <td className="py-3 px-4" style={{ fontSize: '13px', color: '#334155' }}>
                      {combo.productos && combo.productos.length > 0 ? (
                        <span>{combo.productos.map(p => p.nombre).join(', ')}</span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>—</span>
                      )}
                    </td>
                    <td className="py-3 px-4" style={{ textAlign: 'right', fontWeight: 700, color: '#334155', fontSize: '14px', whiteSpace: 'nowrap' }}>
                      ${Number(combo.precio_frito || 0).toLocaleString('es-CO')}
                    </td>
                    <td className="py-3 px-4" style={{ textAlign: 'right', fontWeight: 700, color: '#334155', fontSize: '14px', whiteSpace: 'nowrap' }}>
                      ${Number(combo.precio_congelado || 0).toLocaleString('es-CO')}
                    </td>
                    <td className="py-3 px-4">
                      <div style={{ display: 'flex', justifyContent: 'center', gap: '4px' }}>
                        <button onClick={() => handleEdit(combo)}
                          style={{ width: '34px', height: '34px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#eef2ff'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                          <Pencil size={15} color="#4f46e5" />
                        </button>
                        <button onClick={() => { setDeleteId(combo.id); setDeleteNombre(combo.nombre); }}
                          style={{ width: '34px', height: '34px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#fef2f2'}
                          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                          <Trash2 size={15} color="#ef4444" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}

          {combos.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-5" style={{ borderTop: '1px solid #f1f5f9', background: '#f8fafc' }}>
              <span style={{ fontSize: '13px', color: '#64748b' }}>
                Mostrando <strong style={{ color: '#334155' }}>{combos.length}</strong> de{' '}
                <strong style={{ color: '#334155' }}>{totalCombos}</strong> combos
              </span>
              {totalPaginas > 1 && (
                <nav className="flex items-center gap-2" aria-label="Paginación de combos">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1 || buscando}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <ChevronLeft size={16} aria-hidden="true" /> Anterior
                  </button>
                  <span className="text-sm text-slate-500" aria-live="polite">
                    Página <strong className="text-slate-700">{page}</strong> de{' '}
                    <strong className="text-slate-700">{totalPaginas}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPaginas, p + 1))}
                    disabled={page >= totalPaginas || buscando}
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    Siguiente <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>
          )}
        </div>
      </div>

      {deleteId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="p-8" style={{ width: '100%', maxWidth: '400px', borderRadius: '20px', boxShadow: '0 25px 50px rgba(0,0,0,0.25)', textAlign: 'center', background: 'white' }}>
            <div className="mt-0 mr-auto mb-4 ml-auto" style={{ width: '56px', height: '56px', background: '#fef2f2', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AlertTriangle size={28} color="#ef4444" />
            </div>
            <p className="mb-2" style={{ fontWeight: 700, fontSize: '18px', color: '#1e293b' }}>Eliminar Combo</p>
            <p className="mb-6" style={{ color: '#64748b', fontSize: '14px', lineHeight: 1.6 }}>
              Seguro que deseas eliminar <strong style={{ color: '#4f46e5' }}>{deleteNombre}</strong>? Esta accion no se puede deshacer.
            </p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={() => { setDeleteId(null); setDeleteNombre(''); }}
                className="p-2.5" style={{ flex: 1, background: '#f1f5f9', border: 'none', borderRadius: '10px', fontWeight: 500, fontSize: '14px', cursor: 'pointer', color: '#475569' }}>
                Cancelar
              </button>
              <button onClick={handleDelete}
                className="p-2.5" style={{ flex: 1, background: '#ef4444', color: 'white', border: 'none', borderRadius: '10px', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
