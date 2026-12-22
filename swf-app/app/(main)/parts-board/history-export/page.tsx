'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { Column } from 'primereact/column';
import { DataTable } from 'primereact/datatable';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';
import { formatReplaceDt, formatRuntimeHms } from '@/lib/roller-monitoring/formatRuntime';
import {
    downloadLimitChangesCsv,
    downloadReplacementsCsv,
    historyProcessLabel
} from '@/lib/roller-monitoring/historyCsv';
import {
    fetchHistory,
    fetchSavedSearches,
    searchHistory,
    type HistoryCriteria,
    type HistoryRecordType,
    type HistorySearchResult,
    type LimitChangeRow,
    type ReplacementRow,
    type SavedHistorySearch
} from '@/lib/roller-monitoring/historyExportClient';
import {
    PROCESS_OPTIONS,
    STRAND_LINE_OPTIONS,
    processLabel,
    strandLineLabel,
    type ProcessCd,
    type StrandLineCd
} from '@/lib/roller-monitoring/processCatalog';
import { getRollerDbTarget } from '@/lib/roller-monitoring/rollerMonitoringDbTarget';
import './history-export.css';

const ALL = 'ALL';

const PROCESS_FILTER_OPTIONS = [
    { label: 'All', value: ALL },
    ...PROCESS_OPTIONS.map((p) => ({ label: p.label, value: p.code }))
];
const LINE_FILTER_OPTIONS = [
    { label: 'All', value: ALL },
    ...STRAND_LINE_OPTIONS.map((l) => ({ label: l.label, value: l.code }))
];
const RECORD_TYPE_OPTIONS: { label: string; value: HistoryRecordType }[] = [
    { label: 'Replacement history', value: 'REPLACEMENT' },
    { label: 'Limit-adjust history', value: 'LIMIT' }
];

function historyTypeLabel(type: string): string {
    if (type === 'REPLACEMENT') return 'Replacement history';
    if (type === 'LIMIT') return 'Limit-adjust history';
    return type || '—';
}

function isHistoryRecordType(type: string): type is HistoryRecordType {
    return type === 'REPLACEMENT' || type === 'LIMIT';
}

function ymdDaysAgo(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const limitText = (hours: number | null) => (hours == null ? '—' : `${hours}h`);
const processText = (processCd: string | null) =>
    processCd ? processLabel(processCd as ProcessCd) : '—';
const lineText = (lineCd: string | null) => (lineCd ? strandLineLabel(lineCd as StrandLineCd) : '—');

const TABLE_PROPS = {
    size: 'small' as const,
    stripedRows: true,
    paginator: true,
    alwaysShowPaginator: false,
    rows: 25,
    rowsPerPageOptions: [25, 50, 100],
    removableSort: true
};

export default function HistoryExportPage() {
    const toast = useRef<Toast>(null);
    const [dateFrom, setDateFrom] = useState(() => ymdDaysAgo(30));
    const [dateTo, setDateTo] = useState(() => ymdDaysAgo(0));
    const [processCd, setProcessCd] = useState<ProcessCd | typeof ALL>(ALL);
    const [lineCd, setLineCd] = useState<StrandLineCd | typeof ALL>(ALL);
    const [recordType, setRecordType] = useState<HistoryRecordType>('REPLACEMENT');

    const [result, setResult] = useState<HistorySearchResult | null>(null);
    const [searching, setSearching] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState<SavedHistorySearch[]>([]);
    const [savedLoading, setSavedLoading] = useState(true);
    const [savedError, setSavedError] = useState<string | null>(null);
    const [downloading, setDownloading] = useState<string | null>(null);
    const [isLocal, setIsLocal] = useState(false);

    const loadSaved = useCallback(async () => {
        setSavedLoading(true);
        try {
            setSaved(await fetchSavedSearches());
            setSavedError(null);
        } catch (e) {
            setSavedError(e instanceof Error ? e.message : 'Failed to load search history');
        } finally {
            setSavedLoading(false);
        }
    }, []);

    useEffect(() => {
        setIsLocal(getRollerDbTarget() === 'local');
        void loadSaved();
    }, [loadSaved]);

    const rangeInvalid = !!dateFrom && !!dateTo && dateFrom > dateTo;

    const runSearch = async (criteria: HistoryCriteria) => {
        setSearching(true);
        setError(null);
        setResult(null);
        try {
            setResult(await searchHistory(criteria));
            void loadSaved();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Search failed');
        } finally {
            setSearching(false);
        }
    };

    const onSearch = () => {
        if (!dateFrom || !dateTo || rangeInvalid) return;
        void runSearch({
            dateFrom,
            dateTo,
            processCd: processCd === ALL ? null : processCd,
            lineCd: processCd !== 'STRANDING' || lineCd === ALL ? null : lineCd,
            recordType
        });
    };

    const runAgain = ({ criteria }: SavedHistorySearch) => {
        if (!isHistoryRecordType(criteria.recordType)) {
            toast.current?.show({
                severity: 'warn',
                summary: 'Search again',
                detail: 'This saved search used a history type that is no longer available.',
                life: 5000
            });
            return;
        }
        setDateFrom(criteria.dateFrom);
        setDateTo(criteria.dateTo);
        setProcessCd(criteria.processCd ?? ALL);
        setLineCd(criteria.lineCd ?? ALL);
        setRecordType(criteria.recordType);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        void runSearch({ ...criteria, recordType: criteria.recordType });
    };

    const downloadSaved = async (search: SavedHistorySearch) => {
        const type = search.criteria.recordType;
        if (!isHistoryRecordType(type)) return;
        setDownloading(String(search.searchId));
        try {
            const data = await fetchHistory({ ...search.criteria, recordType: type });
            if (type === 'REPLACEMENT') downloadReplacementsCsv(data.replacements ?? [], data.criteria);
            else downloadLimitChangesCsv(data.limitChanges ?? [], data.criteria);
            data.warnings.forEach((detail) =>
                toast.current?.show({ severity: 'warn', summary: 'Check the CSV', detail, life: 6000 })
            );
        } catch (e) {
            toast.current?.show({
                severity: 'error',
                summary: 'Download failed',
                detail: e instanceof Error ? e.message : undefined,
                life: 5000
            });
        } finally {
            setDownloading(null);
        }
    };

    const savedCsvButton = (search: SavedHistorySearch) => {
        const type = search.criteria.recordType;
        if (!isHistoryRecordType(type)) return '—';
        const count = type === 'REPLACEMENT' ? search.replacementCount : search.limitCount;
        if (count == null) return '—';
        return (
            <Button
                label={String(count)}
                icon="pi pi-download"
                size="small"
                text
                disabled={count === 0 || downloading !== null}
                loading={downloading === String(search.searchId)}
                aria-label={`Download ${type === 'REPLACEMENT' ? 'replacement' : 'limit-adjust'} CSV, ${count} rows`}
                onClick={() => void downloadSaved(search)}
            />
        );
    };

    const { replacements, limitChanges } = result ?? {};

    return (
        <div className="hx-page">
            <Toast ref={toast} position="top-right" />
            <header className="hx-head">
                <div>
                    <p className="hx-eyebrow">
                        <Link href="/parts-board">Parts board</Link> / History export
                    </p>
                    <h1 className="hx-title">
                        History export {isLocal ? <Tag value="LOCAL" severity="warning" /> : null}
                    </h1>
                    <p className="hx-sub">Search replacement history or limit-adjust history, then download that result as CSV.</p>
                </div>
                <Link href="/parts-board" className="p-button p-button-outlined p-button-secondary">
                    <span className="p-button-icon p-button-icon-left pi pi-arrow-left" />
                    <span className="p-button-label">Back</span>
                </Link>
            </header>

            <form
                className="hx-card hx-filters"
                onSubmit={(e) => {
                    e.preventDefault();
                    onSearch();
                }}
            >
                <div className="hx-field">
                    <label htmlFor="hx-from">Date from</label>
                    <InputText
                        id="hx-from"
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                    />
                </div>
                <div className="hx-field">
                    <label htmlFor="hx-to">Date to</label>
                    <InputText
                        id="hx-to"
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                    />
                </div>
                <div className="hx-field">
                    <label htmlFor="hx-process">Process</label>
                    <Dropdown
                        inputId="hx-process"
                        value={processCd}
                        options={PROCESS_FILTER_OPTIONS}
                        onChange={(e) => {
                            setProcessCd(e.value);
                            setLineCd(ALL);
                        }}
                    />
                </div>
                {processCd === 'STRANDING' ? (
                    <div className="hx-field">
                        <label htmlFor="hx-line">Line</label>
                        <Dropdown
                            inputId="hx-line"
                            value={lineCd}
                            options={LINE_FILTER_OPTIONS}
                            onChange={(e) => setLineCd(e.value)}
                        />
                    </div>
                ) : null}
                <div className="hx-field hx-field--wide">
                    <label htmlFor="hx-type">History</label>
                    <Dropdown
                        inputId="hx-type"
                        value={recordType}
                        options={RECORD_TYPE_OPTIONS}
                        onChange={(e) => setRecordType(e.value)}
                    />
                </div>
                <Button
                    type="submit"
                    label="Search"
                    icon="pi pi-search"
                    loading={searching}
                    disabled={!dateFrom || !dateTo || rangeInvalid}
                />
                {rangeInvalid ? <small className="p-error hx-range-error">Date from is after date to.</small> : null}
            </form>

            {error ? <Message severity="error" text={error} className="w-full mb-3" /> : null}
            {result?.warnings.map((w) => (
                <Message key={w} severity="warn" text={w} className="w-full mb-3" />
            ))}

            {result && replacements ? (
                <section className="hx-card">
                    <div className="hx-section-head">
                        <h2>Replacement history ({replacements.length})</h2>
                        <Button
                            label="Export CSV"
                            icon="pi pi-download"
                            size="small"
                            disabled={replacements.length === 0}
                            onClick={() => downloadReplacementsCsv(replacements, result.criteria)}
                        />
                    </div>
                    <DataTable value={replacements} emptyMessage="No replacements in this range." {...TABLE_PROPS}>
                        <Column header="Removed" field="removedDt" sortable body={(r: ReplacementRow) => formatReplaceDt(r.removedDt)} />
                        <Column header="Process" field="processCd" sortable body={(r: ReplacementRow) => processText(r.processCd)} />
                        <Column header="Line" field="lineCd" sortable body={(r: ReplacementRow) => lineText(r.lineCd)} />
                        <Column header="Machine" field="machineNm" sortable body={(r: ReplacementRow) => r.machineNm || '—'} />
                        <Column header="Type" field="partType" sortable />
                        <Column header="Part / roller ID" field="itemId" sortable />
                        <Column header="Bin" field="binLocation" sortable body={(r: ReplacementRow) => r.binLocation || '—'} />
                        <Column header="Installed" field="installedDt" sortable body={(r: ReplacementRow) => formatReplaceDt(r.installedDt)} />
                        <Column header="Runtime" field="runtimeHours" sortable body={(r: ReplacementRow) => formatRuntimeHms(r.runtimeHours)} />
                        <Column header="Limit" field="limitHours" sortable body={(r: ReplacementRow) => limitText(r.limitHours)} />
                        <Column
                            header="Status"
                            field="status"
                            sortable
                            body={(r: ReplacementRow) => (
                                <Tag
                                    value={r.status === 'REPLACED' ? 'Replaced' : 'Removed'}
                                    severity={r.status === 'REPLACED' ? 'success' : 'warning'}
                                    rounded
                                />
                            )}
                        />
                    </DataTable>
                </section>
            ) : null}

            {result && limitChanges ? (
                <section className="hx-card">
                    <div className="hx-section-head">
                        <h2>Limit-adjust history ({limitChanges.length})</h2>
                        <Button
                            label="Export CSV"
                            icon="pi pi-download"
                            size="small"
                            disabled={limitChanges.length === 0}
                            onClick={() => downloadLimitChangesCsv(limitChanges, result.criteria)}
                        />
                    </div>
                    <DataTable value={limitChanges} emptyMessage="No limit adjustments in this range." {...TABLE_PROPS}>
                        <Column header="Changed" field="changedDt" sortable body={(r: LimitChangeRow) => formatReplaceDt(r.changedDt)} />
                        <Column header="Process" field="processCd" sortable body={(r: LimitChangeRow) => processText(r.processCd)} />
                        <Column header="Line" field="lineCd" sortable body={(r: LimitChangeRow) => lineText(r.lineCd)} />
                        <Column header="Machine" field="machineNm" sortable body={(r: LimitChangeRow) => r.machineNm || '—'} />
                        <Column header="Type" field="partType" sortable />
                        <Column header="Part / roller ID" field="itemId" sortable />
                        <Column header="Bin" field="binLocation" sortable body={(r: LimitChangeRow) => r.binLocation || '—'} />
                        <Column header="Old limit" field="oldLimitHours" sortable body={(r: LimitChangeRow) => limitText(r.oldLimitHours)} />
                        <Column header="New limit" field="newLimitHours" sortable body={(r: LimitChangeRow) => limitText(r.newLimitHours)} />
                        <Column header="Changed by" field="changedBy" sortable body={(r: LimitChangeRow) => r.changedBy || '—'} />
                    </DataTable>
                </section>
            ) : null}

            <section className="hx-card">
                <div className="hx-section-head">
                    <div>
                        <h2>Search history</h2>
                        <p className="hx-sub">Last 100 searches, shared by everyone. Downloads use current data.</p>
                    </div>
                </div>
                {savedError ? (
                    <Message severity="warn" text={savedError} className="w-full" />
                ) : (
                    <DataTable
                        value={saved}
                        dataKey="searchId"
                        loading={savedLoading && saved.length === 0}
                        emptyMessage="No searches yet."
                        {...TABLE_PROPS}
                        rows={10}
                        rowsPerPageOptions={[10, 25, 50]}
                    >
                        <Column header="Searched" body={(s: SavedHistorySearch) => formatReplaceDt(s.searchedDt)} />
                        <Column header="Date range" body={(s: SavedHistorySearch) => `${s.criteria.dateFrom} → ${s.criteria.dateTo}`} />
                        <Column header="Process" body={(s: SavedHistorySearch) => historyProcessLabel(s.criteria.processCd, s.criteria.lineCd) || 'All'} />
                        <Column header="History" body={(s: SavedHistorySearch) => historyTypeLabel(s.criteria.recordType)} />
                        <Column header="CSV" body={(s: SavedHistorySearch) => savedCsvButton(s)} />
                        <Column
                            body={(s: SavedHistorySearch) => (
                                <Button
                                    label="Run again"
                                    icon="pi pi-replay"
                                    size="small"
                                    outlined
                                    disabled={searching}
                                    onClick={() => runAgain(s)}
                                />
                            )}
                        />
                    </DataTable>
                )}
            </section>
        </div>
    );
}
