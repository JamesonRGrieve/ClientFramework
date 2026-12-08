// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  fieldsProblem,
  NAME_ID_FORMATS,
  type NameIdFormat,
  RELEASABLE_ATTRIBUTES,
  type ServiceProviderFields,
} from './samlProviderApi';

const NAME_ID_WORDS: Readonly<Record<NameIdFormat, string>> = {
  persistent: 'A private id for each user (persistent)',
  email: 'The user’s email address',
};

const ATTRIBUTE_WORDS: Readonly<Record<string, string>> = {
  display_name: 'Display name',
  email: 'Email address',
  first_name: 'First name',
  last_name: 'Last name',
  username: 'Username',
};

/** The ACS URLs as typed, one a line, blank lines dropped. */
const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** A checkbox with its label beside it. */
function Flag({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): ReactElement {
  return (
    <label className='flex items-center gap-2 text-sm'>
      <input
        type='checkbox'
        className='size-4 accent-primary'
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/**
 * A service provider's registration: what it is called, its entity ID and ACS URLs, its certificate,
 * how the user is named to it and which of their fields it is sent. `onSave` answers the problem
 * that stopped the save, or null once saved.
 */
export function ServiceProviderForm({
  initial,
  label,
  submitLabel,
  onSave,
  onCancel,
}: {
  initial: ServiceProviderFields;
  label: string;
  submitLabel: string;
  onSave: (fields: ServiceProviderFields) => Promise<string | null>;
  onCancel?: () => void;
}): ReactElement {
  const ids = { name: useId(), entity: useId(), acs: useId(), certificate: useId(), format: useId() };
  const [fields, setFields] = useState(initial);
  const [acs, setAcs] = useState(initial.acs_urls.join('\n'));
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (changes: Partial<ServiceProviderFields>): void => setFields({ ...fields, ...changes });

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const certificate = (fields.certificate ?? '').trim();
    const sent: ServiceProviderFields = {
      ...fields,
      name: fields.name.trim(),
      entity_id: fields.entity_id.trim(),
      acs_urls: linesOf(acs),
      certificate: certificate === '' ? null : certificate,
    };
    const refused = fieldsProblem(sent);
    setProblem(refused);
    if (refused !== null) {
      return;
    }
    setPending(true);
    void (async (): Promise<void> => {
      const failed = await onSave(sent);
      setProblem(failed);
      setPending(false);
    })();
  };

  return (
    // noValidate: the form's own checks say what's wrong, in the server's terms.
    <form aria-label={label} className='grid gap-3' noValidate onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={ids.name}>Name</Label>
        <Input id={ids.name} value={fields.name} onChange={(event) => set({ name: event.target.value })} />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.entity}>Entity ID</Label>
        <Input
          id={ids.entity}
          className='font-mono'
          value={fields.entity_id}
          onChange={(event) => set({ entity_id: event.target.value })}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.acs}>ACS URLs (one a line)</Label>
        <textarea
          id={ids.acs}
          rows={2}
          className='rounded-md border bg-background px-3 py-2 font-mono text-sm'
          value={acs}
          onChange={(event) => setAcs(event.target.value)}
        />
      </div>
      <div className='grid gap-1'>
        <Label htmlFor={ids.certificate}>The SP’s certificate (PEM, optional)</Label>
        <textarea
          id={ids.certificate}
          rows={3}
          className='rounded-md border bg-background px-3 py-2 font-mono text-xs'
          value={fields.certificate ?? ''}
          onChange={(event) => set({ certificate: event.target.value })}
        />
      </div>
      <div className='grid gap-1'>
        <Flag
          label='Refuse unsigned requests'
          checked={fields.require_signed_requests}
          onChange={(checked) => set({ require_signed_requests: checked })}
        />
        <Flag
          label='Encrypt assertions to its certificate'
          checked={fields.encrypt_assertions}
          onChange={(checked) => set({ encrypt_assertions: checked })}
        />
        <Flag
          label='Allow sign-in started here (IdP-initiated)'
          checked={fields.allow_idp_initiated}
          onChange={(checked) => set({ allow_idp_initiated: checked })}
        />
        <Flag label='On' checked={fields.enabled} onChange={(checked) => set({ enabled: checked })} />
      </div>
      <div className='flex items-center gap-2'>
        <Label htmlFor={ids.format}>Name the user by</Label>
        <select
          id={ids.format}
          className='h-9 rounded-md border bg-background px-2 text-sm'
          value={fields.name_id_format}
          onChange={(event) => set({ name_id_format: event.target.value === 'email' ? 'email' : 'persistent' })}
        >
          {NAME_ID_FORMATS.map((format) => (
            <option key={format} value={format}>
              {NAME_ID_WORDS[format]}
            </option>
          ))}
        </select>
      </div>
      <fieldset className='grid gap-1'>
        <legend className='mb-1 text-sm font-medium'>What it is sent about the user</legend>
        {Object.entries(RELEASABLE_ATTRIBUTES).map(([field, attribute]) => (
          <Flag
            key={field}
            label={`${ATTRIBUTE_WORDS[field] ?? field} (${attribute})`}
            checked={fields.released_attributes.includes(field)}
            onChange={(checked) =>
              set({
                released_attributes: checked
                  ? [...fields.released_attributes, field]
                  : fields.released_attributes.filter((kept) => kept !== field),
              })
            }
          />
        ))}
      </fieldset>
      <div className='flex gap-2'>
        <Button type='submit' disabled={pending}>
          {submitLabel}
        </Button>
        {onCancel !== undefined && (
          <Button type='button' variant='outline' disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}
