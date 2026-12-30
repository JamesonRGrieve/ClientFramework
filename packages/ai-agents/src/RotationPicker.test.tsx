// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { RotationPicker, useRotationName } from './RotationPicker';
import { ROTATION_ENDPOINT } from './agentsApi';
import { renderAgents, renderAgentsFailing } from './testing.mocks';

const PICKER = 'Thinks with';
const FAST = 'Fast models';

/** Each rotation id given, as useRotationName names it, one per list item. */
function Names({ ids }: { ids: readonly (string | null)[] }): ReactElement {
  const rotationName = useRotationName();
  return (
    <ul aria-label='Rotation names'>
      {ids.map((rotationId) => (
        <li key={rotationId ?? 'none'}>{rotationName(rotationId)}</li>
      ))}
    </ul>
  );
}

describe('useRotationName', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names a rotation, the default models, and one no longer among the rotations, never by id', async () => {
    const view = renderAgents(<Names ids={['fast', null, 'gone']} />);
    expect(await view.findByText(FAST)).toBeInTheDocument();
    expect(view.getByText('The default models')).toBeInTheDocument();
    expect(view.getByText('A rotation you can no longer see')).toBeInTheDocument();
    expect(view.queryByText('gone')).toBeNull();
  });

  it('says a rotation is not known yet while the rotations load', () => {
    const view = renderAgents(<Names ids={['fast']} />);
    expect(view.getByText('A rotation not known yet')).toBeInTheDocument();
  });

  it('says its name could not be loaded when the rotations fail', async () => {
    const { view } = renderAgentsFailing(<Names ids={['fast']} />, ROTATION_ENDPOINT);
    expect(await view.findByText('A rotation whose name couldn’t be loaded')).toBeInTheDocument();
    expect(view.queryByText('fast')).toBeNull();
  });
});

describe('RotationPicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers the default models and each rotation, and says which is chosen', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const view = renderAgents(<RotationPicker value={null} onChange={onChange} />);
    expect(await view.findByRole('option', { name: FAST })).toBeInTheDocument();
    expect(view.getByLabelText(PICKER)).toHaveValue('');
    await user.selectOptions(view.getByLabelText(PICKER), FAST);
    expect(onChange).toHaveBeenLastCalledWith('fast');
  });

  it('chooses no rotation for the default models', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const view = renderAgents(<RotationPicker value='fast' onChange={onChange} />);
    expect(await view.findByLabelText(PICKER)).toHaveValue('fast');
    await user.selectOptions(view.getByLabelText(PICKER), 'The default models');
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('keeps the rotation chosen when the rotations fail to load', async () => {
    const onChange = vi.fn();
    const { view } = renderAgentsFailing(<RotationPicker value='fast' onChange={onChange} />, ROTATION_ENDPOINT);
    const current = await view.findByRole('option', { name: "Current rotation (names couldn't be loaded)" });
    expect(current).toBeDisabled();
    expect(view.getByLabelText(PICKER)).toHaveValue('fast');
    expect(onChange).not.toHaveBeenCalled();
  });
});
