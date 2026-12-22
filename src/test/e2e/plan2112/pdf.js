/* PDF lus par les tests du plan du 21/12 : telecharges avec la session du navigateur, texte par pdftotext. */
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
async function lirePdf(p, url) {
  const r = await p.evaluate(async (u) => { const x = await fetch(u, { cache: 'no-store' }), t0 = performance.now(), o = new Uint8Array(await x.arrayBuffer());
    let s = ''; for (let i = 0; i < o.length; i += 8192) { s += String.fromCharCode.apply(null, o.subarray(i, i + 8192)); }
    return { statut: x.status, type: x.headers.get('content-type') || '', b64: btoa(s), ms: Math.round(performance.now() - t0) }; }, url);
  const corps = Buffer.from(r.b64, 'base64');
  if (!/pdf/.test(r.type) || corps.slice(0, 4).toString() !== '%PDF') { return { statut: r.statut, pages: [], texte: corps.toString('utf8').slice(0, 400) }; }
  const f = path.join(os.tmpdir(), 'plan2112-' + process.pid + '-' + Date.now() + '.pdf');
  fs.writeFileSync(f, corps);
  try {
    if (process.env.E2E_CAPTURES) { fs.copyFileSync(f, path.join(process.env.E2E_CAPTURES, 'plan2112-' + Date.now() + '.pdf')); }
    const texte = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '');
    return { statut: r.statut, texte, pages: texte.split('\f').filter((x) => x.trim()) };
  } finally { fs.rmSync(f, { force: true }); }
}
/* chaque page porte « Page i / n », une seule fois */
const pagination = (pages) => pages.length > 0 && pages.every((t, i) => { const m = t.match(/Page\s+(\d+)\s*\/\s*(\d+)/g) || [];
  return m.length === 1 && m[0].replace(/\s+/g, '') === 'Page' + (i + 1) + '/' + pages.length; });
module.exports = { lirePdf, pagination };
