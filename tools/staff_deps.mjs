// Lists which top-level declarations of app.js the staff phone app needs (closure from its entry functions).
import fs from 'fs';
import * as acorn from 'acorn';
export function staffClosure(src, entries, block = []) {
    const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script' });
    const decls = [];
    ast.body.forEach(n => {
        let names = [];
        if (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') names = [n.id.name];
        else if (n.type === 'VariableDeclaration') names = n.declarations.map(d => d.id && d.id.name).filter(Boolean);
        if (names.length) decls.push({ names, start: n.start, end: n.end, text: src.slice(n.start, n.end) });
    });
    const byName = new Map(); decls.forEach(d => d.names.forEach(nm => byName.set(nm, d)));
    const want = new Set(), queue = entries.slice();
    while (queue.length) {
        const nm = queue.pop(); const d = byName.get(nm);
        if (!d || want.has(d) || block.includes(nm)) continue;
        want.add(d);
        for (const w of new Set(d.text.match(/[A-Za-z_$][\w$]*/g) || [])) if (byName.has(w) && !block.includes(w)) queue.push(w);
    }
    return decls.filter(d => want.has(d));
}
if (process.argv[2]) {
    const src = fs.readFileSync(process.argv[2], 'utf8').replace(/^﻿/, '');
    const out = staffClosure(src, ['cgStaffAppStart', 'cgStaffLoginStart', 'cgStaffCode', 'cgStaffMode']);
    console.log(out.length, out.reduce((a, d) => a + d.text.length, 0));
    console.log(out.map(d => d.names.join(',')).join(' '));
}
