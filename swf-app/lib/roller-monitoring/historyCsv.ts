import type { HistoryCriteria, LimitChangeRow, ReplacementRow } from './historyExportClient';
import { processLabel, strandLineLabel, type ProcessCd, type StrandLineCd } from './processCatalog';

type Column<T> = [header: string, value: (row: T) => string | number | null];

export function historyProcessLabel(processCd: string | null, lineCd: string | null): string {
    if (!processCd) return '';
    const process = processLabel(processCd as ProcessCd);
    return lineCd ? `${process} / ${strandLineLabel(lineCd as StrandLineCd)}` : process;
}

const REPLACEMENT_COLUMNS: Column<ReplacementRow>[] = [
    ['Process', (r) => historyProcessLabel(r.processCd, null)],
    ['Line', (r) => strandLineLabel(r.lineCd as StrandLineCd)],
    ['Machine', (r) => r.machineNm],
    ['Part / Roller ID', (r) => r.itemId],
    ['Type', (r) => r.partType],
    ['Bin Location', (r) => r.binLocation],
    ['Installed', (r) => r.installedDt],
    ['Removed', (r) => r.removedDt],
    ['Runtime (h)', (r) => r.runtimeHours.toFixed(2)],
    ['Limit (h)', (r) => r.limitHours],
    ['Status', (r) => (r.status === 'REPLACED' ? 'Replaced' : 'Removed')]
];

const LIMIT_COLUMNS: Column<LimitChangeRow>[] = [
    ['Process', (r) => historyProcessLabel(r.processCd, null)],
    ['Line', (r) => strandLineLabel(r.lineCd as StrandLineCd)],
    ['Machine', (r) => r.machineNm],
    ['Part / Roller ID', (r) => r.itemId],
    ['Type', (r) => r.partType],
    ['Bin Location', (r) => r.binLocation],
    ['Changed', (r) => r.changedDt],
    ['Old Limit (h)', (r) => r.oldLimitHours],
    ['New Limit (h)', (r) => r.newLimitHours],
    ['Changed By', (r) => r.changedBy]
];

function csvCell(value: string | number | null): string {
    let s = value == null ? '' : String(value);
    // Part names are free text; stop Excel from running one as a formula.
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv<T>(rows: T[], columns: Column<T>[]): string {
    const lines = [columns.map(([header]) => header), ...rows.map((r) => columns.map(([, value]) => value(r)))];
    return lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n');
}

function download(name: string, criteria: HistoryCriteria, csv: string): void {
    const scope = [criteria.processCd ?? 'ALL', criteria.lineCd].filter(Boolean).join('-');
    // The BOM makes Excel read the file as UTF-8 (Korean part names).
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}_${scope}_${criteria.dateFrom}_${criteria.dateTo}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadReplacementsCsv(rows: ReplacementRow[], criteria: HistoryCriteria): void {
    download('Replacement_History', criteria, toCsv(rows, REPLACEMENT_COLUMNS));
}

export function downloadLimitChangesCsv(rows: LimitChangeRow[], criteria: HistoryCriteria): void {
    download('Limit_History', criteria, toCsv(rows, LIMIT_COLUMNS));
}
