// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { useClient } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type Authority,
  authorityLinks,
  DEFAULT_CA_LIFETIME_DAYS,
  dateOf,
  generateAuthority,
  importAuthority,
  KEY_TYPES,
  type KeyType as CaKeyType,
  MAX_CA_LIFETIME_DAYS,
  MAX_NAME_LENGTH,
  pemProblem,
  useAuthorities,
  x509Problem,
} from './x509Api';

const isKeyType = (value: string): value is CaKeyType => KEY_TYPES.some((type) => type === value);

/** One CA: whether it is the one issuing, its validity, and where its certificate and CRL are published. */
function AuthorityRow({ authority }: { authority: Authority }): ReactElement {
  const links = authorityLinks(useClient(), authority);
  const switched = authority.enabled ? 'on' : 'off';
  const state = authority.active ? 'issuing' : switched;
  return (
    <li className='grid gap-1 p-3 text-sm'>
      <span className='font-medium'>
        {authority.name} ({state})
      </span>
      <span className='break-all text-muted-foreground'>{authority.subject_dn}</span>
      <span className='text-muted-foreground'>
        {dateOf(authority.not_before)} to {dateOf(authority.not_after)} · SHA-256{' '}
        <span className='break-all font-mono'>{authority.fingerprint_sha256}</span>
      </span>
      <span className='flex gap-3'>
        <a className='underline' href={links.certificate} aria-label={`${authority.name} certificate`}>
          Certificate
        </a>
        <a className='underline' href={links.crl} aria-label={`${authority.name} revocation list`}>
          Revocation list
        </a>
      </span>
    </li>
  );
}

/** A name for the CA, the problem with it, or null. */
const nameProblem = (name: string): string | null =>
  name.trim() === '' || name.length > MAX_NAME_LENGTH ? `Name it in 1 to ${String(MAX_NAME_LENGTH)} characters.` : null;

/** A form's send: pending while it runs, its problem kept. */
function useSend(onDone: (authority: Authority) => void): {
  pending: boolean;
  problem: string | null;
  setProblem: (problem: string | null) => void;
  send: (request: () => Promise<Authority>, fallback: string) => void;
} {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const send = (request: () => Promise<Authority>, fallback: string): void => {
    setPending(true);
    setProblem(null);
    void (async (): Promise<void> => {
      try {
        onDone(await request());
      } catch (error) {
        setProblem(x509Problem(error, fallback));
      } finally {
        setPending(false);
      }
    })();
  };
  return { pending, problem, setProblem, send };
}

/** A new CA, its key made on the server and never shown. */
function GenerateForm({ onDone, onCancel }: { onDone: (authority: Authority) => void; onCancel: () => void }): ReactElement {
  const client = useClient();
  const ids = { name: useId(), cn: useId(), key: useId(), days: useId() };
  const [name, setName] = useState('');
  const [commonName, setCommonName] = useState('');
  const [keyType, setKeyType] = useState<CaKeyType>(KEY_TYPES[0]);
  const [days, setDays] = useState(String(DEFAULT_CA_LIFETIME_DAYS));
  const { pending, problem, setProblem, send } = useSend(onDone);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const lifetime = Number(days);
    const wrong =
      nameProblem(name) ??
      (commonName.trim() === '' ? 'Give the CA’s common name.' : null) ??
      (Number.isInteger(lifetime) && lifetime >= 1 && lifetime <= MAX_CA_LIFETIME_DAYS
        ? null
        : `It is valid for 1 to ${String(MAX_CA_LIFETIME_DAYS)} days.`);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    send(
      async () =>
        generateAuthority(client, {
          name: name.trim(),
          common_name: commonName.trim(),
          key_type: keyType,
          lifetime_days: lifetime,
        }),
      'No CA was made.',
    );
  };

  return (
    <form aria-label='Generate a CA' className='grid gap-3 md:max-w-md' onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.name}>Name</Label>
        <Input id={ids.name} required value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.cn}>Common name</Label>
        <Input id={ids.cn} required value={commonName} onChange={(event) => setCommonName(event.target.value)} />
      </div>
      <div className='flex items-center gap-2'>
        <Label htmlFor={ids.key}>Key type</Label>
        <select
          id={ids.key}
          className='h-9 rounded-md border bg-background px-2 text-sm'
          value={keyType}
          onChange={(event) => {
            if (isKeyType(event.target.value)) {
              setKeyType(event.target.value);
            }
          }}
        >
          {KEY_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.days}>Days valid</Label>
        <Input id={ids.days} inputMode='numeric' value={days} onChange={(event) => setDays(event.target.value)} />
      </div>
      <div className='flex gap-2'>
        <Button type='submit' disabled={pending}>
          Generate
        </Button>
        <Button type='button' variant='outline' onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/** An existing CA brought in: its certificate and key. The key is sent once and never shown again. */
function ImportForm({ onDone, onCancel }: { onDone: (authority: Authority) => void; onCancel: () => void }): ReactElement {
  const client = useClient();
  const ids = { name: useId(), certificate: useId(), key: useId(), passphrase: useId() };
  const [name, setName] = useState('');
  const [certificate, setCertificate] = useState('');
  const [key, setKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const { pending, problem, setProblem, send } = useSend(onDone);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const wrong =
      nameProblem(name) ??
      pemProblem(certificate, 'CERTIFICATE', 'CA certificate') ??
      pemProblem(key, 'PRIVATE KEY', 'CA key');
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    const fields = { name: name.trim(), certificate_pem: certificate.trim(), key_pem: key.trim() };
    send(
      async () => importAuthority(client, passphrase === '' ? fields : { ...fields, key_passphrase: passphrase }),
      'The CA was not imported.',
    );
  };

  const pemArea = (id: string, value: string, onChange: (value: string) => void): ReactElement => (
    <textarea
      id={id}
      rows={4}
      required
      className='rounded-md border bg-background px-3 py-2 font-mono text-xs'
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );

  return (
    <form aria-label='Import a CA' className='grid gap-3 md:max-w-md' onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.name}>Name</Label>
        <Input id={ids.name} required value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.certificate}>CA certificate (PEM)</Label>
        {pemArea(ids.certificate, certificate, setCertificate)}
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.key}>CA private key (PEM)</Label>
        {pemArea(ids.key, key, setKey)}
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.passphrase}>Key passphrase (when it is encrypted)</Label>
        <Input
          id={ids.passphrase}
          type='password'
          autoComplete='off'
          value={passphrase}
          onChange={(event) => setPassphrase(event.target.value)}
        />
      </div>
      <div className='flex gap-2'>
        <Button type='submit' disabled={pending}>
          Import
        </Button>
        <Button type='button' variant='outline' onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/**
 * The operator's (ROOT's) certificate authorities: the CAs anyone may read, and a new one generated on
 * the server or an existing one imported. A CA's key is never shown. The server refuses anyone but ROOT
 * a change.
 */
export function Authorities(): ReactElement {
  const authorities = useAuthorities();
  const [adding, setAdding] = useState<'generate' | 'import' | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const listed = authorities.data ?? [];

  const done = (authority: Authority): void => {
    setAdding(null);
    setAdded(`${authority.name} is ready. Its key stays on the server.`);
    void authorities.mutate();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Certificate authorities</CardTitle>
        <CardDescription>
          The CAs that issue client certificates. The issuing one signs every new certificate.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        {authorities.error !== undefined && (
          <LoadProblem what='the certificate authorities' error={authorities.error} onRetry={authorities.mutate} />
        )}
        {authorities.error === undefined && listed.length === 0 && (
          <ListStatus loading={authorities.isLoading}>There is no certificate authority yet.</ListStatus>
        )}
        {listed.length > 0 && (
          <ul aria-label='Certificate authorities' className='divide-y rounded-md border'>
            {listed.map((authority) => (
              <AuthorityRow key={authority.fingerprint_sha256} authority={authority} />
            ))}
          </ul>
        )}
        {added !== null && <p className='text-sm'>{added}</p>}
        {adding === 'generate' && <GenerateForm onDone={done} onCancel={() => setAdding(null)} />}
        {adding === 'import' && <ImportForm onDone={done} onCancel={() => setAdding(null)} />}
        {adding === null && (
          <div className='flex gap-2'>
            <Button type='button' onClick={() => setAdding('generate')}>
              Generate a CA
            </Button>
            <Button type='button' variant='outline' onClick={() => setAdding('import')}>
              Import a CA
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
