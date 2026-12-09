// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { StaleWriteError, useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type Certificate,
  dateOf,
  type Issued,
  issueCertificate,
  pemProblem,
  REVOCATION_REASON_LABELS,
  REVOCATION_REASONS,
  type RevocationReason,
  revokeCertificate,
  useCertificates,
  x509Problem,
} from './x509Api';

/** A revocation refused because the certificate changed meanwhile (412). */
export const CHANGED = 'It changed since you loaded it. It is shown as it is now: try again if you still want to.';

const isReason = (value: string): value is RevocationReason => REVOCATION_REASONS.some((reason) => reason === value);

/** Whether a certificate is in force, revoked or expired, in words. */
function statusOf(certificate: Certificate, now: number): string {
  if (certificate.is_revoked) {
    return typeof certificate.revoked_at === 'string' ? `Revoked ${dateOf(certificate.revoked_at)}` : 'Revoked';
  }
  return Date.parse(certificate.not_after) < now ? 'Expired' : `Valid until ${dateOf(certificate.not_after)}`;
}

/** A PEM, read-only, with a copy button. */
function PemBlock({ label, pem }: { label: string; pem: string }): ReactElement {
  const id = useId();
  const [copied, setCopied] = useState(false);
  return (
    <div className='grid gap-1'>
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} readOnly rows={4} className='rounded-md border bg-muted px-3 py-2 font-mono text-xs' value={pem} />
      <div>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() => {
            void navigator.clipboard.writeText(pem).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : `Copy the ${label.toLowerCase()}`}
        </Button>
      </div>
    </div>
  );
}

/** A CSR pasted in, and the lifetime asked for: the certificate is issued for the user's own account. */
function IssueForm({ onIssued }: { onIssued: (issued: Issued) => void }): ReactElement {
  const client = useClient();
  const ids = { csr: useId(), days: useId() };
  const [csr, setCsr] = useState('');
  const [days, setDays] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const wrong = pemProblem(csr, 'CERTIFICATE REQUEST', 'certificate signing request');
    const lifetime = days.trim() === '' ? undefined : Number(days);
    if (wrong !== null || (lifetime !== undefined && !(Number.isInteger(lifetime) && lifetime >= 1))) {
      setProblem(wrong ?? 'Give the days as a whole number, at least 1.');
      return;
    }
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        onIssued(await issueCertificate(client, csr.trim(), lifetime));
        setCsr('');
        setDays('');
      } catch (error) {
        setProblem(x509Problem(error, 'No certificate was issued.'));
      } finally {
        setPending(false);
      }
    })();
  };

  return (
    <form aria-label='Issue a certificate' className='grid gap-3' onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.csr}>Certificate signing request (PEM)</Label>
        <textarea
          id={ids.csr}
          rows={5}
          required
          className='rounded-md border bg-background px-3 py-2 font-mono text-xs'
          value={csr}
          onChange={(event) => setCsr(event.target.value)}
        />
        <p className='text-sm text-muted-foreground'>
          Make the key and the request on your own device: the private key never leaves it.
        </p>
      </div>
      <div className='grid gap-1 md:max-w-xs'>
        <Label htmlFor={ids.days}>Days valid (optional)</Label>
        <Input id={ids.days} inputMode='numeric' value={days} onChange={(event) => setDays(event.target.value)} />
      </div>
      <div>
        <Button type='submit' disabled={pending}>
          Issue
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/** One certificate, and its revocation behind a confirmation that asks why. */
function CertificateRow({
  certificate,
  now,
  onChanged,
}: {
  certificate: Certificate;
  now: number;
  onChanged: () => Promise<unknown>;
}): ReactElement {
  const client = useClient();
  const reasonId = useId();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState<RevocationReason>('unspecified');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const subject = certificate.subject_dn;

  const revoke = (): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        await revokeCertificate(client, certificate, reason);
        setConfirming(false);
      } catch (error) {
        setProblem(error instanceof StaleWriteError ? CHANGED : x509Problem(error, 'It was not revoked.'));
      } finally {
        setPending(false);
        await onChanged();
      }
    })();
  };

  return (
    <li className='grid gap-2 p-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='grid gap-0.5'>
          <span className='break-all font-medium'>{subject}</span>
          <span className='text-muted-foreground'>
            Serial <span className='font-mono'>{certificate.serial_number}</span> · {statusOf(certificate, now)}
          </span>
        </div>
        {!certificate.is_revoked && !confirming && (
          <Button size='sm' variant='outline' aria-label={`Revoke ${subject}`} onClick={() => setConfirming(true)}>
            Revoke
          </Button>
        )}
      </div>
      {confirming && (
        <div role='alertdialog' aria-label={`Revoke ${subject}?`} className='grid gap-2 rounded-md border p-3'>
          <p>Anything that checks the revocation list refuses it from then on. This can’t be undone.</p>
          <div className='flex items-center gap-2'>
            <Label htmlFor={reasonId}>Why</Label>
            <select
              id={reasonId}
              className='h-9 rounded-md border bg-background px-2 text-sm'
              value={reason}
              onChange={(event) => {
                if (isReason(event.target.value)) {
                  setReason(event.target.value);
                }
              }}
            >
              {REVOCATION_REASONS.map((value) => (
                <option key={value} value={value}>
                  {REVOCATION_REASON_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <div className='flex gap-2'>
            <Button size='sm' variant='destructive' disabled={pending} onClick={revoke}>
              Revoke it
            </Button>
            <Button size='sm' variant='outline' disabled={pending} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
          </div>
        </div>
      )}
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/**
 * The user's client certificates: one issued for a CSR they paste (the server caps how many a day),
 * shown once with its CA's certificate to chain it to, and each one revoked when it is no longer
 * wanted. Certificates are never edited or deleted.
 */
export function ClientCertificates(): ReactElement {
  const certificates = useCertificates();
  const [issued, setIssued] = useState<Issued | null>(null);
  const listed = certificates.data ?? [];
  // Read once, when the list is first shown: a certificate that expires while it is open says so on the next visit.
  const [now] = useState(() => Date.now());

  return (
    <div className='grid gap-6'>
      <Card>
        <CardHeader>
          <CardTitle>Client certificates</CardTitle>
          <CardDescription>Sign in to services that trust this server’s certificate authority.</CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {certificates.error !== undefined && (
            <LoadProblem what='your certificates' error={certificates.error} onRetry={certificates.mutate} />
          )}
          {certificates.error === undefined && listed.length === 0 && (
            <ListStatus loading={certificates.isLoading}>No certificates have been issued to you.</ListStatus>
          )}
          {listed.length > 0 && (
            <ul aria-label='Certificates' className='divide-y rounded-md border'>
              {listed.map((certificate) => (
                <CertificateRow key={certificate.id} certificate={certificate} now={now} onChanged={certificates.mutate} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Issue a certificate</CardTitle>
        </CardHeader>
        <CardContent className='grid gap-4'>
          {issued === null ? (
            <IssueForm
              onIssued={(answer) => {
                setIssued(answer);
                void certificates.mutate();
              }}
            />
          ) : (
            <section aria-label='New certificate' className='grid gap-3'>
              <p className='text-sm'>
                Issued to <span className='font-medium'>{issued.certificate.subject_dn}</span>, valid until{' '}
                {dateOf(issued.certificate.not_after)}.
              </p>
              <PemBlock label='Certificate' pem={issued.certificate.certificate_pem} />
              <PemBlock label='CA certificate' pem={issued.chain_pem} />
              <div>
                <Button type='button' onClick={() => setIssued(null)}>
                  Done
                </Button>
              </div>
            </section>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
