import Link from 'next/link';

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 bg-gradient-to-br from-blue-50 to-orange-50">
      <div className="max-w-2xl w-full text-center space-y-8">
        <div className="flex items-center justify-center gap-4 text-5xl font-bold">
          <span className="text-wix">Wix</span>
          <span className="text-gray-400">↔</span>
          <span className="text-hubspot">HubSpot</span>
        </div>

        <p className="text-xl text-gray-600">
          Reliable bidirectional contact sync, form lead capture with UTM attribution,
          and a clean field-mapping UI — all in one app.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
          {[
            { icon: '🔄', title: 'Bi-Directional Sync', desc: 'Contacts stay in sync between Wix and HubSpot automatically.' },
            { icon: '📋', title: 'Form Capture', desc: 'Wix form submissions land in HubSpot with full UTM attribution.' },
            { icon: '🗺️', title: 'Field Mapping UI', desc: 'Configure which fields sync and in which direction — no code needed.' },
          ].map((f) => (
            <div key={f.title} className="card text-left">
              <div className="text-2xl mb-2">{f.icon}</div>
              <div className="font-semibold text-gray-900">{f.title}</div>
              <div className="text-sm text-gray-500 mt-1">{f.desc}</div>
            </div>
          ))}
        </div>

        <div className="flex gap-4 justify-center">
          <Link href="/dashboard" className="btn-primary">
            Open Dashboard
          </Link>
          <a
            href="https://github.com"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost"
          >
            View on GitHub
          </a>
        </div>

        <p className="text-sm text-gray-400">
          Built as a Wix Self-Hosted App using Next.js 14 + HubSpot CRM API v3
        </p>
      </div>
    </main>
  );
}
