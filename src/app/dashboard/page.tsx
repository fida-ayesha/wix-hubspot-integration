'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import OAuthConnect from '@/components/OAuthConnect';
import FieldMappingTable from '@/components/FieldMappingTable';
import SyncStatus from '@/components/SyncStatus';
import SyncLog from '@/components/SyncLog';
import TestSync from '@/components/TestSync';

interface StatusData {
  siteId: string;
  installationId?: string;
  isHubspotConnected: boolean;
  isWixConnected: boolean;
  usingPrivateToken?: boolean;
  hubspotPortalId?: string;
  mappedContacts: number;
  syncStats: { total: number; success: number; error: number; skipped: number };
  recentLogs: unknown[];
}

export default function DashboardPage() {
  const searchParams   = useSearchParams();
  const siteId         = searchParams.get('siteId') ?? 'demo-site';
  const [status, setStatus]   = useState<StatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'mappings' | 'logs' | 'test'>('overview');

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/status?siteId=${siteId}`);
      const data = await res.json();
      setStatus(data);
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 15_000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const tabs = [
    { id: 'overview',  label: 'Overview'      },
    { id: 'mappings',  label: 'Field Mapping'  },
    { id: 'logs',      label: 'Sync Logs'      },
    { id: 'test',      label: 'Test / Demo'    },
  ] as const;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl font-bold text-wix">Wix</span>
            <span className="text-gray-400 text-xl">↔</span>
            <span className="text-2xl font-bold text-hubspot">HubSpot</span>
          </div>
          <div className="text-sm text-gray-500">
            Site: <code className="bg-gray-100 px-2 py-0.5 rounded text-gray-700">{siteId}</code>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {/* Connection cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <OAuthConnect
            type="hubspot"
            siteId={siteId}
            isConnected={status?.isHubspotConnected ?? false}
            portalId={status?.hubspotPortalId}
            usingPrivateToken={status?.usingPrivateToken}
            onDisconnect={fetchStatus}
          />
          <OAuthConnect
            type="wix"
            siteId={siteId}
            isConnected={status?.isWixConnected ?? false}
            onDisconnect={fetchStatus}
          />
        </div>

        {/* Stats bar */}
        {status && <SyncStatus stats={status.syncStats} mappedContacts={status.mappedContacts} />}

        {/* Tabs */}
        <div className="border-b border-gray-200">
          <nav className="flex gap-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
                  activeTab === t.id
                    ? 'bg-white border border-b-white border-gray-200 text-wix -mb-px'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Tab content */}
        <div className="card">
          {loading && (
            <div className="text-center py-12 text-gray-400">Loading...</div>
          )}

          {!loading && activeTab === 'overview' && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold">Integration Overview</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div>
                  <h3 className="font-medium text-gray-700 mb-2">How it works</h3>
                  <ul className="space-y-2 text-gray-600 list-disc list-inside">
                    <li>Connect HubSpot via OAuth 2.0 (tokens stored encrypted, never in browser)</li>
                    <li>Configure which Wix fields map to which HubSpot properties</li>
                    <li>Contacts sync automatically in both directions via webhooks</li>
                    <li>Loop prevention: 30s dedupe window + sync-ID stamping stops echo updates</li>
                    <li>Conflict resolution: <strong>last-updated-wins</strong> using timestamps</li>
                    <li>Form submissions capture UTM attribution and push to HubSpot within seconds</li>
                  </ul>
                </div>
                <div>
                  <h3 className="font-medium text-gray-700 mb-2">Webhook endpoints</h3>
                  <div className="space-y-2 font-mono text-xs bg-gray-50 p-3 rounded-lg">
                    <div>
                      <span className="text-green-600">POST</span>{' '}
                      <span>/api/webhooks/wix</span>
                      <div className="text-gray-400 pl-4">← Wix contact events</div>
                    </div>
                    <div>
                      <span className="text-orange-500">POST</span>{' '}
                      <span>/api/webhooks/hubspot</span>
                      <div className="text-gray-400 pl-4">← HubSpot property-change events</div>
                    </div>
                    <div>
                      <span className="text-blue-500">POST</span>{' '}
                      <span>/api/forms</span>
                      <div className="text-gray-400 pl-4">← Wix form submissions</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!loading && activeTab === 'mappings' && (
            <FieldMappingTable siteId={siteId} isConnected={status?.isHubspotConnected ?? false} />
          )}

          {!loading && activeTab === 'logs' && (
            <SyncLog siteId={siteId} />
          )}

          {!loading && activeTab === 'test' && (
            <TestSync siteId={siteId} isConnected={status?.isHubspotConnected ?? false} />
          )}
        </div>
      </div>
    </div>
  );
}
