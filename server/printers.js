// Label printing settings from .env.local → the options createHub takes (hub-plugin.js). The full description of the
// variables is in vite.config.js and CLAUDE.md ("Environment variables"): JERSEY_PRINTER_STATION1 …, JERSEY_PRINTER,
// JERSEY_LABEL_SIZE, JERSEY_FLAG_PRINTER_STATION1 …, JERSEY_FLAG_PRINTER, JERSEY_FLAG_LABEL_SIZE(_STATION1 …).
export function printerEnv(env) {
  const printers = {}, flagPrinters = {}, flagLabelSizes = {}
  for (const [k, v] of Object.entries(env)) {
    let m = /^JERSEY_PRINTER_(.+)$/.exec(k); if (m && v) printers["st-" + m[1].toLowerCase()] = v
    m = /^JERSEY_FLAG_PRINTER_(.+)$/.exec(k); if (m && v) flagPrinters["st-" + m[1].toLowerCase()] = v
    m = /^JERSEY_FLAG_LABEL_SIZE_(.+)$/.exec(k); if (m && v) flagLabelSizes["st-" + m[1].toLowerCase()] = v
  }
  return { printer: env.JERSEY_PRINTER, printers, labelSize: env.JERSEY_LABEL_SIZE, flagPrinter: env.JERSEY_FLAG_PRINTER, flagPrinters, flagLabelSize: env.JERSEY_FLAG_LABEL_SIZE, flagLabelSizes }
}
