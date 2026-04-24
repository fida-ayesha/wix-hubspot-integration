'use client';

import { useEffect, useState, useCallback } from 'react';

interface Mapping {
  id: string;
  wixField: string;
  hubspotProperty: string;
  syncDirection: string;
  transform: string | null;
  isActive: boolean;
}

const WIX_FIELDS = [
  { value: 'email',     label: 'Email'       },
  { value: 'firstName', label: 'First Name'  },
  { value: 'lastName',  label: 'Last Name'   },
  { value: 'phone',     label: 'Phone'       },
];

const HS_PROPERTIES = [
  { value: 'email',       label: 'Email'       },
  { value: 'firstname',   label: 'First Name'  },
  { value: 'lastname',    label: 'Last Name'   },
  { value: 'phone',       label: 'Phone'       },
  { value: 'company',     label: 'Company'     },
  { value: 'jobtitle',    label: 'Job Title'   },
  { value: 'website',     label: 'Website'     },
  { value: 'city',        label: 'City'        },
  { value: 'country',     label: 'Country'     },
  { value: 'utm_source',  label: 'UTM Source'  },
  { value: 'utm_medium',  label: 'UTM Medium'  },
  { value: 'utm_campaign',label: 'UTM Campaign'},
];

const DIRECTIONS = [
  { value: 'bidirectional',   label: 'Bidirectional ↔' },
  { value: 'wix_to_hubspot',  label: 'Wix → HubSpot'  },
  { value: 'hubspot_to_wix',  label: 'HubSpot → Wix'  },
];

const TRANSFORMS = [
  { value: '',          label: 'None'      },
  { value: 'trim',      label: 'Trim'      },
  { value: 'lowercase', label: 'Lowercase' },
  { value: 'uppercase', label: 'Uppercase' },
];

interface FormState {
  wixField: string;
  hubspotProperty: string;
  syncDirection: string;
  transform: string;
}

const DEFAULT_FORM: FormState = {
  wixField: WIX_FIELDS[0].value,
  hubspotProperty: HS_PROPERTIES[0].value,
  syncDirection: 'bidirectional',
  transform: '',
};

interface Props {
  siteId: string;
  isConnected: boolean;
}

export default function FieldMappingTable({ siteId, isConnected }: Props) {
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [form, setForm]   = useState<FormState>(DEFAULT_FORM);
  const [saving, setSaving]   = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError]   = useState('');

  const fetchMappings = useCallback(async () => {
    const res = await fetch(`/api/mappings?siteId=${siteId}`);
    const data = await res.json();
    setMappings(data.mappings ?? []);
  }, [siteId]);

  useEffect(() => { fetchMappings(); }, [fetchMappings]);

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/mappings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteId, ...form, transform: form.transform || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'Validation error');
      } else {
        setForm(DEFAULT_FORM);
        await fetchMappings();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleting(id);
    try {
      await fetch(`/api/mappings?id=${id}`, { method: 'DELETE' });
      await fetchMappings();
    } finally {
      setDeleting(null);
    }
  };

  const handleToggle = async (m: Mapping) => {
    await fetch('/api/mappings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...m, isActive: !m.isActive }),
    });
    await fetchMappings();
  };

  const directionLabel = (d: string) => DIRECTIONS.find((x) => x.value === d)?.label ?? d;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Field Mapping</h2>
        <p className="text-sm text-gray-500 mt-1">
          Define how Wix contact fields map to HubSpot properties. Changes take effect immediately.
        </p>
      </div>

      {/* Add new mapping row */}
      <div className="bg-gray-50 rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-medium text-gray-700">Add Mapping</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Wix Field</label>
            <select
              value={form.wixField}
              onChange={(e) => setForm({ ...form, wixField: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-wix focus:border-wix"
            >
              {WIX_FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">HubSpot Property</label>
            <select
              value={form.hubspotProperty}
              onChange={(e) => setForm({ ...form, hubspotProperty: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-wix focus:border-wix"
            >
              {HS_PROPERTIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Direction</label>
            <select
              value={form.syncDirection}
              onChange={(e) => setForm({ ...form, syncDirection: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-wix focus:border-wix"
            >
              {DIRECTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Transform</label>
            <select
              value={form.transform}
              onChange={(e) => setForm({ ...form, transform: e.target.value })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-wix focus:border-wix"
            >
              {TRANSFORMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? 'Saving...' : 'Save Mapping'}
        </button>
      </div>

      {/* Mappings table */}
      {mappings.length === 0 ? (
        <div className="text-center py-10 text-gray-400 text-sm">
          No mappings configured yet. Default field mapping (email, name, phone) will be used.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-3 px-2 text-gray-500 font-medium">Wix Field</th>
                <th className="text-left py-3 px-2 text-gray-500 font-medium">HubSpot Property</th>
                <th className="text-left py-3 px-2 text-gray-500 font-medium">Direction</th>
                <th className="text-left py-3 px-2 text-gray-500 font-medium">Transform</th>
                <th className="text-left py-3 px-2 text-gray-500 font-medium">Active</th>
                <th className="py-3 px-2"></th>
              </tr>
            </thead>
            <tbody>
              {mappings.map((m) => (
                <tr key={m.id} className={`border-b border-gray-100 hover:bg-gray-50 ${!m.isActive ? 'opacity-50' : ''}`}>
                  <td className="py-3 px-2 font-mono text-xs">{m.wixField}</td>
                  <td className="py-3 px-2 font-mono text-xs">{m.hubspotProperty}</td>
                  <td className="py-3 px-2">
                    <span className="badge-blue">{directionLabel(m.syncDirection)}</span>
                  </td>
                  <td className="py-3 px-2 text-gray-400">{m.transform ?? '—'}</td>
                  <td className="py-3 px-2">
                    <button
                      onClick={() => handleToggle(m)}
                      className={`w-10 h-5 rounded-full transition-colors ${m.isActive ? 'bg-green-500' : 'bg-gray-300'}`}
                    >
                      <div className={`w-4 h-4 rounded-full bg-white shadow transition-transform mx-0.5 ${m.isActive ? 'translate-x-5' : ''}`} />
                    </button>
                  </td>
                  <td className="py-3 px-2">
                    <button
                      onClick={() => handleDelete(m.id)}
                      disabled={deleting === m.id}
                      className="text-red-500 hover:text-red-700 text-xs px-2 py-1 rounded hover:bg-red-50"
                    >
                      {deleting === m.id ? '...' : 'Remove'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="text-xs text-gray-400">
        When no mappings are configured, default mapping (email ↔ email, firstName ↔ firstname, lastName ↔ lastname, phone ↔ phone) is used.
      </div>
    </div>
  );
}
