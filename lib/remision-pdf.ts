/**
 * PDF de REMISIONES (documento imprimible que reemplaza la factura en las ventas remisionadas).
 * Una página (o más, si tiene muchas líneas) por remisión; varias remisiones salen en un solo archivo.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

/* eslint-disable @typescript-eslint/no-explicit-any */

const COMPANY = {
    name: 'INSUMOS INBOBINEX',
    lines: ['Stretch film y materiales de embalaje', 'Medellín, Colombia', 'WhatsApp 300 409 3658 · gerencia@insumosinbobinex.com'],
};

const DARK: [number, number, number] = [46, 64, 64];
const GREEN: [number, number, number] = [63, 131, 70];
const GREY: [number, number, number] = [148, 158, 151];

const cop = (n: number) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');
const fmtN = (n: number, d = 2) => Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: d });
const fmtDate = (s?: string | null) =>
    s ? new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';
const cap = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '');
/** Datos de clientes cargados sin completar ("Por completar") no se imprimen */
const real = (s?: string | null) => (s && !/^por completar$/i.test(s.trim()) ? s.trim() : '');

/** Logo de /public (avif) convertido a PNG con el navegador; si falla, el PDF sale sin logo */
async function loadLogo(): Promise<{ data: string; w: number; h: number } | null> {
    try {
        const img = new Image();
        img.src = '/logo.avif';
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d')?.drawImage(img, 0, 0);
        return { data: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight };
    } catch {
        return null;
    }
}

function lineRows(o: any): (string | number)[][] {
    const rows: (string | number)[][] = [];
    for (const i of o.items || []) {
        const parts = [
            'Stretch',
            cap(i.raw_material?.color),
            `${fmtN(i.custom_length_cm)} cm`,
            i.weight_grams ? `${fmtN(i.weight_grams)} g` : '',
            i.custom_caliber_microns ? `${fmtN(i.custom_caliber_microns)} micras` : '',
        ].filter(Boolean);
        // Las notas de la línea son de planta (bobina, pasadas): no van en la remisión
        rows.push([parts.join(' · '), `${i.quantity} rollos`, cop(i.unit_price), cop(i.subtotal)]);
    }
    for (const p of o.products || []) {
        rows.push([p.description, `${fmtN(p.quantity)} ${p.unit}`, cop(p.unit_price), cop(p.subtotal)]);
    }
    if (rows.length === 0) {
        // Remisiones históricas (Excel): solo hay descripción y valor
        rows.push([o.historical_description || 'Venta según remisión', '—', '—', cop(o.subtotal)]);
    }
    return rows;
}

export async function downloadRemisionesPdf(supabase: SupabaseClient, orderIds: string[], fileName?: string) {
    if (orderIds.length === 0) throw new Error('No hay remisiones para exportar');
    const { data, error } = await supabase
        .from('orders')
        .select(
            `id, order_number, invoice_number, document_type, created_at, delivery_date, delivery_address, notes,
             subtotal, tax_amount, total_amount, apply_vat, vat_rate, payment_terms_days, due_date, paid_amount,
             is_historical, historical_description,
             client:clients(business_name, nit_rut, contact_name, phone, email, delivery_address, city),
             items:order_items(quantity, custom_length_cm, custom_caliber_microns, weight_grams, unit_price, subtotal, notes,
                               raw_material:raw_materials(color)),
             products:order_products(description, unit, quantity, unit_price, subtotal)`
        )
        .in('id', orderIds);
    if (error) throw error;
    const orders = [...(data || [])].sort((a: any, b: any) => {
        const na = Number(String(a.invoice_number || '').replace(/\D/g, '')) || 0;
        const nb = Number(String(b.invoice_number || '').replace(/\D/g, '')) || 0;
        return na - nb;
    });

    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
    const logo = await loadLogo();
    const doc = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = doc.internal.pageSize.getWidth();
    const M = 15;

    orders.forEach((o: any, idx: number) => {
        if (idx > 0) doc.addPage();
        let y = M;

        // Encabezado: empresa + recuadro del número
        let tx = M;
        if (logo) {
            const h = 16;
            const w = Math.min((logo.w / logo.h) * h, 50);
            doc.addImage(logo.data, 'PNG', M, y, w, (w * logo.h) / logo.w);
            tx = M + w + 5;
        }
        doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...DARK).text(COMPANY.name, tx, y + 5);
        doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GREY);
        COMPANY.lines.forEach((l, k) => doc.text(l, tx, y + 10 + k * 3.8));

        const bw = 58;
        doc.setDrawColor(...DARK).setLineWidth(0.4).roundedRect(W - M - bw, y - 2, bw, 22, 2, 2);
        doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...GREY).text('REMISIÓN', W - M - bw / 2, y + 4, { align: 'center' });
        doc.setFontSize(18).setTextColor(...GREEN).text(o.invoice_number || 'REM —', W - M - bw / 2, y + 12, { align: 'center' });
        doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...DARK).text(`Pedido #${o.order_number}`, W - M - bw / 2, y + 17.5, { align: 'center' });
        y += 28;

        // Cliente y fechas
        doc.setDrawColor(200, 205, 201).setLineWidth(0.2).line(M, y, W - M, y);
        y += 6;
        const c = o.client || {};
        const left: [string, string][] = [
            ['Cliente', c.business_name || '—'],
            ['NIT / CC', c.nit_rut || '—'],
            ['Contacto', [real(c.contact_name), real(c.phone)].filter(Boolean).join(' · ') || '—'],
            ['Dirección', [real(o.delivery_address) || real(c.delivery_address), real(c.city)].filter(Boolean).join(', ') || '—'],
        ];
        const right: [string, string][] = [
            ['Fecha', fmtDate(o.created_at)],
            ['Plazo', Number(o.payment_terms_days) === 0 ? 'Contado' : `${o.payment_terms_days} días`],
            ['Vence', fmtDate(o.due_date)],
        ];
        const colR = W / 2 + 18;
        const rowH = 5.2;
        left.forEach(([k, v], i) => {
            doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...GREY).text(k.toUpperCase(), M, y + i * rowH);
            doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...DARK).text(doc.splitTextToSize(v, colR - M - 30)[0] || '', M + 22, y + i * rowH);
        });
        right.forEach(([k, v], i) => {
            doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...GREY).text(k.toUpperCase(), colR, y + i * rowH);
            doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...DARK).text(v, colR + 16, y + i * rowH);
        });
        y += left.length * rowH + 3;

        // Líneas
        autoTable(doc, {
            startY: y,
            margin: { left: M, right: M },
            head: [['Descripción', 'Cantidad', 'Valor unitario', 'Total']],
            body: lineRows(o),
            styles: { font: 'helvetica', fontSize: 9, textColor: DARK, cellPadding: 2.2 },
            headStyles: { fillColor: DARK, textColor: [255, 255, 255], fontStyle: 'bold' },
            alternateRowStyles: { fillColor: [245, 247, 246] },
            didParseCell: (d: any) => {
                if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right';
            },
            columnStyles: {
                0: { cellWidth: 'auto' },
                1: { halign: 'right', cellWidth: 28 },
                2: { halign: 'right', cellWidth: 30 },
                3: { halign: 'right', cellWidth: 32 },
            },
        });
        y = (doc as any).lastAutoTable.finalY + 6;

        // Totales
        const totals: [string, string, boolean][] = [['Subtotal', cop(o.subtotal), false]];
        if (Number(o.tax_amount) > 0) totals.push([`IVA ${fmtN(Number(o.vat_rate ?? 0.19) * 100)} %`, cop(o.tax_amount), false]);
        totals.push(['TOTAL', cop(o.total_amount), true]);
        totals.forEach(([k, v, strong], i) => {
            doc.setFont('helvetica', strong ? 'bold' : 'normal').setFontSize(strong ? 11 : 9).setTextColor(...(strong ? GREEN : DARK));
            doc.text(k, W - M - 45, y + i * 6, { align: 'right' });
            doc.text(v, W - M, y + i * 6, { align: 'right' });
        });
        y += totals.length * 6 + 4;

        // En las históricas la nota repite la descripción del Excel
        if (o.notes && !o.is_historical) {
            doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...GREY).text('OBSERVACIONES', M, y);
            doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...DARK);
            const lines = doc.splitTextToSize(String(o.notes), W - 2 * M);
            doc.text(lines, M, y + 4.5);
            y += 4.5 + lines.length * 4 + 2;
        }

        // Firmas (al final de la página si cabe)
        const pageH = doc.internal.pageSize.getHeight();
        const sy = Math.max(y + 18, pageH - 40);
        if (sy + 15 > pageH) doc.addPage();
        const fy = sy + 15 > pageH ? M + 20 : sy;
        const sw = (W - 2 * M - 20) / 2;
        doc.setDrawColor(...DARK).setLineWidth(0.3);
        doc.line(M, fy, M + sw, fy);
        doc.line(W - M - sw, fy, W - M, fy);
        doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GREY);
        doc.text('Entregado por', M, fy + 4);
        doc.text('Recibido por: nombre, cédula y firma', W - M - sw, fy + 4);
        doc.setFontSize(7).text('Documento de remisión · no es factura electrónica', W / 2, pageH - 8, { align: 'center' });
    });

    const name =
        fileName || (orders.length === 1 ? `${String(orders[0].invoice_number || 'remision').replace(/\s+/g, '-')}.pdf` : `remisiones-${orders.length}.pdf`);
    doc.save(name);
}
