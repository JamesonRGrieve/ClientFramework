// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { withSignedIn, withZephyrexApi } from 'zephyrex/testing';
import { familyFixture, genealogyHandlers, personOf } from './genealogy.mocks';
import type { Relationship } from './genealogyApi';
import { Relatives } from './Relatives';

const family = familyFixture();
// The fields a stored tie may leave unset.
const UNSET: Pick<Relationship, 'discriminator' | 'intensity' | 'qualifier' | 'valid_from' | 'valid_to' | 'notes'> = {
  discriminator: null,
  intensity: null,
  qualifier: null,
  valid_from: null,
  valid_to: null,
  notes: null,
};

const meta: Meta<typeof Relatives> = {
  title: 'genealogy/Relatives',
  component: Relatives,
  tags: ['autodocs'],
  parameters: { layout: 'padded', msw: { handlers: genealogyHandlers() } },
  decorators: [withSignedIn, withZephyrexApi],
  args: { people: family.persons },
};
export default meta;

type Story = StoryObj<typeof Relatives>;

export const ParentsPartnerAndChildren: Story = { args: { person: personOf(family, 'ada') } };

export const OnlyAChild: Story = { args: { person: personOf(family, 'byron') } };

// A tie stored with no kind, and one from a record that is not a person (an rpg_state faction, say).
const looseEnds = familyFixture();
looseEnds.relationships.push(
  { ...UNSET, id: 'r-ada-anne-unnamed', person_id: 'ada', target_person_id: 'anne', kind: null },
  { ...UNSET, id: 'r-faction-ada', person_id: null, target_person_id: 'ada', kind: 'member_of' },
);

export const TiesWithNoKindOrNoPerson: Story = {
  args: { person: personOf(looseEnds, 'ada'), people: looseEnds.persons },
  parameters: { msw: { handlers: genealogyHandlers(looseEnds) } },
};
