'use client';

import { useMemo, useState } from 'react';
import { Loader2, PackageCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { formatCOP } from '@/components/admin/suppliers/utils';
import type { Order } from '@/lib/types';

const fmtN = (n: number) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });

/**
 * Dividir un pedido:
 *  - mode "dispatch" = ENTREGA PARCIAL de un pedido "En embobinado" (RPC partial_dispatch): lo digitado sale como
 *    pedido nuevo en "Listo para despacho" (descuenta su inventario) y el resto sigue "En embobinado".
 *  - mode "shipment" = ENVÍO PARCIAL de un pedido "Listo para despacho" (RPC partial_shipment): lo digitado sale
 *    como pedido nuevo "Enviado" (el transporte no alcanza para todo); el resto sigue listo. No descuenta
 *    inventario otra vez: reparte el costo ya descontado.
 */
const MODE_TEXT = {
    dispatch: {
        title: 'Entrega parcial',
        rpc: 'partial_dispatch' as const,
        intro: (
            <>
                Digita lo que sale <b>ahora</b>: pasa a un pedido nuevo en <b>Listo para despacho</b> (se descuenta su inventario) y el
                resto sigue <b>En embobinado</b>.
            </>
        ),
        leftLabel: 'Sigue en embobinado',
        allMsg: 'Son todos los rollos: usa "Completar" (listo para despacho)',
        needRolls: true,
    },
    shipment: {
        title: 'Envío parcial',
        rpc: 'partial_shipment' as const,
        intro: (
            <>
                Digita lo que <b>lleva el transporte ahora</b>: pasa a un pedido nuevo <b>Enviado</b> y el resto sigue <b>Listo para despacho</b>{' '}
                para el siguiente viaje. El inventario ya estaba descontado: solo se reparte su costo entre las dos partes.
            </>
        ),
        leftLabel: 'Sigue listo para despacho',
        allMsg: 'Es todo el pedido: usa "Marcar Salida / Enviado"',
        needRolls: false,
    },
};

export default function PartialDispatchModal({
    order,
    onClose,
    onDone,
    mode = 'dispatch',
}: {
    order: Order;
    onClose: () => void;
    onDone: () => void;
    mode?: 'dispatch' | 'shipment';
}) {
    const T = MODE_TEXT[mode];
    const [supabase] = useState(() => createClient());
    const items = order.items || [];
    const products = order.products || [];
    const [rolls, setRolls] = useState<Record<string, string>>({});
    const [prods, setProds] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    const calc = useMemo(() => {
        let out = 0;
        let left = 0;
        let amount = 0;
        let error: string | null = null;
        let prodOut = 0;
        let prodLeft = 0;
        for (const it of items) {
            const q = Number(rolls[it.id] || 0);
            if (q < 0 || !Number.isInteger(q)) error = 'Los rollos deben ser números enteros';
            else if (q > Number(it.quantity)) error = `Rollos de ${fmtN(Number(it.custom_length_cm))} cm: máximo ${it.quantity}`;
            out += Math.max(q, 0);
            left += Number(it.quantity) - Math.max(q, 0);
            amount += Math.max(q, 0) * Number(it.unit_price || 0);
        }
        for (const p of products) {
            const q = Number(prods[p.id] || 0);
            if (q < 0) error = 'Las cantidades no pueden ser negativas';
            else if (q > Number(p.quantity)) error = `"${p.description}": máximo ${fmtN(Number(p.quantity))} ${p.unit}`;
            amount += Math.max(q, 0) * Number(p.unit_price || 0);
            prodOut += Math.max(q, 0);
            prodLeft += Number(p.quantity) - Math.max(q, 0);
        }
        if (!error && T.needRolls && out === 0) error = 'Digita cuántos rollos salen ahora';
        if (!error && !T.needRolls && out === 0 && prodOut === 0) error = 'Digita cuántos rollos o productos salen ahora';
        if (!error && (T.needRolls ? left === 0 : left === 0 && prodLeft === 0)) error = T.allMsg;
        const tax = order.apply_vat ? Math.round(amount * Number(order.vat_rate ?? 0.19)) : 0;
        return { out, left, amount, total: Math.round(amount) + tax, error };
    }, [items, products, rolls, prods, order.apply_vat, order.vat_rate, T]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (calc.error) return toast.error(calc.error);
        setSaving(true);
        const { data, error } = await supabase.rpc(T.rpc, {
            p_order_id: order.id,
            p_items: items.filter((it) => Number(rolls[it.id] || 0) > 0).map((it) => ({ id: it.id, quantity: Number(rolls[it.id]) })),
            p_products: products.filter((p) => Number(prods[p.id] || 0) > 0).map((p) => ({ id: p.id, quantity: Number(prods[p.id]) })),
        });
        setSaving(false);
        if (error) return toast.error(error.message);
        const r = (data || {}) as { new_order_number?: number; dispatched_rolls?: number; shipped_rolls?: number; remaining_rolls?: number };
        if (mode === 'shipment') {
            toast.success(`Envío parcial: pedido #${r.new_order_number} enviado con ${r.shipped_rolls} rollos`, {
                description: `El pedido #${order.order_number} sigue listo para despacho con ${r.remaining_rolls} rollos.`,
                duration: 7000,
            });
        } else {
            toast.success(`Entrega parcial: pedido #${r.new_order_number} con ${r.dispatched_rolls} rollos listo para despacho`, {
                description: `El pedido #${order.order_number} sigue en embobinado con ${r.remaining_rolls} rollos.`,
                duration: 7000,
            });
        }
        onDone();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2E4040]/60 p-2 sm:p-4">
            <div className="max-h-[calc(100dvh-1rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-[#C8CDC9] bg-[#FDFDFD] shadow-2xl sm:max-h-[92vh]">
                <div className="flex items-center justify-between border-b border-[#C8CDC9] px-4 py-4 sm:px-6">
                    <div>
                        <h3 className="font-heading text-base font-bold text-[#2E4040]">{T.title}</h3>
                        <p className="text-[11px] text-[#949E97]">
                            Pedido #{order.order_number} · {order.client?.business_name}
                        </p>
                    </div>
                    <button onClick={onClose} className="rounded-md p-1 text-[#949E97] hover:bg-[#C8CDC9]/30" aria-label="Cerrar">
                        <X className="h-5 w-5" />
                    </button>
                </div>
                <form onSubmit={submit} className="space-y-4 px-4 py-5 sm:px-6">
                    <p className="text-xs text-[#2E4040]">{T.intro}</p>

                    <div className="overflow-x-auto">
                        <table className="w-full text-xs" style={{ fontVariantNumeric: 'tabular-nums' }}>
                            <thead className="text-[10px] text-[#949E97]">
                                <tr className="border-b border-[#C8CDC9]">
                                    <th className="py-1.5 text-left font-semibold">Ítem</th>
                                    <th className="py-1.5 text-right font-semibold">Pedido</th>
                                    <th className="py-1.5 text-right font-semibold">Sale ahora</th>
                                    <th className="py-1.5 text-right font-semibold">Queda</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#C8CDC9]/50 text-[#2E4040]">
                                {items.map((it) => {
                                    const q = Number(rolls[it.id] || 0);
                                    return (
                                        <tr key={it.id}>
                                            <td className="py-2 pr-2">
                                                <div className="font-semibold">Rollos de {fmtN(Number(it.custom_length_cm))} cm</div>
                                                <div className="text-[10px] text-[#949E97]">
                                                    {Number(it.weight_grams)} g · {formatCOP(Number(it.unit_price))} c/u
                                                </div>
                                            </td>
                                            <td className="py-2 text-right">{it.quantity}</td>
                                            <td className="py-2 text-right">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max={it.quantity}
                                                    step="1"
                                                    value={rolls[it.id] ?? ''}
                                                    onChange={(e) => setRolls((r) => ({ ...r, [it.id]: e.target.value }))}
                                                    placeholder="0"
                                                    className="w-20 rounded border border-[#C8CDC9] px-2 py-1 text-right text-sm font-bold focus:border-[#3F8346] focus:outline-none"
                                                    aria-label={`Rollos de ${fmtN(Number(it.custom_length_cm))} cm que salen ahora`}
                                                />
                                            </td>
                                            <td className="py-2 text-right font-semibold">{Math.max(Number(it.quantity) - q, 0)}</td>
                                        </tr>
                                    );
                                })}
                                {products.map((p) => {
                                    const q = Number(prods[p.id] || 0);
                                    return (
                                        <tr key={p.id}>
                                            <td className="py-2 pr-2">
                                                <div className="font-semibold">{p.description}</div>
                                                <div className="text-[10px] text-[#949E97]">Producto de bodega · {p.unit}</div>
                                            </td>
                                            <td className="py-2 text-right">{fmtN(Number(p.quantity))}</td>
                                            <td className="py-2 text-right">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max={p.quantity}
                                                    step="any"
                                                    value={prods[p.id] ?? ''}
                                                    onChange={(e) => setProds((r) => ({ ...r, [p.id]: e.target.value }))}
                                                    placeholder="0"
                                                    className="w-20 rounded border border-[#C8CDC9] px-2 py-1 text-right text-sm font-bold focus:border-[#3F8346] focus:outline-none"
                                                    aria-label={`${p.description} que sale ahora`}
                                                />
                                            </td>
                                            <td className="py-2 text-right font-semibold">{fmtN(Math.max(Number(p.quantity) - q, 0))}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F5F7F6] p-3 text-xs text-[#2E4040]">
                        <div>
                            <div className="text-[10px] text-[#949E97]">Sale ahora (pedido nuevo)</div>
                            <div className="font-bold">
                                {calc.out} rollos · {formatCOP(calc.total)}
                            </div>
                        </div>
                        <div>
                            <div className="text-[10px] text-[#949E97]">{T.leftLabel}</div>
                            <div className="font-bold">{calc.left} rollos</div>
                        </div>
                    </div>
                    {calc.error && (calc.out > 0 || Object.values(prods).some((v) => Number(v) > 0)) && (
                        <p className="text-xs font-semibold text-red-700">{calc.error}</p>
                    )}

                    <div className="flex justify-end gap-2 border-t border-[#C8CDC9] pt-3">
                        <button type="button" onClick={onClose} className="rounded-md border border-[#C8CDC9] px-4 py-2 text-xs font-semibold text-[#2E4040] hover:bg-[#C8CDC9]/20">
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={saving || !!calc.error}
                            className="flex items-center gap-1.5 rounded-md bg-[#3F8346] px-5 py-2 text-xs font-semibold text-white hover:bg-[#2d6332] disabled:opacity-50"
                        >
                            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PackageCheck className="h-3.5 w-3.5" />}
                            {mode === 'shipment' ? 'Enviar' : 'Despachar'} {calc.out > 0 ? `${calc.out} rollos` : ''}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
