import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const targets = ['public/script.js', 'public/scripts/openai.js', 'src/endpoints/backends/chat-completions.js', 'src/util.js', 'src/prompt-converters.js'];
const normalize = text => text.replace(/\r+\n/g, '\n');
const digest = text => createHash('sha256').update(text).digest('hex');

function parsePatch(text) {
    const sections = normalize(text).split(/^diff --git /m).slice(1);
    const files = new Map();
    for (const section of sections) {
        const [file, hashes, oldFile, newFile, ...lines] = section.split('\n');
        const name = oldFile.slice(6);
        const match = /^index ([a-f0-9]{64})\.\.([a-f0-9]{64})$/.exec(hashes);
        if (!targets.includes(name) || file !== `a/${name} b/${name}` || !match || oldFile !== `--- a/${name}` || newFile !== `+++ b/${name}`) {
            throw new Error('Invalid Android chat patch header for ' + name);
        }
        const entry = files.get(name) || { name, after: match[2], variants: new Map() };
        if (entry.after !== match[2] || entry.variants.has(match[1])) throw new Error('Inconsistent Android chat patch for ' + name);
        entry.variants.set(match[1], { name, after: match[2], lines });
        files.set(name, entry);
    }
    if (files.size !== targets.length) throw new Error('Incomplete Android chat patch');
    return files.values();
}

function applyHunks(input, entry) {
    const source = input.split('\n'), output = [];
    let cursor = 0;
    for (const line of entry.lines) {
        if (line.startsWith('@@ ')) {
            const header = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@$/.exec(line);
            if (!header) throw new Error('Invalid hunk in ' + entry.name);
            const offset = Number(header[1]) - 1;
            if (offset < cursor || offset > source.length) throw new Error('Invalid offset in ' + entry.name);
            output.push(...source.slice(cursor, offset));
            cursor = offset;
        } else if (line.startsWith('+')) {
            output.push(line.slice(1));
        } else if (line.startsWith(' ') || line.startsWith('-')) {
            if (source[cursor] !== line.slice(1)) throw new Error('Patch context mismatch in ' + entry.name);
            if (line[0] === ' ') output.push(source[cursor]);
            cursor++;
        } else if (line.length) {
            throw new Error('Unexpected patch line in ' + entry.name);
        }
    }
    const result = output.concat(source.slice(cursor)).join('\n');
    if (digest(result) !== entry.after) throw new Error('Patch result hash mismatch for ' + entry.name);
    return result;
}

export async function applyAndroidChatPatch(root) {
    root = await fs.realpath(root);
    let version;
    try {
        ({ version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    if (version !== '1.19.0') {
        console.info('[TavernPatch] Skipped chat patch for version', version || 'unknown');
        return;
    }
    const patch = parsePatch(await fs.readFile(new URL('./android-chat.patch', import.meta.url), 'utf8'));
    const pending = [];
    // Preflight the entire set. Unknown local changes must never be overwritten.
    for (const entry of patch) {
        const file = path.join(root, entry.name);
        const actualPath = await fs.realpath(file).catch(error => {
            if (error.code === 'ENOENT') return null;
            throw error;
        });
        if (actualPath !== file) {
            console.warn('[TavernPatch] Skipped chat patch; missing or redirected file:', entry.name);
            return;
        }
        const source = normalize(await fs.readFile(file, 'utf8'));
        const hash = digest(source);
        if (hash === entry.after) continue;
        const variant = entry.variants.get(hash);
        if (!variant) {
            const reason = entry.name === 'public/script.js' && source.includes('/* XINGZHAN_STARTUP_TIMING_V1 */')
                ? 'startup instrumentation active'
                : 'local file differs from bundled version';
            console.warn('[TavernPatch] Skipped chat patch:', entry.name, reason);
            return;
        }
        pending.push({ file, content: applyHunks(source, variant) });
    }
    if (!pending.length) return;
    // Each rename is atomic. A process restart resumes from the verified mixture
    // of old/new hashes before importing any of the application modules.
    const writeAtomic = createRequire(path.join(root, 'package.json'))('write-file-atomic');
    for (const { file, content } of pending) await writeAtomic(file, content, 'utf8');
    console.info('[TavernPatch] Applied chat patch to', pending.length, 'runtime files');
}
