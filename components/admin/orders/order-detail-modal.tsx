'use client';

import { useEffect, useState } from 'react';
import { Loader2, X, ArrowLeft, FileDown } from 'lucide-react';
import { downloadRemisionesPdf } from '@/lib/remision-pdf';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';

/* eslint-disable @typescript-eslint/no-explicit-any */

const STATUS_LABEL: Record<string, string> = {
    pendiente: 'Pendiente oficina',
    en_cola: 'En cola planta',
    en_embobinado: 'En embobinado',
    listo_despacho: 'Listo para despacho',
    enviado: 'Enviado',
    entregado: 'Entregado',
    cancelado: 'Cancelado',
};
const PRIORITY_LABEL: Record<string, string> = { baja: 'Baja', normal: 'Normal', alta: 'Alta', urgente: 'Urgente' };
const KIND_LABEL: Record<string, string> = { insumo: 'Producto', bobina: 'Bobina', core: 'Core', material_core: 'Material de cores' };
const REASON_LABEL: Record<string, string> = {
    refile: 'Refile',
    arranque: 'Arranque',
    rollo_defectuoso: 'Rollo defectuoso',
    rotura: 'Rotura',
    core_danado: 'Core dañado',
    dano_bodega: 'Daño en bodega',
    obsoleto: 'Obsoleto',
    otro: 'Otro',
};
const TIMELINE: { key: string; label: string }[] = [
    { key: 'created_at', label: 'Creado' },
    { key: 'started_at', label: 'Inició embobinado' },
    { key: 'completed_at', label: 'Listo para despacho' },
    { key: 'shipped_at', label: 'Enviado' },
    { key: 'delivered_at', label: 'Entregado' },
];

const cop = (n: number) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
const fmtN = (n: number, d = 2) => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: d });
const fmtDate = (s?: string | null) =>
    s ? new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const fmtDateTime = (s?: string | null) =>
    s
        ? new Date(s).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
        : '—';
const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '');

/** Vista completa de un pedido (solo lectura): cliente, producción, rollos, productos, valores, pagos, entregas parciales y desperdicio. */
export default function OrderDetailModal({ orderId, onClose }: { orderId: string; onClose: () => void }) {
    const [supabase] = useState(() => createClient());
    const [currentId, setCurrentId] = useState(orderId);
    const [history, setHistory] = useState<string[]>([]);
    const [order, setOrder] = useState<any | null>(null);
    const [children, setChildren] = useState<any[]>([]);
    const [waste, setWaste] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [pdfBusy, setPdfBusy] = useState(false);

    useEffect(() => {
        let alive = true;
        (async () => {
            setLoading(true);
            const [o, ch, w] = await Promise.all([
                supabase
                    .from('orders')
                    .select(
                        `*, client:clients(*), creator:profiles!orders_created_by_fkey(full_name),
                         items:order_items(*, raw_material:raw_materials(name, color, width_cm, caliber_microns),
                                           core:core_specifications(name, length_cm, core_material:core_materials(name))),
                         products:order_products(*),
                         payments:customer_payments(*, account:treasury_accounts(name))`
                    )
                    .eq('id', currentId)
                    .single(),
                supabase.from('orders').select('id, order_number, status, total_amount').eq('parent_order_id', currentId).order('order_number'),
                supabase.from('waste_records').select('*').eq('order_id', currentId).order('waste_date'),
            ]);
            if (!alive) return;
            if (o.error) {
                toast.error('No se pudo cargar el pedido: ' + o.error.message);
                setLoading(false);
                return;
            }
            let parent: any = null;
            if (o.data.parent_order_id) {
                const pr = await supabase.from('orders').select('id, order_number').eq('id', o.data.parent_order_id).maybeSingle();
                parent = pr.data;
            }
            if (!alive) return;
            setOrder({ ...o.data, parent });
            setChildren(ch.data || []);
            setWaste(w.data || []);
            setLoading(false);
        })();
        return () => {
            alive = false;
        };
    }, [supabase, currentId]);

    const goTo = (id: string) => {
        setHistory((h) => [...h, currentId]);
        setCurrentId(id);
    };
    const goBack = () => {
        setHistory((h) => {
            const prev = h[h.length - 1];
            if (prev) setCurrentId(prev);
            return h.slice(0, -1);
        });
    };

    const items: any[] = order?.items || [];
    const products: any[] = order?.products || [];
    const payments: any[] = [...(order?.payments || [])].sort((a, b) => String(a.payment_date).localeCompare(String(b.payment_date)));
    const totalRolls = items.reduce((a, i) => a + Number(i.quantity), 0);
    const totalFilmKg = items.reduce(
        (a, i) => a + (Math.max(Number(i.weight_grams || 0) - Number(i.core_weight_grams || 0), 0) * Number(i.quantity)) / 1000,
        0
    );
    const balance = order ? Math.max(Number(order.total_amount) - Number(order.paid_amount || 0), 0) : 0;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E4040]/60 p-2 sm:p-4" onClick={onClose}>
            <div
                className="max-h-[calc(100dvh-1rem)] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#C8CDC9] bg-[#FDFDFD] shadow-2xl sm:max-h-[92vh]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#C8CDC9] bg-[#FDFDFD] px-4 py-4 sm:px-6">
                    <div className="flex min-w-0 items-center gap-2">
                        {history.length > 0 && (
                            <button onClick={goBack} className="rounded-md p-1 text-[#949E97] hover:bg-[#C8CDC9]/30" aria-label="Volver">
                                <ArrowLeft className="h-5 w-5" />
                            </button>
                        )}
                        <div className="min-w-0">
                            <h3 className="font-heading text-base font-bold text-[#2E4040]">
                                Pedido #{order?.order_number ?? '…'}
                                {order?.invoice_number && <span className="ml-2 text-sm font-semibold text-[#949E97]">{order.invoice_number}</span>}
                            </h3>
                            <p className="truncate text-[11px] text-[#949E97]">{order?.client?.business_name}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {order?.document_type === 'remision' && !loading && (
                            <button
                                onClick={async () => {
                                    setPdfBusy(true);
                                    try {
                                        await downloadRemisionesPdf(supabase, [order.id]);
                                    } catch (e: any) {
                                        toast.error('No se pudo generar el PDF: ' + (e?.message || e));
                                    } finally {
                                        setPdfBusy(false);
                                    }
                                }}
                                disabled={pdfBusy}
                                className="flex items-center gap-1.5 rounded-md bg-[#2E4040] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f2c2c] disabled:opacity-50"
                            >
                                {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />} PDF remisión
                            </button>
                        )}
                        <button onClick={onClose} className="rounded-md p-1 text-[#949E97] hover:bg-[#C8CDC9]/30" aria-label="Cerrar">
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                </div>

                {loading || !order ? (
                    <div className="flex justify-center py-16">
                        <Loader2 className="h-6 w-6 animate-spin text-[#3F8346]" />
                    </div>
                ) : (
                    <div className="space-y-5 px-4 py-5 text-xs text-[#2E4040] sm:px-6">
                        {/* Estado y etiquetas */}
                        <div className="flex flex-wrap gap-1.5">
                            <Chip className="bg-[#2E4040] text-white">{STATUS_LABEL[order.status] || order.status}</Chip>
                            <Chip>Prioridad {PRIORITY_LABEL[order.priority] || order.priority}</Chip>
                            <Chip>{order.document_type === 'remision' ? 'Remisión' : 'Factura'}</Chip>
                            <Chip>{order.apply_vat ? `Con IVA ${fmtN(Number(order.vat_rate ?? 0.19) * 100)} %` : 'Sin IVA'}</Chip>
                            {order.is_historical && <Chip className="bg-slate-200">Histórico (Excel)</Chip>}
                            {order.parent && (
                                <button onClick={() => goTo(order.parent.id)} className="rounded-full bg-purple-100 px-2.5 py-1 text-[11px] font-semibold text-purple-800 hover:bg-purple-200">
                                    Entrega parcial de #{order.parent.order_number} →
                                </button>
                            )}
                        </div>

                        {/* Cliente y entrega */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Box title="Cliente">
                                <Row k="Razón social" v={order.client?.business_name} />
                                <Row k="NIT / RUT" v={order.client?.nit_rut || '—'} />
                                <Row k="Contacto" v={order.client?.contact_name} />
                                <Row k="Teléfono" v={order.client?.phone} />
                                {order.client?.email && <Row k="Correo" v={order.client.email} />}
                            </Box>
                            <Box title="Entrega">
                                <Row k="Fecha de entrega" v={fmtDate(order.delivery_date)} />
                                <Row k="Dirección" v={order.delivery_address || order.client?.delivery_address} />
                                <Row k="Ciudad" v={order.client?.city} />
                                <Row k="Creado por" v={order.creator?.full_name || '—'} />
                            </Box>
                        </div>

                        {/* Recorrido */}
                        <Box title="Recorrido del pedido">
                            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                {TIMELINE.map((t) => (
                                    <li key={t.key} className={`rounded-md border p-2 ${order[t.key] ? 'border-[#3F8346]/40 bg-emerald-50/60' : 'border-[#C8CDC9] opacity-60'}`}>
                                        <div className="text-[10px] font-semibold text-[#949E97]">{t.label}</div>
                                        <div className="font-semibold">{t.key === 'created_at' || order[t.key] ? fmtDateTime(order[t.key]) : 'Pendiente'}</div>
                                    </li>
                                ))}
                            </ol>
                        </Box>

                        {/* Rollos de stretch */}
                        {items.length > 0 && (
                            <Box title={`Rollos de stretch · ${totalRolls} rollos · ${fmtN(totalFilmKg)} kg de película`}>
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[760px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                        <thead className="text-[10px] text-[#949E97]">
                                            <tr className="border-b border-[#C8CDC9] text-left">
                                                <th className="py-1.5 pr-2">Medida</th>
                                                <th className="py-1.5 pr-2">Bobina</th>
                                                <th className="py-1.5 pr-2">Color · calibre</th>
                                                <th className="py-1.5 pr-2">Core</th>
                                                <th className="py-1.5 pr-2 text-right">Peso rollo</th>
                                                <th className="py-1.5 pr-2 text-right">Peso core</th>
                                                <th className="py-1.5 pr-2 text-right">Peso stretch</th>
                                                <th className="py-1.5 pr-2 text-right">Rollos</th>
                                                <th className="py-1.5 pr-2 text-right">Kg película</th>
                                                <th className="py-1.5 pr-2 text-right">Precio</th>
                                                <th className="py-1.5 text-right">Subtotal</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#C8CDC9]/50">
                                            {items.map((i) => {
                                                const film = Math.max(Number(i.weight_grams || 0) - Number(i.core_weight_grams || 0), 0);
                                                return (
                                                    <tr key={i.id} className="align-top">
                                                        <td className="py-2 pr-2 font-bold">
                                                            {fmtN(i.custom_length_cm)} cm
                                                            {Number(i.rolls_per_pass) > 1 && (
                                                                <div className="text-[10px] font-normal text-[#949E97]">
                                                                    {i.rolls_per_pass} por pasada · {Math.ceil(Number(i.quantity) / Number(i.rolls_per_pass))} pasadas
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-2 pr-2">
                                                            {i.raw_material?.name || '—'}
                                                            {i.bobina_width_cm && <div className="text-[10px] text-[#949E97]">Ancho {fmtN(i.bobina_width_cm)} cm</div>}
                                                        </td>
                                                        <td className="py-2 pr-2">
                                                            {cap(i.raw_material?.color) || '—'}
                                                            {i.custom_caliber_microns && <div className="text-[10px] text-[#949E97]">{fmtN(i.custom_caliber_microns)} micras</div>}
                                                        </td>
                                                        <td className="py-2 pr-2">
                                                            {i.core?.name || '—'}
                                                            {i.core?.core_material?.name && <div className="text-[10px] text-[#949E97]">{i.core.core_material.name}</div>}
                                                        </td>
                                                        <td className="py-2 pr-2 text-right">{fmtN(i.weight_grams)} g</td>
                                                        <td className="py-2 pr-2 text-right">{fmtN(i.core_weight_grams)} g</td>
                                                        <td className="py-2 pr-2 text-right font-semibold">{fmtN(film)} g</td>
                                                        <td className="py-2 pr-2 text-right font-bold">{i.quantity}</td>
                                                        <td className="py-2 pr-2 text-right">{fmtN((film * Number(i.quantity)) / 1000)}</td>
                                                        <td className="py-2 pr-2 text-right">{cop(i.unit_price)}</td>
                                                        <td className="py-2 text-right font-semibold">{cop(i.subtotal)}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                {items.some((i) => i.notes) && (
                                    <ul className="mt-2 space-y-0.5 text-[11px] text-[#949E97]">
                                        {items.filter((i) => i.notes).map((i) => (
                                            <li key={i.id}>
                                                {fmtN(i.custom_length_cm)} cm: {i.notes}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </Box>
                        )}

                        {/* Productos de bodega */}
                        {products.length > 0 && (
                            <Box title="Productos de bodega">
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[480px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                        <thead className="text-[10px] text-[#949E97]">
                                            <tr className="border-b border-[#C8CDC9] text-left">
                                                <th className="py-1.5 pr-2">Producto</th>
                                                <th className="py-1.5 pr-2">Tipo</th>
                                                <th className="py-1.5 pr-2 text-right">Cantidad</th>
                                                <th className="py-1.5 pr-2 text-right">Precio</th>
                                                <th className="py-1.5 text-right">Subtotal</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#C8CDC9]/50">
                                            {products.map((p) => (
                                                <tr key={p.id}>
                                                    <td className="py-2 pr-2 font-semibold">{p.description}</td>
                                                    <td className="py-2 pr-2">{KIND_LABEL[p.kind] || p.kind}</td>
                                                    <td className="py-2 pr-2 text-right">
                                                        {fmtN(p.quantity)} {p.unit}
                                                    </td>
                                                    <td className="py-2 pr-2 text-right">{cop(p.unit_price)}</td>
                                                    <td className="py-2 text-right font-semibold">{cop(p.subtotal)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </Box>
                        )}

                        {order.is_historical && (order.historical_description || order.historical_cost != null) && (
                            <Box title="Detalle del histórico (Excel)">
                                {order.historical_description && <p className="mb-1">{order.historical_description}</p>}
                                {order.historical_cost != null && <Row k="Costo (sin IVA)" v={cop(order.historical_cost)} />}
                            </Box>
                        )}

                        {/* Valores y cartera */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Box title="Valores">
                                <Row k="Subtotal (sin IVA)" v={cop(order.subtotal)} />
                                <Row k="IVA" v={cop(order.tax_amount)} />
                                <Row k="Total" v={<b>{cop(order.total_amount)}</b>} />
                            </Box>
                            <Box title="Cobro">
                                <Row k="Plazo" v={Number(order.payment_terms_days) === 0 ? 'Contado' : `${order.payment_terms_days} días`} />
                                <Row
                                    k="Vencimiento"
                                    v={order.status === 'entregado' ? fmtDate(order.due_date) : `${fmtDate(order.due_date)} (estimado, se fija al entregar)`}
                                />
                                <Row k="Pagado" v={cop(order.paid_amount)} />
                                <Row k="Saldo" v={<b className={balance > 0 ? 'text-amber-700' : 'text-emerald-700'}>{cop(balance)}</b>} />
                            </Box>
                        </div>

                        {payments.length > 0 && (
                            <Box title="Pagos y abonos">
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[520px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
                                        <thead className="text-[10px] text-[#949E97]">
                                            <tr className="border-b border-[#C8CDC9] text-left">
                                                <th className="py-1.5 pr-2">Fecha</th>
                                                <th className="py-1.5 pr-2">Medio / cuenta</th>
                                                <th className="py-1.5 pr-2">Referencia</th>
                                                <th className="py-1.5 pr-2 text-right">Retención</th>
                                                <th className="py-1.5 text-right">Valor</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[#C8CDC9]/50">
                                            {payments.map((p) => (
                                                <tr key={p.id}>
                                                    <td className="py-2 pr-2">{fmtDate(p.payment_date)}</td>
                                                    <td className="py-2 pr-2">
                                                        {cap(p.method)}
                                                        {p.account?.name ? ` · ${p.account.name}` : p.is_historical ? ' · histórico' : ''}
                                                    </td>
                                                    <td className="py-2 pr-2">{p.reference || '—'}</td>
                                                    <td className="py-2 pr-2 text-right">{Number(p.withholding_amount) ? cop(p.withholding_amount) : '—'}</td>
                                                    <td className="py-2 text-right font-semibold">{cop(p.amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </Box>
                        )}

                        {children.length > 0 && (
                            <Box title="Entregas parciales que salieron de este pedido">
                                <div className="flex flex-wrap gap-2">
                                    {children.map((c) => (
                                        <button
                                            key={c.id}
                                            onClick={() => goTo(c.id)}
                                            className="rounded-md border border-purple-300 bg-purple-50 px-3 py-1.5 text-left font-semibold text-purple-800 hover:bg-purple-100"
                                        >
                                            #{c.order_number} · {STATUS_LABEL[c.status] || c.status} · {cop(c.total_amount)} →
                                        </button>
                                    ))}
                                </div>
                            </Box>
                        )}

                        {waste.length > 0 && (
                            <Box title="Desperdicio registrado en este pedido">
                                <ul className="divide-y divide-[#C8CDC9]/50">
                                    {waste.map((w) => (
                                        <li key={w.id} className={`flex flex-wrap justify-between gap-2 py-1.5 ${w.status === 'anulado' ? 'line-through opacity-50' : ''}`}>
                                            <span>
                                                {fmtDate(w.waste_date)} · {w.item_name} · {REASON_LABEL[w.reason] || w.reason}
                                            </span>
                                            <span className="font-semibold">
                                                {fmtN(w.quantity)} {w.unit} · {cop(w.total_cost)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </Box>
                        )}

                        {order.notes && (
                            <Box title="Notas">
                                <p className="whitespace-pre-wrap">{order.notes}</p>
                            </Box>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function Chip({ children, className = 'bg-[#C8CDC9]/40 text-[#2E4040]' }: { children: React.ReactNode; className?: string }) {
    return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${className}`}>{children}</span>;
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
            <span className="text-[#949E97]">{k}</span>
            <span className="text-right font-medium">{v ?? '—'}</span>
        </div>
    );
}
