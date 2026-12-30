/** PDF de la cotización: una captura por hoja A4, con la misma composición que se ve en pantalla. */
import { A4, paginateQuoteDoc, quoteDocHtml } from './quote-document.js';

const SOURCE = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';

async function ensureHtml2Pdf() {
  if (window.html2pdf) return window.html2pdf;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SOURCE;
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error('No se pudo cargar el generador de PDF. Revisa la conexión.')); };
    document.head.appendChild(script);
  });
  return window.html2pdf;
}

const safe = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
export const quoteFilename = (doc, extension) =>
  `${safe(doc.number) || 'cotizacion'}${doc.version > 1 ? `-v${doc.version}` : ''}-${safe(doc.client?.company) || 'cliente'}.${extension}`;

async function loadImages(root) {
  const urls = [...root.querySelectorAll('.d-foto')].map((x) => (x.getAttribute('style').match(/url\('([^']+)'\)/) || [])[1]).filter(Boolean);
  await Promise.all([...[...root.querySelectorAll('img')].map((x) => x.decode?.().catch(() => {})),
    ...urls.map((url) => { const img = new Image(); img.src = url; return img.decode().catch(() => {}); })]);
}

/** Arma el PDF y lo devuelve sin descargarlo. */
export async function buildQuotePdf(doc) {
  const html2pdf = await ensureHtml2Pdf();
  const holder = document.createElement('div');
  holder.className = 'quote-pdf-holder';
  holder.innerHTML = quoteDocHtml(doc);
  document.body.append(holder);
  try {
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 12px Poppins`).catch(() => {})));
    const root = holder.firstElementChild;
    const pages = paginateQuoteDoc(root);
    await loadImages(holder);
    if (!pages.length) throw new Error('La cotización no contiene hojas.');
    let pdf = null;
    let drift = 0;
    for (const page of pages) {
      // La captura copia solo el nodo que recibe: va con su contenedor para no perder los estilos.
      const sheet = root.cloneNode(false);
      sheet.append(page.cloneNode(true));
      if (page.scrollWidth > A4.width + 1) throw new Error('El contenido excede el ancho de la hoja.');
      const canvasOptions = { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: Math.max(window.innerWidth, A4.width), windowHeight: Math.max(window.innerHeight, A4.height), scrollX: 0, scrollY: 0 };
      const worker = html2pdf().set({ margin: 0, image: { type: 'jpeg', quality: 0.95 }, html2canvas: canvasOptions,
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }, pagebreak: { mode: [] } }).from(sheet);
      let overlay = null;
      try {
        await worker.toContainer();
        overlay = await worker.get('overlay');
        const capture = await worker.get('container');
        // html2pdf centra su contenedor según la ventana; se ancla al origen para que
        // en un teléfono la hoja no salga desplazada ni recortada.
        Object.assign(overlay.style, { position: 'fixed', left: '0', top: '0', right: 'auto', bottom: 'auto', width: `${A4.width}px`, height: `${A4.height}px`, margin: '0', padding: '0', border: '0', overflow: 'visible', pointerEvents: 'none' });
        Object.assign(capture.style, { position: 'absolute', left: '0', top: '0', right: 'auto', bottom: 'auto', margin: '0', padding: '0', border: '0', width: `${A4.width}px`, minWidth: `${A4.width}px`, maxWidth: `${A4.width}px`, height: `${A4.height}px`, overflow: 'hidden', transform: 'none' });
        await worker.set({ html2canvas: { ...canvasOptions, x: 0, y: 0, width: A4.width, height: A4.height } }).toCanvas();
        const height = (x) => [...x.querySelectorAll('.hoja > *')].reduce((n, y) => n + y.offsetHeight, 0);
        drift = Math.max(drift, Math.abs(height(capture) - [...page.children].reduce((n, y) => n + y.offsetHeight, 0)));
        const canvas = await worker.get('canvas');
        if (!canvas?.width || !canvas?.height) throw new Error('No se pudo capturar una hoja de la cotización.');
        if (!pdf) {
          await worker.toPdf();
          pdf = await worker.get('pdf');
          while (pdf.getNumberOfPages() > 1) pdf.deletePage(pdf.getNumberOfPages());
        } else {
          pdf.addPage('a4', 'portrait');
          pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, 297);
        }
      } finally { overlay?.remove(); }
    }
    return { pdf, pages: pages.length, drift };
  } finally { holder.remove(); }
}

export async function downloadQuotePdf(doc) {
  const { pdf } = await buildQuotePdf(doc);
  await pdf.save(quoteFilename(doc, 'pdf'));
}
