import { NextRequest, NextResponse } from 'next/server';
import { proxyErrorPayload, proxySwfApi } from '@/lib/api/swfApiProxy';

const ALLOWED_GET = new Set([
    'select',
    'history',
    'limithistory',
    'onoff',
    'runtime-worker',
    'machines',
    'gearbox',
    'gearbox/history',
    'history-export',
    'history-export/searches'
]);
const ALLOWED_POST = new Set([
    'replace',
    'remove',
    'updateruntime',
    'updateruntimelimit',
    'updatedetails',
    'insert',
    'machines',
    'machines/visible',
    'machines/rename',
    'gearbox/swap',
    'gearbox/status',
    'gearbox/update',
    'gearbox/insert',
    'history-export/searches'
]);

function resolveComponentsPath(segments: string[] | undefined): { swfPath: string; error?: string } {
    const parts = segments ?? [];
    if (parts.length === 0) {
        return { swfPath: '', error: 'Missing components API path' };
    }

    if (parts[0] === 'sfcwr') {
        const rest = parts.slice(1).join('/');
        if (!rest) {
            return { swfPath: '', error: 'Missing endpoint after sfcwr' };
        }
        return { swfPath: `sfcwr/${rest}` };
    }

    const rest = parts.join('/');
    if (parts.length >= 1 && parts.length <= 3) {
        return { swfPath: rest };
    }

    return { swfPath: '', error: `Invalid components API path: ${parts.join('/')}` };
}

async function handle(req: NextRequest, segments: string[] | undefined) {
    const { swfPath, error: pathError } = resolveComponentsPath(segments);
    if (pathError || !swfPath) {
        return NextResponse.json({ error: pathError || 'Missing components API path' }, { status: 400 });
    }

    const endpoint = swfPath.startsWith('sfcwr/') ? swfPath.slice('sfcwr/'.length) : swfPath;
    const method = req.method.toUpperCase();

    if (method === 'GET' && !ALLOWED_GET.has(endpoint)) {
        return NextResponse.json({ error: `Unknown GET endpoint: ${swfPath}` }, { status: 404 });
    }
    if (method === 'POST' && !ALLOWED_POST.has(endpoint)) {
        return NextResponse.json({ error: `Unknown POST endpoint: ${swfPath}` }, { status: 404 });
    }
    if (method !== 'GET' && method !== 'POST') {
        return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
    }

    const init: RequestInit = {
        method,
        headers: { Accept: 'application/json' }
    };

    if (method === 'POST') {
        const body = await req.text();
        init.headers = { ...init.headers, 'Content-Type': 'application/json' };
        init.body = body;
    }

    try {
        const { res, body } = await proxySwfApi(`/components/${swfPath}`, init, req.nextUrl.search);
        if (!res.ok) {
            const payload =
                body && typeof body === 'object' && body !== null
                    ? (body as { error?: unknown; detail?: unknown })
                    : null;
            const msg =
                payload && typeof payload.error === 'string'
                    ? payload.error
                    : `swf-api returned ${res.status}`;
            const detail = payload && typeof payload.detail === 'string' ? payload.detail : undefined;
            return NextResponse.json(
                detail ? { error: msg, detail } : { error: msg },
                { status: res.status >= 400 ? res.status : 502 }
            );
        }
        return NextResponse.json(body ?? []);
    } catch (err) {
        const { error, status } = proxyErrorPayload(err);
        return NextResponse.json({ error }, { status });
    }
}

export async function GET(req: NextRequest, ctx: { params: { path: string[] } }) {
    return handle(req, ctx.params.path);
}

export async function POST(req: NextRequest, ctx: { params: { path: string[] } }) {
    return handle(req, ctx.params.path);
}
