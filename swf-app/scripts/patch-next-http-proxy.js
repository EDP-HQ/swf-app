/**
 * Next.js 13 bundles an old http-proxy that still calls Node's deprecated
 * util._extend. Node 22+ prints DEP0060 for that. Object.assign is equivalent
 * for the shallow copies http-proxy makes.
 */
const fs = require('fs');
const path = require('path');

const file = path.join(
    __dirname,
    '..',
    'node_modules',
    'next',
    'dist',
    'compiled',
    'http-proxy',
    'index.js'
);

if (!fs.existsSync(file)) {
    process.exit(0);
}

const source = fs.readFileSync(file, 'utf8');
const patched = source.replace(/r\(837\)\._extend/g, 'Object.assign');

if (patched !== source) {
    fs.writeFileSync(file, patched);
}
