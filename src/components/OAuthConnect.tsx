'use client';

import { useState } from 'react';

interface Props {
  type: 'hubspot' | 'wix';
  siteId: string;
  isConnected: boolean;
  portalId?: string;
  usingPrivateToken?: boolean;
  onDisconnect?: () => void;
}

export default function OAuthConnect({ type, siteId, isConnected, portalId, usingPrivateToken, onDisconnect }: Props) {
  const [disconnecting, setDisconnecting] = useState(false);

  const isHubSpot = type === 'hubspot';

  const handleConnect = () => {
    if (isHubSpot) {
      window.location.href = `/api/auth/hubspot?siteId=${encodeURIComponent(siteId)}`;
    } else {
      window.location.href = `/api/auth/wix?siteId=${encodeURIComponent(siteId)}`;
    }
  };

  const handleDisconnect = async () => {
    if (!confirm(`Disconnect ${isHubSpot ? 'HubSpot' : 'Wix'}? Sync will stop until reconnected.`)) return;
    setDisconnecting(true);
    try {
      await fetch(`/api/auth/${type}/disconnect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId }),
      });
      onDisconnect?.();
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className={`card flex items-start gap-4 border-2 ${isConnected ? 'border-green-200' : 'border-gray-200'}`}>
      {/* Logo */}
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-lg flex-shrink-0 ${isHubSpot ? 'bg-hubspot' : 'bg-wix'}`}>
        {isHubSpot ? 'HS' : 'Wx'}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-gray-900">
            {isHubSpot ? 'HubSpot' : 'Wix'} Connection
          </h3>
          <span className={isConnected ? 'badge-green' : 'badge-gray'}>
            {isConnected ? 'Connected' : 'Not connected'}
          </span>
          {usingPrivateToken && (
            <span className="badge-blue">Private App Token</span>
          )}
        </div>

        {isConnected && isHubSpot && portalId && (
          <p className="text-sm text-gray-500 mt-1">Portal ID: {portalId}</p>
        )}

        {!isConnected && (
          <p className="text-sm text-gray-500 mt-1">
            {isHubSpot
              ? 'Connect your HubSpot account to start syncing contacts and leads.'
              : 'Connect your Wix site to enable bidirectional sync.'}
          </p>
        )}

        {isConnected && (
          <p className="text-sm text-gray-500 mt-1">
            {isHubSpot
              ? usingPrivateToken
                ? 'Private App Token — set via HUBSPOT_PRIVATE_APP_TOKEN in .env'
                : 'OAuth 2.0 — tokens encrypted at rest, never exposed to browser.'
              : 'Site connected — webhook events will trigger contact sync.'}
          </p>
        )}

        <div className="mt-3 flex gap-2">
          {!isConnected ? (
            <button onClick={handleConnect} className={isHubSpot ? 'btn-hubspot' : 'btn-primary'}>
              Connect {isHubSpot ? 'HubSpot' : 'Wix'}
            </button>
          ) : (
            <button onClick={handleDisconnect} disabled={disconnecting} className="btn-danger">
              {disconnecting ? 'Disconnecting...' : 'Disconnect'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
