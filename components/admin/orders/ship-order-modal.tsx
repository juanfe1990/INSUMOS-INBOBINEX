'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { formatCOP } from '@/components/admin/suppliers/utils';
import type { Order } from '@/lib/types';

/** Misma normalización que fn_normalize_invoice_number en la base: "fe-0310" → "FE 310"; "310" → "FE 310"; remisión "088" → "REM 88" */
export function normalizeInvoiceNumber(value: string, documentType: 'factura' | 'remision' = 'factura'): string {
    const v = value.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!v) return '';
    const noZeros = (d: string) => d.replace(/^0+/, '') || '0';
    if (/^\d+$/.test(v)) return `${documentType === 'remision' ? 'REM' : 'FE'} ${noZeros(v)}`;
    const m = v.match(/^([A-Z]+)[ .-]*(\d+)$/);
    return m ? `${m[1]} ${noZeros(m[2])}` : v;
}

/**
 * Número de factura de Siigo:
 *  - mode "deliver": ENVIADO → ENTREGADO digitando la factura (RPC deliver_order; factura obligatoria).
 *  - mode "edit": solo registrar / corregir el número (enviado: ship_order, opcional; entregado: deliver_order).
 */
export default function ShipOrderModal({
    order,
    mode = 'deliver',
    onClose,
    onDone,
}: {
    order: Order;
    mode?: 'deliver' | 'edit';
    onClose: () => void;
    onDone: () => void;
}) {
    const [supabase] = useState(() => createClient());
    const isRemision = order.document_type === 'remision';
    const delivering = mode === 'deliver' && order.status === 'enviado';
    const [value, setValue] = useState(order.invoice_number || '');
    const [saving, setSaving] = useState(false);
    const normalized = normalizeInvoiceNumber(value, isRemision ? 'remision' : 'factura');
    // Al entregar (o corregir un entregado) la factura es obligatoria; en un enviado se puede dejar para después
    const required = !isRemision && (delivering || order.status === 'entregado');

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (required && !normalized) return toast.error('Digita el número de factura de Siigo');
        setSaving(true);
        const useDeliver = delivering || order.status === 'entregado';
        const { data, error } = useDeliver
            ? await supabase.rpc('deliver_order', { p_order_id: order.id, p_invoice_number: normalized })
            : await supabase.rpc('ship_order', { p_order_id: order.id, p_invoice_number: normalized });
        setSaving(false);
        if (error) return toast.error(error.message);
        const r = (data || {}) as { invoice_number?: string | null; delivered?: boolean };
        toast.success(
            r.delivered
                ? `Pedido #${order.order_number} entregado${r.invoice_number ? ` · ${r.invoice_number}` : ''}`
                : `Número actualizado: ${r.invoice_number || 'sin número'}`
        );
        onDone();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E4040]/60 p-2 sm:p-4">
            <div className="max-h-[calc(100dvh-1rem)] w-full overflow-y-auto sm:max-h-[92vh] max-w-md rounded-xl border border-[#C8CDC9] bg-[#FDFDFD] shadow-2xl">
                <div className="flex items-center justify-between border-b border-[#C8CDC9] px-4 sm:px-6 py-4">
                    <div>
                        <h3 className="font-heading text-base font-bold text-[#2E4040]">
                            {delivering ? 'Marcar como entregado' : isRemision ? 'Número de remisión' : 'Número de factura'}
                        </h3>
                        <p className="text-[11px] text-[#949E97]">
                            Pedido #{order.order_number} · {order.client?.business_name} · {formatCOP(Number(order.total_amount || 0))}
                        </p>
                    </div>
                    <button onClick={onClose} className="rounded-md p-1 text-[#949E97] hover:bg-[#C8CDC9]/30" aria-label="Cerrar">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                <form onSubmit={submit} className="space-y-4 px-4 sm:px-6 py-5">
                    <div>
                        <label className="mb-1 block text-[10px] font-semibold text-[#949E97]">
                            {isRemision ? 'Número de remisión (consecutivo automático)' : 'Número de factura electrónica (Siigo) *'}
                        </label>
                        <input
                            autoFocus
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            placeholder={isRemision ? 'Ej: 88' : 'Ej: FE 311 o 311'}
                            className="w-full rounded border border-[#C8CDC9] px-3 py-2 text-base font-bold uppercase text-[#2E4040] focus:border-[#3F8346] focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-[#949E97]">
                            {normalized ? (
                                <>
                                    Se guardará como <b className="text-[#2E4040]">{normalized}</b>
                                </>
                            ) : isRemision ? (
                                'Si lo dejas vacío se conserva el número que tiene (o se asigna el siguiente consecutivo).'
                            ) : !required ? (
                                'Puedes registrarlo ahora o al marcar el pedido como entregado.'
                            ) : (
                                'Copia el número de la factura que generaste en Siigo.'
                            )}
                        </p>
                    </div>
                    {delivering && (
                        <p className="rounded-md bg-[#F5F7F6] px-3 py-2 text-[11px] text-[#2E4040]">
                            El cliente ya recibió el pedido: pasa a <b>Entregado</b> con este número de factura.
                        </p>
                    )}
                    <div className="flex justify-end gap-2 border-t border-[#C8CDC9] pt-3">
                        <button type="button" onClick={onClose} className="rounded-md border border-[#C8CDC9] px-4 py-2 text-xs font-semibold text-[#2E4040] hover:bg-[#C8CDC9]/20">
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving || (required && !normalized)}
                            className="flex items-center gap-1.5 rounded-md bg-[#3F8346] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2d6332] disabled:opacity-50"
                        >
                            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : delivering ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                            {delivering ? 'Marcar entregado' : 'Guardar número'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
