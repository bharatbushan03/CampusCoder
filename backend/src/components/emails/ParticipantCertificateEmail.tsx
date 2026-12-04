import React from 'react';

export function ParticipantCertificateEmail({
  participantName,
  eventTitle,
  certificateUrl,
}: {
  participantName: string;
  eventTitle: string;
  certificateUrl: string;
}) {
  return (
    <div style={{ fontFamily: 'Arial, sans-serif', color: '#1f2937', lineHeight: 1.6 }}>
      <h1 style={{ color: '#047857', fontSize: 24 }}>Your certificate is ready</h1>
      <p>Hello {participantName},</p>
      <p>
        Thank you for attending <strong>{eventTitle}</strong>. Your personalized certificate is ready to view
        and download.
      </p>
      <p>
        <a
          href={certificateUrl}
          style={{
            display: 'inline-block',
            borderRadius: 6,
            background: '#059669',
            color: '#ffffff',
            padding: '12px 20px',
            textDecoration: 'none',
          }}
        >
          View certificate
        </a>
      </p>
      <p>You can also find your certificates in your CampusCoder dashboard.</p>
    </div>
  );
}
