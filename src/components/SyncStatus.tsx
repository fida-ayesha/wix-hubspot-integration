'use client';

interface Props {
  stats: { total: number; success: number; error: number; skipped: number };
  mappedContacts: number;
}

export default function SyncStatus({ stats, mappedContacts }: Props) {
  const tiles = [
    { label: 'Mapped Contacts', value: mappedContacts,   color: 'text-wix'        },
    { label: 'Total Syncs',     value: stats.total,      color: 'text-gray-700'   },
    { label: 'Successful',      value: stats.success,    color: 'text-green-600'  },
    { label: 'Errors',          value: stats.error,      color: 'text-red-600'    },
    { label: 'Skipped',         value: stats.skipped,    color: 'text-yellow-600' },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
      {tiles.map((t) => (
        <div key={t.label} className="card py-4 text-center">
          <div className={`text-3xl font-bold ${t.color}`}>{t.value}</div>
          <div className="text-xs text-gray-500 mt-1">{t.label}</div>
        </div>
      ))}
    </div>
  );
}
