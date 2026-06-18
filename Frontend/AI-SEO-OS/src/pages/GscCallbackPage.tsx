/**
 * GscCallbackPage — handles the Google OAuth redirect.
 *
 * Google redirects here with ?gsc=connected after the backend exchanges
 * the auth code and stores the refresh token. This page just shows a brief
 * message and bounces the user to their dashboard.
 */
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';

export default function GscCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    // Give the user a moment to read the message then send them to the dashboard
    const t = setTimeout(() => navigate('/dashboard?tab=overview', { replace: true }), 1500);
    return () => clearTimeout(t);
  }, [navigate]);

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: '100vh', background: '#0f172a', fontFamily: 'system-ui, sans-serif',
    }}>
      <div style={{ textAlign: 'center', color: '#e2e8f0' }}>
        <CheckCircle2 size={40} style={{ marginBottom: 16, color: '#34d399' }} />
        <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>
          Google Search Console connected
        </div>
        <div style={{ fontSize: 14, color: '#94a3b8' }}>
          Redirecting to your dashboard…
        </div>
      </div>
    </div>
  );
}
