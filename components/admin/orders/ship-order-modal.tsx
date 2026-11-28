'use client';

import { useState } from 'react';
import { Loader2, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { formatCOP } from '@/components/admin/suppliers/utils';
import type { Order } from '@/lib/types';

/** Misma normalización que fn_normalize_invoice_number en la base: "fe-310" → "FE 310"; "310" → "FE 310" */
export function normalizeInvoiceNumber(value: string, documentType: 'factura' | 'remision' = 'factura'): string {
    const v = value.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!v) return '';
    if (/^\d+$/.test(v)) return `${documentType === 'remision' ? 'REM' : 'FE'} ${v}`;
    const m = v.match(/^([A-Z]+)[ -]*(\d+)$/);
    return m ? `${m[1]} ${m[2]}` : v;
}

/**
 * Marcar como ENVIADO digitando el número de factura de Siigo (RPC ship_order).
 * Si el pedido ya salió, sirve para corregir el número.
 */
export default function ShipOrderModal({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
    const [supabase] = useState(() => createClient());
    const isRemision = order.document_type === 'remision';
    const shipping = order.status === 'listo_despacho';
    const [value, setValue] = useState(order.invoice_number || '');
    const [saving, setSaving] = useState(false);
    const normalized = normalizeInvoiceNumber(value, isRemision ? 'remision' : 'factura');
    const required = !isRemision;

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (required && !normalized) return toast.error('Digita el número de factura de Siigo');
        setSaving(true);
        const { data, error } = await supabase.rpc('ship_order', { p_order_id: order.id, p_invoice_number: normalized });
        setSaving(false);
        if (error) return toast.error(error.message);
        const r = (data || {}) as { invoice_number?: string | null; shipped?: boolean };
        toast.success(
            r.shipped
                ? `Pedido #${order.order_number} enviado${r.invoice_number ? ` · ${r.invoice_number}` : ''}`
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
                            {shipping ? 'Marcar como enviado' : isRemision ? 'Número de remisión' : 'Número de factura'}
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
                            {isRemision ? 'Número de remisión (opcional)' : 'Número de factura electrónica (Siigo) *'}
                        </label>
                        <input
                            autoFocus
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            placeholder={isRemision ? 'Ej: 1080' : 'Ej: FE 311 o 311'}
                            className="w-full rounded border border-[#C8CDC9] px-3 py-2 text-base font-bold uppercase text-[#2E4040] focus:border-[#3F8346] focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-[#949E97]">
                            {normalized ? (
                                <>
                                    Se guardará como <b className="text-[#2E4040]">{normalized}</b>
                                </>
                            ) : isRemision ? (
                                'Puedes dejarlo vacío si la remisión no tiene número.'
                            ) : (
                                'Copia el número de la factura que generaste en Siigo.'
                            )}
                        </p>
                    </div>
                    {shipping && (
                        <p className="rounded-md bg-[#F5F7F6] px-3 py-2 text-[11px] text-[#2E4040]">
                            El pedido pasa a <b>Enviado</b> y el vencimiento de la cartera se calcula desde hoy
                            ({Number(order.payment_terms_days || 0)} días de plazo).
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
                            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : shipping ? <Send className="h-3.5 w-3.5" /> : null}
                            {shipping ? 'Marcar enviado' : 'Guardar número'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
