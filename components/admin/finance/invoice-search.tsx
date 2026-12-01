'use client';

import { useEffect, useMemo, useState } from 'react';
import { Eye, FileDown, Loader2, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { DOCUMENT_FILTERS, type DocumentFilter } from '@/lib/documents';
import { downloadRemisionesPdf } from '@/lib/remision-pdf';
import OrderDetailModal from '@/components/admin/orders/order-detail-modal';

type Row = {
    id: string;
    order_number: number;
    invoice_number: string | null;
    document_type: 'factura' | 'remision';
    status: string;
    is_historical: boolean;
    doc_date: string;
    subtotal: number;
    tax_amount: number;
    total_amount: number;
    paid_amount: number;
    due_date: string | null;
    client_name: string;
    nit_rut: string | null;
    cost: number;
    cost_pending: boolean;
    margin: number;
    margin_pct: number | null;
};

type Range = 'todo' | 'mes' | 'mes_anterior' | '90' | 'personalizado';

const cop = (n: number) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDate = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });

function rangeDates(r: Range, from: string, to: string): [string | null, string | null] {
    const now = new Date();
    if (r === 'mes') return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(now)];
    if (r === 'mes_anterior') return [iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))];
    if (r === '90') return [iso(new Date(now.getTime() - 89 * 86400000)), iso(now)];
    if (r === 'personalizado') return [from || null, to || null];
    return [null, null];
}

const marginClass = (pct: number | null) =>
    pct == null ? 'text-[#949E97]' : pct < 0 ? 'text-red-700' : pct < 10 ? 'text-amber-700' : 'text-emerald-700';

/**
 * Dashboard → Buscar factura: por número (FE 310, REM 88, 88), cliente, NIT o # de pedido, con el
 * margen de cada venta (costo histórico del Excel o costo real del Kardex) y PDF de las remisiones.
 */
export default function InvoiceSearch() {
    const [supabase] = useState(() => createClient());
    const [query, setQuery] = useState('');
    const [debounced, setDebounced] = useState('');
    const [documents, setDocuments] = useState<DocumentFilter>('todos');
    const [range, setRange] = useState<Range>('todo');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [pdfBusy, setPdfBusy] = useState<string | null>(null);
    const [detailId, setDetailId] = useState<string | null>(null);

    useEffect(() => {
        const t = setTimeout(() => setDebounced(query), 350);
        return () => clearTimeout(t);
    }, [query]);

    useEffect(() => {
        let alive = true;
        (async () => {
            setLoading(true);
            const [f, t] = rangeDates(range, from, to);
            const { data, error } = await supabase.rpc('invoice_lookup', {
                p_query: debounced.trim() || undefined,
                p_documents: documents,
                p_from: f ?? undefined,
                p_to: t ?? undefined,
                p_limit: 500,
            });
            if (!alive) return;
            setLoading(false);
            if (error) return toast.error('No se pudo buscar: ' + error.message);
            setRows(((data as unknown) as Row[]) || []);
            setSelected(new Set());
        })();
        return () => {
            alive = false;
        };
    }, [supabase, debounced, documents, range, from, to]);

    const totals = useMemo(() => {
        const done = rows.filter((r) => !r.cost_pending);
        const sales = done.reduce((a, r) => a + Number(r.subtotal), 0);
        const cost = done.reduce((a, r) => a + Number(r.cost), 0);
        return { count: rows.length, sales, cost, margin: sales - cost, pct: sales > 0 ? ((sales - cost) / sales) * 100 : null, pending: rows.length - done.length };
    }, [rows]);

    const remisiones = rows.filter((r) => r.document_type === 'remision');
    const single = rows.length === 1 ? rows[0] : null;

    const pdf = async (ids: string[], key: string, fileName?: string) => {
        if (ids.length === 0) return toast.error('No hay remisiones para exportar');
        setPdfBusy(key);
        try {
            await downloadRemisionesPdf(supabase, ids, fileName);
        } catch (e: any) {
            toast.error('No se pudo generar el PDF: ' + (e?.message || e));
        } finally {
            setPdfBusy(null);
        }
    };

    const toggle = (id: string) =>
        setSelected((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });

    return (
        <div className="space-y-4">
            {/* Buscador */}
            <div className="space-y-3 rounded-xl border border-[#C8CDC9] bg-white p-4 shadow-sm">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#949E97]" />
                    <input
                        autoFocus
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Número de factura o remisión (FE 310, REM 88, 88), cliente, NIT o # de pedido"
                        className="w-full rounded-lg border border-[#C8CDC9] py-2.5 pl-9 pr-9 text-sm text-[#2E4040] focus:border-[#3F8346] focus:outline-none"
                        aria-label="Buscar factura"
                    />
                    {query && (
                        <button onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#949E97] hover:bg-[#C8CDC9]/30" aria-label="Limpiar búsqueda">
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                        value={documents}
                        onChange={(e) => setDocuments(e.target.value as DocumentFilter)}
                        className="rounded border border-[#C8CDC9] px-2.5 py-1.5 text-xs focus:border-[#3F8346] focus:outline-none"
                        aria-label="Documento"
                    >
                        {DOCUMENT_FILTERS.map((d) => (
                            <option key={d.value} value={d.value}>
                                {d.label}
                            </option>
                        ))}
                    </select>
                    {(
                        [
                            ['todo', 'Todas las fechas'],
                            ['mes', 'Este mes'],
                            ['mes_anterior', 'Mes anterior'],
                            ['90', 'Últimos 90 días'],
                            ['personalizado', 'Personalizado'],
                        ] as [Range, string][]
                    ).map(([v, l]) => (
                        <button
                            key={v}
                            onClick={() => setRange(v)}
                            className={`rounded-full px-3 py-1 font-semibold ${range === v ? 'bg-[#2E4040] text-white' : 'border border-[#C8CDC9] text-[#2E4040] hover:bg-[#C8CDC9]/20'}`}
                        >
                            {l}
                        </button>
                    ))}
                    {range === 'personalizado' && (
                        <span className="flex items-center gap-1">
                            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded border border-[#C8CDC9] px-2 py-1 text-xs" aria-label="Desde" />
                            <span className="text-[#949E97]">a</span>
                            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded border border-[#C8CDC9] px-2 py-1 text-xs" aria-label="Hasta" />
                        </span>
                    )}
                </div>
            </div>

            {/* Resultado único: tarjeta grande con el margen */}
            {single && !loading && (
                <div className="rounded-xl border-2 border-[#3F8346]/40 bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                            <div className="text-2xl font-bold text-[#2E4040]">{single.invoice_number || `Pedido #${single.order_number}`}</div>
                            <div className="text-sm text-[#2E4040]">{single.client_name}</div>
                            <div className="text-xs text-[#949E97]">
                                {fmtDate(single.doc_date)} · Pedido #{single.order_number} · {single.document_type === 'remision' ? 'Remisión' : 'Factura'}
                                {single.is_historical ? ' · histórico' : ''}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button onClick={() => setDetailId(single.id)} className="flex items-center gap-1.5 rounded-md border border-[#C8CDC9] px-3 py-1.5 text-xs font-semibold text-[#2E4040] hover:bg-[#C8CDC9]/20">
                                <Eye className="h-3.5 w-3.5" /> Ver pedido
                            </button>
                            {single.document_type === 'remision' && (
                                <button
                                    onClick={() => pdf([single.id], single.id)}
                                    disabled={pdfBusy !== null}
                                    className="flex items-center gap-1.5 rounded-md bg-[#2E4040] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f2c2c] disabled:opacity-50"
                                >
                                    {pdfBusy === single.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />} PDF
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Kpi label="Venta sin IVA" value={cop(single.subtotal)} />
                        <Kpi label="Costo" value={single.cost_pending ? 'Al despachar' : cop(single.cost)} />
                        <Kpi label="Margen" value={single.cost_pending ? '—' : cop(single.margin)} className={marginClass(single.margin_pct)} />
                        <Kpi
                            label="Margen %"
                            value={single.cost_pending || single.margin_pct == null ? '—' : `${Number(single.margin_pct).toLocaleString('es-CO')} %`}
                            className={marginClass(single.margin_pct)}
                        />
                    </div>
                    {single.cost_pending && (
                        <p className="mt-2 text-[11px] text-[#949E97]">El costo real se conoce cuando el pedido pasa a "Listo para despacho" (descuenta inventario).</p>
                    )}
                </div>
            )}

            {/* Totales del listado */}
            {rows.length > 1 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <Kpi label="Documentos" value={String(totals.count)} />
                    <Kpi label="Venta sin IVA" value={cop(totals.sales)} />
                    <Kpi label="Costo" value={cop(totals.cost)} />
                    <Kpi label="Margen" value={cop(totals.margin)} className={marginClass(totals.pct)} />
                    <Kpi label="Margen %" value={totals.pct == null ? '—' : `${totals.pct.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`} className={marginClass(totals.pct)} />
                </div>
            )}
            {totals.pending > 0 && rows.length > 1 && (
                <p className="text-[11px] text-[#949E97]">{totals.pending} pedido(s) aún en producción no entran en los totales (su costo se conoce al despachar).</p>
            )}

            {/* PDF de remisiones */}
            {remisiones.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={() => pdf([...selected], 'sel')}
                        disabled={selected.size === 0 || pdfBusy !== null}
                        className="flex items-center gap-1.5 rounded-md bg-[#2E4040] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f2c2c] disabled:opacity-40"
                    >
                        {pdfBusy === 'sel' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                        PDF de seleccionadas ({selected.size})
                    </button>
                    <button
                        onClick={() => pdf(remisiones.map((r) => r.id), 'all')}
                        disabled={pdfBusy !== null}
                        className="flex items-center gap-1.5 rounded-md border border-[#2E4040] px-3 py-1.5 text-xs font-semibold text-[#2E4040] hover:bg-[#C8CDC9]/20 disabled:opacity-40"
                    >
                        {pdfBusy === 'all' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                        PDF de las {remisiones.length} remisiones listadas
                    </button>
                </div>
            )}

            {/* Tabla */}
            <div className="overflow-hidden rounded-xl border border-[#C8CDC9] bg-white shadow-sm">
                {loading ? (
                    <div className="flex justify-center py-12">
                        <Loader2 className="h-6 w-6 animate-spin text-[#3F8346]" />
                    </div>
                ) : rows.length === 0 ? (
                    <p className="py-12 text-center text-sm text-[#949E97]">No se encontraron facturas ni remisiones.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[860px] text-xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
                            <thead className="border-b border-[#C8CDC9] bg-[#C8CDC9]/20 text-[10px] font-semibold text-[#2E4040]">
                                <tr className="text-left">
                                    <th className="w-8 px-3 py-2.5" aria-label="Seleccionar"></th>
                                    <th className="px-3 py-2.5">Número</th>
                                    <th className="px-3 py-2.5">Fecha</th>
                                    <th className="px-3 py-2.5">Cliente</th>
                                    <th className="px-3 py-2.5 text-right">Venta sin IVA</th>
                                    <th className="px-3 py-2.5 text-right">Costo</th>
                                    <th className="px-3 py-2.5 text-right">Margen</th>
                                    <th className="px-3 py-2.5 text-right">Margen %</th>
                                    <th className="px-3 py-2.5 text-right">Saldo</th>
                                    <th className="px-3 py-2.5" aria-label="Acciones"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#C8CDC9]/50 text-[#2E4040]">
                                {rows.map((r) => {
                                    const bal = Math.max(Number(r.total_amount) - Number(r.paid_amount || 0), 0);
                                    return (
                                        <tr key={r.id} className="hover:bg-slate-50/80">
                                            <td className="px-3 py-2">
                                                {r.document_type === 'remision' && (
                                                    <input
                                                        type="checkbox"
                                                        checked={selected.has(r.id)}
                                                        onChange={() => toggle(r.id)}
                                                        className="h-3.5 w-3.5 accent-[#3F8346]"
                                                        aria-label={`Seleccionar ${r.invoice_number}`}
                                                    />
                                                )}
                                            </td>
                                            <td className="px-3 py-2">
                                                <div className="font-bold">{r.invoice_number || '—'}</div>
                                                <div className="text-[10px] text-[#949E97]">
                                                    Pedido #{r.order_number}
                                                    {r.is_historical ? ' · histórico' : ''}
                                                </div>
                                            </td>
                                            <td className="whitespace-nowrap px-3 py-2">{fmtDate(r.doc_date)}</td>
                                            <td className="max-w-[220px] truncate px-3 py-2" title={r.client_name}>
                                                {r.client_name}
                                            </td>
                                            <td className="px-3 py-2 text-right">{cop(r.subtotal)}</td>
                                            <td className="px-3 py-2 text-right">{r.cost_pending ? <span className="text-[#949E97]">Al despachar</span> : cop(r.cost)}</td>
                                            <td className={`px-3 py-2 text-right font-semibold ${marginClass(r.margin_pct)}`}>{r.cost_pending ? '—' : cop(r.margin)}</td>
                                            <td className={`px-3 py-2 text-right font-bold ${marginClass(r.margin_pct)}`}>
                                                {r.cost_pending || r.margin_pct == null ? '—' : `${Number(r.margin_pct).toLocaleString('es-CO')} %`}
                                            </td>
                                            <td className={`px-3 py-2 text-right ${bal > 0 ? 'text-amber-700' : 'text-[#949E97]'}`}>{bal > 0 ? cop(bal) : 'Pagado'}</td>
                                            <td className="whitespace-nowrap px-3 py-2 text-right">
                                                <button onClick={() => setDetailId(r.id)} className="rounded p-1.5 hover:bg-[#C8CDC9]/40" title="Ver el pedido" aria-label={`Ver pedido #${r.order_number}`}>
                                                    <Eye className="h-4 w-4" />
                                                </button>
                                                {r.document_type === 'remision' && (
                                                    <button
                                                        onClick={() => pdf([r.id], r.id)}
                                                        disabled={pdfBusy !== null}
                                                        className="rounded p-1.5 hover:bg-[#C8CDC9]/40 disabled:opacity-40"
                                                        title={`Descargar ${r.invoice_number} en PDF`}
                                                        aria-label={`PDF ${r.invoice_number}`}
                                                    >
                                                        {pdfBusy === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {rows.length >= 500 && <p className="text-[11px] text-[#949E97]">Se muestran los 500 más recientes: afina la búsqueda o el rango de fechas.</p>}

            {detailId && <OrderDetailModal orderId={detailId} onClose={() => setDetailId(null)} />}
        </div>
    );
}

function Kpi({ label, value, className = 'text-[#2E4040]' }: { label: string; value: string; className?: string }) {
    return (
        <div className="rounded-lg border border-[#C8CDC9] bg-white px-3 py-2.5">
            <div className="text-[10px] font-semibold text-[#949E97]">{label}</div>
            <div className={`text-base font-bold ${className}`}>{value}</div>
        </div>
    );
}
