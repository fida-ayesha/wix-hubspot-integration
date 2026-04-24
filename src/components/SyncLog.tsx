'use client';

import { useEffect, useState, useCallback } from 'react';

interface LogEntry {
  id: string;
  eventType: string;
  source: string;
  direction: string;
  status: string;
  message?: string;
  wixContactId?: string;
  hubspotContactId?: string;
  createdAt: string;
}

interface Props {
  siteId: string;
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'success') return <span className="badge-green">success</span>;
  if (status === 'error')   return <span className="badge-red">error</span>;
  return <span className="badge-yellow">skipped</span>;
}

function SourceBadge({ source }: { source: string }) {
  if (source === 'wix')     return <span className="badge-blue">Wix</span>;
  if (source === 'hubspot') return <span className="badge" style={{ background: '#FFF0EB', color: '#FF7A59' }}>HubSpot</span>;
  if (source === 'form')    return <span className="badge-gray">Form</span>;
  return <span className="badge-gray">{source}</span>;
}

export default function SyncLog({ siteId }: Props) {
  const [logs, setLogs]       = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    const res = await fetch(`/api/status?siteId=${siteId}`);
    const data = await res.json();
    setLogs((data.recentLogs as LogEntry[]) ?? []);
    setLoading(false);
  }, [siteId]);

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 10_000);
    return () => clearInterval(interval);
  }, [fetchLogs]);

  if (loading) return <div className="text-center py-10 text-gray-400">Loading logs...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Sync Logs</h2>
        <button onClick={fetchLogs} className="btn-ghost text-xs py-1">Refresh</button>
      </div>

      {logs.length === 0 ? (
        <div className="text-center py-10 text-gray-400 text-sm">
          No sync events yet. Trigger a sync from the Test tab or connect a Wix site.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Time</th>
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Source</th>
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Direction</th>
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Type</th>
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Status</th>
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Contact IDs</th>
                <th className="text-left py-2 px-2 text-gray-500 font-medium">Message</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="py-2 px-2 text-gray-400 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="py-2 px-2"><SourceBadge source={log.source} /></td>
                  <td className="py-2 px-2 font-mono text-gray-600">
                    {log.direction === 'wix_to_hubspot' ? 'Wix → HS' : 'HS → Wix'}
                  </td>
                  <td className="py-2 px-2 text-gray-600">{log.eventType}</td>
                  <td className="py-2 px-2"><StatusBadge status={log.status} /></td>
                  <td className="py-2 px-2 font-mono text-gray-400">
                    {log.wixContactId ? `W:${log.wixContactId.slice(0, 8)}` : ''}
                    {log.hubspotContactId ? ` H:${log.hubspotContactId}` : ''}
                  </td>
                  <td className="py-2 px-2 text-gray-400 max-w-[200px] truncate">
                    {log.message ?? ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
