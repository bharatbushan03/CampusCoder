import * as React from 'react';

interface BroadcastEmailProps {
  badgeTitle?: string;
  title: string;
  recipientTypeLabel?: string;
  recipientName?: string;
  message: string;
  actionUrl?: string;
  actionText?: string;
  college?: string;
}

const copyrightYear = new Date().getFullYear();

export const BroadcastEmail: React.FC<Readonly<BroadcastEmailProps>> = ({
  badgeTitle = 'Official Broadcast',
  title,
  recipientTypeLabel,
  recipientName,
  message,
  actionUrl,
  actionText,
  college,
}) => {
  // Split message into paragraphs for clean typography
  const paragraphs = message.split('\n\n').filter(Boolean);

  return (
    <div
      style={{
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
        color: '#1e293b',
        maxWidth: '640px',
        margin: '0 auto',
        padding: '24px',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
      }}
    >
      {/* Brand Header */}
      <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '16px', marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <span style={{ fontSize: '20px', fontWeight: '800', letterSpacing: '-0.5px', color: '#0f172a' }}>
            Campus<span style={{ color: '#10b981' }}>Coder</span>
          </span>
          {college && (
            <span style={{ marginLeft: '10px', fontSize: '11px', fontWeight: '700', padding: '3px 8px', borderRadius: '4px', backgroundColor: '#f1f5f9', color: '#475569', letterSpacing: '0.05em' }}>
              {college}
            </span>
          )}
        </div>
        <div style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#10b981', backgroundColor: '#ecfdf5', padding: '4px 10px', borderRadius: '9999px', border: '1px solid #a7f3d0' }}>
          {badgeTitle}
        </div>
      </div>

      {/* Recipient Role Notice */}
      {recipientTypeLabel && (
        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', padding: '10px 14px', borderRadius: '8px', marginBottom: '18px', fontSize: '12px', color: '#475569' }}>
          <strong style={{ color: '#0f172a' }}>Target Audience:</strong> Delivered to registered {recipientTypeLabel}s.
        </div>
      )}

      {/* Main Subject / Headline */}
      <h1 style={{ fontSize: '22px', fontWeight: '700', lineHeight: '1.3', color: '#0f172a', margin: '0 0 16px 0' }}>
        {title}
      </h1>

      {/* Greeting */}
      <p style={{ fontSize: '15px', color: '#334155', margin: '0 0 14px 0', lineHeight: '1.6' }}>
        Hi {recipientName ? <strong>{recipientName}</strong> : 'there'},
      </p>

      {/* Message Body */}
      <div style={{ fontSize: '14px', color: '#334155', lineHeight: '1.65' }}>
        {paragraphs.map((p, idx) => (
          <p key={idx} style={{ margin: '0 0 14px 0', whiteSpace: 'pre-wrap' }}>
            {p}
          </p>
        ))}
      </div>

      {/* Optional CTA Button */}
      {actionUrl && (
        <div style={{ textAlign: 'center', marginTop: '28px', marginBottom: '24px' }}>
          <a
            href={actionUrl}
            style={{
              display: 'inline-block',
              padding: '12px 28px',
              backgroundColor: '#10b981',
              color: '#ffffff',
              textDecoration: 'none',
              borderRadius: '8px',
              fontSize: '14px',
              fontWeight: '700',
              boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.2)',
            }}
          >
            {actionText || 'Open Portal'} &rarr;
          </a>
        </div>
      )}

      {/* Callout Notice */}
      <div style={{ padding: '14px 16px', borderLeft: '4px solid #10b981', backgroundColor: '#ecfdf5', borderRadius: '0 8px 8px 0', marginTop: '24px', marginBottom: '24px', fontSize: '13px', color: '#065f46' }}>
        <strong>Notice from Organizing Committee:</strong> Please monitor your registered email and platform announcements for real-time updates. Organizers have been copied on this transmission.
      </div>

      {/* Sign-off */}
      <p style={{ fontSize: '14px', color: '#64748b', margin: '24px 0 4px 0' }}>Warm regards,</p>
      <p style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a', margin: '0' }}>CampusCoder Team</p>

      {/* Footer */}
      <div style={{ marginTop: '36px', paddingTop: '18px', borderTop: '1px solid #f1f5f9', fontSize: '11px', color: '#94a3b8', textAlign: 'center', lineHeight: '1.5' }}>
        <p style={{ margin: '0 0 4px 0' }}>
          This broadcast was sent from the CampusCoder Administration Console.
        </p>
        <p style={{ margin: '0' }}>&copy; {copyrightYear} CampusCoder Platform. All rights reserved.</p>
      </div>
    </div>
  );
};

