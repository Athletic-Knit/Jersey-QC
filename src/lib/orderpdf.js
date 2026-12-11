// The Paragon order form PDF, read in the browser (2 Dec 2026): pdf.js from the CDN, loaded once,
// as SheetJS and ExcelJS are; its text pieces go to parseOrderForm (src/lib/orderform.js). The form
// repeats each item's pages, so the first MAX_PAGES are enough.
// Not a label module: App.jsx calls readOrderPdf when a Paragon order form PDF is chosen ("how it is made with the
// Paragon PDF": constructionFromForm sets the construction type from it). See "Construction types" in CLAUDE.md;
// listed in docs/features/LABELS.md only because it sits with the print code.
import { parseOrderForm } from "./orderform.js";

const BASE = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/";
const MAX_PAGES = 12;
let loading = null;
export function loadPdfJs() {
  if (globalThis.pdfjsLib) return Promise.resolve(globalThis.pdfjsLib);
  if (!loading) loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `${BASE}pdf.min.js`; s.async = true;
    s.onload = () => {
      const lib = globalThis.pdfjsLib;
      if (!lib) { loading = null; reject(new Error("The PDF reader did not load")); return; }
      lib.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.js`;
      resolve(lib);
    };
    s.onerror = () => { loading = null; reject(new Error("Could not load the PDF reader — is the internet up?")); };
    document.head.appendChild(s);
  });
  return loading;
}

// { order, style, customer, boxes, codes, pages } from a dropped or chosen PDF file.
export async function readOrderPdf(file) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    pages.push(tc.items.filter(i => typeof i.str === "string" && i.str.trim()).map(i => ({ str: i.str.trim(), x: i.transform[4], y: i.transform[5] })));
  }
  return parseOrderForm(pages);
}
