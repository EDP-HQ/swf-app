import type { ProcessCd, StrandLineCd } from './processCatalog';
import { getRollerDbTarget, type RollerDbTarget } from './rollerMonitoringDbTarget';

export type HistoryRecordType = 'ALL' | 'REPLACEMENT' | 'LIMIT';

export type HistoryCriteria = {
    /** YYYY-MM-DD, inclusive */
    dateFrom: string;
    dateTo: string;
    /** null = all */
    processCd: ProcessCd | null;
    lineCd: StrandLineCd | null;
    recordType: HistoryRecordType;
};

type HistoryItem = {
    kind: 'COMPONENT' | 'ROLLER';
    processCd: string;
    lineCd: string;
    machineNm: string;
    itemId: string;
    partType: string;
    binLocation: string;
};

/** Dates are plant-local "YYYY-MM-DD HH:mm:ss" strings; do not convert them. */
export type ReplacementRow = HistoryItem & {
    installedDt: string;
    removedDt: string;
    runtimeHours: number;
    limitHours: number | null;
    status: 'REPLACED' | 'REMOVED';
};

export type LimitChangeRow = HistoryItem & {
    changedDt: string;
    oldLimitHours: number | null;
    newLimitHours: number | null;
    changedBy: string;
};

export type HistorySearchResult = {
    criteria: HistoryCriteria;
    /** null = this record type was not searched */
    replacements: ReplacementRow[] | null;
    limitChanges: LimitChangeRow[] | null;
    warnings: string[];
};

export type SavedHistorySearch = {
    searchId: number;
    searchedDt: string;
    criteria: HistoryCriteria;
    replacementCount: number | null;
    limitCount: number | null;
};

function historyExportUrl(target: RollerDbTarget, suffix = ''): string {
    const path = `/components${target === 'production' ? '/sfcwr' : ''}/history-export${suffix}`;
    const direct = process.env.NEXT_PUBLIC_SWF_API_URL?.replace(/\/$/, '');
    return direct ? `${direct}${path}` : `/api${path}`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
        res = await fetch(url, { cache: 'no-store', ...init });
    } catch (e) {
        throw new Error(`Cannot reach swf-api (${e instanceof Error ? e.message : 'Network error'})`);
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) {
        const message = [body?.error, body?.detail].filter(Boolean).join(': ');
        throw new Error(message || `API returned ${res.status}`);
    }
    return body as T;
}

/** Runs a search and adds it to the shared search history. */
export function searchHistory(
    criteria: HistoryCriteria,
    target = getRollerDbTarget()
): Promise<HistorySearchResult> {
    return request(historyExportUrl(target, '/searches'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            params: {
                DateFrom: criteria.dateFrom,
                DateTo: criteria.dateTo,
                ProcessCd: criteria.processCd,
                LineCd: criteria.lineCd,
                RecordType: criteria.recordType
            }
        })
    });
}

/** Same search without logging it, for downloading from a saved search. */
export function fetchHistory(
    criteria: HistoryCriteria,
    target = getRollerDbTarget()
): Promise<HistorySearchResult> {
    const qs = new URLSearchParams({
        from: criteria.dateFrom,
        to: criteria.dateTo,
        type: criteria.recordType
    });
    if (criteria.processCd) qs.set('process_cd', criteria.processCd);
    if (criteria.lineCd) qs.set('line_cd', criteria.lineCd);
    return request(`${historyExportUrl(target)}?${qs.toString()}`);
}

export function fetchSavedSearches(target = getRollerDbTarget()): Promise<SavedHistorySearch[]> {
    return request(historyExportUrl(target, '/searches'));
}
