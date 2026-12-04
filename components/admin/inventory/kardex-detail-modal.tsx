'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import OrderDetailModal from '@/components/admin/orders/order-detail-modal';

/* eslint-disable @typescript-eslint/no-explicit-any */

const MOVEMENT_LABEL: Record<string, string> = {
    entrada_compra: 'Compra / entrada',
    produccion_core: 'Armado de cores (entran cores)',
    consumo_armado_core: 'Material usado en armado',
    consumo_pedido: 'Consumo de pedido (despacho)',
    salida_venta: 'Venta / salida de bodega',
    merma_desperdicio: 'Desperdicio / merma',
    ajuste_manual: 'Ajuste por conteo',
    anulacion_compra: 'Anulación de compra',
    consumo_interno: 'Consumo interno',
};
const STATUS_LABEL: Record<string, string> = {
    pendiente: 'Pendiente oficina',
    en_cola: 'En cola',
    en_embobinado: 'En embobinado',
    listo_despacho: 'Listo para despacho',
    enviado: 'Enviado',
    entregado: 'Entregado',
    cancelado: 'Cancelado',
    pagada: 'Pagada',
    parcial: 'Abono parcial',
    anulada: 'Anulada',
};
const REASON_LABEL: Record<string, string> = {
    refile: 'Refile',
    arranque: 'Arranque / cambio',
    rollo_defectuoso: 'Rollo defectuoso',
    rotura: 'Rotura de película',
    core_danado: 'Core dañado',
    dano_bodega: 'Daño en bodega',
    obsoleto: 'Obsoleto',
    otro: 'Otro',
};

const cop = (n: any) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
const num = (n: any, d = 2) => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: d });
const fmtDate = (s?: string | null) =>
    s ? new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const fmtDateTime = (s?: string | null) =>
    s ? new Date(s).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '—';

/** Signo real del movimiento: ajustes y desperdicio guardan el signo en la cantidad */
function signed(m: any): { sign: '+' | '-'; qty: number } {
    const q = Number(m.quantity);
    if (m.movement_type === 'ajuste_manual') return { sign: q >= 0 ? '+' : '-', qty: Math.abs(q) };
    if (m.movement_type === 'merma_desperdicio') return { sign: q < 0 ? '+' : '-', qty: Math.abs(q) };
    const ins = ['entrada_compra', 'produccion_core'].includes(m.movement_type);
    return { sign: ins ? '+' : '-', qty: Math.abs(q) };
}

/**
 * Detalle de un movimiento del Kardex (RPC kardex_movement_detail): qué se movió, quién, cuándo, a qué costo
 * y el documento que lo originó (pedido, factura de compra, desperdicio o armado de cores), con los demás
 * movimientos de la misma operación.
 */
export default function KardexDetailModal({ movementId, onClose }: { movementId: string; onClose: () => void }) {
    const [supabase] = useState(() => createClient());
    const [data, setData] = useState<any | null>(null);
    const [loading, setLoading] = useState(true);
    const [orderId, setOrderId] = useState<string | null>(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;

    useEffect(() => {
        let alive = true;
        (async () => {
            setLoading(true);
            const { data: d, error } = await supabase.rpc('kardex_movement_detail', { p_id: movementId });
            if (!alive) return;
            setLoading(false);
            if (error) {
                toast.error('No se pudo cargar el detalle: ' + error.message);
                closeRef.current();
                return;
            }
            setData(d);
        })();
        return () => {
            alive = false;
        };
    }, [supabase, movementId]);

    const m = data?.movement;
    const s = m ? signed(m) : null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E4040]/60 p-2 sm:p-4" onClick={onClose}>
            <div
                className="max-h-[calc(100dvh-1rem)] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#C8CDC9] bg-[#FDFDFD] shadow-2xl sm:max-h-[92vh]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#C8CDC9] bg-[#FDFDFD] px-4 py-4 sm:px-6">
                    <div>
                        <h3 className="font-heading text-base font-bold text-[#2E4040]">Detalle del movimiento</h3>
                        <p className="text-[11px] text-[#949E97]">{m ? MOVEMENT_LABEL[m.movement_type] || m.movement_type : 'Cargando…'}</p>
                    </div>
                    <button onClick={onClose} className="rounded-md p-1 text-[#949E97] hover:bg-[#C8CDC9]/30" aria-label="Cerrar">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {loading || !m || !s ? (
                    <div className="flex justify-center py-16">
                        <Loader2 className="h-6 w-6 animate-spin text-[#3F8346]" />
                    </div>
                ) : (
                    <div className="space-y-4 px-4 py-5 text-xs text-[#2E4040] sm:px-6">
                        {/* Movimiento */}
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <Kpi label="Producto" value={m.item_name} wide />
                            <Kpi
                                label="Cantidad"
                                value={`${s.sign}${num(s.qty)} ${m.unit}`}
                                className={s.sign === '+' ? 'text-emerald-700' : 'text-purple-700'}
                            />
                            <Kpi label="Costo unitario" value={`${cop(m.unit_cost)} / ${m.unit === 'cores' ? 'core' : m.unit}`} />
                            <Kpi label="Costo total" value={cop(Math.abs(Number(m.total_cost)))} />
                        </div>
                        <Box title="Registro">
                            <Row k="Fecha y hora" v={fmtDateTime(m.created_at)} />
                            <Row k="Registrado por" v={m.user_name || 'Sistema'} />
                            <Row k="Tipo" v={MOVEMENT_LABEL[m.movement_type] || m.movement_type} />
                            {m.notes && <Row k="Notas" v={<span className="whitespace-pre-wrap">{m.notes}</span>} />}
                        </Box>

                        {/* Pedido */}
                        {data.order && (
                            <Box title={`Pedido #${data.order.order_number}`}>
                                <Row k="Cliente" v={data.order.client_name} />
                                <Row
                                    k="Documento"
                                    v={`${data.order.document_type === 'remision' ? 'Remisión' : 'Factura'}${data.order.invoice_number ? ` ${data.order.invoice_number}` : ' (sin número aún)'}`}
                                />
                                <Row k="Estado" v={STATUS_LABEL[data.order.status] || data.order.status} />
                                <Row k="Entrega" v={fmtDate(data.order.delivery_date)} />
                                <Row k="Total del pedido" v={`${cop(data.order.total_amount)} (sin IVA ${cop(data.order.subtotal)})`} />
                                {data.order.lines.length > 0 && (
                                    <div className="mt-2 rounded-md bg-[#F5F7F6] p-2">
                                        <div className="mb-1 text-[10px] font-semibold text-[#949E97]">Línea del pedido que usó este producto</div>
                                        {data.order.lines.map((l: any, i: number) => (
                                            <div key={i} className="flex flex-wrap justify-between gap-2 py-0.5">
                                                <span>
                                                    {l.kind === 'stretch'
                                                        ? `${l.quantity} rollos de ${num(l.length_cm)} cm · ${num(l.weight_grams)} g (core ${num(l.core_weight_grams)} g, stretch ${num(Number(l.weight_grams) - Number(l.core_weight_grams))} g)`
                                                        : `${l.description} · ${num(l.quantity)} ${l.unit}`}
                                                </span>
                                                <span className="font-semibold">
                                                    {cop(l.unit_price)} c/u · {cop(l.subtotal)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <button
                                    onClick={() => setOrderId(data.order.id)}
                                    className="mt-2 flex items-center gap-1.5 rounded-md border border-[#C8CDC9] px-3 py-1.5 font-semibold hover:bg-[#C8CDC9]/20"
                                >
                                    <Eye className="h-3.5 w-3.5" /> Ver el pedido completo
                                </button>
                            </Box>
                        )}

                        {/* Factura de compra */}
                        {data.invoice && (
                            <Box title={`Factura de compra ${data.invoice.invoice_number}`}>
                                <Row k="Proveedor" v={`${data.invoice.supplier_name}${data.invoice.supplier_nit ? ` · NIT ${data.invoice.supplier_nit}` : ''}`} />
                                <Row k="Emisión / vence" v={`${fmtDate(data.invoice.issue_date)} · ${fmtDate(data.invoice.due_date)}`} />
                                <Row
                                    k="Total"
                                    v={`${cop(data.invoice.total)} (subtotal ${cop(data.invoice.subtotal)} + IVA ${cop(data.invoice.tax_amount)}${Number(data.invoice.withholding_amount) ? ` − retención ${cop(data.invoice.withholding_amount)}` : ''})`}
                                />
                                <Row k="Pagado" v={`${cop(data.invoice.paid_amount)} · ${STATUS_LABEL[data.invoice.status] || data.invoice.status}`} />
                                {data.invoice.annulled_reason && <Row k="Anulada por" v={data.invoice.annulled_reason} />}
                                <div className="mt-2 overflow-x-auto">
                                    <table className="w-full min-w-[420px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                        <thead className="text-[10px] text-[#949E97]">
                                            <tr className="border-b border-[#C8CDC9] text-left">
                                                <th className="py-1 pr-2">Línea</th>
                                                <th className="py-1 pr-2 text-right">Cantidad</th>
                                                <th className="py-1 pr-2 text-right">Costo unit.</th>
                                                <th className="py-1 text-right">Subtotal</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {data.invoice.lines.map((l: any, i: number) => (
                                                <tr key={i} className={l.is_this ? 'bg-emerald-50 font-semibold' : ''}>
                                                    <td className="py-1 pr-2">
                                                        {l.description}
                                                        {l.is_this && <span className="ml-1 text-[10px] text-emerald-700">← este movimiento</span>}
                                                    </td>
                                                    <td className="py-1 pr-2 text-right">
                                                        {num(l.quantity)} {l.unit}
                                                    </td>
                                                    <td className="py-1 pr-2 text-right">{cop(l.unit_cost)}</td>
                                                    <td className="py-1 text-right">{cop(l.subtotal)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </Box>
                        )}

                        {/* Desperdicio */}
                        {data.waste && (
                            <Box title="Documento de desperdicio">
                                <Row k="Fecha" v={fmtDate(data.waste.waste_date)} />
                                <Row k="Causa" v={REASON_LABEL[data.waste.reason] || data.waste.reason} />
                                <Row k="Cantidad" v={`${num(data.waste.quantity)} ${data.waste.unit} · ${cop(data.waste.total_cost)}`} />
                                {data.waste.notes && <Row k="Notas" v={data.waste.notes} />}
                                <Row
                                    k="Estado"
                                    v={
                                        data.waste.status === 'anulado' ? (
                                            <span className="text-red-700">Anulado {fmtDate(data.waste.annulled_at)} · {data.waste.annul_reason}</span>
                                        ) : (
                                            'Activo'
                                        )
                                    }
                                />
                            </Box>
                        )}

                        {/* Armado de cores */}
                        {data.assembly && (
                            <Box title="Armado de cores">
                                <Row k="Fecha del trabajo" v={fmtDate(data.assembly.assembly_date)} />
                                <Row k="Medida" v={`${data.assembly.core_name} · ${num(data.assembly.units, 0)} cores`} />
                                <Row k="Material usado" v={`${num(data.assembly.kg_used, 3)} kg · ${cop(data.assembly.material_cost)}`} />
                                <Row
                                    k="Mano de obra"
                                    v={`Armado ${cop(data.assembly.assembly_total)}${Number(data.assembly.cardboard_cut_total) ? ` · corte de cartón ${cop(data.assembly.cardboard_cut_total)}` : ''}`}
                                />
                                {data.assembly.workers.length > 0 && (
                                    <div className="mt-2 rounded-md bg-[#F5F7F6] p-2">
                                        <div className="mb-1 text-[10px] font-semibold text-[#949E97]">Quién trabajó</div>
                                        {data.assembly.workers.map((w: any, i: number) => (
                                            <div key={i} className="flex justify-between gap-2 py-0.5">
                                                <span>
                                                    {w.name} · {w.kind === 'corte_carton' ? 'corte de cartón' : 'armado'}
                                                </span>
                                                <span className="font-semibold">
                                                    {cop(w.amount)} {w.paid ? <span className="text-emerald-700">· pagado</span> : <span className="text-amber-700">· por pagar</span>}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Box>
                        )}

                        {!data.order && !data.invoice && !data.waste && !data.assembly && (
                            <p className="rounded-md bg-[#F5F7F6] px-3 py-2 text-[#949E97]">
                                {m.movement_type === 'ajuste_manual'
                                    ? 'Ajuste hecho a mano (conteo físico o inventario inicial): el motivo está en las notas.'
                                    : 'Este movimiento no está vinculado a un pedido, factura, desperdicio ni armado.'}
                            </p>
                        )}

                        {/* Misma operación */}
                        {data.siblings.length > 0 && (
                            <Box title="Otros movimientos de la misma operación">
                                <ul className="divide-y divide-[#C8CDC9]/50">
                                    {data.siblings.map((o: any) => {
                                        const os = signed(o);
                                        return (
                                            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                                                <span className="flex items-center gap-1.5">
                                                    <ArrowRight className="h-3 w-3 text-[#949E97]" />
                                                    {MOVEMENT_LABEL[o.movement_type] || o.movement_type} · <b>{o.item_name}</b>
                                                </span>
                                                <span className={`font-semibold ${os.sign === '+' ? 'text-emerald-700' : 'text-purple-700'}`}>
                                                    {os.sign}
                                                    {num(os.qty)} {o.unit} · {cop(Math.abs(Number(o.total_cost)))}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </Box>
                        )}
                    </div>
                )}
            </div>
            {orderId && (
                <div onClick={(e) => e.stopPropagation()}>
                    <OrderDetailModal orderId={orderId} onClose={() => setOrderId(null)} />
                </div>
            )}
        </div>
    );
}

function Kpi({ label, value, className = 'text-[#2E4040]', wide }: { label: string; value: string; className?: string; wide?: boolean }) {
    return (
        <div className={`rounded-lg border border-[#C8CDC9] bg-white px-3 py-2.5 ${wide ? 'col-span-2 sm:col-span-1' : ''}`}>
            <div className="text-[10px] font-semibold text-[#949E97]">{label}</div>
            <div className={`text-sm font-bold ${className}`}>{value}</div>
        </div>
    );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="rounded-lg border border-[#C8CDC9] bg-white p-3 sm:p-4">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#949E97]">{title}</h4>
            {children}
        </section>
    );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
    return (
        <div className="flex justify-between gap-3 py-0.5">
            <span className="shrink-0 text-[#949E97]">{k}</span>
            <span className="text-right font-medium">{v ?? '—'}</span>
        </div>
    );
}
