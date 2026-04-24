'use client';

import { useState } from 'react';

interface Props {
  siteId: string;
  isConnected: boolean;
}

interface FormState {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  pageUrl: string;
}

export default function TestSync({ siteId, isConnected }: Props) {
  const [tab, setTab] = useState<'form' | 'sync'>('form');
  const [form, setForm] = useState<FormState>({
    email: 'test@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    phone: '+1 555-1234',
    utm_source: 'google',
    utm_medium: 'cpc',
    utm_campaign: 'spring-promo',
    pageUrl: 'https://mysite.wix.com/contact',
  });
  const [syncForm, setSyncForm] = useState({
    wixContactId: 'wix-' + Math.random().toString(36).slice(2, 10),
    email: 'sync-test@example.com',
    firstName: 'John',
    lastName: 'Smith',
  });
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFormSubmit = async () => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId,
          email: form.email,
          firstName: form.firstName,
          lastName: form.lastName,
          phone: form.phone,
          attribution: {
            utm_source:   form.utm_source,
            utm_medium:   form.utm_medium,
            utm_campaign: form.utm_campaign,
            pageUrl:      form.pageUrl,
            referrer:     'https://google.com',
          },
        }),
      });
      setResult(await res.json() as Record<string, unknown>);
    } finally {
      setLoading(false);
    }
  };

  const handleManualSync = async () => {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId,
          direction: 'wix_to_hubspot',
          wixContact: {
            id:        syncForm.wixContactId,
            email:     syncForm.email,
            firstName: syncForm.firstName,
            lastName:  syncForm.lastName,
          },
        }),
      });
      setResult(await res.json() as Record<string, unknown>);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Test / Demo</h2>
        <p className="text-sm text-gray-500 mt-1">
          Simulate a Wix form submission or a manual contact sync to verify the integration end-to-end.
        </p>
        {!isConnected && (
          <div className="mt-3 bg-yellow-50 border border-yellow-200 rounded-lg px-4 py-3 text-sm text-yellow-800">
            Connect HubSpot first to enable syncing.
          </div>
        )}
      </div>

      {/* Tab switcher */}
      <div className="flex gap-2 border-b border-gray-200">
        {(['form', 'sync'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg ${tab === t ? 'bg-gray-100 text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {t === 'form' ? 'Form Submission' : 'Manual Contact Sync'}
          </button>
        ))}
      </div>

      {tab === 'form' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Simulates a Wix form submission (Feature #2). Populates HubSpot contact with UTM attribution.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(Object.entries({
              email:        'Email',
              firstName:    'First Name',
              lastName:     'Last Name',
              phone:        'Phone',
              utm_source:   'UTM Source',
              utm_medium:   'UTM Medium',
              utm_campaign: 'UTM Campaign',
              pageUrl:      'Page URL',
            }) as [keyof FormState, string][]).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs text-gray-500 mb-1">{label}</label>
                <input
                  type="text"
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-wix focus:border-wix"
                />
              </div>
            ))}
          </div>
          <button onClick={handleFormSubmit} disabled={loading || !isConnected} className="btn-primary">
            {loading ? 'Submitting...' : 'Submit Form → HubSpot'}
          </button>
        </div>
      )}

      {tab === 'sync' && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Simulates a Wix contact update event (Feature #1 — Wix → HubSpot direction).
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(Object.entries({ wixContactId: 'Wix Contact ID', email: 'Email', firstName: 'First Name', lastName: 'Last Name' }) as [keyof typeof syncForm, string][]).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs text-gray-500 mb-1">{label}</label>
                <input
                  type="text"
                  value={syncForm[key]}
                  onChange={(e) => setSyncForm({ ...syncForm, [key]: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-wix focus:border-wix"
                />
              </div>
            ))}
          </div>
          <button onClick={handleManualSync} disabled={loading || !isConnected} className="btn-primary">
            {loading ? 'Syncing...' : 'Sync Contact → HubSpot'}
          </button>
        </div>
      )}

      {/* Result */}
      {result && (
        <div className="bg-gray-900 rounded-lg p-4">
          <div className="text-xs text-gray-400 mb-2">Response</div>
          <pre className="text-green-400 text-xs overflow-x-auto whitespace-pre-wrap">
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
